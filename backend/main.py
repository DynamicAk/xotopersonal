from contextlib import asynccontextmanager
import asyncio
import logging
from firestore_reads import flush_read_estimates, read_scope
import os
import socketio
import time
import uuid
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.middleware.cors import CORSMiddleware

# Our backend modules
from routes.auth import router as auth_router, users_router
from routes.chat import router as chat_router
from routes.session_rtc import router as session_rtc_router
from routes.sessions import router as sessions_router
from routes.scheduled import router as scheduled_router
from routes.professionals import router as professionals_router
from routes.presence import router as presence_router
from routes.storage import router as storage_router
from routes.conversation_routes import conversation_router
from routes.payments import router as payments_router, webhook_router as payments_webhook_router
from sockets.conversation_events import register_conversation_events
from sockets.user_events import register_user_events
from sockets.chat_events import register_chat_events
from sockets.manager import configure, start_change_feeds


logger = logging.getLogger("xoto.http")
runtime_environment = os.getenv("XOTO_ENV", "development").strip().lower()
if runtime_environment not in {"development", "test", "production"}:
    raise RuntimeError("XOTO_ENV must be development, test, or production")

configured_origins = os.getenv("ALLOWED_ORIGINS")
if runtime_environment == "production" and not configured_origins:
    raise RuntimeError("ALLOWED_ORIGINS must be configured in production")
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
if not allowed_origins:
    raise RuntimeError("ALLOWED_ORIGINS must contain at least one origin")
for origin in allowed_origins:
    parsed_origin = urlsplit(origin)
    if (
        parsed_origin.scheme not in {"http", "https"}
        or not parsed_origin.netloc
        or parsed_origin.path
        or parsed_origin.query
        or parsed_origin.fragment
        or parsed_origin.username
        or parsed_origin.password
        or (runtime_environment == "production" and parsed_origin.scheme != "https")
    ):
        raise RuntimeError("ALLOWED_ORIGINS must contain exact origins; production origins must use HTTPS")


# FastAPI initialization
@asynccontextmanager
async def lifespan(_app):
    stop = start_change_feeds()

    async def log_read_estimates():
        while True:
            await asyncio.sleep(60)
            flush_read_estimates()

    reporting = asyncio.create_task(log_read_estimates())
    try:
        yield
    finally:
        reporting.cancel()
        await asyncio.gather(reporting, return_exceptions=True)
        await stop()
        flush_read_estimates()


fastapi_app = FastAPI(title="Xoto Backend", lifespan=lifespan)


@fastapi_app.exception_handler(HTTPException)
async def log_rejected_request(request: Request, exc: HTTPException):
    # Access logs show only the status code; log why a request was refused so
    # 4xx/5xx responses (for example 409 on POST /sessions) can be diagnosed.
    if exc.status_code >= 400 and exc.status_code != 401 and isinstance(exc.detail, str):
        logger.warning("%s %s -> %s: %s", request.method, request.url.path, exc.status_code, exc.detail)
    return await http_exception_handler(request, exc)

fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)


@fastapi_app.middleware("http")
async def log_http_request(request, call_next):
    request_id = str(uuid.uuid4())
    started = time.perf_counter()
    try:
        with read_scope(request=request):
            response = await call_next(request)
    except Exception:
        route = request.scope.get("route")
        route_path = getattr(route, "path", "unmatched")
        logger.exception(
            "request_id=%s method=%s route=%s failed",
            request_id,
            request.method,
            route_path,
        )
        raise
    route = request.scope.get("route")
    route_path = getattr(route, "path", "unmatched")
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    logger.info(
        "request_id=%s method=%s route=%s status=%s duration_ms=%s",
        request_id,
        request.method,
        route_path,
        response.status_code,
        duration_ms,
    )
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if runtime_environment == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response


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
fastapi_app.include_router(scheduled_router)
fastapi_app.include_router(session_rtc_router)
fastapi_app.include_router(professionals_router)
fastapi_app.include_router(presence_router)
fastapi_app.include_router(chat_router)
fastapi_app.include_router(payments_router)
fastapi_app.include_router(payments_webhook_router)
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
