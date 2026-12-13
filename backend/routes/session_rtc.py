import hashlib
import os
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import firestore
from google.api_core.exceptions import GoogleAPICallError

from agora_access_token import build_audio_only_token, build_audio_video_token
from firebase import db
from routes.auth import current_user
from routes.professionals import approved
from session_lifecycle import expired
from sockets.manager import emit_to_user


router = APIRouter(prefix="/rtc", tags=["RTC"])
SESSION_ID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")
sessions = db.collection("service_sessions")
profiles = db.collection("professional_profiles")
users = db.collection("users")


def _token_settings() -> tuple[str, str, int]:
    app_id = os.getenv("AGORA_APP_ID", "").strip()
    certificate = os.getenv("AGORA_APP_CERTIFICATE", "").strip()
    try:
        ttl_seconds = int(os.getenv("AGORA_TOKEN_TTL_SECONDS", "3600"))
    except ValueError as error:
        raise HTTPException(503, "Agora token service is not configured") from error
    if not app_id or not certificate or not 60 <= ttl_seconds <= 86400:
        raise HTTPException(503, "Agora token service is not configured")
    return app_id, certificate, ttl_seconds


@router.post("/sessions/{session_id}/token")
async def issue_session_token(session_id: str, user=Depends(current_user)):
    if not SESSION_ID.fullmatch(session_id):
        raise HTTPException(422, "Invalid session ID")

    session_ref = sessions.document(session_id)
    try:
        initial = session_ref.get().to_dict()
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice session service unavailable") from error
    if not initial:
        raise HTTPException(404, "Voice session not found")
    if user["uid"] not in {initial.get("client_id"), initial.get("professional_id")}:
        raise HTTPException(404, "Voice session not found")
    media_type = initial.get("session_type")
    if media_type not in {"audio", "video"}:
        raise HTTPException(409, "An accepted audio or video session is required")

    app_id, certificate, ttl_seconds = _token_settings()
    channel_name = f"xoto-{media_type}-" + hashlib.sha256(session_id.encode("utf-8")).hexdigest()[:48]
    try:
        token_builder = build_audio_video_token if media_type == "video" else build_audio_only_token
        token = token_builder(
            app_id, certificate, channel_name, user["uid"], ttl_seconds
        )
    except ValueError as error:
        raise HTTPException(503, "Agora token service is not configured") from error

    profile_ref = profiles.document(initial["professional_id"])

    @firestore.transactional
    def activate(transaction):
        session_snapshot = session_ref.get(transaction=transaction)
        profile_snapshot = profile_ref.get(transaction=transaction)
        session = session_snapshot.to_dict() or {}
        profile = profile_snapshot.to_dict() or {}
        if not session_snapshot.exists:
            raise HTTPException(404, "Voice session not found")
        if user["uid"] not in {session.get("client_id"), session.get("professional_id")}:
            raise HTTPException(404, "Voice session not found")
        if session.get("session_type") != media_type:
            raise HTTPException(409, "The call type changed")
        now = datetime.now(timezone.utc)
        if session.get("status") == "accepted" and expired(session, now):
            transaction.update(
                session_ref,
                {
                    "status": "expired",
                    "ended_at": firestore.SERVER_TIMESTAMP,
                    "end_reason": "timeout",
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
            )
            reservation = profile.get("reservation")
            if isinstance(reservation, dict) and reservation.get("service_session_id") == session_id:
                transaction.update(
                    profile_ref,
                    {"reservation": None, "updated_at": firestore.SERVER_TIMESTAMP},
                )
            return session, False, True
        client_snapshot = users.document(session["client_id"]).get(transaction=transaction)
        professional_snapshot = users.document(session["professional_id"]).get(transaction=transaction)
        client = client_snapshot.to_dict() or {}
        professional = professional_snapshot.to_dict() or {}
        if (
            not client_snapshot.exists
            or client.get("role") != "user"
            or client.get("account_status") != "active"
            or not professional_snapshot.exists
            or professional.get("role") != "professional"
            or professional.get("account_status") != "active"
            or not approved(profile)
            or profile.get(f"{media_type}_call_enabled") is not True
        ):
            raise HTTPException(403, "Both active participants must remain eligible and this call type enabled")
        reservation = profile.get("reservation")
        if not isinstance(reservation, dict):
            reservation = {}
        if reservation.get("service_session_id") != session_id:
            raise HTTPException(409, "The professional is not reserved for this voice session")
        if session.get("status") == "accepted":
            transaction.update(
                session_ref,
                {
                    "status": "active",
                    "started_at": firestore.SERVER_TIMESTAMP,
                    "meeting_provider": "agora",
                    "meeting_ref": channel_name,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
            )
            transaction.update(
                profile_ref,
                {
                    "reservation": {
                        "service_session_id": session_id,
                        "expires_at": None,
                    },
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
            )
            session.update(
                status="active",
                started_at=now,
                meeting_provider="agora",
                meeting_ref=channel_name,
            )
            return session, True, False
        if (
            session.get("status") != "active"
            or session.get("meeting_provider") != "agora"
            or session.get("meeting_ref") != channel_name
        ):
            raise HTTPException(409, "An accepted audio or video session is required")
        return session, False, False

    try:
        session, activated, expired_session = activate(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice session service unavailable") from error

    if expired_session:
        payload = {"session_id": session_id, "status": "expired"}
        for participant in (session["client_id"], session["professional_id"]):
            await emit_to_user(participant, "voice_call_status", payload)
        raise HTTPException(409, "Voice session expired")

    if activated:
        payload = {"session_id": session_id, "status": "active"}
        for participant in (session["client_id"], session["professional_id"]):
            await emit_to_user(participant, "voice_call_status", payload)

    return {
        "app_id": app_id,
        "channel_name": channel_name,
        "uid": user["uid"],
        "token": token,
        "expires_at": (
            datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
        ).isoformat(),
    }
