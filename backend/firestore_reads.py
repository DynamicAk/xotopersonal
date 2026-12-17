"""Process-local estimates of observed Firestore document reads."""

import logging
from collections import Counter
from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps
from threading import Lock

from firebase_admin import firestore

logger = logging.getLogger(__name__)
_request = ContextVar("firestore_request", default=None)
_operation = ContextVar("firestore_operation", default=None)
_counts = Counter()
_lock = Lock()


@contextmanager
def read_scope(operation=None, request=None):
    scope = _operation.set(operation)
    request_scope = _request.set(request) if request is not None else None
    try:
        yield
    finally:
        _operation.reset(scope)
        if request_scope is not None:
            _request.reset(request_scope)


def record_reads(kind, count=1):
    request = _request.get()
    route = request.scope.get("route") if request else None
    endpoint = f"{request.method} {route.path}" if route else "-"
    tags = getattr(route, "tags", ())
    operation = _operation.get() or (tags[0] if tags else "other")
    if _operation.get() is None and route and route.path.startswith("/chat/professionals"):
        operation = "professional directory"
    with _lock:
        _counts[(endpoint, operation, kind)] += count


def read_document(reference, **kwargs):
    record_reads("document_attempts")
    return reference.get(**kwargs)


def read_stream(query, **kwargs):
    for snapshot in query.stream(**kwargs):
        record_reads("query_documents")
        yield snapshot


def read_batch(client, references):
    for snapshot in client.get_all(references):
        record_reads("batch_documents")
        yield snapshot


def transactional(operation):
    @firestore.transactional
    def run(transaction, *args, **kwargs):
        calls = attempts.get()
        if calls:
            record_reads("transaction_retries")
        attempts.set(calls + 1)
        return operation(transaction, *args, **kwargs)

    attempts = ContextVar("transaction_attempts", default=0)

    @wraps(operation)
    def execute(transaction, *args, **kwargs):
        token = attempts.set(0)
        try:
            return run(transaction, *args, **kwargs)
        finally:
            attempts.reset(token)
    return execute


def flush_read_estimates():
    with _lock:
        counters = list(_counts.items())
        _counts.clear()
    if counters:
        logger.info("Firestore application read estimates (not billable totals): %s", [
            {"endpoint": endpoint, "operation": operation, "kind": kind, "count": count}
            for (endpoint, operation, kind), count in sorted(counters)
        ])
