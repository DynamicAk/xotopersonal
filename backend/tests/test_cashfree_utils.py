import base64
import hashlib
import hmac
import unittest
from datetime import datetime, timedelta, timezone

from cashfree_utils import (
    CASHFREE_ORDER_EXPIRY_WINDOW,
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


class CashfreeUtilityTests(unittest.TestCase):
    def test_signature_uses_timestamp_and_exact_raw_body(self):
        timestamp = "1730000000"
        body = b'{"type":"PAYMENT_SUCCESS_WEBHOOK"}'
        secret = "sandbox-secret"
        signature = base64.b64encode(
            hmac.new(secret.encode(), timestamp.encode() + body, hashlib.sha256).digest()
        ).decode()
        self.assertTrue(verify_webhook_signature(timestamp, body, signature, secret))
        dotted = base64.b64encode(
            hmac.new(secret.encode(), timestamp.encode() + b"." + body, hashlib.sha256).digest()
        ).decode()
        self.assertFalse(verify_webhook_signature(timestamp, body, dotted, secret))
        self.assertFalse(verify_webhook_signature(timestamp, body + b" ", signature, secret))
        self.assertFalse(verify_webhook_signature(timestamp, body, signature, "wrong-secret"))

    def test_amount_conversion_accepts_only_exact_paise(self):
        self.assertEqual(amount_to_paise(12.34), 1234)
        self.assertEqual(amount_to_paise("0.5"), 50)
        self.assertIsNone(amount_to_paise("0.001"))
        self.assertIsNone(amount_to_paise(-1))
        self.assertIsNone(amount_to_paise("NaN"))
        self.assertIsNone(amount_to_paise("not an amount"))

    def test_payment_and_order_ids_are_stable_and_scoped(self):
        first = payment_id_for("uid-a", "e4b7f18a-2de6-4d38-9526-2a7b3bd19e24")
        self.assertEqual(first, payment_id_for("uid-a", "e4b7f18a-2de6-4d38-9526-2a7b3bd19e24"))
        self.assertNotEqual(first, payment_id_for("uid-b", "e4b7f18a-2de6-4d38-9526-2a7b3bd19e24"))
        self.assertTrue(order_id_for(first).startswith("xoto_"))
        self.assertEqual(len(order_id_for(first)), 37)

    def test_refund_identifiers_are_stable_and_cashfree_compatible(self):
        payment_id = payment_id_for(
            "uid-a", "e4b7f18a-2de6-4d38-9526-2a7b3bd19e24"
        )
        refund_id = refund_id_for(payment_id)

        self.assertEqual(refund_id, refund_id_for(payment_id))
        self.assertEqual(len(refund_id), 40)
        self.assertEqual(
            refund_idempotency_key_for(payment_id),
            refund_idempotency_key_for(payment_id),
        )
        self.assertEqual(len(refund_idempotency_key_for(payment_id)), 36)

    def test_payment_attempt_selection_prefers_success_over_failed_retry(self):
        failed = {"cf_payment_id": 1, "payment_status": "FAILED"}
        successful = {"cf_payment_id": 2, "payment_status": "SUCCESS"}

        self.assertEqual(
            select_payment_attempt([failed, successful], {"provider_reference": "1"}),
            successful,
        )

    def test_payment_attempt_selection_uses_reference_for_pending_retry(self):
        first = {"cf_payment_id": 1, "payment_status": "PENDING"}
        retry = {"cf_payment_id": 2, "payment_status": "NOT_ATTEMPTED"}

        self.assertEqual(
            select_payment_attempt([first, retry], {"provider_reference": "2"}),
            retry,
        )
        self.assertIsNone(
            select_payment_attempt(
                [
                    {"cf_payment_id": 1, "payment_status": "FAILED"},
                    {"cf_payment_id": 2, "payment_status": "USER_DROPPED"},
                ],
                {},
            )
        )

    def test_cashfree_order_expiry_has_a_safe_checkout_window(self):
        now = datetime(2026, 12, 15, 5, 0, tzinfo=timezone.utc)
        deadline = now + timedelta(minutes=5)

        self.assertEqual(
            cashfree_order_expiry(deadline, now),
            now + CASHFREE_ORDER_EXPIRY_WINDOW,
        )
        self.assertEqual(
            cashfree_order_expiry(now + timedelta(minutes=15), now),
            now + CASHFREE_ORDER_EXPIRY_WINDOW,
        )
        self.assertEqual(
            cashfree_order_expiry(now + timedelta(minutes=45), now),
            now + timedelta(minutes=45),
        )
        self.assertIsNone(cashfree_order_expiry(None, now))

    def test_cashfree_expiry_timestamp_is_utc_without_fractional_seconds(self):
        deadline = datetime(2026, 12, 15, 5, 10, 12, 345678, tzinfo=timezone.utc)

        self.assertEqual(
            cashfree_order_expiry_string(deadline),
            "2026-12-15T05:10:12+00:00",
        )


if __name__ == "__main__":
    unittest.main()
