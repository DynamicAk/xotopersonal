import hashlib
import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from uuid import UUID
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest, urlopen

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from firebase_admin import firestore
from google.api_core.exceptions import GoogleAPICallError
from google.cloud.firestore_v1.base_query import FieldFilter
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from firebase import db
from firestore_reads import read_document, read_stream, transactional
from cashfree_utils import (
    amount_to_paise,
    cashfree_order_expiry,
    cashfree_order_expiry_string,
    order_id_for,
    payment_id_for,
    refund_id_for,
    refund_idempotency_key_for,
    select_payment_attempt,
    verify_webhook_signature,
)
from routes.auth import require_roles, verified_identity


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/sessions", tags=["Payments"])
webhook_router = APIRouter(prefix="/webhooks", tags=["Payments"])
sessions = db.collection("service_sessions")
users = db.collection("users")
payments = db.collection("payments")
payment_events = db.collection("payment_events")
PHONE = re.compile(r"^\+?[1-9]\d{7,14}$")
IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")


class CashfreeRequestError(HTTPException):
    def __init__(self, provider_status: int, provider_code: str | None):
        self.provider_status = provider_status
        self.provider_code = provider_code
        super().__init__(502, "Cashfree could not process the payment request")


class PaymentOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    customer_phone: str = Field(min_length=8, max_length=16)


def _cashfree_settings():
    client_id = os.getenv("CASHFREE_CLIENT_ID", "").strip()
    client_secret = os.getenv("CASHFREE_CLIENT_SECRET", "").strip()
    environment = os.getenv("CASHFREE_ENV", "sandbox").strip().lower()
    api_version = os.getenv("CASHFREE_API_VERSION", "2025-01-01").strip()
    if not client_id or not client_secret or environment not in {"sandbox", "production"}:
        raise HTTPException(503, "Cashfree payment service is not configured")
    base_url = (
        "https://sandbox.cashfree.com/pg"
        if environment == "sandbox"
        else "https://api.cashfree.com/pg"
    )
    return client_id, client_secret, environment, api_version, base_url


def _cashfree_request(method, path, payload=None, idempotency_key=None):
    client_id, client_secret, _environment, api_version, base_url = _cashfree_settings()
    headers = {
        "x-client-id": client_id,
        "x-client-secret": client_secret,
        "x-api-version": api_version,
        "accept": "application/json",
        "content-type": "application/json",
    }
    if idempotency_key:
        headers["x-idempotency-key"] = idempotency_key
    data = None if payload is None else json.dumps(payload, separators=(",", ":")).encode("utf-8")
    request = UrlRequest(f"{base_url}{path}", data=data, headers=headers, method=method)
    try:
        with urlopen(request, timeout=15) as response:
            result = json.loads(response.read())
    except HTTPError as error:
        try:
            error_body = json.loads(error.read(4096))
        except (json.JSONDecodeError, UnicodeDecodeError):
            error_body = {}
        error_code = error_body.get("code") if isinstance(error_body, dict) else None
        error_type = error_body.get("type") if isinstance(error_body, dict) else None
        request_id = error.headers.get("x-request-id") or error.headers.get("x-cf-request-id")
        requested_expiry = (
            payload.get("order_expiry_time")
            if isinstance(payload, dict)
            else None
        )
        logger.warning(
            "Cashfree request failed: method=%s path=%s status=%s code=%r type=%r order_expiry_time=%r request_id=%r",
            method,
            path,
            error.code,
            error_code[:100] if isinstance(error_code, str) else None,
            error_type[:100] if isinstance(error_type, str) else None,
            requested_expiry,
            request_id[:100] if request_id else None,
        )
        raise CashfreeRequestError(error.code, error_code) from error
    except (URLError, TimeoutError) as error:
        raise HTTPException(503, "Cashfree payment service is unavailable") from error
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise HTTPException(502, "Cashfree returned an invalid response") from error
    if not isinstance(result, (dict, list)):
        raise HTTPException(502, "Cashfree returned an invalid response")
    return result


def _safe_payment(payment_id, data):
    return {
        "payment_id": payment_id,
        "payment_status": data.get("payment_status"),
        "amount_paise": data.get("amount"),
        "currency": data.get("currency"),
        "refund_status": data.get("refund_status"),
        "refund_manual_review": data.get("refund_manual_review", False),
    }


def _get_owned_payment(session_id, payment_id, uid):
    session_ref = sessions.document(session_id)
    payment_ref = payments.document(payment_id)
    session = read_document(session_ref).to_dict()
    payment = read_document(payment_ref).to_dict()
    if not session or session.get("client_id") != uid:
        raise HTTPException(404, "Payment not found")
    if not payment or payment.get("service_session_id") != session_id or payment.get("payer_id") != uid:
        raise HTTPException(404, "Payment not found")
    return payment_ref, payment


def _touch_payment_check(payment_ref):
    payment_ref.update({
        "last_cashfree_check_at": firestore.SERVER_TIMESTAMP,
        "updated_at": firestore.SERVER_TIMESTAMP,
    })


def _mark_order_expired(payment_id):
    payment_ref = payments.document(payment_id)
    payment = read_document(payment_ref).to_dict() or {}
    session_id = payment.get("service_session_id")
    session_ref = sessions.document(session_id) if isinstance(session_id, str) else None

    @transactional
    def expire(transaction):
        payment_snapshot = read_document(payment_ref, transaction=transaction)
        current_payment = payment_snapshot.to_dict() or {}
        if not payment_snapshot.exists:
            raise HTTPException(404, "Payment not found")
        if current_payment.get("payment_status") in {
            "paid",
            "refund_pending",
            "refunded",
        } or (
            type(current_payment.get("captured_amount_paise")) is int
            and current_payment["captured_amount_paise"] > 0
        ):
            return current_payment

        session_snapshot = (
            read_document(session_ref, transaction=transaction) if session_ref is not None else None
        )
        session = {}
        if session_snapshot is not None:
            session = session_snapshot.to_dict() or {}
        additional = session.get("additional_data") or {}
        transaction.update(payment_ref, {
            "payment_status": "expired",
            "verified_at": firestore.SERVER_TIMESTAMP,
            "last_cashfree_check_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        if session_ref is not None:
            if (
                session_snapshot is not None
                and session_snapshot.exists
                and additional.get("initial_payment_id") == payment_id
            ):
                transaction.update(session_ref, {
                    "additional_data": {
                        **additional,
                        "payment_status": "expired",
                    },
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
        return {**current_payment, "payment_status": "expired"}

    try:
        return expire(db.transaction())
    except GoogleAPICallError as error:
        raise HTTPException(503, "Payment expiry could not be saved") from error


def _mark_order_creation_rejected(payment_id, session_id, error):
    payment_ref = payments.document(payment_id)
    session_ref = sessions.document(session_id)

    @transactional
    def reject(transaction):
        payment_snapshot = read_document(payment_ref, transaction=transaction)
        current_payment = payment_snapshot.to_dict() or {}
        session_snapshot = read_document(session_ref, transaction=transaction)
        if not payment_snapshot.exists:
            raise HTTPException(404, "Payment not found")
        if current_payment.get("payment_status") in {
            "paid",
            "refund_pending",
            "refunded",
        }:
            return current_payment

        transaction.update(payment_ref, {
            "payment_status": "failed",
            "provider_order_error_code": error.provider_code,
            "provider_order_error_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        if session_snapshot.exists:
            session = session_snapshot.to_dict() or {}
            additional = session.get("additional_data") or {}
            if additional.get("initial_payment_id") == payment_id:
                transaction.update(session_ref, {
                    "additional_data": {
                        **additional,
                        "payment_status": "failed",
                    },
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
        return {**current_payment, "payment_status": "failed"}

    try:
        return reject(db.transaction())
    except GoogleAPICallError as firestore_error:
        raise HTTPException(503, "Payment failure could not be saved") from firestore_error


@router.post("/{session_id}/payments")
def create_payment_order(
    session_id: str,
    body: PaymentOrderRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user=Depends(require_roles("user", fresh=True)),
    claims=Depends(verified_identity),
):
    if not idempotency_key or not IDEMPOTENCY_KEY.fullmatch(idempotency_key):
        raise HTTPException(422, "A valid Idempotency-Key header is required")
    try:
        UUID(idempotency_key)
    except ValueError as error:
        raise HTTPException(422, "Idempotency-Key must be a UUID") from error
    phone = re.sub(r"[^\d+]", "", body.customer_phone)
    if not PHONE.fullmatch(phone):
        raise HTTPException(422, "Enter a valid phone number for Cashfree checkout")
    session_ref = sessions.document(session_id)
    user_ref = users.document(user["uid"])
    proposed_payment_id = payment_id_for(user["uid"], idempotency_key)

    @transactional
    def reserve_order(transaction):
        session_snapshot = read_document(session_ref, transaction=transaction)
        user_snapshot = read_document(user_ref, transaction=transaction)
        if not session_snapshot.exists:
            raise HTTPException(404, "Session not found")
        session = session_snapshot.to_dict() or {}
        account = user_snapshot.to_dict() or {}
        if session.get("client_id") != user["uid"]:
            raise HTTPException(404, "Session not found")
        if session.get("status") != "accepted":
            raise HTTPException(409, "The professional must accept before payment")
        pricing = session.get("pricing_snapshot") or {}
        amount = pricing.get("amount_paise")
        if type(amount) is not int or amount <= 0 or pricing.get("currency") != "INR":
            raise HTTPException(409, "The session has no valid payment price")
        expires_at = (session.get("additional_data") or {}).get("day3_deadline")
        now = datetime.now(timezone.utc)
        if expires_at is not None and expires_at <= now:
            raise HTTPException(409, "The accepted session has expired")
        additional = session.get("additional_data") or {}
        existing_id = additional.get("initial_payment_id")
        payment_id = existing_id if isinstance(existing_id, str) else proposed_payment_id
        payment_ref = payments.document(payment_id)
        payment_snapshot = read_document(payment_ref, transaction=transaction)
        if payment_snapshot.exists:
            previous_payment = payment_snapshot.to_dict() or {}
            if (
                previous_payment.get("payment_status") in {"expired", "failed"}
                and previous_payment.get("captured_amount_paise", 0) == 0
                and (
                    previous_payment.get("payment_status") == "expired"
                    or not previous_payment.get("provider_session_id")
                )
            ):
                existing_id = None
                payment_id = proposed_payment_id
                payment_ref = payments.document(payment_id)
                payment_snapshot = read_document(payment_ref, transaction=transaction)
                if payment_id == (additional.get("initial_payment_id")) and payment_snapshot.exists:
                    raise HTTPException(
                        409,
                        "This checkout expired; start a new payment attempt",
                    )

        def extend_reservation(expiry):
            professional_ref = db.collection("professional_profiles").document(
                session.get("professional_id", "")
            )
            professional_snapshot = read_document(professional_ref, transaction=transaction)
            professional = professional_snapshot.to_dict() or {}
            reservation = professional.get("reservation") or {}
            if (
                not professional_snapshot.exists
                or reservation.get("service_session_id") != session_id
            ):
                raise HTTPException(409, "The professional reservation is no longer active")
            transaction.update(professional_ref, {
                "reservation": {**reservation, "expires_at": expiry},
                "updated_at": firestore.SERVER_TIMESTAMP,
            })

        if payment_snapshot.exists:
            payment = payment_snapshot.to_dict() or {}
            if payment.get("service_session_id") != session_id or payment.get("payer_id") != user["uid"]:
                raise HTTPException(409, "Idempotency key was already used")
            if payment.get("provider_order_expiry_time") is None and not payment.get("provider_session_id"):
                order_expiry = cashfree_order_expiry(expires_at, now)
                if order_expiry != expires_at:
                    extend_reservation(order_expiry)
                    additional = {**additional, "day3_deadline": order_expiry}
                    transaction.update(session_ref, {
                        "additional_data": additional,
                        "updated_at": firestore.SERVER_TIMESTAMP,
                    })
                    expires_at = order_expiry
                transaction.update(payment_ref, {
                    "provider_order_expiry_time": expires_at,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
                payment["provider_order_expiry_time"] = expires_at
            return payment_id, payment, account, expires_at
        if existing_id:
            raise HTTPException(409, "Existing payment record is unavailable")
        order_expiry = cashfree_order_expiry(expires_at, now)
        if order_expiry != expires_at:
            extend_reservation(order_expiry)
            additional = {**additional, "day3_deadline": order_expiry}
            expires_at = order_expiry
        order_id = order_id_for(payment_id)
        payment = {
            "payment_id": payment_id,
            "service_session_id": session_id,
            "payer_id": user["uid"],
            "purpose": "initial",
            "amount": amount,
            "currency": "INR",
            "payment_method": None,
            "provider": "cashfree",
            "provider_order_id": order_id,
            "provider_order_expiry_time": expires_at,
            "provider_reference": None,
            "idempotency_key": idempotency_key,
            "payment_status": "pending",
            "authorized_amount_paise": 0,
            "captured_amount_paise": 0,
            "refunded_amount_paise": 0,
            "paid_at": None,
            "verified_at": None,
            "credited_at": None,
            "last_cashfree_check_at": None,
            "refund_id": None,
            "refund_attempts": 0,
            "refund_next_attempt_at": None,
            "refund_manual_review": False,
            "created_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        }
        transaction.create(payment_ref, payment)
        transaction.update(session_ref, {
            "additional_data": {
                **additional,
                "initial_payment_id": payment_id,
                "payment_status": "pending",
            },
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        return payment_id, payment, account, expires_at

    try:
        payment_id, payment, account, expires_at = reserve_order(db.transaction())
    except GoogleAPICallError as error:
        logger.exception("Could not reserve payment order in Firestore")
        raise HTTPException(503, "Payment records are unavailable") from error

    payment_session_id = payment.get("provider_session_id")
    if not payment_session_id:
        customer_name = account.get("display_name") or "Xoto member"
        order = {
            "order_id": payment["provider_order_id"],
            "order_amount": payment["amount"] / 100,
            "order_currency": "INR",
            "customer_details": {
                "customer_id": hashlib.sha256(user["uid"].encode("utf-8")).hexdigest()[:32],
                "customer_name": customer_name[:100],
                "customer_email": claims["email"],
                "customer_phone": phone,
            },
            "order_meta": {
                "return_url": f"{os.getenv('FRONTEND_URL', 'http://localhost:3000').rstrip('/')}/therapy/voice/{session_id}?payment=complete"
            },
        }
        if expires_at:
            order["order_expiry_time"] = cashfree_order_expiry_string(expires_at)
        try:
            response = _cashfree_request(
                "POST",
                "/orders",
                order,
                idempotency_key=payment["idempotency_key"],
            )
        except CashfreeRequestError as error:
            if error.provider_status in {400, 422}:
                _mark_order_creation_rejected(
                    payment_id,
                    payment["service_session_id"],
                    error,
                )
            raise
        payment_session_id = response.get("payment_session_id")
        if not isinstance(payment_session_id, str) or not payment_session_id:
            raise HTTPException(502, "Cashfree did not return a checkout session")
        try:
            payments.document(payment_id).update({
                "provider_session_id": payment_session_id,
                "updated_at": firestore.SERVER_TIMESTAMP,
            })
        except GoogleAPICallError as error:
            raise HTTPException(503, "Payment record could not be updated") from error

    _, _, environment, _, _ = _cashfree_settings()
    return {
        "payment_id": payment_id,
        "payment_session_id": payment_session_id,
        "environment": environment,
        "payment_status": payment.get("payment_status", "pending"),
    }


@router.get("/{session_id}/payments")
def list_session_payments(session_id: str, user=Depends(require_roles("user", fresh=True))):
    session = read_document(sessions.document(session_id)).to_dict()
    if not session or session.get("client_id") != user["uid"]:
        raise HTTPException(404, "Session not found")
    payment_id = (session.get("additional_data") or {}).get("initial_payment_id")
    if not isinstance(payment_id, str):
        return {"items": []}
    payment = read_document(payments.document(payment_id)).to_dict()
    if not payment or payment.get("payer_id") != user["uid"]:
        raise HTTPException(503, "Payment record is unavailable")
    return {"items": [_safe_payment(payment_id, payment)]}


def _refresh_payment_from_cashfree(payment_id, payment=None):
    payment_ref = payments.document(payment_id)
    if payment is None:
        payment = read_document(payment_ref).to_dict()
    if not payment or payment.get("provider") != "cashfree":
        raise HTTPException(404, "Payment not found")
    order_id = payment.get("provider_order_id")
    if not isinstance(order_id, str):
        raise HTTPException(409, "Payment has no Cashfree order")

    if payment.get("payment_status") in {"paid", "refunded", "refund_pending"}:
        return payment

    try:
        actual = _cashfree_request("GET", f"/orders/{order_id}/payments")
    except CashfreeRequestError as error:
        _touch_payment_check(payment_ref)
        if error.provider_status == 404:
            logger.info(
                "Cashfree confirmed order missing: payment_id=%s order_id=%s code=%s",
                payment_id,
                order_id,
                error.provider_code,
            )
            return _mark_order_expired(payment_id)
        raise
    except HTTPException:
        _touch_payment_check(payment_ref)
        raise

    details = select_payment_attempt(actual, payment)
    expires_at = payment.get("provider_order_expiry_time")
    if (
        isinstance(expires_at, datetime)
        and expires_at <= datetime.now(timezone.utc)
        and (not details or str(details.get("payment_status", "")).upper() != "SUCCESS")
    ):
        return _mark_order_expired(payment_id)
    if not details:
        _touch_payment_check(payment_ref)
        return payment

    result = _process_gateway_payment(payment_id, details, payment=payment)
    _touch_payment_check(payment_ref)
    return result


def _record_refund_problem(payment_id, claimed, message, *, manual=False):
    raw_attempts = claimed.get("refund_attempts", 1)
    attempts = max(1, raw_attempts if type(raw_attempts) is int else 1)
    retry_seconds = min(60 * (2 ** min(attempts - 1, 6)), 3600)
    payment_ref = payments.document(payment_id)
    payment = claimed
    session_id = payment.get("service_session_id")
    session_ref = sessions.document(session_id) if isinstance(session_id, str) else None
    retry_at = (
        datetime.now(timezone.utc) + timedelta(days=3650)
        if manual
        else datetime.now(timezone.utc) + timedelta(seconds=retry_seconds)
    )

    @transactional
    def save(transaction):
        payment_snapshot = read_document(payment_ref, transaction=transaction)
        session_snapshot = (
            read_document(session_ref, transaction=transaction) if session_ref is not None else None
        )
        current_payment = payment_snapshot.to_dict() or {}
        if not payment_snapshot.exists:
            raise HTTPException(404, "Payment not found")
        if current_payment.get("payment_status") == "refunded":
            return current_payment
        transaction.update(payment_ref, {
            "refund_manual_review": manual,
            "refund_last_error": message[:200],
            "refund_next_attempt_at": retry_at,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        if session_snapshot is not None and session_snapshot.exists:
            session_data = session_snapshot.to_dict() or {}
            additional = session_data.get("additional_data") or {}
            if additional.get("initial_payment_id") == payment_id:
                transaction.update(session_ref, {
                    "additional_data": {
                        **additional,
                        "payment_status": "refund_pending",
                        "refund_manual_review": manual,
                    },
                    "updated_at": firestore.SERVER_TIMESTAMP,
                })
        return {**current_payment, "refund_manual_review": manual}

    saved = save(db.transaction())
    if manual:
        logger.error(
            "Cashfree refund requires manual review: payment_id=%s refund_id=%s reason=%s",
            payment_id,
            claimed.get("refund_id"),
            message[:200],
        )
    else:
        logger.warning(
            "Cashfree refund will be retried: payment_id=%s refund_id=%s retry_seconds=%s reason=%s",
            payment_id,
            claimed.get("refund_id"),
            retry_seconds,
            message[:200],
        )
    return read_document(payment_ref).to_dict() or saved


def _save_refund_result(payment_id, claimed, response):
    refund_id = claimed["refund_id"]
    expected_refund = claimed["captured_amount_paise"]
    refund_status = str(response.get("refund_status") or "").upper()
    refund_amount = amount_to_paise(response.get("refund_amount"))
    if (
        response.get("order_id") not in {None, claimed["provider_order_id"]}
        or response.get("refund_id") not in {None, refund_id}
        or refund_amount != expected_refund
        or refund_status not in {
            "SUCCESS",
            "PENDING",
            "PENDING_APPROVAL",
            "ONHOLD",
            "CANCELLED",
            "REJECTED",
            "FAILED",
        }
    ):
        return _record_refund_problem(
            payment_id,
            claimed,
            "Cashfree refund response did not match the requested refund",
            manual=True,
        )

    success = refund_status == "SUCCESS"
    manual = refund_status in {"CANCELLED", "REJECTED", "FAILED"}
    next_attempt = (
        None
        if success
        else datetime.now(timezone.utc) + timedelta(days=3650)
        if manual
        else datetime.now(timezone.utc) + timedelta(minutes=2)
    )
    payment_ref = payments.document(payment_id)
    session_ref = sessions.document(claimed["service_session_id"])

    @transactional
    def save(transaction):
        payment_snapshot = read_document(payment_ref, transaction=transaction)
        session_snapshot = read_document(session_ref, transaction=transaction)
        current_payment = payment_snapshot.to_dict() or {}
        if not payment_snapshot.exists:
            raise HTTPException(404, "Payment not found")
        if current_payment.get("payment_status") == "refunded":
            return current_payment

        updates = {
            "refund_status": refund_status,
            "refund_cf_id": response.get("cf_refund_id"),
            "refund_amount_paise": expected_refund,
            "refund_manual_review": manual,
            "refund_last_error": (
                response.get("status_description") if manual else None
            ),
            "refund_next_attempt_at": next_attempt,
            "payment_status": "refunded" if success else "refund_pending",
            "updated_at": firestore.SERVER_TIMESTAMP,
        }
        if success:
            updates["refunded_amount_paise"] = expected_refund
            updates["refunded_at"] = firestore.SERVER_TIMESTAMP
        transaction.update(payment_ref, updates)

        session = session_snapshot.to_dict() or {}
        additional = session.get("additional_data") or {}
        if (
            session_snapshot.exists
            and additional.get("initial_payment_id") == payment_id
        ):
            transaction.update(session_ref, {
                "additional_data": {
                    **additional,
                    "payment_status": "refunded" if success else "refund_pending",
                    "refund_manual_review": manual,
                },
                "updated_at": firestore.SERVER_TIMESTAMP,
            })
        return {**current_payment, **updates}

    result = save(db.transaction())
    if manual:
        logger.error(
            "Cashfree refund was rejected: payment_id=%s refund_id=%s status=%s",
            payment_id,
            refund_id,
            refund_status,
        )
    return result


def _process_payment_refund(payment_id):
    payment_ref = payments.document(payment_id)
    now = datetime.now(timezone.utc)

    @transactional
    def claim(transaction):
        snapshot = read_document(payment_ref, transaction=transaction)
        payment = snapshot.to_dict() or {}
        if (
            not snapshot.exists
            or payment.get("payment_status") != "refund_pending"
            or payment.get("refund_manual_review") is True
        ):
            return None
        next_attempt = payment.get("refund_next_attempt_at")
        if isinstance(next_attempt, datetime) and next_attempt > now:
            return None
        amount = payment.get("captured_amount_paise")
        order_id = payment.get("provider_order_id")
        if type(amount) is not int or amount <= 0 or not isinstance(order_id, str):
            session_id = payment.get("service_session_id")
            session_ref = sessions.document(session_id) if isinstance(session_id, str) else None
            session_snapshot = (
                read_document(session_ref, transaction=transaction) if session_ref is not None else None
            )
            transaction.update(payment_ref, {
                "refund_manual_review": True,
                "refund_last_error": "Missing captured amount or Cashfree order ID",
                "refund_next_attempt_at": now + timedelta(days=3650),
                "updated_at": firestore.SERVER_TIMESTAMP,
            })
            if session_snapshot is not None and session_snapshot.exists:
                session_data = session_snapshot.to_dict() or {}
                additional = session_data.get("additional_data") or {}
                if additional.get("initial_payment_id") == payment_id:
                    transaction.update(session_ref, {
                        "additional_data": {
                            **additional,
                            "payment_status": "refund_pending",
                            "refund_manual_review": True,
                        },
                        "updated_at": firestore.SERVER_TIMESTAMP,
                    })
            return None
        prior_attempts = payment.get("refund_attempts", 0)
        had_previous_attempt = type(prior_attempts) is int and prior_attempts > 0
        refund_id = payment.get("refund_id") or refund_id_for(payment_id)
        attempts = (prior_attempts if type(prior_attempts) is int else 0) + 1
        transaction.update(payment_ref, {
            "refund_id": refund_id,
            "refund_attempts": attempts,
            "refund_next_attempt_at": now + timedelta(minutes=2),
            "refund_last_attempt_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        return {
            **payment,
            "captured_amount_paise": amount,
            "provider_order_id": order_id,
            "refund_id": refund_id,
            "refund_attempts": attempts,
            "had_previous_attempt": had_previous_attempt,
        }

    claimed = claim(db.transaction())
    if not claimed:
        return read_document(payment_ref).to_dict()

    payload = {
        "refund_id": claimed["refund_id"],
        "refund_amount": claimed["captured_amount_paise"] / 100,
        "refund_note": "Session payment is no longer eligible",
    }
    try:
        if claimed["had_previous_attempt"]:
            try:
                response = _cashfree_request(
                    "GET",
                    f"/orders/{claimed['provider_order_id']}/refunds/{claimed['refund_id']}",
                )
            except CashfreeRequestError as error:
                if error.provider_status != 404:
                    raise
                response = _cashfree_request(
                    "POST",
                    f"/orders/{claimed['provider_order_id']}/refunds",
                    payload,
                    idempotency_key=refund_idempotency_key_for(payment_id),
                )
        else:
            response = _cashfree_request(
                "POST",
                f"/orders/{claimed['provider_order_id']}/refunds",
                payload,
                idempotency_key=refund_idempotency_key_for(payment_id),
            )
    except CashfreeRequestError as error:
        permanent = error.provider_status in {400, 401, 403, 404, 422}
        return _record_refund_problem(
            payment_id,
            claimed,
            f"Cashfree HTTP {error.provider_status}: {error.provider_code or 'request_failed'}",
            manual=permanent,
        )
    except HTTPException as error:
        return _record_refund_problem(
            payment_id,
            claimed,
            f"Cashfree request failed with HTTP {error.status_code}",
        )

    if not isinstance(response, dict):
        return _record_refund_problem(
            payment_id,
            claimed,
            "Cashfree returned an invalid refund response",
            manual=True,
        )
    return _save_refund_result(payment_id, claimed, response)


@router.post("/{session_id}/payments/{payment_id}/verify")
def verify_session_payment(
    session_id: str,
    payment_id: str,
    user=Depends(require_roles("user", fresh=True)),
):
    _, payment = _get_owned_payment(session_id, payment_id, user["uid"])
    payment = _refresh_payment_from_cashfree(payment_id, payment)
    return _safe_payment(payment_id, payment)


def _process_gateway_payment(payment_id, actual, event_type=None, *, payment=None):
    payment_ref = payments.document(payment_id)
    if payment is None:
        payment = read_document(payment_ref).to_dict()

    if not payment or payment.get("provider") != "cashfree":
        raise HTTPException(404, "Payment not found")

    session_id = payment.get("service_session_id")
    if not isinstance(session_id, str) or not session_id:
        raise HTTPException(409, "Payment has no associated session")
    session_ref = sessions.document(session_id)
    order_id = payment.get("provider_order_id")

    order = actual.get("order") if isinstance(actual.get("order"), dict) else {}

    actual_order_id = actual.get("order_id") or order.get("order_id")
    actual_payment_id = actual.get("cf_payment_id")
    actual_status = actual.get("payment_status")

    expected_amount = payment.get("amount")
    paid_amount = amount_to_paise(
        actual.get("payment_amount", actual.get("order_amount"))
    )
    order_amount = amount_to_paise(
        actual.get("order_amount", order.get("order_amount"))
    )

    currency = (
        actual.get("payment_currency")
        or actual.get("order_currency")
        or order.get("order_currency")
    )

    normalized_status = str(actual_status).upper()

    if (
        actual_order_id != order_id
        or actual_payment_id is None
        or order_amount != expected_amount
        or currency != payment.get("currency")
        or (normalized_status == "SUCCESS" and paid_amount != expected_amount)
        or (paid_amount is not None and paid_amount != expected_amount)
    ):
        raise HTTPException(
            400,
            "Cashfree payment details do not match the order",
        )

    if normalized_status == "SUCCESS":
        next_status = "paid"
    elif normalized_status in {"FAILED", "USER_DROPPED"}:
        next_status = "failed"
    else:
        next_status = "pending"

    event_value = event_type or normalized_status

    event_id = hashlib.sha256(
        f"cashfree:{payment_id}:{actual_payment_id}:{event_value}".encode("utf-8")
    ).hexdigest()

    event_ref = payment_events.document(event_id)

    @transactional
    def update(transaction):
        # Use a separate local variable inside the transaction.
        transaction_status = next_status

        payment_snapshot = read_document(payment_ref, transaction=transaction)
        session_snapshot = read_document(session_ref, transaction=transaction)
        event_snapshot = read_document(event_ref, transaction=transaction)

        current_payment = payment_snapshot.to_dict() or {}
        current_session = session_snapshot.to_dict() or {}

        if not payment_snapshot.exists:
            raise HTTPException(404, "Payment not found")

        if event_snapshot.exists:
            return current_payment

        now = datetime.now(timezone.utc)
        session_additional = current_session.get("additional_data") or {}
        is_current_order = (
            session_snapshot.exists
            and session_additional.get("initial_payment_id") == payment_id
        )
        if is_current_order and (
            current_session.get("pricing_snapshot") or {}
        ).get("amount_paise") != expected_amount:
            raise HTTPException(
                409,
                "Payment amount no longer matches the session price",
            )

        payment_changes = {
            "provider_reference": str(actual_payment_id),
            "payment_status": transaction_status,
            "verified_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        }
        session_changes = None

        # Never downgrade an already paid/refund-pending payment.
        current_status = current_payment.get("payment_status")
        if current_status in {"refund_pending", "refunded"}:
            transaction_status = current_status
            payment_changes["payment_status"] = current_status
        elif current_status == "paid" and transaction_status in {"pending", "failed"}:
            transaction_status = "paid"
            payment_changes["payment_status"] = "paid"

        if (
            current_payment.get("payment_status") == "refunded"
            or not is_current_order
        ):
            if transaction_status == "paid" and current_payment.get("payment_status") != "refunded":
                transaction_status = "refund_pending"
                payment_changes.update(
                    payment_status=transaction_status,
                    captured_amount_paise=expected_amount,
                    paid_at=firestore.SERVER_TIMESTAMP,
                    refund_amount_paise=expected_amount,
                    refund_reason="payment_after_session_closed",
                    refund_next_attempt_at=now,
                    refund_manual_review=False,
                )
            elif current_payment.get("payment_status") == "refunded":
                transaction_status = "refunded"
                payment_changes["payment_status"] = "refunded"
        else:
            session_changes = {
                "additional_data": {
                    **session_additional,
                    "payment_status": transaction_status,
                    "refund_manual_review": (
                        current_payment.get("refund_manual_review") is True
                        if transaction_status == "refund_pending"
                        else False
                    ),
                },
                "updated_at": firestore.SERVER_TIMESTAMP,
            }

        if transaction_status == "paid" and is_current_order:
            already_funded = (
                current_payment.get("payment_status") == "paid"
                and current_session.get("secured_amount_paise") == expected_amount
            )

            if already_funded:
                payment_changes["payment_status"] = "paid"

                session_changes["additional_data"] = {
                    **session_additional,
                    "payment_status": "paid",
                    "refund_manual_review": False,
                }

            else:
                deadline = session_additional.get("day3_deadline")

                profile_ref = (
                    db.collection("professional_profiles")
                    .document(current_session.get("professional_id", ""))
                )

                profile_snapshot = read_document(profile_ref, transaction=transaction)

                reservation = (
                    profile_snapshot.to_dict() or {}
                ).get("reservation") or {}

                in_time = deadline is None or deadline > now
                reserved = reservation.get("service_session_id") == session_id

                if (
                    current_session.get("status") == "accepted"
                    and in_time
                    and reserved
                ):
                    payment_changes.update(
                        captured_amount_paise=expected_amount,
                        paid_at=firestore.SERVER_TIMESTAMP,
                        credited_at=firestore.SERVER_TIMESTAMP,
                    )

                    session_changes["secured_amount_paise"] = expected_amount

                else:
                    transaction_status = "refund_pending"

                    payment_changes.update(
                        payment_status=transaction_status,
                        captured_amount_paise=expected_amount,
                        paid_at=firestore.SERVER_TIMESTAMP,
                        refund_amount_paise=expected_amount,
                        refund_reason="session_no_longer_eligible",
                        refund_next_attempt_at=now,
                        refund_manual_review=False,
                    )

                    session_changes["additional_data"] = {
                        **session_additional,
                        "payment_status": transaction_status,
                        "refund_manual_review": False,
                    }

        transaction.create(event_ref, {
            "event_id": event_id,
            "provider": "cashfree",
            "payment_id": payment_id,
            "event_type": event_value,
            "processed_at": firestore.SERVER_TIMESTAMP,
        })

        transaction.update(payment_ref, payment_changes)
        if session_changes is not None:
            transaction.update(session_ref, session_changes)

        return {
            **current_payment,
            **payment_changes,
            "payment_status": transaction_status,
            "amount": expected_amount,
            "currency": "INR",
        }

    try:
        processed = update(db.transaction())

    except GoogleAPICallError as error:
        raise HTTPException(
            503,
            "Payment verification could not be saved",
        ) from error
    if processed.get("payment_status") == "refund_pending":
        return _process_payment_refund(payment_id) or processed
    return processed


@webhook_router.post("/cashfree")
async def cashfree_webhook(request: Request):
    raw_body = await request.body()
    timestamp = request.headers.get("x-webhook-timestamp")
    signature = request.headers.get("x-webhook-signature")
    try:
        _, secret, _, _, _ = _cashfree_settings()
    except HTTPException:
        raise
    if not timestamp or not signature or not verify_webhook_signature(timestamp, raw_body, signature, secret):
        raise HTTPException(401, "Invalid Cashfree webhook signature")
    try:
        event = json.loads(raw_body)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise HTTPException(400, "Invalid Cashfree webhook payload") from error
    data = event.get("data") if isinstance(event, dict) else None
    order = data.get("order") if isinstance(data, dict) else None
    payment_data = data.get("payment") if isinstance(data, dict) else None
    event_type = event.get("type") if isinstance(event, dict) else None
    # The signature is already verified, so acknowledge signed events we do not
    # act on (dashboard test pings, unrelated event types, unknown orders) with
    # 200; otherwise Cashfree marks the endpoint as failing and keeps retrying.
    if not isinstance(order, dict) or not isinstance(payment_data, dict):
        logger.info("Ignoring Cashfree webhook without payment details: type=%s", event_type)
        return {"status": "ignored"}
    order_id = order.get("order_id")
    gateway_payment_id = payment_data.get("cf_payment_id")
    if not isinstance(order_id, str) or gateway_payment_id is None:
        logger.info("Ignoring Cashfree webhook without order identifiers: type=%s", event_type)
        return {"status": "ignored"}
    query = payments.where(filter=FieldFilter("provider_order_id", "==", order_id)).limit(1)
    documents = await run_in_threadpool(lambda: list(read_stream(query)))
    if not documents:
        logger.info("Ignoring Cashfree webhook for unknown order %s: type=%s", order_id, event_type)
        return {"status": "ignored"}
    payment_id = documents[0].id
    actual = await run_in_threadpool(
        _cashfree_request,
        "GET",
        f"/orders/{order_id}/payments/{gateway_payment_id}",
    )
    await run_in_threadpool(
        _process_gateway_payment, payment_id, actual, event_type,
        payment=documents[0].to_dict(),
    )
    return {"status": "accepted"}
