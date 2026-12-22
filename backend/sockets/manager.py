import asyncio
import logging
from datetime import datetime, timedelta, timezone
from threading import Lock

from firebase_admin import db as rtdb
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase import app, db
from account_cache import invalidate_account
from firestore_reads import read_scope, record_reads

_server = None
_chat_invalidator = None
logger = logging.getLogger(__name__)
DIRECTORY_ROOM = "professional-directory"
PROFILE_FIELDS = (
    "display_name", "title", "photo_file_id", "companion_id", "is_therapist",
    "audio_call_enabled", "video_call_enabled", "verification_status",
)


def configure(server):
    global _server
    _server = server


def register_chat_invalidator(callback):
    global _chat_invalidator
    _chat_invalidator = callback


def user_room(user_id: str) -> str:
    return f"user:{user_id}"


def user_connected(user_id: str) -> bool:
    return _server is not None and any(
        _server.manager.get_participants("/", user_room(user_id))
    )


async def emit_to_user(user_id: str, event: str, payload: dict):
    if _server is None:
        raise RuntimeError("Socket.IO server is not configured")
    await _server.emit(event, payload, room=user_room(user_id))


def start_change_feeds():
    """Relay committed session changes from every writer, including the worker."""
    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()
    availability_queue = asyncio.Queue()

    def enqueue(target, value):
        if not loop.is_closed():
            loop.call_soon_threadsafe(target.put_nowait, value)

    async def relay():
        while True:
            participants, event, payload = await queue.get()
            try:
                if event == "invalidate_chat":
                    if _chat_invalidator is not None:
                        await _chat_invalidator(**payload)
                elif participants is None:
                    await _server.emit(event, payload, room=DIRECTORY_ROOM)
                else:
                    for uid in participants:
                        if isinstance(uid, str):
                            await emit_to_user(uid, event, payload)
            except Exception:
                logger.exception("Could not emit Firestore change")

    async def mirror_availability():
        if not app.options.get("databaseURL"):
            return
        reference = rtdb.reference("directory_availability", app=app)
        while True:
            updates = await availability_queue.get()
            while not availability_queue.empty():
                updates.update(availability_queue.get_nowait())
            try:
                await asyncio.to_thread(reference.update, updates)
            except Exception:
                logger.exception("Could not publish directory availability")
                await asyncio.sleep(5)
                # Merge newer changes over the failed batch before retrying.
                while not availability_queue.empty():
                    updates.update(availability_queue.get_nowait())
                availability_queue.put_nowait(updates)

    def session_state(data):
        additional = data.get("additional_data") or {}
        return (
            data.get("status"), additional.get("payment_status"),
            additional.get("refund_manual_review") is True,
            data.get("started_at"), data.get("call_ends_at") or data.get("scheduled_call_ends_at"),
        )

    def publish_session(snapshot, data, state):
        client = data.get("client_id")
        professional = data.get("professional_id")
        payload = {"session_id": snapshot.id, "status": state[0], "payment_status": state[1]}
        if state[0] == "requested":
            requested_at = data.get("requested_at")
            enqueue(queue, ((professional,), "voice_call_request", {
                "session_id": snapshot.id,
                "requested_at": requested_at.isoformat() if isinstance(requested_at, datetime) else requested_at,
            }))
            enqueue(queue, ((client,), "voice_call_status", payload))
        else:
            enqueue(queue, ((client, professional), "voice_call_status", payload))

    def chat_state(data):
        return data.get("status"), data.get("request_status"), data.get("requested_at")

    def publish_chat(snapshot, data, state):
        if state[0] != "active" or state[1] != "accepted":
            enqueue(queue, (None, "invalidate_chat", {"conversation_id": snapshot.id}))
        client = data.get("user_id")
        professional = data.get("professional_id")
        requested_at = state[2]
        timestamp = requested_at.isoformat() if isinstance(requested_at, datetime) else requested_at
        if state[1] == "requested":
            enqueue(queue, ((professional,), "chat_request", {
                "conversation_id": snapshot.id,
                "requester_id": client,
                "requested_at": timestamp,
            }))
        else:
            enqueue(queue, ((client, professional), "chat_status", {
                "conversation_id": snapshot.id,
                "status": state[0],
                "request_status": state[1],
                "requested_at": timestamp,
            }))

    previous_profiles = {}
    previous_availability = {}
    previous_accounts = {}
    published = {}
    directory_lock = Lock()

    def update_availability(ids):
        if not app.options.get("databaseURL"):
            return
        updates = {}
        for uid in ids:
            state = previous_availability.get(uid) if uid in previous_accounts else None
            if state == published.get(uid):
                continue
            if state is None:
                published.pop(uid, None)
                updates[uid] = None
            else:
                published[uid] = state
                updates[uid] = {"available": state[0], "busy": state[1]}
        if updates:
            enqueue(availability_queue, updates)

    listener_started = set()

    def count_listener(name, documents, changes):
        with read_scope(f"listener.{name}"):
            if name not in listener_started:
                listener_started.add(name)
                record_reads("initial_documents", len(documents))
            else:
                record_reads("changed_documents", len(changes))

    def profile_changes(documents, changes, _read_time):
        with directory_lock:
            count_listener("professional_profiles", documents, changes)
            process_profiles(changes)

    def process_profiles(changes):
        changed = False
        affected = set()
        for change in changes:
            snapshot = change.document
            uid = snapshot.id
            affected.add(uid)
            if change.type.name == "REMOVED":
                changed |= uid in previous_profiles
                previous_profiles.pop(uid, None)
                enqueue(queue, (None, "invalidate_chat", {"uid": uid}))
                previous_availability.pop(uid, None)
                continue
            data = snapshot.to_dict()
            public = tuple(data.get(key) for key in PROFILE_FIELDS)
            changed |= previous_profiles.get(uid) != public
            previous_profiles[uid] = public
            state = (data.get("availability_status") == "available", bool(data.get("reservation")))
            if data.get("verification_status") != "verified":
                previous_availability.pop(uid, None)
                enqueue(queue, (None, "invalidate_chat", {"uid": uid}))
            elif not any(c in uid for c in "/.#$[]"):
                previous_availability[uid] = state
        update_availability(affected)
        if changed:
            enqueue(queue, (None, "directory_changed", {}))

    def account_changes(documents, changes, _read_time):
        with directory_lock:
            count_listener("active_professionals", documents, changes)
            process_accounts(changes)

    def process_accounts(changes):
        changed = False
        for change in changes:
            snapshot = change.document
            invalidate_account(snapshot.id)
            if change.type.name == "REMOVED":
                enqueue(queue, (None, "invalidate_chat", {"uid": snapshot.id}))
                changed |= snapshot.id in previous_accounts
                previous_accounts.pop(snapshot.id, None)
                continue
            name = snapshot.to_dict().get("display_name")
            changed |= snapshot.id not in previous_accounts or previous_accounts[snapshot.id] != name
            previous_accounts[snapshot.id] = name
        update_availability(change.document.id for change in changes)
        if changed:
            enqueue(queue, (None, "directory_changed", {}))

    def account_state(data):
        return data.get("role"), data.get("account_status"), data.get("permissions")

    def publish_account(snapshot, _data, state):
        invalidate_account(snapshot.id)
        enqueue(queue, (None, "invalidate_chat", {
            "uid": snapshot.id, "account": {"role": state[0], "status": state[1]},
        }))

    def remove_account(snapshot):
        invalidate_account(snapshot.id)
        enqueue(queue, (None, "invalidate_chat", {"uid": snapshot.id}))

    async def rotate_feed(collection, project_state, publish, recovery_event=None, on_remove=None):
        previous = {}
        watch_lock = Lock()

        def process(changes):
            with watch_lock:
                for change in changes:
                    if change.type.name == "REMOVED":
                        if on_remove is not None:
                            on_remove(change.document)
                        continue
                    snapshot = change.document
                    old = previous.get(snapshot.id)
                    if old and snapshot.update_time <= old[0]:
                        continue
                    data = snapshot.to_dict()
                    state = project_state(data)
                    previous[snapshot.id] = (snapshot.update_time, state)
                    if not old or old[1] != state:
                        publish(snapshot, data, state)

        # Keep the existing stream until the replacement has delivered its first
        # snapshot. The overlap and document versions make the handoff lossless.
        current = replacement = None
        needs_sync = True
        try:
            while True:
                cutoff = datetime.now(timezone.utc) - timedelta(seconds=30)
                ready = asyncio.Event()

                def callback(documents, changes, _read_time, ready=ready):
                    with read_scope(f"listener.{collection}"):
                        if not getattr(ready, "received_snapshot", False):
                            ready.received_snapshot = True
                            record_reads("initial_documents", len(documents))
                        else:
                            record_reads("changed_documents", len(changes))
                    process(changes)
                    loop.call_soon_threadsafe(ready.set)

                try:
                    if current is not None:
                        with read_scope(f"listener.{collection}"):
                            record_reads("listener_restarts")
                    replacement = (
                        db.collection(collection)
                        .where(filter=FieldFilter("updated_at", ">=", cutoff))
                        .on_snapshot(callback)
                    )
                    await asyncio.wait_for(ready.wait(), timeout=30)
                except Exception:
                    needs_sync = True
                    logger.exception("Could not start Firestore change feed: collection=%s", collection)
                    if replacement:
                        await asyncio.to_thread(replacement.unsubscribe)
                        replacement = None
                    await asyncio.sleep(5)
                    continue
                needs_sync |= current is not None and not current.is_active
                if current:
                    await asyncio.to_thread(current.unsubscribe)
                current, replacement = replacement, None
                with watch_lock:
                    old_ids = [key for key, (version, _) in previous.items() if version < cutoff]
                    for key in old_ids:
                        del previous[key]
                if needs_sync and recovery_event:
                    enqueue(queue, (None, recovery_event, {}))
                needs_sync = False
                # Check local stream health without issuing a database query.
                for _ in range(20):
                    await asyncio.sleep(30)
                    if not current.is_active:
                        break
        finally:
            await asyncio.gather(*(
                asyncio.to_thread(watch.unsubscribe) for watch in (current, replacement) if watch
            ))

    watches = [
        db.collection("professional_profiles")
        .where(filter=FieldFilter("approval_status", "==", "approved")).on_snapshot(profile_changes),
        db.collection("users").where(filter=FieldFilter("role", "==", "professional"))
        .where(filter=FieldFilter("account_status", "==", "active")).on_snapshot(account_changes),
    ]
    tasks = [
        asyncio.create_task(relay()),
        asyncio.create_task(mirror_availability()),
        asyncio.create_task(rotate_feed("service_sessions", session_state, publish_session, "session_sync_required")),
        asyncio.create_task(rotate_feed("conversations", chat_state, publish_chat, "chat_sync_required")),
        asyncio.create_task(rotate_feed("users", account_state, publish_account, on_remove=remove_account)),
    ]

    async def stop():
        try:
            await asyncio.gather(*(asyncio.to_thread(watch.unsubscribe) for watch in watches))
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    return stop
