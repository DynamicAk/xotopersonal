import os
import socketio

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Our backend modules
from routes.auth import router as auth_router, users_router
from routes.chat import router as chat_router
from routes.session_rtc import router as session_rtc_router
from routes.sessions import router as sessions_router
from routes.professionals import router as professionals_router
from routes.presence import router as presence_router
from routes.storage import router as storage_router
from routes.conversation_routes import conversation_router
from sockets.conversation_events import register_conversation_events
from sockets.user_events import register_user_events
from sockets.chat_events import register_chat_events
from sockets.manager import configure


# Allowed frontend origins
allowed_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,"
        "http://127.0.0.1:3000,"
        "http://localhost:5173,"
        "http://localhost:3123,"
        "http://127.0.0.1:3123,"
        "https://xoto.live,"
        "https://www.xoto.live",
    ).split(",")
    if origin.strip()
]


# FastAPI initialization
fastapi_app = FastAPI(title="Xoto Backend")

fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Socket.IO initialization
# Root endpoint
@fastapi_app.get("/")
async def root():
    return {"status": "Chat server running"}


# Backend health check
@fastapi_app.get("/health")
async def health():
    return {"status": "ok"}


# Register all API routes
fastapi_app.include_router(auth_router)
fastapi_app.include_router(users_router)
fastapi_app.include_router(sessions_router)
fastapi_app.include_router(session_rtc_router)
fastapi_app.include_router(professionals_router)
fastapi_app.include_router(presence_router)
fastapi_app.include_router(chat_router)
fastapi_app.include_router(storage_router)

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins=allowed_origins)
configure(sio)
register_chat_events(sio)
app = fastapi_app
if os.getenv("XOTO_ENABLE_DEMO_CHAT") == "1":
    fastapi_app.include_router(conversation_router)
    register_conversation_events(sio)
    register_user_events(sio)

app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
