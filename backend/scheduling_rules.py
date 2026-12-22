"""Worker-independent scheduling rules and IST availability."""
from datetime import datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
BUFFER = timedelta(minutes=5)
DURATIONS = (5, 10, 15, 20, 30, 45, 60)
ACTIVE = {"pending", "confirmed", "in_progress"}


def now_utc():
    return datetime.now(timezone.utc)


def overlaps(start, end, other_start, other_end):
    return start < other_end and other_start < end


def window(start, duration):
    return start, start + timedelta(minutes=duration) + BUFFER


def approval_deadline(start, created):
    return min(created + timedelta(hours=24), start - BUFFER)


def expiry(booking, now):
    status = booking["status"]
    if status == "pending" and booking["request_expires_at"] <= now:
        return "expired"
    if status == "confirmed" and booking["join_deadline"] <= now:
        return "missed"
    if status == "in_progress" and min(booking["active_until"], booking.get("reconnect_deadline_at") or booking["active_until"]) <= now:
        return "completed"
    return None


def intervals(rules, day):
    midnight = datetime.combine(day, time.min, IST)
    for group, key in (("weekly", str(day.weekday())), ("additional", day.isoformat()),
                       ("blocked", day.isoformat())):
        for span in rules.get(group, {}).get(key, []):
            yield group, midnight + timedelta(minutes=span["start"]), midnight + timedelta(minutes=span["end"])


def available(rules, start, end, *, custom=False):
    day = start.astimezone(IST).date()
    spans = list(intervals(rules, day))
    if end.astimezone(IST).date() != day:
        spans.extend(intervals(rules, day + timedelta(days=1)))
    if any(kind == "blocked" and overlaps(start, end, left, right) for kind, left, right in spans):
        return False
    if custom:
        return True
    # Merge adjoining free intervals, including intervals across midnight.
    covered = start
    for left, right in sorted((left, right) for kind, left, right in spans if kind != "blocked"):
        if left <= covered < right:
            covered = right
            if covered >= end:
                return True
    return False
