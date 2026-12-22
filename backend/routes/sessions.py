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
from firestore_reads import read_document, read_stream, transactional
from agora_webhook_utils import kick_channel_participants
from routes.auth import current_user, require_roles
from routes.presence import get_presence
from routes.professionals import approved
from google.cloud.firestore_v1.base_query import FieldFilter
from scheduled_store import active_lock, finish_service, reconcile_service, set_call_lock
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

def run_transaction(operation, *, include_commit_time=False):
    for attempt in range(3):
        try:
            transaction = db.transaction(max_attempts=3)
            result = operation(transaction)
            return (result, transaction.commit_time) if include_commit_time else result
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
def request_session(body: SessionRequest, request: Request, user=Depends(require_roles("user"))):
    if body.session_type == "chat" and not getattr(request.app.state, "day3_simulation", False):
        raise HTTPException(409, "Chat session testing is available only in development simulation")
    uid, pid = user["uid"], body.professional_id
    valid_id(pid)
    if uid == pid:
        raise HTTPException(400, "Cannot request your own service")
    with professional_lock(pid):
        return create_request(body, user)


def create_request(body, user):
    uid, pid = user["uid"], body.professional_id
    if get_presence(pid, user=user)["status"] != "online":
        raise HTTPException(409, "Professional is not available")
    ref = sessions.document()
    key = hashlib.sha256(json.dumps([pid, body.session_type], separators=(',', ':')).encode()).hexdigest()
    gate = users.document(uid).collection('session_request_gates').document(key)

    @transactional
    def create(transaction):
        client = read_document(users.document(uid), transaction=transaction).to_dict() or {}
        account = read_document(users.document(pid), transaction=transaction).to_dict() or {}
        profile = read_document(profiles.document(pid), transaction=transaction).to_dict() or {}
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
        previous = read_document(gate, transaction=transaction).to_dict() or {}
        if request_blocked(previous.get("retry_at"), now):
            raise HTTPException(409, "A request for this professional and session type was already sent. Wait two minutes before requesting again.")
        # Support requests created before this gate was introduced; only needed on first use.
        if not previous:
            legacy = (
                sessions.where(filter=FieldFilter("client_id", "==", uid))
                .where(filter=FieldFilter("professional_id", "==", pid))
                .where(filter=FieldFilter("session_type", "==", body.session_type))
                .where(filter=FieldFilter("status", "==", "requested"))
            )
            for item in read_stream(legacy, transaction=transaction):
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
        return data
    data, committed_at = run_transaction(create, include_commit_time=True)
    return projection({**data, "requested_at": committed_at})



def projection(data):
    fields = ("service_session_id", "client_id", "professional_id", "session_type",
              "status", "requested_at", "request_expires_at", "accepted_at",
              "started_at", "ended_at", "call_ends_at", "duration_seconds", "end_reason", "pricing_snapshot",
              "client_name_snapshot", "professional_name_snapshot", "duration_minutes",
              "secured_amount_paise")
    result = {key: data.get(key) for key in fields}
    additional = data.get("additional_data") or {}
    if data.get("scheduled_booking_id"):
        result["scheduled_booking_id"] = data["scheduled_booking_id"]
        result["call_ends_at"] = data.get("scheduled_call_ends_at")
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


def expire_write(transaction, ref, data, profile_ref, profile, *, return_changes=False):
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
        payment_snapshot = read_document(payment_ref, transaction=transaction)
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
    return changes if return_changes else status


def recover_reservation(pid):
    """Return the committed profile after any safe lazy reservation cleanup."""
    profile_ref = profiles.document(pid)

    @transactional
    def recover(transaction):
        profile = read_document(profile_ref, transaction=transaction).to_dict()
        if not profile:
            return profile
        sid = (profile.get("reservation") or {}).get("service_session_id")
        if not isinstance(sid, str) or not sid or "/" in sid:
            return profile
        ref = sessions.document(sid)
        data = read_document(ref, transaction=transaction).to_dict() or {}
        if data.get("professional_id") != pid:
            return profile
        if data.get("status") in TERMINAL:
            transaction.update(profile_ref, {"reservation": None, "updated_at": firestore.SERVER_TIMESTAMP})
        elif data.get("scheduled_booking_id"):
            current = reconcile_service(transaction, ref, data, profile_ref, profile, datetime.now(timezone.utc))
            if current["status"] not in TERMINAL:
                return profile
        elif expired(data, datetime.now(timezone.utc)):
            expire_write(transaction, ref, data, profile_ref, profile)
        else:
            return profile
        return {**profile, "reservation": None}

    with professional_lock(pid):
        return run_transaction(recover)


def read_session(session_id, user):
    valid_id(session_id)
    ref = sessions.document(session_id)
    @transactional
    def read(transaction):
        data = read_document(ref, transaction=transaction).to_dict()
        actor_for(data, user)
        if data.get("scheduled_booking_id"):
            p = profiles.document(data["professional_id"])
            profile = read_document(p, transaction=transaction).to_dict() or {}
            return reconcile_service(transaction, ref, data, p, profile, datetime.now(timezone.utc)), False
        if expired(data, datetime.now(timezone.utc)):
            p = profiles.document(data["professional_id"])
            profile = read_document(p, transaction=transaction).to_dict() or {}
            changes = expire_write(transaction, ref, data, p, profile, return_changes=True)
            return {**data, **changes}, True
        return data, False
    (data, expired_session), committed_at = run_transaction(read, include_commit_time=True)
    if expired_session:
        data["ended_at"] = committed_at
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
        snap = read_document(sessions.document(cursor))
        actor_for(snap.to_dict(), user)
        query = query.start_after(snap)
    docs = list(read_stream(query.limit(limit + 1)))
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


def mutate(session_id, action, user, simulate=False, *, include_session=False):
    valid_id(session_id)
    ref = sessions.document(session_id)
    initial = read_document(ref).to_dict()
    actor_for(initial, user)
    with professional_lock(initial["professional_id"]):
        session = mutate_locked(ref, initial, action, user, simulate)
    result = {"service_session_id": session_id, "status": session["status"]}
    return (result, session) if include_session else result


def mutate_locked(ref, initial, action, user, simulate=False):
    session_id = ref.id
    # Presence is a best-effort availability signal, not the reservation lock.
    if action == "accept":
        actor = actor_for(initial, user)
        if actor != "professional":
            raise HTTPException(403, "Assigned professional required")
        if initial.get("status") == "requested" and not expired(initial, datetime.now(timezone.utc)):
            if get_presence(user["uid"], user=user)["status"] != "online":
                raise HTTPException(409, "Professional is not available")

    @transactional
    def change(transaction):
        data = read_document(ref, transaction=transaction).to_dict()
        actor = actor_for(data, user)
        p = profiles.document(data["professional_id"])
        profile = read_document(p, transaction=transaction).to_dict() or {}
        now = datetime.now(timezone.utc)
        if data.get("scheduled_booking_id"):
            if action != "end":
                raise HTTPException(409, "Manage this call through its scheduled booking")
            current = reconcile_service(transaction, ref, data, p, profile, now)
            if current["status"] in TERMINAL:
                return current
            return finish_service(transaction, ref, data, p, profile, now,
                                  reason="end_by_" + ("user" if actor == "client" else actor))
        if expired(data, now):
            changes = expire_write(transaction, ref, data, p, profile, return_changes=True)
            return {**data, **changes, "status": changes["status"] if action == "end" else "expired"}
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
                    payment_snapshot = read_document(payment_ref, transaction=transaction)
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
            return {**data, **changes}
        # A paid Agora call can be completed by the leave webhook or the
        # expiry worker while an end request is in flight; ending an
        # already completed call is a no-op success, not a conflict.
        if action == "end" and data.get("status") == "completed":
            return data
        if not transition_allowed(data["status"], action, actor):
            raise HTTPException(409, "Invalid session state or action")
        if action == "cancel" and (data.get("additional_data") or {}).get("payment_status") == "paid":
            raise HTTPException(409, "A paid session cannot be cancelled; contact support")
        changes = {"updated_at": firestore.SERVER_TIMESTAMP}
        if action in ("accept", "start"):
            client = read_document(users.document(data["client_id"]), transaction=transaction).to_dict() or {}
            pro = read_document(users.document(data["professional_id"]), transaction=transaction).to_dict() or {}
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
            if mode in {"audio", "video"}:
                if (active_lock(data["client_id"], transaction, now, legacy_client=True)
                        or active_lock(data["professional_id"], transaction, now)):
                    raise HTTPException(409, "The customer already has an active call")
                set_call_lock(transaction, data["client_id"], session_id, deadline)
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
        return {**data, **changes}
    committed = run_transaction(change)
    if committed["status"] == "expired" and action != "end":
        raise HTTPException(409, "Session expired")
    return committed


@router.post("/{session_id}/accept")
def accept_session(session_id: str, request: Request, user=Depends(require_roles("professional"))):
    result = mutate(session_id, "accept", user, simulate=getattr(request.app.state, "day3_simulation", False) is True)
    return result

@router.post("/{session_id}/reject")
def reject_session(session_id: str, user=Depends(require_roles("professional"))):
    result = mutate(session_id, "reject", user)
    return result


@router.post("/{session_id}/cancel")
def cancel_session(session_id: str, user=Depends(current_user)):
    result = mutate(session_id, "cancel", user)
    return result


@router.post("/{session_id}/start")
def start_session(session_id: str, request: Request, user=Depends(require_roles("user"))):
    return mutate(session_id, "start", user, simulate=getattr(request.app.state, "day3_simulation", False) is True)


@router.post("/{session_id}/end")
async def end_session(session_id: str, user=Depends(current_user)):
    result, session = mutate(session_id, "end", user, include_session=True)
    logger.info(
        "Call ended by participant: session_id=%s status=%s reason=%s duration_seconds=%s",
        session_id,
        result["status"],
        session.get("end_reason"),
        session.get("duration_seconds"),
    )
    if result["status"] in {"completed", "cancelled"} or (
        result["status"] == "expired" and session.get("scheduled_booking_id")
    ):
        await disconnect_session(session)
    if session.get("scheduled_booking_id"):
        from sockets.manager import emit_to_user
        for uid in (session["client_id"], session["professional_id"]):
            await emit_to_user(uid, "scheduled_booking_changed", {"id": session["scheduled_booking_id"]})
    return result


async def disconnect_session(session):
    session_id = session["service_session_id"]
    if session.get("meeting_provider") == "agora":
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
