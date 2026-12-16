import base64
import hashlib
import hmac
import logging
import re
from typing import Any

import httpx


logger = logging.getLogger(__name__)
_SIGNATURES = {
    "agora-signature": hashlib.sha1,
    "agora-signature-v2": hashlib.sha256,
}


def verify_agora_signature(raw_body: bytes, headers: dict[str, str], secret: str) -> bool:
    for header, digest in _SIGNATURES.items():
        signature = headers.get(header)
        if not isinstance(signature, str):
            continue
        expected = hmac.new(secret.encode("utf-8"), raw_body, digest).hexdigest()
        if hmac.compare_digest(expected, signature.lower()):
            return True
    return False


def channel_name_for(session_id: str, media_type: str) -> str:
    digest = hashlib.sha256(session_id.encode("utf-8")).hexdigest()[:48]
    return f"xoto-{media_type}-{digest}"


def event_document_id(notice_id: str) -> str:
    return hashlib.sha256(notice_id.encode("utf-8")).hexdigest()


def update_presence(
    current: Any,
    uid: str,
    client_seq: int,
    connected: bool,
    participant_ids: tuple[str, str],
) -> tuple[dict[str, dict[str, int | bool]], bool, bool]:
    presence = current if isinstance(current, dict) else {}
    existing = presence.get(uid)
    last_seq = existing.get("client_seq") if isinstance(existing, dict) else None
    if type(last_seq) is int and client_seq <= last_seq:
        return presence, False, all(
            isinstance(presence.get(participant), dict)
            and presence[participant].get("connected") is True
            for participant in participant_ids
        )

    updated = dict(presence)
    updated[uid] = {"client_seq": client_seq, "connected": connected}
    both_connected = all(
        isinstance(updated.get(participant), dict)
        and updated[participant].get("connected") is True
        for participant in participant_ids
    )
    return updated, True, both_connected


def valid_notice_id(value: Any) -> bool:
    return isinstance(value, str) and 1 <= len(value) <= 256 and not re.search(r"[\x00-\x1f]", value)


def _agora_admin_headers(customer_id: str, customer_secret: str) -> dict[str, str]:
    """Generate basic auth headers for Agora Admin REST API."""
    credentials = base64.b64encode(
        f"{customer_id.strip()}:{customer_secret.strip()}".encode()
    ).decode()
    return {
        "Authorization": f"Basic {credentials}",
        "Content-Type": "application/json",
    }


async def kick_channel_participants(
    app_id: str,
    customer_id: str,
    customer_secret: str,
    channel_name: str,
) -> bool:
    """Kick everyone out of an Agora channel with a one-time ban rule (time=0).

    Agora's per-user kicking rule requires a numeric UID, but Xoto joins with
    string Firebase UIDs, so the channel-level rule is the only kick that
    works here. Channel names are per-session hashes, so this only affects
    this call's participants. Returns True if Agora accepted the rule.
    """
    url = "https://api.agora.io/dev/v1/kicking-rule"
    if not all(
        value.strip() for value in (app_id, customer_id, customer_secret, channel_name)
    ):
        logger.error(
            "Agora disconnect skipped: required credentials or channel are missing"
        )
        return False
    headers = _agora_admin_headers(customer_id, customer_secret)
    payload = {
        "appid": app_id,
        "cname": channel_name,
        "ip": "",
        "time": 0,
        "privileges": ["join_channel"],
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.post(url, json=payload, headers=headers)
    except httpx.HTTPError:
        logger.exception("Agora kicking-rule request failed")
        return False
    if response.status_code != 200:
        logger.error(
            "Agora kicking-rule rejected: status=%s response=%s",
            response.status_code,
            response.text[:1000],
        )
        return False
    return True
