from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from dbutils.communications import chat_dbutils


conversation_router = APIRouter(prefix="/chat", tags=["Chat"])


class DirectConversationInput(BaseModel):
    user_id: str
    peer_id: str


@conversation_router.get("/users")
async def list_users():
    return {"users": chat_dbutils.list_test_accounts()}


@conversation_router.post("/conversations/direct")
async def get_or_create_direct_conversation(data: DirectConversationInput):
    try:
        conversation = chat_dbutils.create_direct_conversation(
            data.user_id, data.peer_id
        )
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return {"conversation": conversation}


@conversation_router.get("/conversations/{conversation_id}/messages")
async def list_conversation_messages(
    conversation_id: str, current_earliest_timestamp: str | None = None
):
    if not chat_dbutils.get_conversation(conversation_id):
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {
        "messages": chat_dbutils.get_conversation_messages(
            conversation_id, current_earliest_timestamp
        )
    }


@conversation_router.get("/message_status/{message_id}")
async def message_status(message_id: str):
    return {"status": chat_dbutils.get_message_status(message_id)}


@conversation_router.post("/update_message_status/{message_id}/{status}")
async def update_message_status(message_id: str, status: str):
    chat_dbutils.update_message_status(message_id, status)
    return {"status": "Message status updated"}


@conversation_router.get("/is_user_active/{user_id}")
async def is_user_active(user_id: str):
    return {"is_active": chat_dbutils.is_user_active(user_id)}


@conversation_router.post("/get_unread_count/{user_id}")
async def get_unread_count(user_id: str):
    return {"unread_count": chat_dbutils.get_unread_count(user_id)}


@conversation_router.get("/get_conversation_messages/{conversation_id}")
async def get_conversation_messages(conversation_id: str, current_earliest_timestamp: str = None):
    if not chat_dbutils.get_conversation(conversation_id):
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {
        "messages": chat_dbutils.get_conversation_messages(
            conversation_id, current_earliest_timestamp
        )
    }

