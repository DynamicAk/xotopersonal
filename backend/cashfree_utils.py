import base64
import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from uuid import NAMESPACE_URL, uuid5


CASHFREE_ORDER_EXPIRY_WINDOW = timedelta(minutes=30)


def payment_id_for(uid, idempotency_key):
    digest = hashlib.sha256(f"{uid}:{idempotency_key}".encode("utf-8")).hexdigest()
    return "cf_" + digest


def select_payment_attempt(actual, payment):
    if isinstance(actual, dict):
        return actual if actual.get("cf_payment_id") else None
    if not isinstance(actual, list):
        return None

    successful = [
        item
        for item in actual
        if isinstance(item, dict)
        and str(item.get("payment_status", "")).upper() == "SUCCESS"
    ]
    if successful:
        return successful[0]

    pending = [
        item
        for item in actual
        if isinstance(item, dict)
        and str(item.get("payment_status", "")).upper()
        in {"PENDING", "NOT_ATTEMPTED"}
    ]
    if pending:
        reference = payment.get("provider_reference")
        return next(
            (item for item in pending if str(item.get("cf_payment_id")) == str(reference)),
            pending[0],
        )

    reference = payment.get("provider_reference")
    if reference:
        return next(
            (
                item for item in actual
                if isinstance(item, dict)
                and str(item.get("cf_payment_id")) == str(reference)
            ),
            None,
        )
    return actual[0] if len(actual) == 1 and isinstance(actual[0], dict) else None


def refund_id_for(payment_id):
    digest = hashlib.sha256(payment_id.encode("utf-8")).hexdigest()[:32]
    return "xoto_rf_" + digest


def refund_idempotency_key_for(payment_id):
    return str(uuid5(NAMESPACE_URL, f"xoto-cashfree-refund:{payment_id}"))



def cashfree_order_expiry(deadline, now):
    if deadline is None:
        return None

    if deadline.tzinfo is None or now.tzinfo is None:
        raise ValueError("Expiry timestamps must be timezone-aware")

    deadline = deadline.astimezone(timezone.utc)
    now = now.astimezone(timezone.utc)

    return max(deadline, now + CASHFREE_ORDER_EXPIRY_WINDOW)

def cashfree_order_expiry_string(deadline):
    return deadline.astimezone(timezone.utc).isoformat(timespec="seconds")


def order_id_for(payment_id):
    return "xoto_" + hashlib.sha256(payment_id.encode("utf-8")).hexdigest()[:32]


def amount_to_paise(value):
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return None
    if not amount.is_finite() or amount < 0:
        return None
    paise = amount * 100
    if paise != paise.to_integral_value():
        return None
    return int(paise)


def verify_webhook_signature(timestamp, raw_body, signature, secret):
    expected = base64.b64encode(
        hmac.new(
            secret.encode("utf-8"),
            timestamp.encode("utf-8") + raw_body,
            hashlib.sha256,
        ).digest()
    ).decode("ascii")
    return hmac.compare_digest(expected, signature)
