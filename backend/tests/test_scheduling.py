import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from scheduling_rules import approval_deadline, available, expiry, overlaps, window


class SchedulingRulesTests(unittest.TestCase):
    def test_reserves_full_duration_and_grace(self):
        start = datetime(2030, 1, 7, 4, 0, tzinfo=timezone.utc)
        _, end = window(start, 15)
        self.assertEqual(end, start + timedelta(minutes=20))
        self.assertFalse(overlaps(start, end, end, end + timedelta(minutes=5)))
        self.assertTrue(overlaps(start, end, end - timedelta(seconds=1), end + timedelta(minutes=5)))

    def test_availability_and_blocking_use_ist_calendar_dates(self):
        start = datetime(2030, 1, 7, 4, 0, tzinfo=timezone.utc)
        end = start + timedelta(minutes=30)
        rules = {"weekly": {"0": [{"start": 540, "end": 585}, {"start": 585, "end": 600}]}}
        self.assertTrue(available(rules, start, end))
        rules["blocked"] = {"2030-01-07": [{"start": 590, "end": 610}]}
        self.assertFalse(available(rules, start, end))
        self.assertFalse(available(rules, start, end, custom=True))

    def test_request_grace_and_reconnect_boundaries(self):
        now = datetime(2030, 1, 7, 4, 0, tzinfo=timezone.utc)
        start = now + timedelta(minutes=20)
        approval = approval_deadline(start, now)
        join = start + timedelta(minutes=5)
        self.assertEqual(approval, now + timedelta(minutes=15))
        self.assertEqual(approval_deadline(now + timedelta(days=3), now), now + timedelta(days=1))
        self.assertEqual(expiry({"status": "pending", "request_expires_at": approval}, approval), "expired")
        self.assertIsNone(expiry({"status": "confirmed", "join_deadline": join}, join - timedelta(microseconds=1)))
        self.assertEqual(expiry({"status": "confirmed", "join_deadline": join}, join), "missed")
        self.assertEqual(expiry({"status": "in_progress", "active_until": join + timedelta(minutes=15),
                                "reconnect_deadline_at": join}, join), "completed")


def loopback_emulators():
    project = os.getenv("FIREBASE_PROJECT_ID", "")
    hosts = [os.getenv(key, "") for key in (
        "FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "FIREBASE_DATABASE_EMULATOR_HOST",
    )]
    return project.startswith("demo-") and all(
        host and host.rsplit(":", 1)[0] in {"127.0.0.1", "localhost"} for host in hosts
    )


@unittest.skipUnless(loopback_emulators(), "Scheduling integration requires local Firebase emulators")
class SchedulingEmulatorTests(unittest.TestCase):
    def setUp(self):
        from fastapi import HTTPException
        from routes import scheduled
        from scheduled_store import calendars

        self.api = scheduled
        self.HTTPException = HTTPException
        self.uid, self.other, self.pid = (uuid4().hex for _ in range(3))
        self.start = datetime.now(timezone.utc).replace(second=0, microsecond=0) + timedelta(hours=2)
        self.user = {"uid": self.uid, "role": "user"}
        self.pro = {"uid": self.pid, "role": "professional"}
        for uid, role in ((self.uid, "user"), (self.other, "user"), (self.pid, "professional")):
            ref = scheduled.users.document(uid)
            ref.set({"user_id": uid, "role": role, "account_status": "active"})
            self.addCleanup(ref.delete)
            gate = scheduled.gate_ref(uid)
            self.addCleanup(gate.delete)
            self.addCleanup(calendars.document(uid).delete)
        profile = scheduled.profiles.document(self.pid)
        profile.set({"approval_status": "approved", "verification_status": "verified",
                     "audio_call_enabled": True, "availability_status": "available"})
        self.addCleanup(profile.delete)
        availability = scheduled.availability.document(self.pid)
        self.addCleanup(availability.delete)
        rules = scheduled.Availability(weekly={str(day): [(0, 1440)] for day in range(7)})
        scheduled.update_availability(rules, self.pro)

    def body(self, start=None, method="slot"):
        return self.api.CreateBooking(start_at=start or self.start, duration_minutes=15, method=method,
                                      professional_id=self.pid, session_type="audio", request_id=uuid4())

    def create(self, body=None, user=None):
        item, changed = self.api.create_booking(body or self.body(), user or self.user)
        if changed:
            self.addCleanup(self.api.bookings.document(item["id"]).delete)
        return item, changed

    def action(self, item, action, user=None, **payload):
        body = self.api.BookingAction(action=action, **payload)
        return self.api.mutate_booking(item["id"], body, user or self.pro, False)[0]

    def test_creation_retry_and_access(self):
        from scheduled_store import analytics, load

        body = self.body()
        item, changed = self.create(body)
        self.assertTrue(changed)
        self.assertEqual(item["status"], "confirmed")
        shard = str(int.from_bytes(item["id"].encode()[-2:], "big") % 8)
        counter = analytics.document(shard)
        before = load(counter)
        retry, changed = self.create(body)
        self.assertFalse(changed)
        self.assertEqual(retry["id"], item["id"])
        self.assertEqual(load(counter), before)
        with self.assertRaises(self.HTTPException) as error:
            self.api.detail(item["id"], {"uid": self.other, "role": "user"})
        self.assertEqual(error.exception.status_code, 404)

    def test_concurrent_overlaps_confirm_only_one(self):
        def create(user):
            try:
                return self.create(user=user)[0]["status"]
            except self.HTTPException as error:
                return error.status_code

        with ThreadPoolExecutor(max_workers=2) as workers:
            result = list(workers.map(create, [self.user, {"uid": self.other, "role": "user"}]))
        self.assertCountEqual(result, ["confirmed", 409])

    def test_approval_queue_rejects_duplicate_and_out_of_order(self):
        first, _ = self.create(self.body(method="custom"))
        with self.assertRaises(self.HTTPException):
            self.create(self.body(method="custom"))
        second, _ = self.create(self.body(method="custom"), {"uid": self.other, "role": "user"})
        with self.assertRaises(self.HTTPException):
            self.action(second, "approve")
        self.assertEqual(self.action(first, "reject")["status"], "rejected")
        self.assertEqual(self.action(second, "approve")["status"], "confirmed")

    def test_atomic_rescheduling_and_late_cancellation_metadata(self):
        item, _ = self.create()
        proposed = self.action(item, "propose", slot=self.api.Slot(
            start_at=self.start + timedelta(hours=1), duration_minutes=30,
        ))
        self.assertEqual(proposed["start_at"], item["start_at"])
        updated = self.action(item, "accept_change", user=self.user, expected_at=proposed["proposal"]["expires_at"])
        self.assertEqual(updated["status"], "rescheduled")
        replacement = self.api.detail(updated["replacement_booking_id"], self.user)
        self.addCleanup(self.api.bookings.document(replacement["id"]).delete)
        cancelled = self.action(replacement, "cancel", user=self.user, reason="Change of plans")
        self.assertEqual(cancelled["cancellation_reason"], "Change of plans")
        self.assertEqual(cancelled["cancelled_by"], "user")
        self.assertFalse(cancelled["late_cancellation"])

    def test_active_and_daily_limits(self):
        for hours in range(3):
            self.create(self.body(self.start + timedelta(hours=hours)))
        with self.assertRaises(self.HTTPException) as error:
            self.create(self.body(self.start + timedelta(hours=3)))
        self.assertEqual(error.exception.status_code, 429)
        self.api.gate_ref(self.other).set({"day": self.api.now_utc().astimezone(self.api.IST).date().isoformat(),
                                          "count": 10, "active": []})
        with self.assertRaises(self.HTTPException) as error:
            self.create(self.body(self.start + timedelta(hours=3)), {"uid": self.other, "role": "user"})
        self.assertEqual(error.exception.status_code, 429)

    def test_early_call_requires_professional_invite_and_member_acceptance(self):
        from unittest.mock import patch

        item, _ = self.create()
        invite = self.api.BookingAction(action="invite")
        with self.assertRaises(self.HTTPException):
            self.api.mutate_booking(item["id"], invite, self.user, True)
        invited, _, _ = self.api.mutate_booking(item["id"], invite, self.pro, True)
        accept = self.api.BookingAction(action="accept_call", expected_at=invited["invitation"]["created_at"])
        with patch.dict(os.environ, {"AGORA_APP_ID": "a" * 32, "AGORA_APP_CERTIFICATE": "b" * 32,
                                     "AGORA_WEBHOOK_SECRET": "emulator-only"}):
            linked, _, _ = self.api.mutate_booking(item["id"], accept, self.user, True)
            session_id = linked["service_session_id"]
            self.addCleanup(self.api.sessions.document(session_id).delete)
            retry, changed, _ = self.api.mutate_booking(item["id"], accept, self.user, True)
        self.assertEqual(retry["service_session_id"], session_id)
        self.assertFalse(changed)
        service = self.api.load(self.api.sessions.document(session_id))
        self.assertEqual(service["scheduled_booking_id"], item["id"])
        self.assertEqual(service["status"], "accepted")
        self.assertNotIn("started_at", service)
