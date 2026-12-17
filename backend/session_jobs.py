from datetime import datetime, timezone

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase import db
from firestore_reads import read_document, read_stream, transactional
from session_lifecycle import expired
from routes.sessions import expire_write


sessions = db.collection("service_sessions")
profiles = db.collection("professional_profiles")


def complete_call_in_transaction(
    transaction,
    session_ref,
    profile_ref,
    session: dict,
    now: datetime,
    profile: dict | None = None,
    *,
    early: bool = False,
) -> dict | None:
    """Complete an active Agora call and release the matching reservation.

    By default the call is only completed once its paid duration has elapsed
    (``call_ends_at`` reached). With ``early=True`` an in-progress call is
    completed immediately, used when a participant leaves mid-call.
    """
    call_ends_at = session.get("call_ends_at")
    started_at = session.get("started_at")
    duration_minutes = session.get("duration_minutes")
    if (
        session.get("status") != "active"
        or session.get("meeting_provider") != "agora"
        or not isinstance(call_ends_at, datetime)
        or (not early and call_ends_at > now)
        or not isinstance(started_at, datetime)
        or type(duration_minutes) is not int
        or not 1 <= duration_minutes <= 180
    ):
        return None
    if profile is None:
        profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
    elapsed = max(0, int((now - started_at).total_seconds()))
    transaction.update(
        session_ref,
        {
            "status": "completed",
            "ended_at": firestore.SERVER_TIMESTAMP,
            "duration_seconds": min(elapsed, duration_minutes * 60),
            "end_reason": "participant_left" if early else "duration_limit",
            "updated_at": firestore.SERVER_TIMESTAMP,
        },
    )
    reservation = profile.get("reservation")
    if (
        isinstance(reservation, dict)
        and reservation.get("service_session_id") == session_ref.id
    ):
        transaction.update(
            profile_ref,
            {"reservation": None, "updated_at": firestore.SERVER_TIMESTAMP},
        )
    # Return info needed to kick participants from Agora
    return {
        "session_id": session_ref.id,
        "meeting_ref": session.get("meeting_ref"),
        "client_id": session.get("client_id"),
        "professional_id": session.get("professional_id"),
        "started_at": started_at,
        "call_ends_at": call_ends_at,
        "duration_minutes": duration_minutes,
        "duration_seconds": min(elapsed, duration_minutes * 60),
    }


def expire_due_call(session_id: str, now: datetime | None = None) -> dict | None:
    now = now or datetime.now(timezone.utc)
    session_ref = sessions.document(session_id)

    @transactional
    def finish(transaction):
        snapshot = read_document(session_ref, transaction=transaction)
        session = snapshot.to_dict() or {}
        if (
            not snapshot.exists
            or session.get("status") != "active"
            or session.get("meeting_provider") != "agora"
            or not expired(session, now)
        ):
            return None
        profile_ref = profiles.document(session.get("professional_id", ""))
        profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
        return complete_call_in_transaction(
            transaction, session_ref, profile_ref, session, now, profile
        )

    return finish(db.transaction())


def due_call_ids(limit: int) -> list[str]:
    query = (
        sessions.where(filter=FieldFilter("status", "==", "active"))
        .where(filter=FieldFilter("meeting_provider", "==", "agora"))
        .where(filter=FieldFilter("call_ends_at", "<=", datetime.now(timezone.utc)))
        .order_by("call_ends_at")
        .select([])
        .limit(limit)
    )
    return [snapshot.id for snapshot in read_stream(query)]


def expire_accepted_session(session_id: str, now: datetime | None = None) -> bool:
    return expire_waiting_session(session_id, now, expected_status="accepted")


def expire_waiting_session(session_id: str, now: datetime | None = None, *, expected_status: str) -> bool:
    now = now or datetime.now(timezone.utc)
    session_ref = sessions.document(session_id)

    @transactional
    def expire(transaction):
        snapshot = read_document(session_ref, transaction=transaction)
        session = snapshot.to_dict() or {}
        if not snapshot.exists or session.get("status") != expected_status or not expired(session, now):
            return False
        profile_ref = profiles.document(session.get("professional_id", ""))
        profile = read_document(profile_ref, transaction=transaction).to_dict() or {}
        expire_write(transaction, session_ref, session, profile_ref, profile)
        return True

    return expire(db.transaction())


def due_accepted_session_ids(limit: int) -> list[str]:
    query = (
        sessions.where(filter=FieldFilter("status", "==", "accepted"))
        .where(
            filter=FieldFilter(
                "additional_data.day3_deadline",
                "<=",
                datetime.now(timezone.utc),
            )
        )
        .order_by("additional_data.day3_deadline")
        .select([])
        .limit(limit)
    )
    return [snapshot.id for snapshot in read_stream(query)]


def due_requested_session_ids(limit: int) -> list[str]:
    query = (
        sessions.where(filter=FieldFilter("status", "==", "requested"))
        .where(filter=FieldFilter("request_expires_at", "<=", datetime.now(timezone.utc)))
        .order_by("request_expires_at")
        .select([])
        .limit(limit)
    )
    return [snapshot.id for snapshot in read_stream(query)]
