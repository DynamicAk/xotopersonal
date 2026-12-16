"""Durable polling worker for paid-call expiry and stale Cashfree payments."""

import asyncio
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from google.api_core.exceptions import GoogleAPICallError
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase import db
from routes.payments import _process_payment_refund, _refresh_payment_from_cashfree
from session_jobs import (
    due_accepted_session_ids,
    due_call_ids,
    expire_accepted_session,
    expire_due_call,
)
from agora_webhook_utils import kick_channel_participants

from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

logger = logging.getLogger("xoto.session_worker")
payments = db.collection("payments")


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
    Socket notification is intentionally absent: the worker is a separate
    process without Socket.IO access, and the frontend polls status every
    few seconds and sees the change automatically.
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

def _expire_accepted_sessions(batch_size: int) -> int:
    expired = 0
    for session_id in due_accepted_session_ids(batch_size):
        if expire_accepted_session(session_id):
            expired += 1
            logger.info(
                "Accepted session join window expired",
                extra={"session_id": session_id},
            )
    return expired


def _reconcile_payments(batch_size: int, age_seconds: int) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=age_seconds)
    stale_payments = []
    for status in ("pending", "failed"):
        query = (
            payments.where(filter=FieldFilter("payment_status", "==", status))
            .where(filter=FieldFilter("updated_at", "<=", cutoff))
            .order_by("updated_at")
            .limit(batch_size)
        )
        stale_payments.extend(query.stream())
    if not stale_payments:
        return 0
    with ThreadPoolExecutor(max_workers=min(5, len(stale_payments))) as executor:
        jobs = {
            executor.submit(_refresh_payment_from_cashfree, snapshot.id): snapshot.id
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
    due = {snapshot.id: snapshot for snapshot in due_query.stream()}

    unset_schedule_query = (
        payments.where(filter=FieldFilter("payment_status", "==", "refund_pending"))
        .where(filter=FieldFilter("refund_next_attempt_at", "==", None))
        .limit(batch_size)
    )
    for snapshot in unset_schedule_query.stream():
        due[snapshot.id] = snapshot

    legacy_query = (
        payments.where(filter=FieldFilter("payment_status", "==", "refund_pending"))
        .order_by("created_at")
        .limit(batch_size)
    )
    for snapshot in legacy_query.stream():
        data = snapshot.to_dict() or {}
        if not data.get("refund_next_attempt_at"):
            due[snapshot.id] = snapshot

    if not due:
        return 0
    with ThreadPoolExecutor(max_workers=min(5, len(due))) as executor:
        jobs = {
            executor.submit(_process_payment_refund, payment_id): payment_id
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


def run_worker() -> None:
    poll_seconds = _positive_int("SESSION_WORKER_POLL_SECONDS", 60)
    batch_size = min(_positive_int("SESSION_WORKER_BATCH_SIZE", 50), 200)
    payment_age_seconds = _positive_int(
        "SESSION_RECONCILIATION_AGE_SECONDS", 300
    )
    reconciliation_enabled = bool(
        os.getenv("CASHFREE_CLIENT_ID", "").strip()
        and os.getenv("CASHFREE_CLIENT_SECRET", "").strip()
    )
    logger.info(
        "Session expiry worker started: poll_seconds=%s batch_size=%s payment_reconciliation=%s agora_disconnect=%s",
        poll_seconds,
        batch_size,
        reconciliation_enabled,
        bool(
            os.getenv("AGORA_APP_ID", "").strip()
            and os.getenv("AGORA_CUSTOMER_ID", "").strip()
            and os.getenv("AGORA_CUSTOMER_SECRET", "").strip()
        ),
    )
    last_heartbeat = time.monotonic()
    while True:
        try:
            completed = _expire_calls(batch_size)
            expired = _expire_accepted_sessions(batch_size)
            reconciled = (
                _reconcile_payments(batch_size, payment_age_seconds)
                if reconciliation_enabled
                else 0
            )
            refunds_reconciled = (
                _reconcile_refunds(batch_size)
                if reconciliation_enabled
                else 0
            )
            if completed or expired or reconciled or refunds_reconciled:
                logger.info(
                    "Session worker cycle completed",
                    extra={
                        "calls_completed": completed,
                        "accepted_sessions_expired": expired,
                        "payments_reconciled": reconciled,
                        "refunds_reconciled": refunds_reconciled,
                    },
                )
            if time.monotonic() - last_heartbeat >= 60:
                logger.info(
                    "Session expiry worker heartbeat: expiry scans completed; poll_seconds=%s",
                    poll_seconds,
                )
                last_heartbeat = time.monotonic()
        except (GoogleAPICallError, HTTPException):
            logger.exception("Session worker cycle failed")
        except Exception:
            logger.exception("Unexpected session worker cycle error")
        time.sleep(poll_seconds)


if __name__ == "__main__":
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    run_worker()
