from datetime import datetime, timezone
from uuid import uuid4

from dbutils.communications import chat_dbutils


def register_conversation_events(sio):
    @sio.on("join_conversation")
    async def join_conversation(sid, data):
        if not isinstance(data, dict):
            return {"error": "Invalid conversation request"}

        conversation_id = data.get("conversation_id")
        user_id = data.get("user_id")
        if not isinstance(conversation_id, str) or not isinstance(user_id, str):
            return {"error": "Conversation and participant IDs are required"}
        participants = chat_dbutils.get_conversation_participants(conversation_id)
        if not conversation_id or not user_id or not participants:
            return {"error": "Conversation or participant not found"}
        if user_id not in participants:
            return {"error": "User is not a conversation participant"}

        room = f"conversation_{conversation_id}"
        await sio.enter_room(sid, room)
        messages = chat_dbutils.get_conversation_messages(conversation_id)
        return {"messages": messages}

    @sio.on("send_message")
    async def send_message(sid, data):
        if not isinstance(data, dict):
            return {"error": "Invalid message request"}

        conversation_id = data.get("conversation_id")
        message = data.get("message")
        sender_id = data.get("sender_id")
        receiver_id = data.get("receiver_id")
        message_id = data.get("message_id") or str(uuid4())
        if not all(
            isinstance(value, str) and value.strip()
            for value in (conversation_id, sender_id, receiver_id, message_id)
        ):
            return {"error": "Conversation, participants, and message ID are required"}
        if not isinstance(message, str) or not message.strip():
            return {"error": "Message cannot be empty"}
        if len(message) > 4000:
            return {"error": "Message cannot exceed 4000 characters"}
        if sender_id == receiver_id:
            return {"error": "Sender and receiver must be different users"}

        participants = chat_dbutils.get_conversation_participants(conversation_id)
        if not participants or set(participants) != {sender_id, receiver_id}:
            return {"error": "Sender and receiver must belong to this conversation"}

        room = f"conversation_{conversation_id}"
        message_data = {
            "conversation_id": conversation_id,
            "sender": sender_id,
            "message": message.strip(),
            "message_id": message_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "status": "SENT",
            "is_deleted": False,
        }
        try:
            stored_message, created = chat_dbutils.store_message(message_data)
        except ValueError as error:
            return {"error": str(error)}

        if created:
            await sio.emit("receive_message", stored_message, room=room)

        return {
            "status": "Message sent successfully",
            "message": stored_message,
            "duplicate": not created,
        }

    @sio.on("update_message")
    async def update_message(sid, data):
        if not isinstance(data, dict):
            return {"error": "Invalid message update"}
        conversation_id = data.get("conversation_id")
        message_id = data.get("message_id")
        new_message = data.get("new_message")
        if not conversation_id or not message_id or not isinstance(new_message, str):
            return {"error": "Conversation, message ID, and message are required"}
        if not new_message.strip() or len(new_message) > 4000:
            return {"error": "Updated message must contain 1 to 4000 characters"}
        if not any(
            message["message_id"] == message_id
            for message in chat_dbutils.get_conversation_messages(conversation_id)
        ):
            return {"error": "Message not found"}
        if not chat_dbutils.update_message(message_id, new_message.strip()):
            return {"error": "Message not found"}
        room = f"conversation_{conversation_id}"
        await sio.emit(
            "message_updated",
            {
                "conversation_id": conversation_id,
                "message_id": message_id,
                "new_message": new_message.strip(),
            },
            room=room,
        )
        return {"status": "Message updated successfully"}

    @sio.on("delete_message")
    async def delete_message(sid, data):
        if not isinstance(data, dict):
            return {"error": "Invalid message deletion"}
        conversation_id = data.get("conversation_id")
        message_id = data.get("message_id")
        if not conversation_id or not message_id:
            return {"error": "Conversation and message ID are required"}
        if not any(
            message["message_id"] == message_id
            for message in chat_dbutils.get_conversation_messages(conversation_id)
        ):
            return {"error": "Message not found"}
        if not chat_dbutils.delete_message(message_id):
            return {"error": "Message not found"}
        room = f"conversation_{conversation_id}"
        await sio.emit(
            "message_deleted",
            {
                "conversation_id": conversation_id,
                "message_id": message_id,
            },
            room=room,
        )
        return {"status": "Message deleted successfully"}

    @sio.on("message_status_update")
    async def message_status_update(sid, data):
        if not isinstance(data, dict):
            return {"error": "Invalid status update"}
        message_id = data.get("message_id")
        status = data.get("status")
        if not message_id or status not in {"SENT", "DELIVERED", "READ"}:
            return {"error": "Message ID and a valid status are required"}
        if not chat_dbutils.update_message_status(message_id, status):
            return {"error": "Message not found"}
        await sio.emit(
            "message_status_update",
            {"message_id": message_id, "status": status},
            room=sid,
        )
        return {"status": "Message status updated"}
