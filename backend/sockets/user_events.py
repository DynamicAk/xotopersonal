from dbutils.communications import chat_dbutils

def register_user_events(sio):


    @sio.event
    async def connect(sid, environ, auth):
        '''
        TODO:
        1. Implement authentication and authorization logic.
        '''
        print(f"Client connected: {sid}")



    @sio.event
    async def disconnect(sid, reason=None):
        print(f"Client disconnected: {sid}")



    # Typing indicator
    @sio.on("typing")
    async def typing(sid, data):
        conversation_id = data["conversation_id"]
        room = f"conversation_{conversation_id}"

        await sio.emit("typing", {"sender": sid}, room=room, skip_sid=sid)

    @sio.on("stop_typing")
    async def stop_typing(sid, data):
        conversation_id = data["conversation_id"]
        room = f"conversation_{conversation_id}"

        await sio.emit("stop_typing", {"sender": sid}, room=room, skip_sid=sid)

    @sio.on("user_active_status_change")
    async def user_active_status_change(sid, data):
        user_id = data["user_id"]
        is_active = data["is_active"]
        # conversation_id = data["conversation_id"]

        # Update the user's active status in the database
        chat_dbutils.update_user_active_status(user_id, is_active)

        # Notify all connected clients about the user's active status change
        await sio.emit(
            "user_active_status_change",
            {"user_id": user_id, "is_active": is_active},
            skip_sid=sid,
        )

