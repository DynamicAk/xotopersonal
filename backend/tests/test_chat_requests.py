import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException

from routes import chat


class Snapshot:
    def __init__(self, snapshot_id, data):
        self.id = snapshot_id
        self.data = data

    def to_dict(self):
        return self.data


class Query:
    def __init__(self, snapshots):
        self.snapshots = snapshots
        self.filters = []

    def where(self, *, filter):
        self.filters.append(filter)
        return self

    def stream(self):
        return iter(self.snapshots)


class ChatRequestListTests(unittest.TestCase):
    def test_lists_only_this_professionals_pending_requests_in_order(self):
        now = datetime.now(timezone.utc)
        query = Query(
            [
                Snapshot(
                    "later",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-2",
                        "request_status": "requested",
                        "requested_at": now + timedelta(minutes=1),
                    },
                ),
                Snapshot(
                    "accepted",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-3",
                        "request_status": "accepted",
                        "requested_at": now,
                    },
                ),
                Snapshot(
                    "other-professional",
                    {
                        "professional_id": "professional-2",
                        "user_id": "member-4",
                        "request_status": "requested",
                        "requested_at": now,
                    },
                ),
                Snapshot(
                    "earlier",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-1",
                        "request_status": "requested",
                        "requested_at": now,
                    },
                ),
            ]
        )
        with (
            patch.object(chat, "conversations", query),
            patch.object(chat, "_approved_professional", return_value=True),
        ):
            result = chat.list_chat_requests({"uid": "professional-1"})

        self.assertEqual([item["id"] for item in result["items"]], ["earlier", "later"])
        self.assertEqual(
            [(field.field_path, field.op_string, field.value) for field in query.filters],
            [("professional_id", "==", "professional-1"), ("request_status", "==", "requested")],
        )

    def test_requires_an_approved_professional(self):
        with patch.object(chat, "_approved_professional", return_value=False):
            with self.assertRaises(HTTPException) as error:
                chat.list_chat_requests({"uid": "professional-1"})

        self.assertEqual(error.exception.status_code, 403)

    def test_lists_pending_and_accepted_conversations_for_participant(self):
        now = datetime.now(timezone.utc)
        query = Query(
            [
                Snapshot(
                    "declined",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-1",
                        "status": "inactive",
                        "request_status": "declined",
                        "requested_at": now,
                    },
                ),
                Snapshot(
                    "blocked",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-2",
                        "status": "blocked",
                        "request_status": "accepted",
                        "requested_at": now,
                    },
                ),
                Snapshot(
                    "accepted-older",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-3",
                        "status": "active",
                        "request_status": "accepted",
                        "requested_at": now,
                        "responded_at": now + timedelta(minutes=1),
                    },
                ),
                Snapshot(
                    "accepted-newer",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-4",
                        "status": "active",
                        "request_status": "accepted",
                        "requested_at": now,
                        "responded_at": now + timedelta(minutes=5),
                    },
                ),
                Snapshot(
                    "pending-1",
                    {
                        "professional_id": "professional-1",
                        "user_id": "member-5",
                        "status": "inactive",
                        "request_status": "requested",
                        "requested_at": now + timedelta(minutes=2),
                    },
                ),
                Snapshot(
                    "other-user",
                    {
                        "professional_id": "professional-2",
                        "user_id": "member-6",
                        "status": "active",
                        "request_status": "accepted",
                        "requested_at": now,
                    },
                ),
            ]
        )
        with patch.object(chat, "conversations", query):
            result = chat.list_chat_conversations({"uid": "professional-1"})

        self.assertEqual(
            [item["id"] for item in result["items"]],
            ["pending-1", "accepted-newer", "accepted-older"],
        )
        self.assertEqual(len(query.filters), 1)


if __name__ == "__main__":
    unittest.main()
