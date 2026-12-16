"""Day 3: instant session requests and participant-only reads."""
from datetime import datetime, timezone
import hashlib
import json
import logging
import os
import random
import time
from threading import RLock
from google.api_core.exceptions import Aborted
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, ConfigDict, StrictInt
from firebase_admin import firestore
from firebase import db
from agora_webhook_utils import kick_channel_participants
from routes.auth import current_user, require_roles
from routes.presence import get_presence
from routes.professionals import approved
from sockets.manager import emit_to_user
from google.cloud.firestore_v1.base_query import FieldFilter
from session_lifecycle import expired, matching_reservation, transition_allowed, REQUEST_TTL, ACCEPT_TTL, SIMULATION_TTL, TERMINAL, request_blocked

router = APIRouter(prefix="/sessions", tags=["Service Sessions"])
sessions = db.collection("service_sessions")
users = db.collection("users")
profiles = db.collection("professional_profiles")
logger = logging.getLogger(__name__)

# Bound memory usage and reduce same-worker lock contention. Firestore remains
# the authoritative cross-worker reservation and duplicate-request guard.
_session_locks = tuple(RLock() for _ in range(128))

def professional_lock(pid):
    return _session_locks[hash(pid) % len(_session_locks)]

def run_transaction(operation):
    for attempt in range(3):
        try:
            return operation(db.transaction(max_attempts=3))
        except (Aborted, ValueError) as exc:
            if not isinstance(exc, Aborted) and not isinstance(exc.__cause__, Aborted):
                raise
            if attempt == 2:
                raise HTTPException(503, "Session transaction is busy. Refresh session state and retry.", headers={"Retry-After": "1"}) from exc
            time.sleep(random.uniform(0.05, 0.2) * (attempt + 1))



class SessionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    professional_id: str = Field(min_length=1, max_length=128)
    session_type: Literal["chat", "audio", "video"]
    duration_minutes: StrictInt | None = Field(default=None, ge=1, le=180)


def valid_id(value):
    if not value or value in (".", "..") or "/" in value or len(value) > 128:
        raise HTTPException(400, "Invalid ID")


@router.post("", status_code=201)
async def request_session(body: SessionRequest, request: Request, user=Depends(require_roles("user"))):
    if body.session_type == "chat" and not getattr(request.app.state, "day3_simulation", False):
        raise HTTPException(409, "Chat session testing is available only in development simulation")
    uid, pid = user["uid"], body.professional_id
    valid_id(pid)
    if uid == pid:
        raise HTTPException(400, "Cannot request your own service")
    with professional_lock(pid):
        result = create_request(body, user)
    if body.session_type == "audio":
        requested_at = result.get("requested_at")
        await emit_to_user(
            pid,
            "voice_call_request",
            {
                "session_id": result["service_session_id"],
                "requested_at": requested_at.isoformat()
                if isinstance(requested_at, datetime)
                else requested_at,
            },
        )
    return result


def create_request(body, user):
    uid, pid = user["uid"], body.professional_id
    if get_presence(pid, user=user)["status"] != "online":
        raise HTTPException(409, "Professional is not available")
    ref = sessions.document()
    key = hashlib.sha256(json.dumps([pid, body.session_type], separators=(',', ':')).encode()).hexdigest()
    gate = users.document(uid).collection('session_request_gates').document(key)

    @firestore.transactional
    def create(transaction):
        client = users.document(uid).get(transaction=transaction).to_dict() or {}
        account = users.document(pid).get(transaction=transaction).to_dict() or {}
        profile = profiles.document(pid).get(transaction=transaction).to_dict() or {}
        if client.get("role") != "user" or client.get("account_status") != "active":
            raise HTTPException(403, "Active customer required")
        if account.get("role") != "professional" or account.get("account_status") != "active" or not approved(profile):
            raise HTTPException(404, "Professional not found")
        if profile.get("availability_status") != "available" or profile.get("reservation"):
            raise HTTPException(409, "Professional is not available")
        if body.session_type != "chat" and profile.get(body.session_type + "_call_enabled") is not True:
            raise HTTPException(409, "Requested call type is not enabled")
        if body.session_type != "chat":
            if body.duration_minutes is None:
                raise HTTPException(422, "Session duration is required")
            price_snapshot(profile, body.session_type, body.duration_minutes)
        now = datetime.now(timezone.utc)
        previous = gate.get(transaction=transaction).to_dict() or {}
        if request_blocked(previous.get("retry_at"), now):
            raise HTTPException(409, "A request for this professional and session type was already sent. Wait two minutes before requesting again.")
        # Support requests created before this gate was introduced; only needed on first use.
        if not previous:
            legacy = sessions.where(filter=FieldFilter("client_id", "==", uid))
            for item in legacy.stream(transaction=transaction):
                existing = item.to_dict()
                if existing.get("professional_id") == pid and existing.get("session_type") == body.session_type and existing.get("status") == "requested" and request_blocked(existing.get("request_expires_at"), now):
                    raise HTTPException(409, "A request for this professional and session type is already pending")
        data = {
            "service_session_id": ref.id, "client_id": uid, "professional_id": pid,
            "conversation_id": None, "session_type": body.session_type,
            "duration_minutes": body.duration_minutes,
            "requested_at": firestore.SERVER_TIMESTAMP,
            "request_expires_at": now + REQUEST_TTL,
            "status": "requested", "duration_seconds": 0,
            "client_name_snapshot": client.get("display_name") or "Member",
            "professional_name_snapshot": (
                profile.get("display_name")
                or account.get("display_name")
                or profile.get("title")
                or "Professional"
            ),
            "additional_data": {}, "secured_amount_paise": 0, "charged_amount_paise": 0,
            "updated_at": firestore.SERVER_TIMESTAMP,
        }
        for field in (
            "scheduled_at", "accepted_at", "started_at", "ended_at",
            "meeting_provider", "meeting_ref", "notes", "budget_min", "budget_max",
            "preferred_availability", "self_selected_support_goals", "pricing_snapshot",
            "commission_bps", "commission_amount_paise",
            "professional_earnings_paise", "pause_started_at", "reconnect_deadline_at",
            "last_resumed_at", "end_reason",
        ):
            data[field] = None
        transaction.create(ref, data)
        transaction.set(gate, {"professional_id": pid, "session_type": body.session_type,
                               "service_session_id": ref.id, "retry_at": now + REQUEST_TTL,
                               "updated_at": firestore.SERVER_TIMESTAMP})
    run_transaction(create)
    return projection(ref.get().to_dict() or {})



def projection(data):
    fields = ("service_session_id", "client_id", "professional_id", "session_type",
              "status", "requested_at", "request_expires_at", "accepted_at",
              "started_at", "ended_at", "call_ends_at", "duration_seconds", "end_reason", "pricing_snapshot",
              "client_name_snapshot", "professional_name_snapshot", "duration_minutes",
              "secured_amount_paise")
    result = {key: data.get(key) for key in fields}
    additional = data.get("additional_data") or {}
    result["payment_status"] = additional.get("payment_status")
    result["refund_manual_review"] = additional.get("refund_manual_review") is True
    for key in ("client_name_snapshot", "professional_name_snapshot"):
        if not isinstance(result[key], str):
            result[key] = None
    result["simulated"] = data.get("additional_data", {}).get("day3_simulated") is True
    return result


def actor_for(data, user):
    if data and user["uid"] == data.get("client_id") and user["role"] == "user":
        return "client"
    if data and user["uid"] == data.get("professional_id") and user["role"] == "professional":
        return "professional"
    raise HTTPException(404, "Session not found")


def expire_write(transaction, ref, data, profile_ref, profile):
    paid_call_ended = (
        data["status"] == "active"
        and data.get("meeting_provider") == "agora"
        and type(data.get("duration_minutes")) is int
        and data["duration_minutes"] > 0
    )
    status = ("completed" if paid_call_ended else "failed") if data["status"] == "active" else "expired"
    changes = {"status": status, "ended_at": firestore.SERVER_TIMESTAMP,
               "end_reason": "duration_limit" if paid_call_ended else "development_timeout" if status == "failed" else "timeout",
               "updated_at": firestore.SERVER_TIMESTAMP}
    if paid_call_ended:
        changes["duration_seconds"] = data["duration_minutes"] * 60
    additional = data.get("additional_data") or {}
    payment_id = additional.get("initial_payment_id")
    if status == "expired" and isinstance(payment_id, str):
        payment_ref = db.collection("payments").document(payment_id)
        payment_snapshot = payment_ref.get(transaction=transaction)
        payment = payment_snapshot.to_dict() or {}
        payment_status = payment.get("payment_status")
        if payment_snapshot.exists and payment_status in {"paid", "refund_pending"}:
            changes["additional_data"] = {
                **additional,
                "payment_status": "refund_pending",
                "refund_manual_review": payment.get("refund_manual_review") is True,
            }
            if payment_status == "paid":
                transaction.update(payment_ref, {
                    "payment_status": "refund_pending",
                    "refund_amount_paise": (
                        payment.get("captured_amount_paise") or payment.get("amount")
                    ),
                    "refund_reason": "accepted_session_expired",
                    "refund_next_attempt_at": firestore.SERVER_TIMESTAMP,
                    "refund_manual_review": False,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
        elif payment_snapshot.exists and payment_status == "refunded":
            changes["additional_data"] = {
                **additional,
                "payment_status": "refunded",
                "refund_manual_review": False,
            }
        elif payment_snapshot.exists and additional.get("payment_status") == "paid":
            logger.error(
                "Paid payment could not be queued for refund on session expiry: session_id=%s payment_id=%s payment_status=%s",
                ref.id,
                payment_id,
                payment_status,
            )
    transaction.update(ref, changes)
    if matching_reservation(profile, ref.id):
        transaction.update(profile_ref, {"reservation": None, "updated_at": firestore.SERVER_TIMESTAMP})
    return status


def recover_reservation(pid):
    """Lazy recovery: never release unknown or real active reservations on time alone."""
    profile_ref = profiles.document(pid)
    @firestore.transactional
    def recover(transaction):
        profile = profile_ref.get(transaction=transaction).to_dict() or {}
        sid = (profile.get("reservation") or {}).get("service_session_id")
        if not isinstance(sid, str) or not sid or "/" in sid:
            return
        ref = sessions.document(sid)
        data = ref.get(transaction=transaction).to_dict() or {}
        if data.get("professional_id") != pid:
            return
        if data.get("status") in TERMINAL:
            transaction.update(profile_ref, {"reservation": None, "updated_at": firestore.SERVER_TIMESTAMP})
        elif expired(data, datetime.now(timezone.utc)):
            expire_write(transaction, ref, data, profile_ref, profile)
    with professional_lock(pid):
        run_transaction(recover)


def read_session(session_id, user):
    valid_id(session_id)
    ref = sessions.document(session_id)
    @firestore.transactional
    def read(transaction):
        data = ref.get(transaction=transaction).to_dict()
        actor_for(data, user)
        if expired(data, datetime.now(timezone.utc)):
            p = profiles.document(data["professional_id"])
            profile = p.get(transaction=transaction).to_dict() or {}
            expire_write(transaction, ref, data, p, profile)
            return True
        return False
    expired_session = run_transaction(read)
    data = ref.get().to_dict()
    actor_for(data, user)
    if expired_session:
        logger.info(
            "Session expired during participant read: session_id=%s status=%s end_reason=%s",
            ref.id,
            data.get("status"),
            data.get("end_reason"),
        )
    return projection(data)


@router.get("")
def list_sessions(limit: int = Query(50, ge=1, le=100), cursor: str | None = None,
                  requested_only: bool = False,
                  user=Depends(require_roles("user", "professional"))):
    field = "client_id" if user["role"] == "user" else "professional_id"
    query = sessions.where(filter=FieldFilter(field, "==", user["uid"]))
    if requested_only:
        query = query.where(filter=FieldFilter("status", "==", "requested"))
    query = query.order_by("__name__")
    if cursor:
        valid_id(cursor)
        snap = sessions.document(cursor).get()
        actor_for(snap.to_dict(), user)
        query = query.start_after(snap)
    docs = list(query.limit(limit + 1).stream())
    items = []
    for doc in docs[:limit]:
        data = doc.to_dict()
        if expired(data, datetime.now(timezone.utc)):
            item = read_session(doc.id, user)
        else:
            item = projection(data)
        if not requested_only or item["status"] == "requested":
            items.append(item)
    return {"items": items, "next_cursor": docs[limit-1].id if len(docs) > limit else None}


@router.get("/{session_id}")
def get_session(session_id: str, user=Depends(current_user)):
    return read_session(session_id, user)


def price_snapshot(profile, mode, duration_minutes):
    model = profile.get("pricing_model")
    field = mode + ("_price_per_minute" if model == "per_minute" else "_fixed_price")
    amount = profile.get(field)
    if model not in ("per_minute", "fixed_price") or type(amount) is not int or amount < 0 or profile.get("currency") != "INR":
        raise HTTPException(409, "Configure a valid call price; bidding is not implemented")
    return {
        "model": model,
        "mode": mode,
        "unit_amount_paise": amount,
        "amount_paise": amount * duration_minutes if model == "per_minute" else amount,
        "duration_minutes": duration_minutes,
        "currency": "INR",
    }


def mutate(session_id, action, user, simulate=False):
    valid_id(session_id)
    ref = sessions.document(session_id)
    initial = ref.get().to_dict()
    actor_for(initial, user)
    with professional_lock(initial["professional_id"]):
        return mutate_locked(session_id, action, user, simulate)


def mutate_locked(session_id, action, user, simulate=False):
    ref = sessions.document(session_id)
    # Presence is a best-effort availability signal, not the reservation lock.
    if action == "accept":
        initial = ref.get().to_dict()
        actor = actor_for(initial, user)
        if actor != "professional":
            raise HTTPException(403, "Assigned professional required")
        if initial.get("status") == "requested" and not expired(initial, datetime.now(timezone.utc)):
            if get_presence(user["uid"], user=user)["status"] != "online":
                raise HTTPException(409, "Professional is not available")

    @firestore.transactional
    def change(transaction):
        data = ref.get(transaction=transaction).to_dict()
        actor = actor_for(data, user)
        p = profiles.document(data["professional_id"])
        profile = p.get(transaction=transaction).to_dict() or {}
        client = users.document(data["client_id"]).get(transaction=transaction).to_dict() or {}
        pro = users.document(data["professional_id"]).get(transaction=transaction).to_dict() or {}
        now = datetime.now(timezone.utc)
        if expired(data, now):
            expired_status = expire_write(transaction, ref, data, p, profile)
            if action == "end":
                return expired_status
            return "expired"
        if (
            action == "end"
            and data.get("status") == "accepted"
            and data.get("session_type") in {"audio", "video"}
        ):
            additional = data.get("additional_data") or {}
            payment_status = additional.get("payment_status")
            status = "completed" if payment_status == "paid" else "cancelled"
            changes = {
                "status": status,
                "ended_at": firestore.SERVER_TIMESTAMP,
                "duration_seconds": 0,
                "end_reason": "ended_before_connect",
                "updated_at": firestore.SERVER_TIMESTAMP,
            }
            if payment_status == "paid":
                payment_id = additional.get("initial_payment_id")
                if isinstance(payment_id, str):
                    payment_ref = db.collection("payments").document(payment_id)
                    payment_snapshot = payment_ref.get(transaction=transaction)
                    payment = payment_snapshot.to_dict() or {}
                    if not payment_snapshot.exists:
                        raise HTTPException(
                            503,
                            "Paid session refund record is unavailable",
                        )
                    if payment.get("payment_status") == "paid":
                        changes["additional_data"] = {
                            **additional,
                            "payment_status": "refund_pending",
                            "refund_manual_review": payment.get("refund_manual_review") is True,
                        }
                        transaction.update(payment_ref, {
                            "payment_status": "refund_pending",
                            "refund_amount_paise": (
                                payment.get("captured_amount_paise")
                                or payment.get("amount")
                            ),
                            "refund_reason": "call_ended_before_connect",
                            "refund_next_attempt_at": firestore.SERVER_TIMESTAMP,
                            "refund_manual_review": False,
                            "updated_at": firestore.SERVER_TIMESTAMP,
                        })
                    elif payment.get("payment_status") in {"refund_pending", "refunded"}:
                        changes["additional_data"] = {
                            **additional,
                            "payment_status": payment["payment_status"],
                            "refund_manual_review": payment.get("refund_manual_review") is True,
                        }
                    else:
                        raise HTTPException(
                            503,
                            "Paid session refund could not be queued",
                        )
            transaction.update(ref, changes)
            if matching_reservation(profile, session_id):
                transaction.update(p, {
                    "reservation": None,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
            return status
        # A paid Agora call can be completed by the leave webhook or the
        # expiry worker while an end request is in flight; ending an
        # already completed call is a no-op success, not a conflict.
        if action == "end" and data.get("status") == "completed":
            return "completed"
        if not transition_allowed(data["status"], action, actor):
            raise HTTPException(409, "Invalid session state or action")
        if action == "cancel" and (data.get("additional_data") or {}).get("payment_status") == "paid":
            raise HTTPException(409, "A paid session cannot be cancelled; contact support")
        changes = {"updated_at": firestore.SERVER_TIMESTAMP}
        if action in ("accept", "start"):
            if client.get("role") != "user" or client.get("account_status") != "active" or pro.get("role") != "professional" or pro.get("account_status") != "active" or not approved(profile):
                raise HTTPException(403, "Both participants must be eligible")
        if action == "accept":
            if profile.get("reservation") or profile.get("availability_status") != "available":
                raise HTTPException(409, "Professional already reserved or unavailable")
            mode = data["session_type"]
            if mode == "chat" and not simulate:
                raise HTTPException(409, "Chat session testing is available only in development simulation")
            if mode != "chat" and profile.get(mode + "_call_enabled") is not True:
                raise HTTPException(409, "Call type disabled")
            deadline = now + ACCEPT_TTL
            changes.update(status="accepted", accepted_at=firestore.SERVER_TIMESTAMP,
                           pricing_snapshot=None if mode == "chat" else price_snapshot(profile, mode, data["duration_minutes"]),
                           additional_data={**data.get("additional_data", {}), "day3_deadline": deadline})
            transaction.update(p, {"reservation": {"service_session_id": session_id, "expires_at": deadline},
                                   "updated_at": firestore.SERVER_TIMESTAMP})
        elif action == "start":
            if not simulate:
                raise HTTPException(409, "Verified funding and provider connection are required")
            if not matching_reservation(profile, session_id):
                raise HTTPException(409, "Reservation missing")
            deadline = now + SIMULATION_TTL
            changes.update(status="active", started_at=firestore.SERVER_TIMESTAMP,
                           additional_data={**data.get("additional_data", {}), "day3_simulated": True, "day3_deadline": deadline})
            transaction.update(p, {"reservation": {"service_session_id": session_id, "expires_at": deadline},
                                   "updated_at": firestore.SERVER_TIMESTAMP})
        else:
            is_agora_call = (
                action == "end"
                and data.get("session_type") in {"audio", "video"}
                and data.get("status") == "active"
                and data.get("meeting_provider") == "agora"
            )
            if action == "end" and data.get("additional_data", {}).get("day3_simulated") is not True and not is_agora_call:
                raise HTTPException(409, "Provider-confirmed termination is not implemented")
            if is_agora_call and isinstance(data.get("started_at"), datetime):
                changes["duration_seconds"] = max(
                    0, int((now - data["started_at"]).total_seconds())
                )
                if type(data.get("duration_minutes")) is int:
                    changes["duration_seconds"] = min(
                        changes["duration_seconds"], data["duration_minutes"] * 60
                    )
            changes.update(status={"reject": "rejected", "cancel": "cancelled", "end": "completed"}[action],
                           ended_at=firestore.SERVER_TIMESTAMP, end_reason=action + "_by_" + actor)
            # No provider connection occurred in the simulator; connected seconds and charges remain zero.
            if matching_reservation(profile, session_id):
                transaction.update(p, {"reservation": None, "updated_at": firestore.SERVER_TIMESTAMP})
        transaction.update(ref, changes)
        return changes["status"]
    status = run_transaction(change)
    if status == "expired" and action != "end":
        raise HTTPException(409, "Session expired")
    return {"service_session_id": session_id, "status": status}


async def notify_session_participants(session_id: str, status: str):
    data = sessions.document(session_id).get().to_dict() or {}
    payload = {"session_id": session_id, "status": status}
    for participant in (data.get("client_id"), data.get("professional_id")):
        if isinstance(participant, str):
            await emit_to_user(participant, "voice_call_status", payload)

@router.post("/{session_id}/accept")
async def accept_session(session_id: str, request: Request, user=Depends(require_roles("professional"))):
    result = mutate(session_id, "accept", user, simulate=getattr(request.app.state, "day3_simulation", False) is True)
    await notify_session_participants(session_id, result["status"])
    return result

@router.post("/{session_id}/reject")
async def reject_session(session_id: str, user=Depends(require_roles("professional"))):
    result = mutate(session_id, "reject", user)
    await notify_session_participants(session_id, result["status"])
    return result


@router.post("/{session_id}/cancel")
async def cancel_session(session_id: str, user=Depends(current_user)):
    result = mutate(session_id, "cancel", user)
    await notify_session_participants(session_id, result["status"])
    return result


@router.post("/{session_id}/start")
def start_session(session_id: str, request: Request, user=Depends(require_roles("user"))):
    return mutate(session_id, "start", user, simulate=getattr(request.app.state, "day3_simulation", False) is True)


@router.post("/{session_id}/end")
async def end_session(session_id: str, user=Depends(current_user)):
    result = mutate(session_id, "end", user)
    await notify_session_participants(session_id, result["status"])
    session = sessions.document(session_id).get().to_dict() or {}
    logger.info(
        "Call ended by participant: session_id=%s status=%s reason=%s duration_seconds=%s",
        session_id,
        result["status"],
        session.get("end_reason"),
        session.get("duration_seconds"),
    )
    if result["status"] in {"completed", "cancelled"}:
        meeting_ref = session.get("meeting_ref")
        app_id = os.getenv("AGORA_APP_ID", "").strip()
        customer_id = os.getenv("AGORA_CUSTOMER_ID", "").strip()
        customer_secret = os.getenv("AGORA_CUSTOMER_SECRET", "").strip()
        if session.get("meeting_provider") == "agora" and meeting_ref:
            if app_id and customer_id and customer_secret:
                if not await kick_channel_participants(
                    app_id, customer_id, customer_secret, meeting_ref
                ):
                    logger.warning(
                        "Could not kick Agora channel after session ended: session_id=%s",
                        session_id,
                    )
            else:
                logger.error(
                    "Agora credentials are missing; ended call could not be disconnected: session_id=%s",
                    session_id,
                )
    return result
