import re
from datetime import datetime
from time import monotonic
from starlette.concurrency import run_in_threadpool

from fastapi import HTTPException
from firebase_admin import firestore
from google.api_core.exceptions import GoogleAPICallError
from fastapi.security import HTTPAuthorizationCredentials

from firebase import db
from routes.auth import authorize_account, verified_identity
from routes.chat import get_conversation_data, _approved_professional, _project
from firestore_cursor import firestore_timestamp, parse_firestore_timestamp
from firestore_reads import read_document, read_scope, read_stream, transactional
from sockets.manager import DIRECTORY_ROOM, register_chat_invalidator, user_room


CONVERSATION_ID = re.compile(r"[a-f0-9]{64}\Z")
MESSAGE_ID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")
MAX_MESSAGE_LENGTH = 5000
HISTORY_PAGE_SIZE = 40
TYPING_AUTH_SECONDS = 20


class ChatEnded(Exception):
    pass


def _socket_user(token):
    if not isinstance(token, str) or not token:
        raise HTTPException(401, "Firebase ID token required")
    claims = verified_identity(
        HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    )
    return authorize_account(claims, fresh=True)


def _message(data, message_id):
    result = {**data, "message_id": message_id}
    created_at = result.get("created_at")
    result["created_at"] = firestore_timestamp(created_at) if isinstance(created_at, datetime) else created_at
    return result


def _message_page(conversation_id, *, before=None, after=None, resume=False):
    messages = db.collection("conversations").document(conversation_id).collection("messages")
    direction = "ASCENDING" if after is not None else "DESCENDING"
    query = messages.order_by("created_at", direction=direction).order_by("__name__", direction=direction)
    cursor = after if after is not None else before
    if cursor is not None:
        if not isinstance(cursor, dict) or not isinstance(cursor.get("id"), str) or not MESSAGE_ID.fullmatch(cursor["id"]):
            raise ValueError("Invalid message cursor")
        timestamp = parse_firestore_timestamp(cursor.get("at"))
        if resume and after is not None:
            # Replay the equal-timestamp boundary so concurrent messages cannot fall through it.
            query = query.start_at({"created_at": timestamp})
        else:
            query = query.start_after({"created_at": timestamp, "__name__": messages.document(cursor["id"])})
    rows = list(read_stream(query.limit(HISTORY_PAGE_SIZE + 1)))
    more = len(rows) > HISTORY_PAGE_SIZE
    rows = rows[:HISTORY_PAGE_SIZE]
    if after is None:
        rows.reverse()
    return {"messages": [_message(row.to_dict() or {}, row.id) for row in rows], "has_more": more}


def _eligible_conversation(conversation_id, user):
    conversation = get_conversation_data(conversation_id)
    if not conversation or user["uid"] not in {conversation.get("user_id"), conversation.get("professional_id")}:
        return None, {"error": "Conversation not found"}
    if conversation.get("status") != "active" or conversation.get("request_status") != "accepted":
        return None, {"error": "The chat is not active", "request_status": conversation.get("request_status")}
    if not _approved_professional(conversation["professional_id"]):
        return None, {"error": "Professional is not eligible for chat"}
    client = read_document(db.collection("users").document(conversation["user_id"])).to_dict() or {}
    if client.get("role") != "user" or client.get("account_status") != "active":
        return None, {"error": "Member account is not active"}
    return conversation, None


def register_chat_events(sio):
    # Each socket joins at most one chat. The user notification room is separate.
    joined = {}
    authorization = {}
    last_typing = {}
    invalidation_version = 0

    async def leave(sid):
        previous = joined.pop(sid, None)
        last_typing.pop(sid, None)
        if previous is not None:
            conversation_id, _ = previous
            if not any(value[0] == conversation_id for value in joined.values()):
                authorization.pop(conversation_id, None)
            await sio.leave_room(sid, f"conversation:{conversation_id}")

    async def invalidate(conversation_id=None, uid=None, account=None):
        nonlocal invalidation_version
        invalidation_version += 1
        for sid, (cid, participants) in list(joined.items()):
            if conversation_id == cid:
                await leave(sid)
            elif uid in participants:
                authorization.pop(cid, None)
                expected_role = "user" if uid == participants[0] else "professional"
                if account is None or account["status"] != "active" or account["role"] != expected_role:
                    await leave(sid)
                    await sio.emit("chat_access_changed", {"conversation_id": cid}, to=sid)

    register_chat_invalidator(invalidate)

    @sio.event
    async def connect(sid, environ, auth=None):
        try:
            with read_scope("socket.authentication"):
                user = await run_in_threadpool(_socket_user, auth.get("token") if isinstance(auth, dict) else None)
            await sio.save_session(sid, user)
            await sio.enter_room(sid, user_room(user["uid"]))
            await sio.enter_room(sid, DIRECTORY_ROOM)
            return True
        except HTTPException:
            return False

    @sio.event
    async def disconnect(sid, *_):
        await leave(sid)

    async def history(sid, payload, *, joining):
        if not isinstance(payload, dict):
            return {"error": "Invalid conversation request"}
        conversation_id = payload.get("conversation_id")
        if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
            return {"error": "Invalid conversation ID"}
        before, after = payload.get("before"), payload.get("after")
        if before is not None and after is not None:
            return {"error": "Invalid message cursor"}
        user = await sio.get_session(sid)
        version = invalidation_version
        try:
            with read_scope("chat.history"):
                conversation, error = await run_in_threadpool(_eligible_conversation, conversation_id, user)
                if error:
                    return error
                if joining:
                    await leave(sid)
                    if version != invalidation_version:
                        return {"error": "Conversation authorization changed. Reconnect and try again."}
                    participants = (conversation["user_id"], conversation["professional_id"])
                    joined[sid] = (conversation_id, participants)
                    authorization[conversation_id] = (participants, monotonic() + TYPING_AUTH_SECONDS)
                    await sio.enter_room(sid, f"conversation:{conversation_id}")
                elif joined.get(sid, (None,))[0] != conversation_id:
                    return {"error": "Join the conversation first"}
                page = await run_in_threadpool(_message_page, conversation_id, before=before, after=after, resume=joining)
                if joined.get(sid, (None,))[0] != conversation_id:
                    return {"error": "Conversation authorization changed. Reconnect and try again."}
        except (ValueError, TypeError, OverflowError):
            return {"error": "Invalid message cursor"}
        except GoogleAPICallError:
            return {"error": "Could not load chat history"}
        return {**page, "conversation": _project(conversation, conversation_id)}

    @sio.on("join_conversation")
    async def join_conversation(sid, payload):
        return await history(sid, payload, joining=True)

    @sio.on("conversation_history")
    async def conversation_history(sid, payload):
        return await history(sid, payload, joining=False)

    @sio.on("send_message")
    async def send_message(sid, payload):
        if not isinstance(payload, dict):
            return {"error": "Invalid message request"}
        conversation_id = payload.get("conversation_id")
        message_id = payload.get("message_id")
        text = payload.get("message")
        if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
            return {"error": "Invalid conversation ID"}
        if not isinstance(message_id, str) or not MESSAGE_ID.fullmatch(message_id):
            return {"error": "Invalid message ID"}
        if not isinstance(text, str) or not text.strip() or len(text.strip()) > MAX_MESSAGE_LENGTH:
            return {"error": "Message must contain 1 to 5000 characters"}

        user = await sio.get_session(sid)
        conversation_ref = db.collection("conversations").document(conversation_id)
        message_ref = conversation_ref.collection("messages").document(message_id)
        text = text.strip()

        @transactional
        def persist(transaction):
            conversation_snapshot = read_document(conversation_ref, transaction=transaction)
            if not conversation_snapshot.exists:
                raise ValueError("Conversation not found")
            conversation = conversation_snapshot.to_dict() or {}
            if user["uid"] not in {
                conversation.get("user_id"),
                conversation.get("professional_id"),
            }:
                raise PermissionError("Conversation participant required")
            if conversation.get("status") != "active" or conversation.get("request_status") != "accepted":
                if conversation.get("request_status") == "ended":
                    raise ChatEnded
                raise ValueError("The chat is not active")
            client_ref = db.collection("users").document(conversation.get("user_id", ""))
            professional_ref = db.collection("users").document(conversation.get("professional_id", ""))
            profile_ref = db.collection("professional_profiles").document(conversation.get("professional_id", ""))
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
                or not professional_snapshot.exists
                or not _approved_professional(
                    conversation.get("professional_id", ""),
                    professional,
                    profile,
                )
            ):
                raise PermissionError("Conversation participants must remain eligible")
            existing_snapshot = read_document(message_ref, transaction=transaction)
            if existing_snapshot.exists:
                existing = existing_snapshot.to_dict() or {}
                if existing.get("sender") != user["uid"] or existing.get("message") != text:
                    raise ValueError("Message ID has already been used")
                return _message(existing, message_id), False

            data = {
                "conversation_id": conversation_id,
                "sender": user["uid"],
                "message": text,
                "created_at": firestore.SERVER_TIMESTAMP,
                "status": "SENT",
                "is_deleted": False,
            }
            transaction.create(message_ref, data)
            return _message({**data, "created_at": datetime.now().astimezone()}, message_id), True

        try:
            transaction = db.transaction()
            with read_scope("chat.messaging"):
                stored, created = await run_in_threadpool(persist, transaction)
            if created:
                stored["created_at"] = firestore_timestamp(transaction.commit_time)
        except ChatEnded:
            return {"error": "The chat has ended", "request_status": "ended"}
        except PermissionError as error:
            return {"error": str(error)}
        except ValueError as error:
            return {"error": str(error)}
        except GoogleAPICallError:
            return {"error": "Could not save your message"}

        if created:
            await sio.emit("receive_message", stored, room=f"conversation:{conversation_id}")
        return {
            "status": "Message sent successfully",
            "message": stored,
            "duplicate": not created,
        }

    async def relay_typing(sid, payload, event):
        if not isinstance(payload, dict):
            return
        conversation_id = payload.get("conversation_id")
        if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
            return
        membership = joined.get(sid)
        if not membership or membership[0] != conversation_id:
            return
        now = monotonic()
        events = last_typing.setdefault(sid, {})
        if now - events.get(event, float("-inf")) < 0.5:
            return
        events[event] = now
        user = await sio.get_session(sid)
        cached = authorization.get(conversation_id)
        if not cached or cached[1] <= now:
            version = invalidation_version
            try:
                with read_scope("chat.typing"):
                    conversation, error = await run_in_threadpool(_eligible_conversation, conversation_id, user)
            except GoogleAPICallError:
                return
            if error:
                await invalidate(conversation_id=conversation_id)
                return
            if version != invalidation_version or joined.get(sid) != membership:
                return
            participants = (conversation["user_id"], conversation["professional_id"])
            if participants != membership[1]:
                await invalidate(conversation_id=conversation_id)
                return
            authorization[conversation_id] = (participants, monotonic() + TYPING_AUTH_SECONDS)
        if joined.get(sid) != membership:
            return
        await sio.emit(
            event,
            {"sender": user["uid"]},
            room=f"conversation:{conversation_id}",
            skip_sid=sid,
        )

    @sio.on("typing")
    async def typing(sid, payload):
        await relay_typing(sid, payload, "typing")

    @sio.on("stop_typing")
    async def stop_typing(sid, payload):
        await relay_typing(sid, payload, "stop_typing")
