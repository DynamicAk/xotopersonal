import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from firebase_admin import firestore
from google.api_core.exceptions import GoogleAPICallError
from google.cloud.firestore_v1.base_query import FieldFilter

logger = logging.getLogger(__name__)

from agora_access_token import build_audio_only_token, build_audio_video_token
from agora_webhook_utils import (
    channel_name_for,
    event_document_id,
    kick_channel_participants,
    update_presence,
    valid_notice_id,
    verify_agora_signature,
)
from firebase import db
from firestore_reads import read_document, read_stream, transactional
from routes.auth import fresh_user
from routes.professionals import approved
from routes.sessions import expire_write
from session_lifecycle import expired
from scheduled_store import active_lock, bookings, finish_service, mark_service_connected, reconcile_service, set_call_lock
from session_jobs import complete_call_in_transaction
from sockets.manager import emit_to_user


router = APIRouter(prefix="/rtc", tags=["RTC"])
SESSION_ID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")
MAX_AGORA_WEBHOOK_BYTES = 64 * 1024
sessions = db.collection("service_sessions")
profiles = db.collection("professional_profiles")
users = db.collection("users")
agora_events = db.collection("agora_events")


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


@router.post("/sessions/{session_id}/connected")
async def confirm_session_connected(session_id: str, user=Depends(fresh_user)):
    """Persist the paid timer when a participant sees the peer join Agora."""
    if not SESSION_ID.fullmatch(session_id):
        raise HTTPException(422, "Invalid session ID")

    session_ref = sessions.document(session_id)

    @transactional
    def activate(transaction):
        session_snapshot = read_document(session_ref, transaction=transaction)
        session = session_snapshot.to_dict() or {}
        if not session_snapshot.exists:
            raise HTTPException(404, "Voice session not found")
        if user["uid"] not in {session.get("client_id"), session.get("professional_id")}:
            raise HTTPException(404, "Voice session not found")

        if session.get("scheduled_booking_id"):
            # Scheduled timers are started by the signed provider join events.
            session["call_ends_at"] = session.get("scheduled_call_ends_at")
            return session, False, None, False

        media_type = session.get("session_type")
        duration_minutes = session.get("duration_minutes")
        pricing = session.get("pricing_snapshot") or {}
        required_amount = pricing.get("amount_paise")
        secured_amount = session.get("secured_amount_paise")
        if (
            media_type not in {"audio", "video"}
            or type(duration_minutes) is not int
            or not 1 <= duration_minutes <= 180
            or type(required_amount) is not int
            or required_amount < 0
            or type(secured_amount) is not int
            or secured_amount < required_amount
        ):
            raise HTTPException(409, "Verified payment and a valid paid duration are required")

        professional_id = session.get("professional_id")
        if not isinstance(professional_id, str) or not professional_id:
            raise HTTPException(409, "The professional reservation is unavailable")
        profile_ref = profiles.document(professional_id)
        profile_snapshot = read_document(profile_ref, transaction=transaction)
        profile = profile_snapshot.to_dict() or {}
        now = datetime.now(timezone.utc)

        if session.get("status") == "active":
            call_ends_at = session.get("call_ends_at")
            started_at = session.get("started_at")
            if not isinstance(call_ends_at, datetime):
                if not isinstance(started_at, datetime):
                    raise HTTPException(409, "The call start time is unavailable")
                call_ends_at = started_at + timedelta(minutes=duration_minutes)
                session["call_ends_at"] = call_ends_at
                transaction.update(session_ref, {
                    "call_ends_at": call_ends_at,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
            if call_ends_at <= now:
                kick_info = complete_call_in_transaction(
                    transaction, session_ref, profile_ref, session, now, profile
                )
                if not kick_info:
                    raise HTTPException(409, "The paid session duration has ended")
                session["status"] = "completed"
                return session, False, kick_info, False
            return session, False, None, False

        if session.get("status") == "completed":
            call_ends_at = session.get("call_ends_at")
            if isinstance(call_ends_at, datetime) and call_ends_at > now:
                return session, False, None, False
            raise HTTPException(409, "The paid session duration has ended")
        if session.get("status") != "accepted":
            raise HTTPException(409, "An accepted paid session is required")

        if expired(session, now):
            expire_write(transaction, session_ref, session, profile_ref, profile)
            session["status"] = "expired"
            return session, False, None, True

        reservation = profile.get("reservation") or {}
        client_snapshot = read_document(users.document(session["client_id"]), transaction=transaction)
        professional_user_snapshot = read_document(users.document(professional_id), transaction=transaction)
        client = client_snapshot.to_dict() or {}
        professional = professional_user_snapshot.to_dict() or {}
        if (
            not profile_snapshot.exists
            or reservation.get("service_session_id") != session_id
            or not approved(profile)
            or profile.get(f"{media_type}_call_enabled") is not True
            or not client_snapshot.exists
            or client.get("role") != "user"
            or client.get("account_status") != "active"
            or not professional_user_snapshot.exists
            or professional.get("role") != "professional"
            or professional.get("account_status") != "active"
        ):
            raise HTTPException(403, "Both active participants and the call reservation are required")

        channel_name = channel_name_for(session_id, media_type)
        call_ends_at = now + timedelta(minutes=duration_minutes)
        transaction.update(session_ref, {
            "status": "active",
            "started_at": now,
            "call_ends_at": call_ends_at,
            "meeting_provider": "agora",
            "meeting_ref": channel_name,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        transaction.update(profile_ref, {
            "reservation": {
                **reservation,
                "service_session_id": session_id,
                "expires_at": call_ends_at,
            },
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        session.update(
            status="active",
            started_at=now,
            call_ends_at=call_ends_at,
            meeting_provider="agora",
            meeting_ref=channel_name,
        )
        return session, True, None, False

    try:
        session, started, kick_info, expired_session = activate(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice session service unavailable") from error

    if started or expired_session or kick_info:
        payload = {"session_id": session_id, "status": session["status"]}
        for participant in (session["client_id"], session["professional_id"]):
            await emit_to_user(participant, "voice_call_status", payload)
    if kick_info:
        app_id = os.getenv("AGORA_APP_ID", "").strip()
        customer_id = os.getenv("AGORA_CUSTOMER_ID", "").strip()
        customer_secret = os.getenv("AGORA_CUSTOMER_SECRET", "").strip()
        if app_id and customer_id and customer_secret and session.get("meeting_ref"):
            if not await kick_channel_participants(
                app_id, customer_id, customer_secret, session["meeting_ref"]
            ):
                logger.error(
                    "Could not kick expired Agora call: session_id=%s",
                    session_id,
                )
        raise HTTPException(409, "The paid session duration has ended")
    if expired_session:
        raise HTTPException(409, "The accepted session has expired")
    return {
        "status": session["status"],
        "call_ends_at": (
            session["call_ends_at"].isoformat()
            if isinstance(session.get("call_ends_at"), datetime)
            else None
        ),
    }


@router.post("/sessions/{session_id}/token")
async def issue_session_token(session_id: str, user=Depends(fresh_user)):
    if not SESSION_ID.fullmatch(session_id):
        raise HTTPException(422, "Invalid session ID")

    session_ref = sessions.document(session_id)
    @transactional
    def prepare_token(transaction):
        session_snapshot = read_document(session_ref, transaction=transaction)
        session = session_snapshot.to_dict() or {}
        if not session_snapshot.exists:
            raise HTTPException(404, "Voice session not found")
        if user["uid"] not in {session.get("client_id"), session.get("professional_id")}:
            raise HTTPException(404, "Voice session not found")
        media_type = session.get("session_type")
        if media_type not in {"audio", "video"}:
            raise HTTPException(409, "An accepted audio or video session is required")
        channel_name = channel_name_for(session_id, media_type)
        pricing_snapshot = session.get("pricing_snapshot") or {}
        required_amount = pricing_snapshot.get("amount_paise")
        duration_minutes = session.get("duration_minutes")
        if (
            (type(required_amount) is not int and not session.get("scheduled_booking_id"))
            or type(duration_minutes) is not int
            or type(session.get("secured_amount_paise")) is not int
            or session.get("secured_amount_paise") < (required_amount or 0)
        ):
            raise HTTPException(409, "Verified payment is required before joining")
        now = datetime.now(timezone.utc)
        profile_ref = profiles.document(session["professional_id"])
        profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
        if session.get("scheduled_booking_id"):
            session = reconcile_service(transaction, session_ref, session, profile_ref, profile, now)
            if session["status"] not in {"accepted", "active"}:
                return session, True
        if session.get("status") == "accepted" and expired(session, now):
            expire_write(transaction, session_ref, session, profile_ref, profile)
            session["status"] = "expired"
            return session, True
        client_snapshot = read_document(users.document(session["client_id"]), transaction=transaction)
        professional_snapshot = read_document(users.document(session["professional_id"]), transaction=transaction)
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
        # Allow token for "completed" sessions if paid duration hasn't expired (rejoin support)
        is_completed_with_time_remaining = (
            session.get("status") == "completed"
            and isinstance(session.get("call_ends_at"), datetime)
            and session["call_ends_at"] > now
        )
        if is_completed_with_time_remaining:
            reservation = profile.get("reservation") or {}
            if (reservation.get("service_session_id") not in {None, session_id}
                    or any(active_lock(uid, transaction, now, exclude=session_id)
                           for uid in (session["client_id"], session["professional_id"]))):
                raise HTTPException(409, "Another call is already active")
            for uid in (session["client_id"], session["professional_id"]):
                set_call_lock(transaction, uid, session_id, session["call_ends_at"], rejoin=True)

        if not is_completed_with_time_remaining:
            reservation = profile.get("reservation")
            if not isinstance(reservation, dict):
                reservation = {}
            if reservation.get("service_session_id") != session_id:
                raise HTTPException(409, "The professional is not reserved for this voice session")
        if session.get("scheduled_booking_id"):
            return session, False
        if session.get("status") == "accepted":
            transaction.update(
                session_ref,
                {
                    "meeting_provider": "agora",
                    "meeting_ref": channel_name,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
            )
            session.update(
                meeting_provider="agora",
                meeting_ref=channel_name,
            )
            return session, False
        # For "completed" sessions with time remaining, we already validated above
        # For other statuses, ensure it's an active Agora session
        if not is_completed_with_time_remaining and (
            session.get("status") != "active"
            or session.get("meeting_provider") != "agora"
            or session.get("meeting_ref") != channel_name
        ):
            raise HTTPException(409, "An accepted audio or video session is required")
        active_started_at = session.get("started_at")
        if not isinstance(active_started_at, datetime):
            raise HTTPException(409, "The call start time is unavailable")
        if expired(session, now):
            if not complete_call_in_transaction(
                transaction, session_ref, profile_ref, session, now, profile
            ):
                raise HTTPException(409, "The paid session duration has ended")
            session["status"] = "completed"
            return session, True
        return session, False

    try:
        try:
            app_id, certificate, ttl_seconds = _token_settings()
        except HTTPException:
            @transactional
            def record_failure(transaction):
                session = read_document(session_ref, transaction=transaction).to_dict() or {}
                if not session.get("scheduled_booking_id") or session.get("status") != "accepted":
                    return None
                if user["uid"] not in {session["client_id"], session["professional_id"]}:
                    raise HTTPException(404, "Voice session not found")
                profile_ref = profiles.document(session["professional_id"])
                profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
                now = datetime.now(timezone.utc)
                if session["scheduled_join_deadline"] <= now:
                    return reconcile_service(transaction, session_ref, session, profile_ref, profile, now)
                return finish_service(transaction, session_ref, session, profile_ref, profile, now,
                                      reason="rtc_configuration_unavailable", failed=True)

            result = record_failure(db.transaction())
            if result:
                for participant in (result["client_id"], result["professional_id"]):
                    await emit_to_user(participant, "scheduled_booking_changed", {"id": result["scheduled_booking_id"]})
            raise
        session, expired_session = prepare_token(db.transaction())
        media_type = session["session_type"]
        channel_name = channel_name_for(session_id, media_type)
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice session service unavailable") from error

    if expired_session:
        payload = {"session_id": session_id, "status": session.get("status", "expired")}
        for participant in (session["client_id"], session["professional_id"]):
            await emit_to_user(participant, "voice_call_status", payload)
        # Safety net for the expiry worker: this call's paid duration or join
        # window is over, so remove anyone still in the Agora channel.
        app_id = os.getenv("AGORA_APP_ID", "").strip()
        customer_id = os.getenv("AGORA_CUSTOMER_ID", "").strip()
        customer_secret = os.getenv("AGORA_CUSTOMER_SECRET", "").strip()
        meeting_ref = session.get("meeting_ref")
        if meeting_ref and app_id and customer_id and customer_secret:
            await kick_channel_participants(
                app_id, customer_id, customer_secret, meeting_ref
            )
        raise HTTPException(409, "Voice session has expired or reached its paid duration")

    now = datetime.now(timezone.utc)
    if session.get("status") == "accepted":
        join_deadline = session.get("scheduled_join_deadline") or (session.get("additional_data") or {}).get("day3_deadline")
        if not isinstance(join_deadline, datetime):
            raise HTTPException(409, "The call join deadline is unavailable")
        remaining = int((join_deadline - now).total_seconds())
    else:
        call_ends_at = session.get("scheduled_call_ends_at") or session.get("call_ends_at")
        if not isinstance(call_ends_at, datetime):
            raise HTTPException(409, "The call end time is unavailable")
        remaining = int((call_ends_at - now).total_seconds())
    if remaining <= 0:
        raise HTTPException(409, "The call join window or paid duration has ended")
    ttl_seconds = min(ttl_seconds, remaining)
    try:
        token_builder = build_audio_video_token if media_type == "video" else build_audio_only_token
        token = token_builder(
            app_id, certificate, channel_name, user["uid"], ttl_seconds
        )
    except ValueError as error:
        raise HTTPException(503, "Agora token service is not configured") from error

    return {
        "app_id": app_id,
        "channel_name": channel_name,
        "uid": user["uid"],
        "token": token,
        "expires_at": (
            datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
        ).isoformat(),
    }


@router.get("/webhooks/agora")
async def agora_webhook_test():
    """Allow Agora Console webhook test (GET) to pass."""
    return {"status": "ok", "message": "Webhook endpoint is reachable"}


@router.post("/webhooks/agora")
async def agora_webhook(request: Request):
    secret = os.getenv("AGORA_WEBHOOK_SECRET", "").strip()
    if not secret:
        raise HTTPException(503, "Agora webhook is not configured")

    raw_body = bytearray()
    async for chunk in request.stream():
        raw_body.extend(chunk)
        if len(raw_body) > MAX_AGORA_WEBHOOK_BYTES:
            raise HTTPException(413, "Agora webhook payload is too large")
    raw = bytes(raw_body)
    headers = {key.lower(): value for key, value in request.headers.items()}
    if not verify_agora_signature(raw, headers, secret):
        raise HTTPException(401, "Invalid Agora webhook signature")
    try:
        event = json.loads(raw)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        logger.warning("Agora webhook JSON decode error: %s, raw: %s", error, raw[:500])
        raise HTTPException(400, "Invalid Agora webhook payload") from error

    if not isinstance(event, dict) or not valid_notice_id(event.get("noticeId")):
        raise HTTPException(400, "Agora webhook is missing a valid notice ID")

    event_type = event.get("eventType")
    payload = event.get("payload")
    if (
        type(event.get("productId")) is not int
        or event["productId"] != 1
        or type(event_type) is not int
        or event_type not in {107, 108}
    ):
        return {"status": "ignored"}
    if not isinstance(payload, dict):
        raise HTTPException(400, "Agora webhook is missing its event payload")
    channel_name = payload.get("channelName")
    raw_uid = payload.get("uid")
    client_seq = payload.get("clientSeq")

    # Validate channel_name and uid (required)
    if (
        not isinstance(channel_name, str)
        or not channel_name
        or len(channel_name) > 63
        or isinstance(raw_uid, bool)
        or not isinstance(raw_uid, (str, int))
    ):
        raise HTTPException(400, "Agora webhook payload is invalid")

    # clientSeq is optional - test webhooks may not include it
    if client_seq is not None and (not isinstance(client_seq, int) or client_seq < 0):
        raise HTTPException(400, "Agora webhook clientSeq is invalid")
    uid = str(raw_uid)

    try:
        matching = list(
            read_stream(sessions.where(
                filter=FieldFilter("meeting_ref", "==", channel_name)
            ).limit(1))
        )
    except GoogleAPICallError as error:
        raise HTTPException(503, "Agora webhook could not load the call") from error
    if not matching:
        return {"status": "ignored"}

    session_ref = matching[0].reference
    event_ref = agora_events.document(event_document_id(event["noticeId"]))
    now = datetime.now(timezone.utc)

    @transactional
    def process(transaction):
        event_snapshot = read_document(event_ref, transaction=transaction)
        if event_snapshot.exists:
            return False
        session_snapshot = read_document(session_ref, transaction=transaction)
        session = session_snapshot.to_dict() or {}
        if (
            not session_snapshot.exists
            or session.get("meeting_ref") != channel_name
            or session.get("session_type") not in {"audio", "video"}
            or uid not in {session.get("client_id"), session.get("professional_id")}
            or session.get("status") not in {"accepted", "active"}
        ):
            transaction.create(
                event_ref,
                {
                    "notice_id": event["noticeId"],
                    "event_type": event_type,
                    "processed_at": firestore.SERVER_TIMESTAMP,
                    "result": "ignored",
                },
            )
            return False

        participant_ids = (
            session.get("client_id", ""),
            session.get("professional_id", ""),
        )
        # Use 0 as default if clientSeq is missing (e.g., from test webhooks)
        seq_value = client_seq if client_seq is not None else 0
        presence, changed, both_connected = update_presence(
            session.get("agora_participant_presence"),
            uid,
            seq_value,
            event_type == 107,
            participant_ids,
        )
        if not changed:
            transaction.create(
                event_ref,
                {
                    "notice_id": event["noticeId"],
                    "service_session_id": session_ref.id,
                    "event_type": event_type,
                    "uid": uid,
                    "client_seq": seq_value,
                    "processed_at": firestore.SERVER_TIMESTAMP,
                    "result": "stale",
                },
            )
            return False

        updates = {
            "agora_participant_presence": presence,
            "updated_at": firestore.SERVER_TIMESTAMP,
        }

        # Handle user-left during active call: complete the call immediately so
        # the remaining participant is not left alone in the channel until the
        # paid duration ends.
        ended = False
        kick_info = None
        participants: tuple = ()
        if session.get("scheduled_booking_id"):
            profile_ref = profiles.document(session["professional_id"])
            profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
            current = reconcile_service(transaction, session_ref, session, profile_ref, profile, now)
            started = False
            if current["status"] == "active":
                if both_connected and session.get("reconnect_deadline_at"):
                    updates["reconnect_deadline_at"] = None
                elif event_type == 108 and not session.get("reconnect_deadline_at"):
                    updates["reconnect_deadline_at"] = now + timedelta(minutes=2)
                if "reconnect_deadline_at" in updates:
                    transaction.update(bookings.document(session["scheduled_booking_id"]), {
                        "reconnect_deadline_at": updates["reconnect_deadline_at"], "updated_at": now,
                    })
            elif current["status"] == "accepted" and both_connected:
                from routes.scheduled import eligible
                if (profile.get("reservation") or {}).get("service_session_id") != session_ref.id:
                    return False
                eligible(session["client_id"], session["professional_id"], session["session_type"], transaction)
                updates.update(mark_service_connected(transaction, session_ref, session, profile_ref, profile, now))
                started = True
            if current["status"] in {"accepted", "active"}:
                transaction.update(session_ref, updates)
            transaction.create(event_ref, {"processed_at": now, "service_session_id": session_ref.id})
            return {"started": started, "ended": current["status"] in {"completed", "expired"},
                    "participants": participant_ids, "scheduled": session["scheduled_booking_id"],
                    "status": "active" if started else current["status"]}

        if session.get("status") == "active" and event_type == 108:
            profile_ref = profiles.document(session.get("professional_id", ""))
            profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
            if complete_call_in_transaction(
                transaction, session_ref, profile_ref, session, now, profile, early=True
            ):
                ended = True
                session["status"] = "completed"
                # Channel-level kick removes the remaining participant too.
                kick_info = {"channel_name": session.get("meeting_ref")}
                participants = (session.get("client_id"), session.get("professional_id"))

        started = False
        if session.get("status") == "accepted" and both_connected:
            additional = session.get("additional_data") or {}
            deadline = additional.get("day3_deadline")
            profile_ref = profiles.document(session.get("professional_id", ""))
            profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
            price = (session.get("pricing_snapshot") or {}).get("amount_paise")
            if isinstance(deadline, datetime) and deadline <= now:
                expire_write(transaction, session_ref, session, profile_ref, profile)
                transaction.create(
                    event_ref,
                    {
                        "notice_id": event["noticeId"],
                        "service_session_id": session_ref.id,
                        "event_type": event_type,
                        "uid": uid,
                        "client_seq": seq_value,
                        "processed_at": firestore.SERVER_TIMESTAMP,
                        "result": "expired",
                    },
                )
                return False
            if (
                not isinstance(deadline, datetime)
                or type(price) is not int
                or price <= 0
                or type(session.get("secured_amount_paise")) is not int
                or session["secured_amount_paise"] < price
            ):
                transaction.create(
                    event_ref,
                    {
                        "notice_id": event["noticeId"],
                        "service_session_id": session_ref.id,
                        "event_type": event_type,
                        "uid": uid,
                        "client_seq": seq_value,
                        "processed_at": firestore.SERVER_TIMESTAMP,
                        "result": "not_funded_or_expired",
                    },
                )
                transaction.update(session_ref, updates)
                return False

            client_ref = users.document(session["client_id"])
            professional_ref = users.document(session["professional_id"])
            client_snapshot = read_document(client_ref, transaction=transaction)
            professional_snapshot = read_document(professional_ref, transaction=transaction)
            client = client_snapshot.to_dict() or {}
            professional = professional_snapshot.to_dict() or {}
            reservation = profile.get("reservation")
            if (
                not isinstance(reservation, dict)
                or reservation.get("service_session_id") != session_ref.id
                or type(session.get("duration_minutes")) is not int
                or not 1 <= session["duration_minutes"] <= 180
                or not client_snapshot.exists
                or client.get("role") != "user"
                or not professional_snapshot.exists
                or client.get("account_status") != "active"
                or professional.get("role") != "professional"
                or professional.get("account_status") != "active"
                or not approved(profile)
                or profile.get(f"{session['session_type']}_call_enabled") is not True
            ):
                transaction.create(
                    event_ref,
                    {
                        "notice_id": event["noticeId"],
                        "service_session_id": session_ref.id,
                        "event_type": event_type,
                        "uid": uid,
                        "client_seq": seq_value,
                        "processed_at": firestore.SERVER_TIMESTAMP,
                        "result": "participants_ineligible",
                    },
                )
                transaction.update(session_ref, updates)
                return False

            call_ends_at = now + timedelta(minutes=session["duration_minutes"])
            updates.update(
                status="active",
                started_at=now,
                call_ends_at=call_ends_at,
                meeting_provider="agora",
            )
            transaction.update(
                profile_ref,
                {
                    "reservation": {
                        "service_session_id": session_ref.id,
                        "expires_at": call_ends_at,
                    },
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
            )
            started = True
        transaction.update(session_ref, updates)
        transaction.create(
            event_ref,
            {
                "notice_id": event["noticeId"],
                "service_session_id": session_ref.id,
                "event_type": event_type,
                "uid": uid,
                "client_seq": seq_value,
                "processed_at": firestore.SERVER_TIMESTAMP,
                "result": "ended" if ended else "started" if started else "processed",
            },
        )
        return {
            "started": started,
            "ended": ended,
            "kick_info": kick_info,
            "participants": participants,
        }

    try:
        result = process(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Agora webhook could not update the call") from error

    # Duplicate, ignored, and stale events return False; only a processed
    # transaction returns the side-effect payload.
    if not isinstance(result, dict):
        return {"status": "accepted"}

    # If the call ended because a participant left, notify both participants
    # and kick the remaining one from the Agora channel.
    if result.get("scheduled"):
        for participant in result["participants"]:
            if result["started"] or result["ended"]:
                await emit_to_user(participant, "scheduled_booking_changed", {"id": result["scheduled"]})
                await emit_to_user(participant, "voice_call_status", {
                    "session_id": session_ref.id, "status": result["status"],
                })
        if result["ended"]:
            from routes.sessions import disconnect_session
            await disconnect_session({
                "service_session_id": session_ref.id, "meeting_provider": "agora", "meeting_ref": channel_name,
            })
        return {"status": "accepted"}

    if result.get("ended"):
        payload = {"session_id": session_ref.id, "status": "completed"}
        for participant in result.get("participants") or ():
            if isinstance(participant, str):
                await emit_to_user(participant, "voice_call_status", payload)

        kick_info = result.get("kick_info")
        if kick_info and kick_info.get("channel_name"):
            app_id = os.getenv("AGORA_APP_ID", "").strip()
            customer_id = os.getenv("AGORA_CUSTOMER_ID", "").strip()
            customer_secret = os.getenv("AGORA_CUSTOMER_SECRET", "").strip()
            if app_id and customer_id and customer_secret:
                await kick_channel_participants(
                    app_id,
                    customer_id,
                    customer_secret,
                    kick_info["channel_name"],
                )

    return {"status": "accepted"}
