"""Pure Day 3 state rules; no Firebase dependency."""
from datetime import timedelta

TERMINAL = frozenset(("completed", "cancelled", "rejected", "expired", "failed"))
REQUEST_TTL = timedelta(seconds=120)
ACCEPT_TTL = timedelta(minutes=5)
SIMULATION_TTL = timedelta(minutes=15)


def expired(data, now):
    status = data.get("status")
    deadline = data.get("request_expires_at") if status == "requested" else data.get("additional_data", {}).get("day3_deadline")
    return status in ("requested", "accepted", "active") and deadline is not None and deadline <= now and (
        status != "active" or data.get("additional_data", {}).get("day3_simulated") is True
    )


def matching_reservation(profile, session_id):
    return (profile.get("reservation") or {}).get("service_session_id") == session_id


def transition_allowed(status, action, actor):
    return (
        (action in ("accept", "reject") and status == "requested" and actor == "professional")
        or (action == "cancel" and status in ("requested", "accepted") and actor in ("client", "professional"))
        or (action == "start" and status == "accepted" and actor == "client")
        or (action == "end" and status in ("active", "paused") and actor in ("client", "professional"))
    )


def request_blocked(retry_at, now):
    """Strict cooldown; at the exact deadline a new request may be created."""
    return retry_at is not None and retry_at > now
