import hashlib
import json
import logging
from datetime import datetime, timezone
import re
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, HTTPException, Query
from firebase_admin import firestore
from google.api_core.exceptions import FailedPrecondition, GoogleAPICallError
from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import BaseModel, ConfigDict, Field

from firebase import db
from firestore_reads import read_document, read_stream, transactional
from firestore_cursor import firestore_timestamp, parse_firestore_timestamp
from routes.auth import current_user, require_roles
from routes.professionals import approved, public_directory_accounts, public_profile
from routes.presence import professional_presence


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/chat", tags=["Chat"])
conversations = db.collection("conversations")
users = db.collection("users")
profiles = db.collection("professional_profiles")
CONVERSATION_ID = re.compile(r"[a-f0-9]{64}\Z")


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    professional_id: str = Field(min_length=1, max_length=128)


class ChatRequestVersion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    requested_at: str = Field(min_length=1, max_length=64)


class ChatDecision(ChatRequestVersion):
    accept: bool


def _conversation_id(user_id: str, professional_id: str) -> str:
    pair = json.dumps([user_id, professional_id], separators=(",", ":"))
    return hashlib.sha256(pair.encode("utf-8")).hexdigest()


def _iso(value):
    return value.isoformat() if isinstance(value, datetime) else value


def _project(data: dict, conversation_id: str) -> dict:
    result = {
        "id": conversation_id,
        "conversation_id": conversation_id,
        "participants": [data.get("user_id"), data.get("professional_id")],
        "user_id": data.get("user_id"),
        "professional_id": data.get("professional_id"),
        "status": data.get("status"),
        "request_status": data.get("request_status"),
        "requested_at": _iso(data.get("requested_at")),
        "requester_name": data.get("requester_name"),
        "professional_name": data.get("professional_name"),
    }
    return result


def get_conversation_data(conversation_id: str) -> dict | None:
    if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
        return None
    snapshot = read_document(conversations.document(conversation_id))
    return snapshot.to_dict() if snapshot.exists else None


def _require_participant(data: dict | None, user_id: str) -> dict:
    if not data or user_id not in {data.get("user_id"), data.get("professional_id")}:
        raise HTTPException(404, "Conversation not found")
    return data


def _approved_professional(user_id: str, account: dict | None = None, profile: dict | None = None) -> bool:
    if account is None:
        account = read_document(users.document(user_id)).to_dict() or {}
    if profile is None:
        profile = read_document(profiles.document(user_id)).to_dict() or {}
    return (
        account.get("role") == "professional"
        and account.get("account_status") == "active"
        and approved(profile)
    )


def _directory_presence(uid: str, profile: dict) -> str:
    if any(c in uid for c in "/.#$[]"):
        return "unknown"
    try:
        return professional_presence(uid, profile)
    except HTTPException:
        return "unknown"


@router.get("/professionals")
def list_chat_professionals(
    limit: int = Query(100, ge=1, le=100),
    cursor: str | None = None,
    realtime: bool = False,
    user=Depends(current_user),
):
    query = profiles.where(
        filter=FieldFilter("approval_status", "==", "approved")
    ).order_by("__name__")
    if cursor:
        if not cursor or "/" in cursor or cursor in {".", ".."} or len(cursor) > 128:
            raise HTTPException(400, "Invalid cursor")
        query = query.start_after({"__name__": profiles.document(cursor)})

    try:
        documents = list(read_stream(query.limit(limit + 1)))
        page = documents[:limit]
        accounts = public_directory_accounts([doc.id for doc in page if approved(doc.to_dict() or {})])
        items = []
        online_candidates = []
        for document in page:
            profile = document.to_dict() or {}
            account = accounts.get(document.id, {})
            if (
                account.get("role") != "professional"
                or account.get("account_status") != "active"
                or not approved(profile)
            ):
                continue
            public = public_profile(profile, account, document.id)
            items.append(
                {
                    "id": document.id,
                    **({"photo_file_id": public["photo_file_id"]} if public["photo_file_id"] else {}),
                    "display_name": (
                        public.get("display_name")
                        or profile.get("title")
                        or "Professional"
                    ),
                    "companion_id": profile.get("companion_id")
                    if isinstance(profile.get("companion_id"), str)
                    else None,
                    "is_therapist": profile.get("is_therapist") is True,
                    "audio_call_enabled": profile.get("audio_call_enabled") is True,
                    "video_call_enabled": profile.get("video_call_enabled") is True,
                    "availability_status": profile.get("availability_status")
                    if profile.get("availability_status") in {"available", "away"}
                    else "away",
                }
            )
            if realtime:
                items[-1]["presence_status"] = (
                    "busy" if profile.get("reservation")
                    else "away" if profile.get("availability_status") != "available"
                    else "unknown"
                )
            elif profile.get("availability_status") == "available" and not profile.get("reservation"):
                online_candidates.append((items[-1], profile))
            else:
                items[-1]["presence_status"] = _directory_presence(document.id, profile)
        if online_candidates:
            def resolve(candidate):
                item, profile = candidate
                return _directory_presence(item["id"], profile)

            with ThreadPoolExecutor(max_workers=8) as executor:
                for (item, _), status in zip(online_candidates, executor.map(resolve, online_candidates)):
                    item["presence_status"] = status
        return {
            "items": items,
            "next_cursor": documents[limit - 1].id if len(documents) > limit else None,
        }
    except GoogleAPICallError as error:
        raise HTTPException(503, "Chat directory unavailable") from error


@router.get("/professionals/{professional_id}")
def get_chat_professional(professional_id: str, realtime: bool = False, user=Depends(current_user)):
    if (
        not professional_id
        or professional_id in {".", ".."}
        or "/" in professional_id
        or len(professional_id) > 128
    ):
        raise HTTPException(404, "Professional not found")
    try:
        profile = read_document(profiles.document(professional_id)).to_dict() or {}
        account = public_directory_accounts([professional_id]).get(professional_id, {})
    except GoogleAPICallError as error:
        raise HTTPException(503, "Chat directory unavailable") from error
    if (
        account.get("role") != "professional"
        or account.get("account_status") != "active"
        or not approved(profile)
    ):
        raise HTTPException(404, "Professional not found")
    public = public_profile(profile, account, professional_id)
    return {
        "id": professional_id,
        **({"photo_file_id": public["photo_file_id"]} if public["photo_file_id"] else {}),
        "display_name": (
            public.get("display_name")
            or profile.get("title")
            or "Professional"
        ),
        "companion_id": profile.get("companion_id")
        if isinstance(profile.get("companion_id"), str)
        else None,
        "is_therapist": profile.get("is_therapist") is True,
        "audio_call_enabled": profile.get("audio_call_enabled") is True,
        "video_call_enabled": profile.get("video_call_enabled") is True,
        "availability_status": profile.get("availability_status")
        if profile.get("availability_status") in {"available", "away"}
        else "away",
        "presence_status": (
            "unknown" if realtime else _directory_presence(professional_id, profile)
        ),
    }


@router.post("/conversations", status_code=201)
def request_chat(body: ChatRequest, user=Depends(require_roles("user"))):
    professional_id = body.professional_id
    if (
        professional_id in {".", ".."}
        or "/" in professional_id
        or professional_id == user["uid"]
    ):
        raise HTTPException(400, "Invalid professional")

    conversation_id = _conversation_id(user["uid"], professional_id)
    conversation_ref = conversations.document(conversation_id)
    client_ref = users.document(user["uid"])
    professional_ref = users.document(professional_id)
    profile_ref = profiles.document(professional_id)
    now = datetime.now(timezone.utc)

    @transactional
    def create(transaction):
        conversation_snapshot = read_document(conversation_ref, transaction=transaction)
        client_snapshot = read_document(client_ref, transaction=transaction)
        professional_snapshot = read_document(professional_ref, transaction=transaction)
        profile_snapshot = read_document(profile_ref, transaction=transaction)
        client = client_snapshot.to_dict() or {}
        professional = professional_snapshot.to_dict() or {}
        profile = profile_snapshot.to_dict() or {}
        if (
            not client_snapshot.exists
            or client.get("role") != "user"
            or client.get("account_status") != "active"
        ):
            raise HTTPException(403, "Active member account required")
        if (
            not professional_snapshot.exists
            or professional.get("role") != "professional"
            or professional.get("account_status") != "active"
            or not profile_snapshot.exists
            or not approved(profile)
        ):
            raise HTTPException(404, "Professional not found")

        if conversation_snapshot.exists:
            existing = conversation_snapshot.to_dict() or {}
            if existing.get("status") == "blocked":
                raise HTTPException(409, "This conversation is unavailable")
            if existing.get("request_status") in {"requested", "accepted"}:
                return _project(existing, conversation_id)

        data = {
            "conversation_id": conversation_id,
            "user_id": user["uid"],
            "professional_id": professional_id,
            "participants": [user["uid"], professional_id],
            "status": "inactive",
            "request_status": "requested",
            "requested_at": now,
            "requester_name": client.get("display_name") or "Member",
            "professional_name": (
                profile.get("display_name")
                or professional.get("display_name")
                or profile.get("title")
                or "Professional"
            ),
            "created_at": now,
            "updated_at": now,
        }
        if conversation_snapshot.exists:
            data["created_at"] = existing.get("created_at") or now
            transaction.update(conversation_ref, {**data, "ended_at": firestore.DELETE_FIELD,
                                                  "ended_by": firestore.DELETE_FIELD,
                                                  "responded_at": firestore.DELETE_FIELD})
        else:
            transaction.create(conversation_ref, data)
        return _project(data, conversation_id)

    try:
        conversation = create(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Could not create the chat request") from error

    return {"conversation": conversation}


def _unindexed_phase(query, state, status, field, direction, start, count):
    descending = direction == "DESCENDING"
    rows = []
    for snapshot in read_stream(query):
        data = snapshot.to_dict() or {}
        value = data.get(field)
        if data.get("request_status") != state or data.get("status") != status or not isinstance(value, datetime):
            continue
        rows.append(((value, snapshot.id), snapshot))
    rows.sort(key=lambda row: row[0], reverse=descending)
    if start is not None:
        position = (start[0], start[1].id)
        rows = [row for row in rows if (row[0] < position if descending else row[0] > position)]
    return [snapshot for _, snapshot in rows[:count]]


def _conversation_page(query, limit, cursor, *, requests_only=False):
    phases = ("requested",) if requests_only else ("requested", "accepted")
    start = None
    phase = phases[0]
    if cursor:
        try:
            phase, timestamp, doc_id = json.loads(cursor)
            if phase not in phases or not isinstance(doc_id, str) or not CONVERSATION_ID.fullmatch(doc_id):
                raise ValueError("Invalid conversation cursor")
            start = (parse_firestore_timestamp(timestamp), conversations.document(doc_id))
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(400, "Invalid conversation cursor") from None

    result = []
    for state in phases[phases.index(phase):]:
        direction = "ASCENDING" if state == "requested" else "DESCENDING"
        field = "requested_at" if state == "requested" else "updated_at"
        status = "inactive" if state == "requested" else "active"
        count = limit + 1 - len(result)
        filtered = (
            query.where(filter=FieldFilter("request_status", "==", state))
            .where(filter=FieldFilter("status", "==", status))
            .order_by(field, direction=direction)
            .order_by("__name__", direction=direction)
        )
        if start is not None:
            filtered = filtered.start_after({field: start[0], "__name__": start[1]})
        try:
            snapshots = list(read_stream(filtered.limit(count)))
        except FailedPrecondition:
            # The composite index from firestore.indexes.json is not deployed (or is
            # still building). Serve the page from the single-field index instead.
            logger.warning(
                "Firestore index missing for conversations (%s by %s); using fallback. "
                "Deploy backend/firestore.indexes.json to fix.", state, field,
            )
            snapshots = _unindexed_phase(query, state, status, field, direction, start, count)
        start = None
        for snapshot in snapshots:
            result.append((state, field, snapshot))
        if len(result) > limit:
            break

    next_cursor = None
    if len(result) > limit:
        state, field, snapshot = result[limit - 1]
        next_cursor = json.dumps([state, firestore_timestamp(snapshot.get(field)), snapshot.id], separators=(",", ":"))
    return {"items": [_project(doc.to_dict() or {}, doc.id) for _, _, doc in result[:limit]],
            "next_cursor": next_cursor}


@router.get("/conversations")
def list_chat_conversations(limit: int = Query(50, ge=1, le=100),
                            cursor: str | None = Query(None, max_length=256),
                            user=Depends(current_user)):
    try:
        page = _conversation_page(
            conversations.where(filter=FieldFilter("participants", "array_contains", user["uid"])),
            limit, cursor,
        )
        page["items"] = [item for item in page["items"]
                         if user["uid"] in {item["user_id"], item["professional_id"]}]
        return page
    except GoogleAPICallError as error:
        raise HTTPException(503, "Could not load conversations") from error


@router.get("/conversations/{conversation_id}")
def get_chat_conversation(conversation_id: str, user=Depends(current_user)):
    try:
        data = _require_participant(get_conversation_data(conversation_id), user["uid"])
    except GoogleAPICallError as error:
        raise HTTPException(503, "Could not load the conversation") from error
    return {"conversation": _project(data, conversation_id)}


@router.get("/requests")
def list_chat_requests(limit: int = Query(30, ge=1, le=100),
                       cursor: str | None = Query(None, max_length=256),
                       user=Depends(require_roles("professional"))):
    try:
        if not _approved_professional(user["uid"], {"role": user.get("role"), "account_status": user.get("account_status")}):
            raise HTTPException(403, "Approved and verified professional required")
        return _conversation_page(
            conversations.where(filter=FieldFilter("professional_id", "==", user["uid"])),
            limit, cursor, requests_only=True,
        )
    except GoogleAPICallError as error:
        raise HTTPException(503, "Could not load chat requests") from error


@router.post("/conversations/{conversation_id}/end")
def end_chat(conversation_id: str, body: ChatRequestVersion, user=Depends(current_user)):
    if not CONVERSATION_ID.fullmatch(conversation_id):
        raise HTTPException(404, "Conversation not found")
    ref = conversations.document(conversation_id)

    @transactional
    def end(transaction):
        data = _require_participant(read_document(ref, transaction=transaction).to_dict(), user["uid"])
        if body.requested_at != _iso(data.get("requested_at")):
            raise HTTPException(409, "This chat request has changed. Reopen the chat and try again.")
        if data.get("request_status") == "ended" and data.get("status") == "inactive":
            return _project(data, conversation_id)
        if data.get("status") != "active" or data.get("request_status") != "accepted":
            raise HTTPException(409, "This chat is not open")
        now = datetime.now(timezone.utc)
        changes = {"status": "inactive", "request_status": "ended", "ended_by": user["uid"],
                   "ended_at": now, "updated_at": now}
        transaction.update(ref, changes)
        return _project({**data, **changes}, conversation_id)

    try:
        conversation = end(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Could not end the chat") from error

    return {"conversation": conversation}


@router.post("/conversations/{conversation_id}/respond")
def respond_to_chat_request(
    conversation_id: str,
    decision: ChatDecision,
    user=Depends(require_roles("professional")),
):
    if not CONVERSATION_ID.fullmatch(conversation_id):
        raise HTTPException(404, "Conversation not found")
    conversation_ref = conversations.document(conversation_id)
    now = datetime.now(timezone.utc)

    @transactional
    def respond(transaction):
        snapshot = read_document(conversation_ref, transaction=transaction)
        professional_ref = users.document(user["uid"])
        profile_ref = profiles.document(user["uid"])
        professional_snapshot = read_document(professional_ref, transaction=transaction)
        profile_snapshot = read_document(profile_ref, transaction=transaction)
        if not snapshot.exists:
            raise HTTPException(404, "Conversation not found")
        if not _approved_professional(
            user["uid"],
            professional_snapshot.to_dict() or {},
            profile_snapshot.to_dict() or {},
        ):
            raise HTTPException(403, "Approved and verified professional required")
        data = snapshot.to_dict() or {}
        if data.get("professional_id") != user["uid"]:
            raise HTTPException(404, "Conversation not found")
        if (data.get("request_status") != "requested" or data.get("status") != "inactive"
                or decision.requested_at != _iso(data.get("requested_at"))):
            raise HTTPException(409, "This chat request is no longer waiting")
        request_status = "accepted" if decision.accept else "declined"
        status = "active" if decision.accept else "inactive"
        transaction.update(
            conversation_ref,
            {
                "request_status": request_status,
                "status": status,
                "responded_at": now,
                "updated_at": now,
            },
        )
        data.update(request_status=request_status, status=status)
        return _project(data, conversation_id)

    try:
        conversation = respond(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Could not update the chat request") from error

    return {"conversation": conversation}
