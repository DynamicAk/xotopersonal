import base64
import hashlib
import hmac
import re
import secrets
import struct
import time
import zlib


_HEX_32 = re.compile(r"[0-9a-fA-F]{32}\Z")
_MAX_TOKEN_TTL_SECONDS = 24 * 60 * 60


def _pack_uint16(value: int) -> bytes:
    return struct.pack("<H", value)


def _pack_uint32(value: int) -> bytes:
    return struct.pack("<I", value)


def _pack_string(value: str | bytes) -> bytes:
    encoded = value.encode("utf-8") if isinstance(value, str) else value
    return _pack_uint16(len(encoded)) + encoded


def build_audio_only_token(
    app_id: str,
    app_certificate: str,
    channel_name: str,
    uid: str,
    ttl_seconds: int,
) -> str:
    return _build_rtc_token(
        app_id, app_certificate, channel_name, uid, ttl_seconds, include_video=False
    )


def build_audio_video_token(
    app_id: str,
    app_certificate: str,
    channel_name: str,
    uid: str,
    ttl_seconds: int,
) -> str:
    return _build_rtc_token(
        app_id, app_certificate, channel_name, uid, ttl_seconds, include_video=True
    )


def _build_rtc_token(
    app_id: str,
    app_certificate: str,
    channel_name: str,
    uid: str,
    ttl_seconds: int,
    *,
    include_video: bool,
) -> str:
    if not _HEX_32.fullmatch(app_id) or not _HEX_32.fullmatch(app_certificate):
        raise ValueError("Agora App ID and App Certificate must be 32-character hex values")
    if not channel_name or len(channel_name.encode("utf-8")) >= 64:
        raise ValueError("Agora channel name must be between 1 and 63 bytes")
    if not uid or not uid.isascii() or len(uid.encode("ascii")) > 255:
        raise ValueError("Agora user ID must be 1 to 255 ASCII characters")
    if not 60 <= ttl_seconds <= _MAX_TOKEN_TTL_SECONDS:
        raise ValueError("Agora token lifetime must be between 60 seconds and 24 hours")

    issued_at = int(time.time())
    salt = secrets.randbelow(99_999_999) + 1
    app_certificate_bytes = app_certificate.encode("ascii")

    signing_key = hmac.new(
        _pack_uint32(issued_at), app_certificate_bytes, hashlib.sha256
    ).digest()
    signing_key = hmac.new(_pack_uint32(salt), signing_key, hashlib.sha256).digest()

    privileges = {1: ttl_seconds, 2: ttl_seconds}
    if include_video:
        privileges[3] = ttl_seconds
    service = (
        _pack_uint16(1)
        + _pack_uint16(len(privileges))
        + b"".join(
            _pack_uint16(privilege) + _pack_uint32(expiry)
            for privilege, expiry in sorted(privileges.items())
        )
        + _pack_string(channel_name)
        + _pack_string(uid)
    )
    signing_info = (
        _pack_string(app_id)
        + _pack_uint32(issued_at)
        + _pack_uint32(ttl_seconds)
        + _pack_uint32(salt)
        + _pack_uint16(1)
        + service
    )
    signature = hmac.new(signing_key, signing_info, hashlib.sha256).digest()
    return "007" + base64.b64encode(
        zlib.compress(_pack_string(signature) + signing_info)
    ).decode("ascii")
