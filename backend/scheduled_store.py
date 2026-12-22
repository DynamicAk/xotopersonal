"""Transactional scheduling storage shared with the service-session engine."""
from datetime import timedelta

from fastapi import HTTPException
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase import db
from firestore_reads import read_document, read_stream
from scheduling_rules import ACTIVE, BUFFER, expiry, overlaps, window

bookings = db.collection("scheduled_bookings")
calendars = db.collection("scheduled_calendars")
availability = db.collection("scheduled_availability")
analytics = db.collection("scheduled_analytics")
call_locks = db.collection("av_call_locks")
sessions = db.collection("service_sessions")
profiles = db.collection("professional_profiles")
users = db.collection("users")


def load(ref, transaction=None):
    return read_document(ref, transaction=transaction).to_dict() or {}


def conflict(message):
    raise HTTPException(409, message)


def calendar(uid, transaction=None):
    return load(calendars.document(uid), transaction)


def entries(data, now):
    return {key: item for key, item in data.get("reservations", {}).items() if item["end"] > now}


def ensure_free(data, now, start, end, exclude=None):
    if any(key not in {exclude, f"{exclude}:attempt"} and overlaps(start, end, item["start"], item["end"])
           for key, item in entries(data, now).items()):
        conflict("One of the participants already has a booking during that time")


def superseded(booking, data):
    start, end = window(booking["start_at"], booking["duration_minutes"])
    return any(item["at"] >= booking["created_at"] and
               overlaps(start, end, item["start"], item["end"])
               for item in data.get("confirmations", []) if item["id"] != booking["id"])


def save_reservation(tx, uid, data, booking_id, now, span=None, *, confirmed=False, replace=None):
    reservations = entries(data, now)
    reservations.pop(booking_id, None)
    reservations.pop(f"{booking_id}:attempt", None)
    reservations.pop(replace, None)
    if span and span[1] > now:
        reservations[booking_id] = {"start": span[0], "end": span[1]}
    update = {"reservations": reservations}
    if confirmed:
        recent = [item for item in data.get("confirmations", [])
                  if item["at"] > now - timedelta(hours=24)]
        update["confirmations"] = recent + [
            {"id": booking_id, "at": now, "start": span[0], "end": span[1]}
        ]
    tx.set(calendars.document(uid), {**data, **update})


def save_attempt(tx, uid, data, booking_id, now, span):
    reserved = entries(data, now)
    reserved[f"{booking_id}:attempt"] = {"start": span[0], "end": span[1]}
    tx.set(calendars.document(uid), {**data, "reservations": reserved})


def active_lock(uid, tx, now, *, legacy_client=False, exclude=None):
    lock = load(call_locks.document(uid), tx)
    from session_lifecycle import expired
    if not lock:
        if not legacy_client:
            return False
        query = (sessions.where(filter=FieldFilter("client_id", "==", uid))
                 .where(filter=FieldFilter("status", "in", ["accepted", "active", "paused"]))
                 .where(filter=FieldFilter("session_type", "in", ["audio", "video"]))
                 .limit(11))
        matches = list(read_stream(query, transaction=tx))
        return len(matches) > 10 or any(
            row.id != exclude and not expired(row.to_dict(), now) for row in matches
        )
    if lock["session_id"] == exclude:
        return False
    if lock.get("rejoin_until", now) > now:
        return True
    session = load(sessions.document(lock["session_id"]), tx)
    if session.get("scheduled_booking_id"):
        return (
            session.get("status") in {"accepted", "active"}
            and (session.get("scheduled_call_ends_at") or lock["expires_at"]) > now
            and (session.get("reconnect_deadline_at") or now + BUFFER) > now
        )
    return session.get("status") in {"accepted", "active", "paused"} and not expired(session, now)


def set_call_lock(tx, uid, session_id, expires_at, *, rejoin=False):
    data = {"session_id": session_id, "expires_at": expires_at}
    if rejoin:
        data["rejoin_until"] = expires_at
    tx.set(call_locks.document(uid), data)


def transition(tx, ref, booking, changes, now):
    """Write booking state and its analytics deltas in the same transaction."""
    before = booking.get("status")
    after = changes.get("status", before)
    delta = {}
    if before != after:
        if before:
            delta[before] = -1
        else:
            delta.update(total=1, **{changes["session_type"]: 1})
        delta[after] = 1
    if after == "completed" and before != after:
        delta["completed_seconds"] = changes.get("duration_seconds", 0)
    if after == "cancelled" and changes.get("late_cancellation"):
        delta["late_cancellations"] = 1
    if after == "missed":
        delta["missed_unattributed"] = 1
    if changes.get("rescheduled_at"):
        delta["reschedule_events"] = 1
    if delta:
        shard = int.from_bytes(ref.id.encode()[-2:], "big") % 8
        tx.set(analytics.document(str(shard)), {
            key: firestore.Increment(value) for key, value in delta.items()
        }, merge=True)
    changes = {**changes, "updated_at": now}
    if after not in ACTIVE and after != before:
        changes["terminal_at"] = now
    if before is None:
        tx.create(ref, changes)
    else:
        tx.update(ref, changes)
    return {**booking, **changes}


def finish_service(tx, session_ref, session, profile_ref, profile, now, *,
                   reason, failed=False, missed=False, cancellation_reason=None):
    """Finish a scheduled RTC session and its booking without touching payments."""
    ref = bookings.document(session["scheduled_booking_id"])
    booking = load(ref, tx)
    if not booking or booking.get("service_session_id") != session_ref.id:
        conflict("The scheduled call is no longer attached to this booking")
    if session["status"] not in {"accepted", "active"}:
        return session
    client, professional = booking["client_id"], booking["professional_id"]
    client_cal, pro_cal = calendar(client, tx), calendar(professional, tx)
    started = session.get("started_at")
    duration = min(booking["duration_minutes"] * 60, max(0, int((now - started).total_seconds()))) if started else 0
    status = ("technical_failure" if failed else "missed" if missed
              else "completed" if started else "cancelled")
    release = None
    if started:
        reservation = pro_cal.get("reservations", {}).get(ref.id)
        if reservation:
            release = (reservation["start"], min(reservation["end"], now + BUFFER))
    for uid, cal in ((client, client_cal), (professional, pro_cal)):
        save_reservation(tx, uid, cal, ref.id, now, release)
    changes = {"status": status, "duration_seconds": duration}
    if failed:
        changes["technical_failure_reason"] = reason
    if status == "cancelled":
        changes.update(cancelled_at=now, cancelled_by=reason.removeprefix("end_by_"),
                       late_cancellation=now >= booking["start_at"] - BUFFER,
                       cancellation_reason=cancellation_reason)
    transition(tx, ref, booking, changes, now)
    service_changes = {
        "status": {"technical_failure": "failed", "missed": "expired"}.get(status, status),
        "ended_at": now, "duration_seconds": duration, "end_reason": reason,
        "updated_at": now,
    }
    tx.update(session_ref, service_changes)
    if (profile.get("reservation") or {}).get("service_session_id") == session_ref.id:
        tx.update(profile_ref, {"reservation": None, "updated_at": now})
    return {**session, **service_changes}


def reconcile_service(tx, ref, session, profile_ref, profile, now):
    if session["status"] == "active":
        deadline = session["scheduled_call_ends_at"]
        reconnect = session.get("reconnect_deadline_at") or deadline
        if min(deadline, reconnect) <= now:
            return finish_service(tx, ref, session, profile_ref, profile, min(now, deadline, reconnect),
                                  reason="duration_elapsed" if deadline <= reconnect else "reconnect_window_elapsed")
    if session["status"] == "accepted" and session["scheduled_join_deadline"] <= now:
        booking_ref = bookings.document(session["scheduled_booking_id"])
        booking = load(booking_ref, tx)
        if booking["join_deadline"] <= now:
            return finish_service(tx, ref, session, profile_ref, profile, now,
                                  reason="join_deadline", missed=True)
        client, pro = booking["client_id"], booking["professional_id"]
        cals = calendar(client, tx), calendar(pro, tx)
        for uid, data in zip((client, pro), cals):
            save_reservation(tx, uid, data, booking_ref.id, now,
                             (booking["start_at"], booking["reserved_until"]))
        transition(tx, booking_ref, booking, {"service_session_id": None, "attempt_join_deadline": None}, now)
        tx.update(ref, {"status": "expired", "ended_at": now, "end_reason": "early_join_window_elapsed",
                        "updated_at": now})
        if (profile.get("reservation") or {}).get("service_session_id") == ref.id:
            tx.update(profile_ref, {"reservation": None, "updated_at": now})
        return {**session, "status": "expired", "ended_at": now}
    return session


def mark_service_connected(tx, ref, session, profile_ref, profile, now):
    booking_ref = bookings.document(session["scheduled_booking_id"])
    booking = load(booking_ref, tx)
    if booking.get("service_session_id") != ref.id or booking["status"] != "confirmed":
        conflict("The scheduled booking is unavailable")
    client, pro = booking["client_id"], booking["professional_id"]
    cals = calendar(client, tx), calendar(pro, tx)
    end = now + timedelta(minutes=booking["duration_minutes"])
    for uid, data in zip((client, pro), cals):
        save_reservation(tx, uid, data, booking_ref.id, now, (now, end),
                         confirmed=now < booking["start_at"])
    transition(tx, booking_ref, booking, {
        "status": "in_progress", "active_until": end,
        "session_started_at": now, "reserved_until": end,
    }, now)
    tx.update(profile_ref, {"reservation": {"service_session_id": ref.id, "expires_at": end},
                            "updated_at": now})
    return {"status": "active", "started_at": now, "scheduled_call_ends_at": end}
