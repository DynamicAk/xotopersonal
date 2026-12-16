import base64
import hashlib
import hmac
import unittest
from unittest.mock import patch

from agora_webhook_utils import (
    channel_name_for,
    event_document_id,
    kick_channel_participants,
    update_presence,
    valid_notice_id,
    verify_agora_signature,
)


class AgoraWebhookUtilityTests(unittest.IsolatedAsyncioTestCase):
    def test_verifies_both_documented_signature_headers_against_raw_body(self):
        body = b'{"eventType":107}'
        secret = "agora-signing-secret"
        sha1 = hmac.new(secret.encode(), body, hashlib.sha1).hexdigest()
        sha256 = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()

        self.assertTrue(verify_agora_signature(body, {"agora-signature": sha1}, secret))
        self.assertTrue(
            verify_agora_signature(body, {"agora-signature-v2": sha256}, secret)
        )
        self.assertFalse(verify_agora_signature(body + b" ", {"agora-signature": sha1}, secret))
        self.assertFalse(verify_agora_signature(body, {"agora-signature": sha1}, "wrong"))

    def test_presence_requires_both_participants_and_ignores_out_of_order_events(self):
        users = ("member-1", "professional-1")
        presence, changed, both = update_presence({}, users[0], 10, True, users)
        self.assertTrue(changed)
        self.assertFalse(both)

        presence, changed, both = update_presence(
            presence, users[1], 20, True, users
        )
        self.assertTrue(changed)
        self.assertTrue(both)

        stale, changed, both = update_presence(
            presence, users[0], 9, False, users
        )
        self.assertFalse(changed)
        self.assertTrue(both)
        self.assertEqual(stale, presence)

        presence, changed, both = update_presence(
            presence, users[1], 21, False, users
        )
        self.assertTrue(changed)
        self.assertFalse(both)

    def test_identifiers_are_stable_and_notice_id_is_bounded(self):
        self.assertEqual(
            channel_name_for("session-1", "audio"),
            channel_name_for("session-1", "audio"),
        )
        self.assertEqual(len(event_document_id("notice-1")), 64)
        self.assertTrue(valid_notice_id("notice-1"))
        self.assertFalse(valid_notice_id("bad\nnotice"))
        self.assertFalse(valid_notice_id("x" * 257))

    async def test_kick_uses_agora_restful_customer_credentials(self):
        class FakeClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return None

            async def post(self, url, *, json, headers):
                self.request = (url, json, headers)

                class Response:
                    status_code = 200
                    text = ""

                return Response()

        client = FakeClient()
        with patch("agora_webhook_utils.httpx.AsyncClient", return_value=client):
            result = await kick_channel_participants(
                "app-id", "customer-id", "customer-secret", "channel"
            )

        self.assertTrue(result)
        url, payload, headers = client.request
        expected_auth = base64.b64encode(
            b"customer-id:customer-secret"
        ).decode()
        self.assertEqual(url, "https://api.agora.io/dev/v1/kicking-rule")
        self.assertEqual(headers["Authorization"], f"Basic {expected_auth}")
        self.assertEqual(payload["appid"], "app-id")
        self.assertEqual(payload["cname"], "channel")


if __name__ == "__main__":
    unittest.main()
