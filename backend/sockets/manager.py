_server = None


def configure(server):
    global _server
    _server = server


def user_room(user_id: str) -> str:
    return f"user:{user_id}"


async def emit_to_user(user_id: str, event: str, payload: dict):
    if _server is None:
        raise RuntimeError("Socket.IO server is not configured")
    await _server.emit(event, payload, room=user_room(user_id))