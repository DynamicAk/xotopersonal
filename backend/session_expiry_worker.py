"""Durable polling worker for paid-call expiry and stale Cashfree payments."""

import asyncio
import logging
import os
import time
from threading import Thread
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from google.api_core.exceptions import GoogleAPICallError
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase import db
from firestore_reads import flush_read_estimates, read_scope, read_stream
from routes.payments import _process_payment_refund, _refresh_payment_from_cashfree
from session_jobs import (
    due_accepted_session_ids,
    due_call_ids,
    due_requested_session_ids,
    expire_waiting_session,
    expire_due_call,
)
from agora_webhook_utils import kick_channel_participants

from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

logger = logging.getLogger("xoto.session_worker")
payments = db.collection("payments")
_legacy_refund_cursor = None
_next_legacy_refund_scan = 0.0


def _positive_int(name: str, default: int) -> int:
    value = os.getenv(name, str(default))
    try:
        parsed = int(value)
    except ValueError as error:
        raise RuntimeError(f"{name} must be a positive integer") from error
    if parsed < 1:
        raise RuntimeError(f"{name} must be a positive integer")
    return parsed

def _kick_participants(
    kick_info: dict,
    app_id: str,
    customer_id: str,
    customer_secret: str,
) -> bool:
    """Remove participants from the Agora channel after a paid call ends.

    Agora's per-user kick requires a numeric UID, but Xoto joins with string
    Firebase UIDs, so a channel-level one-time kick (time=0) is used instead;
    the channel name is a per-session hash, so only this call is affected.
    Committed status changes are relayed by the Socket.IO Firestore feed.
    """
    channel_name = kick_info.get("meeting_ref")
    if not channel_name:
        logger.error(
            "Agora disconnect skipped: session_id=%s reason=missing_channel",
            kick_info.get("session_id", "unknown"),
        )
        return False
    try:
        kicked = asyncio.run(
            kick_channel_participants(
                app_id, customer_id, customer_secret, channel_name
            )
        )
    except Exception:
        logger.exception(
            "Agora disconnect request failed: session_id=%s channel=%s",
            kick_info.get("session_id", "unknown"),
            channel_name,
        )
        return False
    if kicked:
        logger.info(
            "Agora disconnected participants: session_id=%s channel=%s",
            kick_info.get("session_id", "unknown"),
            channel_name,
        )
    else:
        logger.error(
            "Agora did not confirm disconnect: session_id=%s channel=%s",
            kick_info.get("session_id", "unknown"),
            channel_name,
        )
    return kicked


def _expire_calls(batch_size: int) -> int:
    completed = 0
    app_id = os.getenv("AGORA_APP_ID", "").strip()
    customer_id = os.getenv("AGORA_CUSTOMER_ID", "").strip()
    customer_secret = os.getenv("AGORA_CUSTOMER_SECRET", "").strip()

    due_sessions = due_call_ids(batch_size)
    if due_sessions and not (app_id and customer_id and customer_secret):
        logger.error(
            "Agora disconnect is not configured: due_calls=%d; database status can be completed but participants may remain connected",
            len(due_sessions),
        )

    for session_id in due_sessions:
        try:
            kick_info = expire_due_call(session_id)
        except Exception:
            logger.exception(
                "Could not complete expired call in Firestore: session_id=%s",
                session_id,
            )
            continue
        if kick_info:
            completed += 1
            logger.info(
                "Paid call ended by worker: session_id=%s status=completed reason=duration_limit "
                "paid_minutes=%s duration_seconds=%s started_at=%s call_ends_at=%s",
                kick_info["session_id"],
                kick_info["duration_minutes"],
                kick_info["duration_seconds"],
                kick_info["started_at"].isoformat(),
                kick_info["call_ends_at"].isoformat(),
            )
            if app_id and customer_id and customer_secret:
                _kick_participants(
                    kick_info, app_id, customer_id, customer_secret
                )

    return completed

def _expire_sessions(batch_size: int) -> int:
    expired = 0
    for status, finder in (("requested", due_requested_session_ids),
                           ("accepted", due_accepted_session_ids)):
        for session_id in finder(batch_size):
            try:
                if expire_waiting_session(session_id, expected_status=status):
                    expired += 1
            except Exception:
                logger.exception("Session expiry failed: session_id=%s", session_id)
    return expired


def _reconcile_payments(batch_size: int, age_seconds: int) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=age_seconds)
    query = (
        payments.where(filter=FieldFilter("payment_status", "in", ["pending", "failed"]))
        .where(filter=FieldFilter("updated_at", "<=", cutoff))
        .order_by("updated_at")
        .limit(batch_size)
    )
    stale_payments = list(read_stream(query))
    if not stale_payments:
        return 0
    with ThreadPoolExecutor(max_workers=min(5, len(stale_payments))) as executor:
        jobs = {
            executor.submit(run_worker_read, "payments", _refresh_payment_from_cashfree, snapshot.id, snapshot.to_dict()): snapshot.id
            for snapshot in stale_payments
        }
        refreshed = 0
        for job in as_completed(jobs):
            payment_id = jobs[job]
            try:
                job.result()
                refreshed += 1
            except (HTTPException, GoogleAPICallError):
                logger.exception(
                    "Stale payment reconciliation failed",
                    extra={"payment_id": payment_id},
                )
            except Exception:
                logger.exception(
                    "Unexpected payment reconciliation error",
                    extra={"payment_id": payment_id},
                )
        return refreshed


def _reconcile_refunds(batch_size: int) -> int:
    now = datetime.now(timezone.utc)
    due_query = (
        payments.where(filter=FieldFilter("payment_status", "==", "refund_pending"))
        .where(filter=FieldFilter("refund_next_attempt_at", "<=", now))
        .order_by("refund_next_attempt_at")
        .limit(batch_size)
    )
    due = {snapshot.id: snapshot for snapshot in read_stream(due_query)}

    global _legacy_refund_cursor, _next_legacy_refund_scan
    if time.monotonic() >= _next_legacy_refund_scan:
        legacy_query = (
            payments.where(filter=FieldFilter("payment_status", "==", "refund_pending"))
            .order_by("__name__")
            .limit(batch_size)
        )
        if _legacy_refund_cursor is not None:
            legacy_query = legacy_query.start_after(_legacy_refund_cursor)
        legacy_page = list(read_stream(legacy_query))
        for snapshot in legacy_page:
            data = snapshot.to_dict() or {}
            if not data.get("refund_next_attempt_at") and not data.get("refund_manual_review"):
                due[snapshot.id] = snapshot
        _legacy_refund_cursor = legacy_page[-1] if len(legacy_page) == batch_size else None
        if _legacy_refund_cursor is None:
            _next_legacy_refund_scan = time.monotonic() + 900

    if not due:
        return 0
    with ThreadPoolExecutor(max_workers=min(5, len(due))) as executor:
        jobs = {
            executor.submit(run_worker_read, "refunds", _process_payment_refund, payment_id): payment_id
            for payment_id in due
        }
        completed = 0
        for job in as_completed(jobs):
            payment_id = jobs[job]
            try:
                job.result()
                completed += 1
            except (HTTPException, GoogleAPICallError):
                logger.exception("Cashfree refund reconciliation failed: payment_id=%s", payment_id)
            except Exception:
                logger.exception("Unexpected refund reconciliation error: payment_id=%s", payment_id)
        return completed


def run_worker_read(name, operation, *args):
    with read_scope(f"worker.{name}"):
        return operation(*args)


def _run_periodic(name, interval, batch_size, job):
    logger.info("Session worker job started: job=%s interval=%ss", name, interval)
    last_heartbeat = time.monotonic()
    while True:
        started = time.monotonic()
        try:
            with read_scope(f"worker.{name}"):
                completed = job()
            if completed:
                logger.info("Session worker job completed: job=%s count=%d", name, completed)
            if name == "call_expiry" and time.monotonic() - last_heartbeat >= 60:
                logger.info("Session expiry worker heartbeat: call expiry scan completed; poll_seconds=%s", interval)
                last_heartbeat = time.monotonic()
                flush_read_estimates()
        except Exception:
            logger.exception("Session worker job failed: job=%s", name)
            completed = 0
        # Drain batches promptly without allowing a failing query to spin.
        delay = 1 if completed >= batch_size else interval
        time.sleep(max(1, delay - (time.monotonic() - started)))


def run_worker() -> None:
    batch_size = min(_positive_int("SESSION_WORKER_BATCH_SIZE", 50), 200)
    payment_age = _positive_int("SESSION_RECONCILIATION_AGE_SECONDS", 300)
    call_interval = min(_positive_int("SESSION_WORKER_POLL_SECONDS", 30), 60)
    jobs = [
        ("call_expiry", call_interval, lambda: _expire_calls(batch_size)),
        ("session_expiry", _positive_int("SESSION_EXPIRY_SCAN_SECONDS", 60),
         lambda: _expire_sessions(batch_size)),
    ]
    if os.getenv("CASHFREE_CLIENT_ID", "").strip() and os.getenv("CASHFREE_CLIENT_SECRET", "").strip():
        jobs.extend([
            ("payments", _positive_int("PAYMENT_RECONCILIATION_SECONDS", 300),
             lambda: _reconcile_payments(batch_size, payment_age)),
            ("refunds", _positive_int("REFUND_RECONCILIATION_SECONDS", 120),
             lambda: _reconcile_refunds(batch_size)),
        ])
    # External Cashfree calls cannot delay paid-call expiry scans.
    workers = [Thread(target=_run_periodic, args=(name, interval, batch_size, job), daemon=True)
               for name, interval, job in jobs]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join()


if __name__ == "__main__":
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    run_worker()
