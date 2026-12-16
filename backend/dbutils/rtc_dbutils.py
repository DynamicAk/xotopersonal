import hashlib
import re
from datetime import datetime, timezone
from uuid import uuid4

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase import db


SESSIONS = db.collection("service_sessions")
CONVERSATIONS = db.collection("conversations")
USERS = db.collection("users")
PROFILES = db.collection("professional_profiles")
NOTIFICATIONS = db.collection("notifications")
SESSION_ID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")
CONVERSATION_ID = re.compile(r"[a-f0-9]{64}\Z")
REQUEST_ID = re.compile(r"[a-f0-9-]{36}\Z")
MAX_TEST_AMOUNT_PAISE = 100_000_000
PUBLIC_SESSION_FIELDS = (
    "conversation_id",
    "client_id",
    "professional_id",
    "session_type",
    "status",
    "requested_at",
    "accepted_at",
    "started_at",
    "ended_at",
    "call_ends_at",
    "request_expires_at",
    "duration_seconds",
    "requested_amount_paise",
    "client_name_snapshot",
    "professional_name_snapshot",
)


def _iso(value):
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).isoformat()
    return value


def _public_session(snapshot):
    if not snapshot or not snapshot.exists:
        return None
    return _public_session_data(snapshot.to_dict() or {}, snapshot.id)


def _public_session_data(data, session_id):
    public = {key: data.get(key) for key in PUBLIC_SESSION_FIELDS}
    for key in ("requested_at", "accepted_at", "started_at", "ended_at", "request_expires_at"):
        public[key] = _iso(public[key])
    public["service_session_id"] = session_id
    public["id"] = session_id
    return public


def _session_ref(session_id):
    if not isinstance(session_id, str) or not SESSION_ID.fullmatch(session_id):
        raise ValueError("Invalid voice session ID")
    return SESSIONS.document(session_id)


def request_voice_call(conversation_id, requester_id, requested_amount_paise, client_request_id):
    if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
        raise ValueError("Invalid conversation ID")
    if (
        not isinstance(requested_amount_paise, int)
        or isinstance(requested_amount_paise, bool)
        or not 0 <= requested_amount_paise <= MAX_TEST_AMOUNT_PAISE
    ):
        raise ValueError("Test amount must be between 0 and 100000000 paise")
    if not isinstance(client_request_id, str) or not REQUEST_ID.fullmatch(client_request_id):
        raise ValueError("Invalid client request ID")

    conversation_ref = CONVERSATIONS.document(conversation_id)
    session_id = hashlib.sha256(
        f"{conversation_id}:{requester_id}:{client_request_id}".encode("utf-8")
    ).hexdigest()[:32]
    session_ref = SESSIONS.document(session_id)
    notification_ref = NOTIFICATIONS.document(uuid4().hex)
    now = datetime.now(timezone.utc)

    @firestore.transactional
    def create(transaction):
        existing_session = transaction.get(session_ref)
        if existing_session.exists:
            existing = existing_session.to_dict() or {}
            if (
                existing.get("conversation_id") != conversation_id
                or existing.get("client_id") != requester_id
                or existing.get("client_request_id") != client_request_id
            ):
                raise ValueError("This voice request ID has already been used")
            return _public_session(existing_session), False

        conversation_snapshot = transaction.get(conversation_ref)
        if not conversation_snapshot.exists:
            raise ValueError("Conversation not found")
        conversation = conversation_snapshot.to_dict() or {}
        if (
            conversation.get("user_id") != requester_id
            or conversation.get("request_status") != "accepted"
            or conversation.get("status") != "active"
        ):
            raise PermissionError("An active chat member can request a voice call")

        professional_id = conversation.get("professional_id")
        if not isinstance(professional_id, str) or not professional_id:
            raise ValueError("Conversation has an invalid professional")
        requester_ref = USERS.document(requester_id)
        professional_ref = USERS.document(professional_id)
        profile_ref = PROFILES.document(professional_id)
        requester_snapshot = transaction.get(requester_ref)
        professional_snapshot = transaction.get(professional_ref)
        profile_snapshot = transaction.get(profile_ref)
        requester = requester_snapshot.to_dict() or {}
        professional = professional_snapshot.to_dict() or {}
        profile = profile_snapshot.to_dict() or {}
        if (
            not requester_snapshot.exists
            or requester.get("account_status") != "active"
            or requester.get("role") != "user"
        ):
            raise PermissionError("An active member account is required")
        if (
            not professional_snapshot.exists
            or professional.get("account_status") != "active"
            or professional.get("role") != "professional"
            or profile.get("approval_status") != "approved"
            or profile.get("verification_status") != "verified"
        ):
            raise ValueError("An approved and verified professional is required")

        current_session_id = conversation.get("active_voice_session_id")
        current_session_snapshot = None
        if current_session_id:
            if not isinstance(current_session_id, str) or not SESSION_ID.fullmatch(current_session_id):
                raise ValueError("Conversation has an invalid active voice session")
            current_session_snapshot = transaction.get(SESSIONS.document(current_session_id))
            current_session = current_session_snapshot.to_dict() or {}
            if current_session_snapshot.exists and current_session.get("status") in {
                "requested", "accepted", "active"
            }:
                if current_session.get("client_request_id") == client_request_id:
                    return _public_session(current_session_snapshot), False
                raise ValueError("A voice call request or session is already open")

        profile_name = profile.get("title") or professional.get("display_name") or "Professional"
        requester_name = requester.get("display_name") or "Member"
        session = {
            "service_session_id": session_id,
            "client_id": requester_id,
            "professional_id": professional_id,
            "conversation_id": conversation_id,
            "session_type": "audio",
            "status": "requested",
            "requested_at": now,
            "accepted_at": None,
            "started_at": None,
            "ended_at": None,
            "duration_seconds": 0,
            "requested_amount_paise": requested_amount_paise,
            "pricing_snapshot": {
                "model": "client_test_quote",
                "amount_paise": requested_amount_paise,
                "currency": "INR",
                "payment_status": "not_integrated",
                "billable": False,
            },
            "secured_amount_paise": 0,
            "charged_amount_paise": 0,
            "payment_status": "not_integrated",
            "meeting_provider": "agora",
            "meeting_ref": None,
            "professional_name_snapshot": profile_name,
            "client_name_snapshot": requester_name,
            "client_request_id": client_request_id,
            "notification_id": notification_ref.id,
            "request_expires_at": None,
            "end_reason": None,
            "created_at": now,
            "updated_at": now,
        }
        transaction.create(session_ref, session)
        transaction.create(notification_ref, {
            "notification_id": notification_ref.id,
            "recipient_id": professional_id,
            "type": "voice_call_request",
            "conversation_id": conversation_id,
            "session_id": session_id,
            "caller_id": requester_id,
            "read_at": None,
            "created_at": now,
        })
        transaction.update(conversation_ref, {
            "active_voice_session_id": session_id,
            "updated_at": now,
        })
        session["requested_at"] = now.isoformat()
        return _public_session_data(session, session_id), True

    return create(db.transaction())


def get_conversation_voice_call(conversation_id, user_id):
    if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
        raise ValueError("Invalid conversation ID")
    conversation_snapshot = CONVERSATIONS.document(conversation_id).get()
    if not conversation_snapshot.exists:
        raise ValueError("Conversation not found")
    conversation = conversation_snapshot.to_dict() or {}
    if user_id not in {conversation.get("user_id"), conversation.get("professional_id")}:
        raise PermissionError("Conversation participant required")
    session_id = conversation.get("active_voice_session_id")
    if not isinstance(session_id, str) or not SESSION_ID.fullmatch(session_id):
        return None
    session = _public_session(SESSIONS.document(session_id).get())
    if not session or session.get("conversation_id") != conversation_id:
        return None
    if session.get("status") not in {"requested", "accepted", "active"}:
        return None
    return session


def list_voice_call_requests(professional_id):
    documents = SESSIONS.where(
        filter=FieldFilter("professional_id", "==", professional_id)
    ).limit(100).stream()
    requests = []
    for snapshot in documents:
        data = _public_session(snapshot)
        if not data or data.get("session_type") != "audio" or data.get("status") != "requested":
            continue
        data["requester_name"] = data.get("client_name_snapshot") or "Member"
        requests.append(data)
    return sorted(requests, key=lambda item: item.get("requested_at") or "")


def respond_to_voice_call(session_id, professional_id, accept):
    session_ref = _session_ref(session_id)
    now = datetime.now(timezone.utc)

    @firestore.transactional
    def respond(transaction):
        session_snapshot = transaction.get(session_ref)
        if not session_snapshot.exists:
            raise ValueError("Voice call request not found")
        session = session_snapshot.to_dict() or {}
        if session.get("professional_id") != professional_id:
            raise PermissionError("Only the assigned professional can answer this request")
        if session.get("status") != "requested":
            raise ValueError("This voice call request is no longer waiting for an answer")

        professional_snapshot = transaction.get(USERS.document(professional_id))
        profile_snapshot = transaction.get(PROFILES.document(professional_id))
        professional = professional_snapshot.to_dict() or {}
        profile = profile_snapshot.to_dict() or {}
        if (
            not professional_snapshot.exists
            or professional.get("account_status") != "active"
            or professional.get("role") != "professional"
            or profile.get("approval_status") != "approved"
            or profile.get("verification_status") != "verified"
        ):
            raise PermissionError("An approved and verified professional is required")
        reservation = profile.get("reservation")
        reserved_session_id = (
            reservation.get("session_id") if isinstance(reservation, dict) else None
        )
        reserved_session_snapshot = (
            transaction.get(SESSIONS.document(reserved_session_id))
            if isinstance(reserved_session_id, str)
            and reserved_session_id != session_id
            else None
        )
        reserved_session = (
            reserved_session_snapshot.to_dict() or {}
            if reserved_session_snapshot and reserved_session_snapshot.exists
            else {}
        )
        if reserved_session.get("status") in {"accepted", "active"}:
            raise ValueError("Professional is already in another voice session")

        conversation_ref = CONVERSATIONS.document(session["conversation_id"])
        conversation_snapshot = transaction.get(conversation_ref)
        if not conversation_snapshot.exists:
            raise ValueError("Conversation not found")
        if (conversation_snapshot.to_dict() or {}).get("active_voice_session_id") != session_id:
            raise ValueError("This voice call request is no longer active")
        notification_id = session.get("notification_id")
        notification_ref = NOTIFICATIONS.document(notification_id) if notification_id else None
        notification_snapshot = transaction.get(notification_ref) if notification_ref else None

        status = "accepted" if accept else "rejected"
        changes = {
            "status": status,
            "accepted_at": now if accept else None,
            "ended_at": None if accept else now,
            "end_reason": None if accept else "declined_by_professional",
            "updated_at": now,
        }
        transaction.update(session_ref, changes)
        if accept:
            transaction.update(PROFILES.document(professional_id), {
                "reservation": {"session_id": session_id, "expires_at": None},
                "updated_at": now,
            })
        if not accept:
            transaction.update(conversation_ref, {
                "active_voice_session_id": None,
                "updated_at": now,
            })
        if notification_ref and notification_snapshot and notification_snapshot.exists:
            transaction.update(notification_ref, {"read_at": now})
        status_notification_ref = NOTIFICATIONS.document(uuid4().hex)
        transaction.create(status_notification_ref, {
            "notification_id": status_notification_ref.id,
            "recipient_id": session["client_id"],
            "type": "voice_call_status",
            "conversation_id": session["conversation_id"],
            "session_id": session_id,
            "status": status,
            "read_at": None,
            "created_at": now,
        })
        session.update(changes)
        return _public_session_data(session, session_id)

    return respond(db.transaction())


def cancel_voice_call(session_id, requester_id):
    session_ref = _session_ref(session_id)
    now = datetime.now(timezone.utc)

    @firestore.transactional
    def cancel(transaction):
        session_snapshot = transaction.get(session_ref)
        if not session_snapshot.exists:
            raise ValueError("Voice call session not found")
        session = session_snapshot.to_dict() or {}
        if session.get("client_id") != requester_id:
            raise PermissionError("Only the member who requested this call can cancel it")
        if session.get("status") not in {"requested", "accepted"}:
            raise ValueError("This voice call can no longer be cancelled")
        conversation_ref = CONVERSATIONS.document(session["conversation_id"])
        conversation_snapshot = transaction.get(conversation_ref)
        profile_ref = PROFILES.document(session["professional_id"])
        profile_snapshot = transaction.get(profile_ref)
        if not conversation_snapshot.exists:
            raise ValueError("Conversation not found")
        if (conversation_snapshot.to_dict() or {}).get("active_voice_session_id") != session_id:
            raise ValueError("This voice call request is no longer active")
        status = "cancelled"
        changes = {
            "status": status,
            "ended_at": now,
            "end_reason": "cancelled_by_client",
            "updated_at": now,
        }
        transaction.update(session_ref, changes)
        profile = profile_snapshot.to_dict() or {}
        reservation = profile.get("reservation")
        if (
            isinstance(reservation, dict)
            and reservation.get("session_id") == session_id
        ):
            transaction.update(profile_ref, {"reservation": None, "updated_at": now})
        transaction.update(conversation_ref, {
            "active_voice_session_id": None,
            "updated_at": now,
        })
        status_notification_ref = NOTIFICATIONS.document(uuid4().hex)
        transaction.create(status_notification_ref, {
            "notification_id": status_notification_ref.id,
            "recipient_id": session["professional_id"],
            "type": "voice_call_status",
            "conversation_id": session["conversation_id"],
            "session_id": session_id,
            "status": status,
            "read_at": None,
            "created_at": now,
        })
        session.update(changes)
        return _public_session_data(session, session_id)

    return cancel(db.transaction())


def activate_voice_call(session_id, user_id, channel_name):
    session_ref = _session_ref(session_id)
    now = datetime.now(timezone.utc)

    @firestore.transactional
    def activate(transaction):
        snapshot = transaction.get(session_ref)
        if not snapshot.exists:
            raise ValueError("Voice call session not found")
        session = snapshot.to_dict() or {}
        if user_id not in {session.get("client_id"), session.get("professional_id")}:
            raise PermissionError("Voice call participant required")
        if session.get("session_type") != "audio" or session.get("status") not in {
            "accepted", "active"
        }:
            raise ValueError("An accepted audio call is required")
        profile_ref = PROFILES.document(session["professional_id"])
        profile_snapshot = transaction.get(profile_ref)
        profile = profile_snapshot.to_dict() or {}
        reservation = profile.get("reservation")
        professional = USERS.document(session["professional_id"]).get(transaction=transaction).to_dict() or {}
        if (
            not profile_snapshot.exists
            or profile.get("approval_status") != "approved"
            or profile.get("verification_status") != "verified"
            or professional.get("account_status") != "active"
            or professional.get("role") != "professional"
            or not isinstance(reservation, dict)
            or reservation.get("session_id") != session_id
        ):
            raise ValueError("Professional is not reserved for this voice session")
        changed = session.get("status") != "active"
        if changed:
            transaction.update(session_ref, {
                "status": "active",
                "started_at": now,
                "last_resumed_at": now,
                "meeting_ref": channel_name,
                "updated_at": now,
            })
            session.update({
                "status": "active",
                "started_at": now,
                "last_resumed_at": now,
                "meeting_ref": channel_name,
                "updated_at": now,
            })
        return _public_session_data(session, session_id), changed

    return activate(db.transaction())


def get_voice_call_for_token(session_id, user_id):
    session_ref = _session_ref(session_id)
    snapshot = session_ref.get()
    if not snapshot.exists:
        raise ValueError("Voice call session not found")
    session = snapshot.to_dict() or {}
    if user_id not in {session.get("client_id"), session.get("professional_id")}:
        raise PermissionError("Voice call participant required")
    if session.get("session_type") != "audio" or session.get("status") not in {
        "accepted", "active"
    }:
        raise ValueError("An accepted audio call is required")
    return _public_session(snapshot)


def end_voice_call(session_id, user_id):
    session_ref = _session_ref(session_id)
    now = datetime.now(timezone.utc)

    @firestore.transactional
    def end(transaction):
        snapshot = transaction.get(session_ref)
        if not snapshot.exists:
            raise ValueError("Voice call session not found")
        session = snapshot.to_dict() or {}
        if user_id not in {session.get("client_id"), session.get("professional_id")}:
            raise PermissionError("Voice call participant required")
        if session.get("status") not in {"accepted", "active"}:
            raise ValueError("This voice call can no longer be ended")
        was_active = session.get("status") == "active"
        status = "completed" if was_active else "cancelled"
        started_at = session.get("started_at")
        duration_seconds = (
            max(0, int((now - started_at).total_seconds()))
            if was_active and isinstance(started_at, datetime)
            else 0
        )
        conversation_ref = CONVERSATIONS.document(session["conversation_id"])
        conversation_snapshot = transaction.get(conversation_ref)
        profile_ref = PROFILES.document(session["professional_id"])
        profile_snapshot = transaction.get(profile_ref)
        if not conversation_snapshot.exists:
            raise ValueError("Conversation not found")
        if (conversation_snapshot.to_dict() or {}).get("active_voice_session_id") != session_id:
            raise ValueError("This voice call session is no longer active")
        changes = {
            "status": status,
            "ended_at": now,
            "duration_seconds": duration_seconds,
            "charged_amount_paise": 0,
            "end_reason": "participant_left" if was_active else "cancelled_before_join",
            "updated_at": now,
        }
        transaction.update(session_ref, changes)
        profile = profile_snapshot.to_dict() or {}
        reservation = profile.get("reservation")
        if (
            isinstance(reservation, dict)
            and reservation.get("session_id") == session_id
        ):
            transaction.update(profile_ref, {"reservation": None, "updated_at": now})
        transaction.update(conversation_ref, {
            "active_voice_session_id": None,
            "updated_at": now,
        })
        other_participant = (
            session["professional_id"]
            if user_id == session["client_id"]
            else session["client_id"]
        )
        status_notification_ref = NOTIFICATIONS.document(uuid4().hex)
        transaction.create(status_notification_ref, {
            "notification_id": status_notification_ref.id,
            "recipient_id": other_participant,
            "type": "voice_call_status",
            "conversation_id": session["conversation_id"],
            "session_id": session_id,
            "status": status,
            "read_at": None,
            "created_at": now,
        })
        session.update(changes)
        return _public_session_data(session, session_id)

    return end(db.transaction())
