from google.api_core.datetime_helpers import DatetimeWithNanoseconds


def parse_firestore_timestamp(value):
    if not isinstance(value, str) or len(value) > 40:
        raise ValueError("Invalid timestamp")
    if value.endswith("+00:00"):
        value = value[:-6] + "Z"
    return DatetimeWithNanoseconds.from_rfc3339(value)


def firestore_timestamp(value):
    if isinstance(value, DatetimeWithNanoseconds):
        return value.rfc3339()
    return value.isoformat()
