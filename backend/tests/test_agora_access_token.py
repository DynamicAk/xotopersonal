import base64
import struct
import unittest
import zlib

from agora_access_token import build_audio_only_token, build_audio_video_token


APP_ID = "0123456789abcdef0123456789abcdef"
APP_CERTIFICATE = "fedcba9876543210fedcba9876543210"


class AgoraAudioTokenTests(unittest.TestCase):
    @staticmethod
    def privileges(token):
        payload = zlib.decompress(base64.b64decode(token[3:]))
        signature_length = struct.unpack_from("<H", payload)[0]
        signing_info = payload[2 + signature_length :]
        cursor = 0

        def read_string():
            nonlocal cursor
            length = struct.unpack_from("<H", signing_info, cursor)[0]
            cursor += 2
            value = signing_info[cursor : cursor + length]
            cursor += length
            return value

        read_string()
        cursor += 12
        service_count = struct.unpack_from("<H", signing_info, cursor)[0]
        cursor += 2
        if service_count != 1:
            raise AssertionError("Expected one RTC service")
        service_type = struct.unpack_from("<H", signing_info, cursor)[0]
        cursor += 2
        privilege_count = struct.unpack_from("<H", signing_info, cursor)[0]
        cursor += 2
        privileges = []
        for _ in range(privilege_count):
            privilege_id, expiry = struct.unpack_from("<HI", signing_info, cursor)
            cursor += 6
            privileges.append((privilege_id, expiry))
        return service_type, privileges

    def test_builds_an_access_token_2_with_only_join_and_audio_publish_privileges(self):
        token = build_audio_only_token(
            APP_ID, APP_CERTIFICATE, "voice-channel", "firebase-user", 3600
        )
        self.assertTrue(token.startswith("007"))

        payload = zlib.decompress(base64.b64decode(token[3:]))
        signature_length = struct.unpack_from("<H", payload)[0]
        signing_info = payload[2 + signature_length :]
        cursor = 0

        def read_string():
            nonlocal cursor
            length = struct.unpack_from("<H", signing_info, cursor)[0]
            cursor += 2
            value = signing_info[cursor : cursor + length]
            cursor += length
            return value

        read_string()
        cursor += 12
        service_count = struct.unpack_from("<H", signing_info, cursor)[0]
        cursor += 2
        self.assertEqual(service_count, 1)
        service_type = struct.unpack_from("<H", signing_info, cursor)[0]
        cursor += 2
        privilege_count = struct.unpack_from("<H", signing_info, cursor)[0]
        cursor += 2
        privileges = []
        for _ in range(privilege_count):
            privilege_id, expiry = struct.unpack_from("<HI", signing_info, cursor)
            cursor += 6
            privileges.append((privilege_id, expiry))

        self.assertEqual(service_type, 1)
        self.assertEqual(privileges, [(1, 3600), (2, 3600)])
        self.assertEqual(read_string(), b"voice-channel")
        self.assertEqual(read_string(), b"firebase-user")

    def test_video_token_allows_join_and_audio_and_video_publishing(self):
        token = build_audio_video_token(
            APP_ID, APP_CERTIFICATE, "video-channel", "firebase-user", 3600
        )

        self.assertEqual(
            self.privileges(token),
            (1, [(1, 3600), (2, 3600), (3, 3600)]),
        )

    def test_short_lifetimes_are_supported_at_the_paid_session_boundary(self):
        for ttl_seconds in (1, 59, 60):
            with self.subTest(ttl_seconds=ttl_seconds):
                token = build_audio_only_token(
                    APP_ID,
                    APP_CERTIFICATE,
                    "voice-channel",
                    "firebase-user",
                    ttl_seconds,
                )
                self.assertEqual(
                    self.privileges(token),
                    (1, [(1, ttl_seconds), (2, ttl_seconds)]),
                )

    def test_rejects_bad_credentials_channel_uid_and_ttl(self):
        invalid_inputs = [
            ("bad", APP_CERTIFICATE, "channel", "user", 3600),
            (APP_ID, "bad", "channel", "user", 3600),
            (APP_ID, APP_CERTIFICATE, "", "user", 3600),
            (APP_ID, APP_CERTIFICATE, "channel", "user", 0),
            (APP_ID, APP_CERTIFICATE, "channel", "user", 86401),
        ]
        for args in invalid_inputs:
            with self.subTest(args=args), self.assertRaises(ValueError):
                build_audio_only_token(*args)


if __name__ == "__main__":
    unittest.main()
