import re
from datetime import datetime

from fastapi import HTTPException
from firebase_admin import firestore
from google.api_core.exceptions import GoogleAPICallError
from fastapi.security import HTTPAuthorizationCredentials

from firebase import db
from routes.auth import current_user, verified_identity
from routes.chat import get_conversation_data, _approved_professional
from sockets.manager import DIRECTORY_ROOM, user_room


CONVERSATION_ID = re.compile(r"[a-f0-9]{64}\Z")
MESSAGE_ID = re.compile(r"[A-Za-z0-9_-]{1,128}\Z")
MAX_MESSAGE_LENGTH = 5000


class ChatEnded(Exception):
    pass


def _socket_user(token):
    if not isinstance(token, str) or not token:
        raise HTTPException(401, "Firebase ID token required")
    claims = verified_identity(
        HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    )
    return current_user(claims)


def _iso(value):
    return value.isoformat() if isinstance(value, datetime) else value


def _message(data, message_id):
    result = {**data, "message_id": message_id}
    result["created_at"] = _iso(result.get("created_at"))
    return result


def register_chat_events(sio):
    @sio.event
    async def connect(sid, environ, auth=None):
        try:
            user = _socket_user(auth.get("token") if isinstance(auth, dict) else None)
            await sio.save_session(sid, user)
            await sio.enter_room(sid, user_room(user["uid"]))
            return True
        except HTTPException:
            return False

    @sio.on("join_conversation")
    async def join_conversation(sid, payload):
        if not isinstance(payload, dict):
            return {"error": "Invalid conversation request"}
        conversation_id = payload.get("conversation_id")
        if not isinstance(conversation_id, str) or not CONVERSATION_ID.fullmatch(conversation_id):
            return {"error": "Invalid conversation ID"}
        user = await sio.get_session(sid)
        try:
            conversation = get_conversation_data(conversation_id)
        except GoogleAPICallError:
            return {"error": "Could not load this conversation"}
        if not conversation or user["uid"] not in {
            conversation.get("user_id"),
            conversation.get("professional_id"),
        }:
            return {"error": "Conversation not found"}
        if conversation.get("status") != "active" or conversation.get("request_status") != "accepted":
            return {"error": "The chat is not active", "request_status": conversation.get("request_status")}
        try:
            if not _approved_professional(conversation.get("professional_id", "")):
                return {"error": "Professional is not eligible for chat"}
            client = db.collection("users").document(conversation.get("user_id", "")).get().to_dict() or {}
            if client.get("role") != "user" or client.get("account_status") != "active":
                return {"error": "Member account is not active"}
        except GoogleAPICallError:
            return {"error": "Could not verify the conversation participants"}

        await sio.enter_room(sid, f"conversation:{conversation_id}")
        history = (
            db.collection("conversations")
            .document(conversation_id)
            .collection("messages")
            .order_by("created_at", direction=firestore.Query.DESCENDING)
            .limit(100)
            .stream()
        )
        messages = [
            _message(snapshot.to_dict() or {}, snapshot.id)
            for snapshot in history
        ]
        messages.reverse()
        public_conversation = {
            "id": conversation_id,
            "conversation_id": conversation_id,
            "participants": [conversation.get("user_id"), conversation.get("professional_id")],
            "user_id": conversation.get("user_id"),
            "professional_id": conversation.get("professional_id"),
            "status": conversation.get("status"),
            "request_status": conversation.get("request_status"),
            "requested_at": _iso(conversation.get("requested_at")),
            "requester_name": conversation.get("requester_name"),
            "professional_name": conversation.get("professional_name"),
        }
        return {"conversation": public_conversation, "messages": messages}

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

        @firestore.transactional
        def persist(transaction):
            conversation_snapshot = conversation_ref.get(transaction=transaction)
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
            client_snapshot = client_ref.get(transaction=transaction)
            professional_snapshot = professional_ref.get(transaction=transaction)
            profile_snapshot = profile_ref.get(transaction=transaction)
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
            existing_snapshot = message_ref.get(transaction=transaction)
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
            stored, created = persist(db.transaction())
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
        user = await sio.get_session(sid)
        try:
            conversation = get_conversation_data(conversation_id)
        except GoogleAPICallError:
            return
        if not conversation or user["uid"] not in {
            conversation.get("user_id"),
            conversation.get("professional_id"),
        } or conversation.get("status") != "active" or conversation.get("request_status") != "accepted":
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
