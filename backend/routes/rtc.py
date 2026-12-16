import hashlib
import os
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictInt
from google.api_core.exceptions import GoogleAPICallError

from agora_access_token import build_audio_only_token
from agora_webhook_utils import kick_channel_participants
from firebase import db
from dbutils import rtc_dbutils
from routes.auth import current_user
from routes.professionals import approved
from sockets.manager import emit_to_user


router = APIRouter(prefix="/rtc", tags=["RTC"])
SESSION_ID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")
MAX_TEST_AMOUNT_PAISE = rtc_dbutils.MAX_TEST_AMOUNT_PAISE


class VoiceCallRequest(BaseModel):
    requested_amount_paise: StrictInt = Field(ge=0, le=MAX_TEST_AMOUNT_PAISE)
    client_request_id: str = Field(pattern=r"^[a-f0-9-]{36}$")


class VoiceCallDecision(BaseModel):
    accept: bool


def _raise_call_error(error):
    if isinstance(error, PermissionError):
        raise HTTPException(403, str(error)) from error
    if isinstance(error, ValueError):
        message = str(error)
        if message in {"Conversation not found", "Voice call request not found", "Voice call session not found"}:
            raise HTTPException(404, message) from error
        if message.startswith("Invalid "):
            raise HTTPException(422, message) from error
        raise HTTPException(409, message) from error
    raise error


def _status_event(session):
    return {
        "session_id": session["service_session_id"],
        "conversation_id": session["conversation_id"],
        "status": session["status"],
    }


async def _notify_voice_call_status(session):
    payload = _status_event(session)
    await emit_to_user(session["client_id"], "voice_call_status", payload)
    await emit_to_user(session["professional_id"], "voice_call_status", payload)


@router.post("/conversations/{conversation_id}/calls", status_code=201)
async def request_voice_call(
    conversation_id: str,
    body: VoiceCallRequest,
    user=Depends(current_user),
):
    if user["role"] != "user":
        raise HTTPException(403, "Only a member can request a voice call")
    try:
        session, _created = rtc_dbutils.request_voice_call(
            conversation_id,
            user["uid"],
            body.requested_amount_paise,
            body.client_request_id,
        )
    except (PermissionError, ValueError) as error:
        _raise_call_error(error)
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error

    await emit_to_user(
        session["professional_id"],
        "voice_call_request",
        {
            "session_id": session["service_session_id"],
            "conversation_id": session["conversation_id"],
            "requested_at": session["requested_at"],
        },
    )
    return {"session": session}


@router.get("/conversations/{conversation_id}/calls/current")
def get_conversation_voice_call(conversation_id: str, user=Depends(current_user)):
    try:
        session = rtc_dbutils.get_conversation_voice_call(conversation_id, user["uid"])
    except (PermissionError, ValueError) as error:
        _raise_call_error(error)
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error
    return {"session": session}


@router.get("/calls/requests")
def list_voice_call_requests(user=Depends(current_user)):
    if user["role"] != "professional":
        raise HTTPException(403, "Professional account required")
    try:
        profile = db.collection("professional_profiles").document(user["uid"]).get().to_dict() or {}
        if not approved(profile):
            raise HTTPException(403, "Approved and verified professional required")
        return {"items": rtc_dbutils.list_voice_call_requests(user["uid"])}
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error


@router.post("/calls/{session_id}/respond")
async def respond_to_voice_call(
    session_id: str,
    decision: VoiceCallDecision,
    user=Depends(current_user),
):
    try:
        session = rtc_dbutils.respond_to_voice_call(
            session_id, user["uid"], decision.accept
        )
    except (PermissionError, ValueError) as error:
        _raise_call_error(error)
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error
    await _notify_voice_call_status(session)
    return {"session": session}


@router.post("/calls/{session_id}/cancel")
async def cancel_voice_call(session_id: str, user=Depends(current_user)):
    try:
        session = rtc_dbutils.cancel_voice_call(session_id, user["uid"])
    except (PermissionError, ValueError) as error:
        _raise_call_error(error)
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error
    await _notify_voice_call_status(session)
    return {"session": session}


@router.post("/calls/{session_id}/end")
async def end_voice_call(session_id: str, user=Depends(current_user)):
    try:
        session = rtc_dbutils.end_voice_call(session_id, user["uid"])
    except (PermissionError, ValueError) as error:
        _raise_call_error(error)
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error
    await _notify_voice_call_status(session)

    # Kick participants from the Agora channel if the call was active
    if session.get("status") == "completed" and session.get("meeting_ref"):
        app_id = os.getenv("AGORA_APP_ID", "").strip()
        customer_id = os.getenv("AGORA_CUSTOMER_ID", "").strip()
        customer_secret = os.getenv("AGORA_CUSTOMER_SECRET", "").strip()
        if app_id and customer_id and customer_secret:
            await kick_channel_participants(
                app_id, customer_id, customer_secret, session["meeting_ref"]
            )

    return {"session": session}


def _token_settings() -> tuple[str, str, int]:
    app_id = os.getenv("AGORA_APP_ID", "").strip()
    certificate = os.getenv("AGORA_APP_CERTIFICATE", "").strip()
    ttl_value = os.getenv("AGORA_TOKEN_TTL_SECONDS", "3600")
    try:
        ttl_seconds = int(ttl_value)
    except ValueError as error:
        raise HTTPException(503, "Agora token service is not configured") from error
    if not app_id or not certificate or not 60 <= ttl_seconds <= 86400:
        raise HTTPException(503, "Agora token service is not configured")
    return app_id, certificate, ttl_seconds


@router.post("/sessions/{session_id}/token")
async def issue_session_token(
    session_id: str,
    user=Depends(current_user),
):
    if not SESSION_ID.fullmatch(session_id):
        raise HTTPException(422, "Invalid session ID")

    try:
        rtc_dbutils.get_voice_call_for_token(session_id, user["uid"])
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    except ValueError as error:
        status_code = 404 if str(error) == "Voice call session not found" else 409
        raise HTTPException(status_code, str(error)) from error
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error

    app_id, certificate, ttl_seconds = _token_settings()
    channel_name = "xoto-voice-" + hashlib.sha256(session_id.encode("utf-8")).hexdigest()[:48]
    try:
        session, activated = rtc_dbutils.activate_voice_call(
            session_id, user["uid"], channel_name
        )
        rtc_token = build_audio_only_token(
            app_id, certificate, channel_name, user["uid"], ttl_seconds
        )
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    except ValueError as error:
        if str(error) == "Voice call session not found":
            raise HTTPException(404, str(error)) from error
        if str(error) == "An accepted audio call is required":
            raise HTTPException(409, str(error)) from error
        raise HTTPException(503, "Agora token service is not configured") from error
    except GoogleAPICallError as error:
        raise HTTPException(503, "Voice call service unavailable") from error

    if activated:
        await _notify_voice_call_status(session)

    return {
        "app_id": app_id,
        "channel_name": channel_name,
        "uid": user["uid"],
        "token": rtc_token,
        "expires_at": (
            datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
        ).isoformat(),
    }


@router.get("/config")
def rtc_public_config():
    app_id = os.getenv("AGORA_APP_ID", "").strip()
    if not app_id:
        raise HTTPException(503, "Agora App ID is not configured")
    return {"app_id": app_id}
