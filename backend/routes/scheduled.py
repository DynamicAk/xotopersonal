"""Participant booking API. Reservations and limits are enforced in Firestore."""
import asyncio
import hashlib
import os
from datetime import date, datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator
from starlette.concurrency import run_in_threadpool

from agora_webhook_utils import channel_name_for
from firestore_cursor import firestore_timestamp, parse_firestore_timestamp
from firestore_reads import read_batch, read_stream, transactional
from firebase import db
from routes.auth import require_roles
from routes.presence import get_presence
from routes.professionals import approved
from routes.sessions import run_transaction, valid_id
from scheduled_store import (
    active_lock, availability, bookings, calendar, calendars, conflict, ensure_free,
    finish_service, load, profiles, reconcile_service, save_attempt, save_reservation, sessions, set_call_lock,
    superseded, transition, users,
)
from scheduling_rules import ACTIVE, BUFFER, DURATIONS, IST, approval_deadline, available, expiry, now_utc, overlaps, window
from sockets.manager import emit_to_user, user_connected

router = APIRouter(prefix="/scheduled", tags=["Scheduled Sessions"])
participant = require_roles("user", "professional")
Mode = Literal["audio", "video"]


class Slot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start_at: AwareDatetime
    duration_minutes: StrictInt

    @field_validator("duration_minutes")
    @classmethod
    def allowed_duration(cls, value):
        if value not in DURATIONS:
            raise ValueError("Choose a supported duration")
        return value


class CreateBooking(Slot):
    professional_id: str = Field(min_length=1, max_length=128)
    method: Literal["slot", "custom"]
    session_type: Mode
    request_id: UUID


class BookingAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["approve", "reject", "cancel", "propose", "accept_change",
                    "reject_change", "invite", "accept_call", "decline_call"]
    slot: Slot | None = None
    reason: str | None = Field(default=None, max_length=250)
    expected_at: AwareDatetime | None = None


class Availability(BaseModel):
    model_config = ConfigDict(extra="forbid")
    weekly: dict[str, list[tuple[StrictInt, StrictInt]]] = Field(default_factory=dict, max_length=7)
    additional: dict[str, list[tuple[StrictInt, StrictInt]]] = Field(default_factory=dict, max_length=60)
    blocked: dict[str, list[tuple[StrictInt, StrictInt]]] = Field(default_factory=dict, max_length=60)

    @model_validator(mode="after")
    def valid_intervals(self):
        for group, days in self:
            for key, spans in days.items():
                if group == "weekly":
                    if key not in tuple(map(str, range(7))):
                        raise ValueError("Weekly keys must be 0 (Monday) through 6 (Sunday)")
                elif date.fromisoformat(key).isoformat() != key:
                    raise ValueError("Use ISO calendar dates")
                if len(spans) > 24 or any(not 0 <= start < end <= 1440 for start, end in spans):
                    raise ValueError("Use up to 24 intervals per day with minutes from 0 to 1440")
        return self


def role_of(data, user):
    role = user["role"]
    key = "client_id" if role == "user" else "professional_id"
    if role not in {"user", "professional"} or data.get(key) != user["uid"]:
        raise HTTPException(404, "Booking not found")
    return role


def eligible(uid, pid, mode, tx=None):
    professional = load(users.document(pid), tx)
    profile = load(profiles.document(pid), tx)
    if professional.get("role") != "professional" or professional.get("account_status") != "active" or not approved(profile):
        raise HTTPException(404, "Professional not found")
    if mode and profile.get(mode + "_call_enabled") is not True:
        conflict("This professional does not offer that call type")
    client = load(users.document(uid), tx) if uid else {}
    if uid and (client.get("role") != "user" or client.get("account_status") != "active"):
        raise HTTPException(403, "Active customer required")
    return profile, client, professional


def booking_window(slot, now, custom=False):
    start = slot.start_at.astimezone(timezone.utc)
    if not now + BUFFER <= start <= now + timedelta(days=7):
        conflict("Choose a time from five minutes to seven days from now")
    if custom and approval_deadline(start, now) <= now:
        conflict("The approval deadline has passed")
    return window(start, slot.duration_minutes)


def gate_ref(uid):
    return users.document(uid).collection("booking_limits").document("schedule")


def within_cooldown(gate, pid, now):
    if gate.get("cooldown", {}).get(pid, now) > now:
        raise HTTPException(429, "Wait five minutes before requesting this professional again")


def cooldown(tx, uid, pid, gate, now):
    recent = {key: value for key, value in gate.get("cooldown", {}).items() if value > now}
    tx.set(gate_ref(uid), {**gate, "cooldown": {**recent, pid: now + BUFFER}})


def reserve(tx, data, cals, now, span, *, confirmation):
    for uid, cal in zip((data["client_id"], data["professional_id"]), cals):
        save_reservation(tx, uid, cal, data["id"], now, span, confirmed=confirmation)


def read_calendars(data, tx):
    return tuple(calendar(data[key], tx) for key in ("client_id", "professional_id"))


def pending_conflict(data, cals):
    return data["status"] == "pending" and any(superseded(data, cal) for cal in cals)


def persist_expiry(tx, ref, data, now, cals=None):
    state = expiry(data, now)
    if data["status"] == "pending" and not state:
        cals = cals or read_calendars(data, tx)
        if pending_conflict(data, cals):
            gate = load(gate_ref(data["client_id"]), tx)
            cooldown(tx, data["client_id"], data["professional_id"], gate, now)
            state = "rejected"
    session_id = data.get("service_session_id")
    if not state and (not session_id or data["status"] not in ACTIVE):
        return data
    if not state:
        session_ref = sessions.document(session_id)
        session = load(session_ref, tx)
        deadline = session.get("scheduled_join_deadline") if session.get("status") == "accepted" else session.get("reconnect_deadline_at")
        if deadline and deadline <= now:
            profile_ref = profiles.document(data["professional_id"])
            profile = load(profile_ref, tx)
            result = reconcile_service(tx, session_ref, session, profile_ref, profile, now)
            if result["status"] == "expired":
                return {**data, "service_session_id": None}
            if result["status"] == "completed":
                return {**data, "status": "completed", "terminal_at": now}
        return data
    if session_id and state in {"missed", "completed"}:
        session_ref = sessions.document(session_id)
        session = load(session_ref, tx)
        profile_ref = profiles.document(data["professional_id"])
        profile = load(profile_ref, tx)
        reconcile_service(tx, session_ref, session, profile_ref, profile, now)
        return {**data, "status": state, "terminal_at": now}
    return transition(tx, ref, data, {"status": state}, now)


def confirmation(data, slot, now):
    start, end = window(slot.start_at.astimezone(timezone.utc), slot.duration_minutes)
    return {
        **data, "status": "confirmed", "start_at": start, "reserved_until": end,
        "duration_minutes": slot.duration_minutes, "join_deadline": start + BUFFER,
        "confirmed_at": now, "invitation": None, "proposal": None,
    }


async def publish(data):
    await asyncio.gather(*(emit_to_user(data[key], "scheduled_booking_changed", {"id": data["id"]})
                           for key in ("client_id", "professional_id")), return_exceptions=True)


@router.get("/availability")
def own_availability(user=Depends(require_roles("professional"))):
    rules = load(availability.document(user["uid"]))
    return {group: {day: [[span["start"], span["end"]] for span in spans]
                    for day, spans in days.items()} for group, days in rules.items()}


@router.put("/availability")
def update_availability(body: Availability, user=Depends(require_roles("professional", fresh=True))):
    pid = user["uid"]
    @transactional
    def update(tx):
        eligible(None, pid, None, tx)
        now = now_utc()
        cal = calendar(pid, tx)
        rules = {group: {day: [{"start": start, "end": end} for start, end in spans]
                         for day, spans in days.items()} for group, days in body}
        ref = availability.document(pid)
        previous = load(ref, tx)
        commitments = [
            key for key, entry in cal.get("reservations", {}).items()
            if entry["start"] >= now
            and not available(rules, entry["start"], entry["end"])
        ]
        if previous != rules:
            tx.set(ref, rules)
        return {"commitments": commitments}
    return run_transaction(update)


@router.get("/slots/{professional_id}")
def slots(professional_id: str, day: date, session_type: Mode, duration_minutes: int,
          user=Depends(require_roles("user"))):
    valid_id(professional_id)
    if duration_minutes not in DURATIONS:
        raise HTTPException(422, "Choose a supported duration")
    eligible(user["uid"], professional_id, session_type)
    now = now_utc()
    if day < now.astimezone(IST).date() or day > (now + timedelta(days=7)).astimezone(IST).date():
        conflict("Choose a date within the next seven days")
    rules = load(availability.document(professional_id))
    reservations = [entry for uid in (professional_id, user["uid"])
                    for entry in calendar(uid).get("reservations", {}).values()]
    midnight = datetime.combine(day, datetime.min.time(), IST).astimezone(timezone.utc)
    result = []
    for minutes in range(0, 1440, 5):
        start = midnight + timedelta(minutes=minutes)
        end = start + timedelta(minutes=duration_minutes)
        if (now + BUFFER <= start <= now + timedelta(days=7)
                and available(rules, start, end + BUFFER)
                and not any(overlaps(start, end + BUFFER, item["start"], item["end"])
                            for item in reservations)):
            result.append(start)
    return {"slots": result, "server_now": now}


def create_booking(body, user):
    uid, pid = user["uid"], body.professional_id
    valid_id(pid)
    if uid == pid:
        conflict("Choose another professional")
    request_hash = hashlib.sha256(f"{uid}:{body.request_id}".encode()).hexdigest()
    ref = bookings.document(request_hash)
    payload = body.model_dump(mode="json", exclude={"request_id"})
    payload["start_at"] = body.start_at.astimezone(timezone.utc).isoformat()
    @transactional
    def create(tx):
        previous = load(ref, tx)
        if previous:
            if previous["request_payload"] != payload:
                conflict("This request ID was already used for another booking")
            return persist_expiry(tx, ref, previous, now_utc()), False
        profile, client, professional = eligible(uid, pid, body.session_type, tx)
        now = now_utc()
        start, end = booking_window(body, now, body.method == "custom")
        gate = load(gate_ref(uid), tx)
        within_cooldown(gate, pid, now)
        day = now.astimezone(IST).date().isoformat()
        count = gate.get("count", 0) if gate.get("day") == day else 0
        if count >= 10:
            raise HTTPException(429, "You have reached today's booking limit")
        cals = calendar(uid, tx), calendar(pid, tx)
        active = []
        for booking_id in gate.get("active", []):
            item = load(bookings.document(booking_id), tx)
            if not item or item["status"] not in ACTIVE or expiry(item, now):
                continue
            if item["status"] == "pending":
                pro_cal = cals[1] if item["professional_id"] == pid else calendar(item["professional_id"], tx)
                if pending_conflict(item, (cals[0], pro_cal)):
                    continue
                if item.get("request_payload") == payload:
                    conflict("An identical request is already pending")
            active.append(booking_id)
        if len(active) >= 3:
            raise HTTPException(429, "You already have three active scheduled bookings")
        rules = load(availability.document(pid), tx)
        if not available(rules, start, end, custom=body.method == "custom"):
            conflict("The requested time is unavailable")
        for cal in cals:
            ensure_free(cal, now, start, end)
        # Pending requests also update the pro's calendar version. Confirmation
        # and queue priority checks therefore serialize with concurrent creates.
        priority = max(now, cals[1].get("last_request_at", now) + timedelta(microseconds=1))
        data = {
            "id": ref.id, "client_id": uid, "professional_id": pid,
            "start_at": start, "reserved_until": end, "duration_minutes": body.duration_minutes,
            "method": body.method, "session_type": body.session_type, "created_at": now,
            "client_name": client.get("display_name") or "Member",
            "professional_name": profile.get("display_name") or professional.get("display_name") or "Professional",
            "priority_at": priority, "request_payload": payload,
            "request_expires_at": approval_deadline(start, now) if body.method == "custom" else None,
            "join_deadline": start + BUFFER, "status": "pending",
        }
        if body.method == "slot":
            data = confirmation(data, body, now)
            reserve(tx, data, cals, now, (start, end), confirmation=True)
        else:
            tx.set(calendars.document(pid), {**cals[1], "last_request_at": priority})
        tx.set(gate_ref(uid), {**gate, "day": day, "count": count + 1, "active": [*active, ref.id]})
        return transition(tx, ref, {}, data, now), True
    return run_transaction(create)


def public(data):
    return {key: value for key, value in data.items() if key not in {"request_payload", "priority_at"}}


@router.post("", status_code=201)
async def create(body: CreateBooking, user=Depends(require_roles("user", fresh=True))):
    data, changed = await run_in_threadpool(create_booking, body, user)
    if changed:
        await publish(data)
    return public(data)


def query_pending(data, now):
    return (bookings.where(filter=FieldFilter("professional_id", "==", data["professional_id"]))
            .where(filter=FieldFilter("status", "==", "pending"))
            .where(filter=FieldFilter("request_expires_at", ">", now))
            .where(filter=FieldFilter("priority_at", "<", data["priority_at"]))
            .where(filter=FieldFilter("start_at", "<", data["reserved_until"]))
            .where(filter=FieldFilter("reserved_until", ">", data["start_at"]))
            .order_by("priority_at").order_by("request_expires_at")
            .order_by("start_at").order_by("reserved_until"))


def require_priority(data, cals, tx, now):
    candidates = list(read_stream(query_pending(data, now).limit(21), transaction=tx))
    for snap in candidates[:20]:
        earlier = snap.to_dict()
        if not superseded(earlier, cals[1]):
            other = cals[0] if earlier["client_id"] == data["client_id"] else calendar(earlier["client_id"], tx)
            if not superseded(earlier, other):
                conflict("Resolve the earlier overlapping custom request first")
    if len(candidates) > 20:
        conflict("Refresh the pending queue to reconcile older requests before responding")


def prepare_confirmation(data, slot, tx, now, cals, custom):
    start, end = booking_window(slot, now, custom=False)
    eligible(data["client_id"], data["professional_id"], data["session_type"], tx)
    rules = load(availability.document(data["professional_id"]), tx)
    if not available(rules, start, end, custom=custom):
        conflict("The requested time is unavailable")
    for cal in cals:
        ensure_free(cal, now, start, end, data["id"])
    return start, end


def accept_call(tx, ref, data, cals, now, session_ref):
    pid, uid = data["professional_id"], data["client_id"]
    profile, client, professional = eligible(uid, pid, data["session_type"], tx)
    if profile.get("reservation") or profile.get("availability_status") != "available" or active_lock(uid, tx, now, legacy_client=True) or active_lock(pid, tx, now):
        conflict("Both participants must be available")
    proposed_start = min(now, data["start_at"])
    join_deadline = min(now + BUFFER, data["join_deadline"])
    end = join_deadline + timedelta(minutes=data["duration_minutes"])
    if now < data["start_at"]:
        end = now + BUFFER + timedelta(minutes=data["duration_minutes"])
    for cal in cals:
        ensure_free(cal, now, proposed_start, end, data["id"])
    from routes.session_rtc import _token_settings
    try:
        _token_settings()
        if not os.getenv("AGORA_WEBHOOK_SECRET", "").strip():
            raise HTTPException(503, "Agora connection events are unavailable")
    except HTTPException:
        reserve(tx, data, cals, now, None, confirmation=False)
        return transition(tx, ref, data, {
            "status": "technical_failure", "invitation": None,
            "technical_failure_reason": "rtc_configuration_unavailable",
        }, now)
    if now < data["start_at"]:
        for party, cal in zip((uid, pid), cals):
            save_attempt(tx, party, cal, ref.id, now, (proposed_start, end))
    tx.create(session_ref, {
        "service_session_id": session_ref.id, "scheduled_booking_id": ref.id,
        "client_id": uid, "professional_id": pid,
        "client_name_snapshot": client.get("display_name") or "Member",
        "professional_name_snapshot": profile.get("display_name") or professional.get("display_name") or "Professional",
        "session_type": data["session_type"], "duration_minutes": data["duration_minutes"],
        "status": "accepted", "requested_at": now, "accepted_at": now, "updated_at": now,
        "scheduled_at": data["start_at"], "secured_amount_paise": 0, "charged_amount_paise": 0,
        "duration_seconds": 0, "meeting_provider": "agora",
        "meeting_ref": channel_name_for(session_ref.id, data["session_type"]),
        "scheduled_join_deadline": join_deadline, "additional_data": {},
    })
    set_call_lock(tx, uid, session_ref.id, join_deadline)
    tx.update(profiles.document(pid), {"reservation": {"service_session_id": session_ref.id,
                                                         "expires_at": join_deadline}, "updated_at": now})
    return transition(tx, ref, data, {
        "service_session_id": session_ref.id, "invitation": None, "attempt_join_deadline": join_deadline,
    }, now)


def mutate_booking(id, body, user, present):
    valid_id(id)
    ref, candidate_session = bookings.document(id), sessions.document()
    @transactional
    def mutate(tx):
        data = load(ref, tx)
        role = role_of(data, user)
        now = now_utc()
        state, action = data["status"], body.action
        uid, pid = data["client_id"], data["professional_id"]
        cals = read_calendars(data, tx)
        current = persist_expiry(tx, ref, data, now, cals)
        if current != data:
            return current, True, True
        changes = {}
        if action in {"approve", "reject"} and role == "professional" and state == "pending":
            require_priority(data, cals, tx, now)
            if action == "approve":
                slot = Slot(start_at=data["start_at"], duration_minutes=data["duration_minutes"])
                span = prepare_confirmation(data, slot, tx, now, cals, custom=True)
                changes = confirmation({}, slot, now)
                reserve(tx, data, cals, now, span, confirmation=True)
            else:
                gate = load(gate_ref(uid), tx)
                cooldown(tx, uid, pid, gate, now)
                changes = {"status": "rejected"}
        elif action == "cancel" and state in {"pending", "confirmed"}:
            gate = load(gate_ref(uid), tx)
            if data.get("service_session_id"):
                session_ref = sessions.document(data["service_session_id"])
                session = load(session_ref, tx)
                if session.get("status") != "accepted":
                    conflict("End the call from the call screen")
                profile_ref = profiles.document(pid)
                profile = load(profile_ref, tx)
                finish_service(tx, session_ref, session, profile_ref, profile, now,
                               reason="end_by_" + role, cancellation_reason=body.reason)
                cooldown(tx, uid, pid, gate, now)
                return {**data, "status": "cancelled", "terminal_at": now}, True, False
            cooldown(tx, uid, pid, gate, now)
            if state == "confirmed":
                reserve(tx, data, cals, now, None, confirmation=False)
            changes = {"status": "cancelled", "cancelled_at": now, "cancelled_by": role,
                       "cancellation_reason": body.reason, "late_cancellation": now >= data["start_at"] - BUFFER,
                       "invitation": None, "proposal": None}
        elif action == "propose" and not data.get("replacement_booking_id") and state in {"confirmed", "technical_failure"} and (
            state == "technical_failure" or not data.get("service_session_id")
        ) and body.slot:
            start, _ = booking_window(body.slot, now, custom=True)
            if start == data["start_at"] and body.slot.duration_minutes == data["duration_minutes"]:
                conflict("Choose a different time or duration")
            changes = {"proposal": {"start_at": start, "duration_minutes": body.slot.duration_minutes,
                                    "by": role, "expires_at": approval_deadline(start, now)}}
        elif action in {"accept_change", "reject_change"} and state in {"confirmed", "technical_failure"} and (
            state == "technical_failure" or not data.get("service_session_id")
        ):
            proposal = data.get("proposal")
            if not proposal or proposal["by"] == role or proposal["expires_at"] <= now or proposal["expires_at"] != body.expected_at:
                conflict("An active proposal from the other participant is required")
            changes = {"proposal": None}
            if action == "accept_change":
                slot = Slot(start_at=proposal["start_at"], duration_minutes=proposal["duration_minutes"])
                span = prepare_confirmation(data, slot, tx, now, cals, custom=True)
                gate = load(gate_ref(uid), tx)
                active = []
                for key in gate.get("active", []):
                    if key == id:
                        continue
                    item = load(bookings.document(key), tx)
                    if item and item["status"] in ACTIVE and not expiry(item, now):
                        if item["status"] == "pending":
                            other = cals[1] if item["professional_id"] == pid else calendar(item["professional_id"], tx)
                            if pending_conflict(item, (cals[0], other)):
                                continue
                        active.append(key)
                if len(active) >= 3:
                    conflict("The customer already has three active scheduled bookings")
                replacement = bookings.document()
                revised = confirmation({key: data.get(key) for key in (
                    "client_id", "professional_id", "session_type", "method", "client_name", "professional_name"
                )}, slot, now)
                revised.update(id=replacement.id, created_at=now, previous_booking_id=id)
                for party, cal in zip((uid, pid), cals):
                    save_reservation(tx, party, cal, replacement.id, now, span, confirmed=True, replace=id)
                tx.set(gate_ref(uid), {**gate, "active": [*active, replacement.id]})
                transition(tx, replacement, {}, revised, now)
                changes.update(replacement_booking_id=replacement.id, rescheduled_at=now, invitation=None)
                if state == "confirmed":
                    changes["status"] = "rescheduled"
        elif action == "invite" and role == "professional" and state == "confirmed" and not data.get("service_session_id"):
            if not present:
                conflict("Both participants must be online and available")
            profile, _, _ = eligible(uid, pid, data["session_type"], tx)
            if profile.get("reservation") or profile.get("availability_status") != "available" or active_lock(uid, tx, now, legacy_client=True) or active_lock(pid, tx, now):
                conflict("Both participants must be available")
            for cal in cals:
                ensure_free(cal, now, now, now + BUFFER + timedelta(minutes=data["duration_minutes"]), id)
            changes = {"invitation": {"created_at": now, "expires_at": min(now + BUFFER, data["join_deadline"])}}
        elif action in {"accept_call", "decline_call"} and role == "user" and state == "confirmed":
            if data.get("service_session_id") and action == "accept_call":
                return data, False, False
            invitation = data.get("invitation")
            if not invitation or invitation["expires_at"] <= now or invitation["created_at"] != body.expected_at:
                conflict("The call invitation has expired")
            if action == "accept_call":
                if not present:
                    conflict("Both participants must be online and available")
                return accept_call(tx, ref, data, cals, now, candidate_session), True, False
            changes = {"invitation": None}
        else:
            conflict("This action is unavailable in the current booking state")
        return transition(tx, ref, data, changes, now), True, False
    return run_transaction(mutate)


@router.post("/{id}/actions")
async def action(id: str, body: BookingAction, user=Depends(require_roles("user", "professional", fresh=True))):
    present = False
    if body.action in {"invite", "accept_call"}:
        valid_id(id)
        data = await run_in_threadpool(load, bookings.document(id))
        role_of(data, user)
        if data["status"] == "confirmed" and data["join_deadline"] > now_utc() and not data.get("service_session_id"):
            present = user_connected(data["client_id"])
            if present:
                result = await run_in_threadpool(get_presence, data["professional_id"], user)
                present = result["status"] == "online"
    data, changed, expired = await run_in_threadpool(mutate_booking, id, body, user, present)
    if changed:
        await publish(data)
        if data["status"] == "cancelled" and data.get("service_session_id"):
            from routes.sessions import disconnect_session
            session = await run_in_threadpool(load, sessions.document(data["service_session_id"]))
            await disconnect_session(session)
        if data.get("replacement_booking_id") and body.action == "accept_change":
            await publish({**data, "id": data["replacement_booking_id"]})
    if expired:
        conflict("This booking is no longer active")
    return public(data)


def detail(id, user):
    valid_id(id)
    ref = bookings.document(id)
    @transactional
    def get(tx):
        data = load(ref, tx)
        role_of(data, user)
        return persist_expiry(tx, ref, data, now_utc())
    return run_transaction(get)


@router.get("")
def listing(view: Literal["active", "history", "reminders"] = "active", cursor: str | None = None,
            limit: int = Query(20, ge=1, le=30), user=Depends(participant)):
    now = now_utc()
    key = "client_id" if user["role"] == "user" else "professional_id"
    query = bookings.where(filter=FieldFilter(key, "==", user["uid"]))
    order = "terminal_at" if view == "history" else "start_at"
    if view == "active":
        query = query.where(filter=FieldFilter("status", "in", sorted(ACTIVE))).order_by(order)
    elif view == "reminders":
        query = (query.where(filter=FieldFilter("status", "==", "confirmed"))
                 .where(filter=FieldFilter(order, ">=", now - BUFFER)).order_by(order))
    else:
        query = query.where(filter=FieldFilter(order, ">=", now - timedelta(days=30))).order_by(order, "DESCENDING")
    query = query.order_by("__name__", "DESCENDING" if view == "history" else "ASCENDING")
    if cursor:
        try:
            stamp, id = cursor.split("|", 1)
            valid_id(id)
            query = query.start_after({order: parse_firestore_timestamp(stamp), "__name__": bookings.document(id)})
        except ValueError as error:
            raise HTTPException(422, "Invalid cursor") from error
    snapshots = list(read_stream(query.limit(limit + 1)))
    result = []
    data_page = [(snap.id, snap.to_dict()) for snap in snapshots[:limit]]
    pending_participants = {
        data[key] for _, data in data_page if data["status"] == "pending" and not expiry(data, now)
        for key in ("client_id", "professional_id")
    }
    calendar_cache = {}
    if pending_participants:
        calendar_cache = {snap.id: snap.to_dict() or {} for snap in read_batch(
            db, [calendars.document(uid) for uid in pending_participants],
        )}
    for booking_id, data in data_page:
        check = expiry(data, now) or (data["status"] == "confirmed" and (data.get("attempt_join_deadline") or now) <= now and data.get("service_session_id"))
        if not check and data["status"] == "pending":
            ids = data["client_id"], data["professional_id"]
            check = pending_conflict(data, tuple(calendar_cache.get(uid, {}) for uid in ids))
        if check:
            data = detail(booking_id, user)
        result.append(public(data))
    last = snapshots[limit - 1] if len(snapshots) > limit else None
    next_cursor = f"{firestore_timestamp(last.get(order))}|{last.id}" if last else None
    return {"items": result, "next_cursor": next_cursor, "server_now": now}


@router.get("/busy-call")
def busy_call(user=Depends(require_roles("professional"))):
    reservation = load(profiles.document(user["uid"])).get("reservation") or {}
    session_id = reservation.get("service_session_id")
    if session_id:
        data = load(sessions.document(session_id))
        if (data.get("professional_id") == user["uid"] and data.get("status") == "active"
                and data.get("session_type") in {"audio", "video"} and not data.get("scheduled_booking_id")):
            return {"session_id": session_id}
    return {"session_id": None}


@router.get("/analytics")
def stats(user=Depends(require_roles("admin"))):
    from scheduled_store import analytics
    total = {}
    for number in range(8):
        for key, value in load(analytics.document(str(number))).items():
            total[key] = total.get(key, 0) + value
    completed, count = total.get("completed", 0), total.get("total", 0)
    total["average_duration_seconds"] = total.get("completed_seconds", 0) / completed if completed else 0
    total["completion_rate"] = completed / count if count else 0
    total["technical_failure_rate"] = total.get("technical_failure", 0) / count if count else 0
    return total


@router.get("/{id}")
def get_booking(id: str, user=Depends(participant)):
    return public(detail(id, user))
