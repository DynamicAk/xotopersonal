import unittest
from datetime import datetime, timezone, timedelta
from session_lifecycle import expired, matching_reservation, transition_allowed, request_blocked, REQUEST_TTL

class LifecycleTests(unittest.TestCase):
    def test_actor_and_state(self):
        self.assertTrue(transition_allowed("requested", "accept", "professional"))
        self.assertFalse(transition_allowed("requested", "accept", "client"))
        self.assertFalse(transition_allowed("accepted", "accept", "professional"))
        self.assertTrue(transition_allowed("accepted", "start", "client"))
        self.assertFalse(transition_allowed("accepted", "start", "professional"))
        self.assertTrue(transition_allowed("active", "end", "professional"))
        self.assertFalse(transition_allowed("completed", "cancel", "client"))
    def test_expiry(self):
        now = datetime.now(timezone.utc)
        self.assertTrue(expired({"status":"requested","request_expires_at":now},now))
        self.assertFalse(expired({"status":"requested","request_expires_at":now+timedelta(seconds=1)},now))
        self.assertTrue(expired({"status":"accepted","additional_data":{"day3_deadline":now}},now))
        self.assertFalse(expired({"status":"active","additional_data":{"day3_deadline":now}},now))
        self.assertTrue(expired({"status":"active","additional_data":{"day3_deadline":now,"day3_simulated":True}},now))
    def test_paid_call_duration_expires_at_the_selected_limit(self):
        started = datetime.now(timezone.utc)
        call = {
            "status": "active",
            "meeting_provider": "agora",
            "started_at": started,
            "call_ends_at": started + timedelta(minutes=10),
            "duration_minutes": 10,
        }
        self.assertFalse(expired(call, started + timedelta(minutes=9, seconds=59)))
        self.assertTrue(expired(call, started + timedelta(minutes=10)))
    def test_request_cooldown(self):
        now = datetime.now(timezone.utc)
        self.assertEqual(REQUEST_TTL.total_seconds(), 120)
        self.assertTrue(request_blocked(now + REQUEST_TTL, now))
        self.assertFalse(request_blocked(now, now))
        self.assertFalse(request_blocked(now - timedelta(seconds=1), now))
        self.assertFalse(request_blocked(None, now))
    def test_reservation_owner(self):
        p={"reservation":{"service_session_id":"a"}}
        self.assertTrue(matching_reservation(p,"a"))
        self.assertFalse(matching_reservation(p,"b"))
        self.assertFalse(matching_reservation({},"a"))
if __name__ == "__main__":
    unittest.main()
