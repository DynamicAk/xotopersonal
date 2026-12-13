import unittest
from uuid import uuid4

from fastapi import HTTPException

from data.test_auth_data import TEST_OTP_CODE
from dbutils.communications import chat_dbutils
try:
    from routes.auth_routes import (
        LoginInput,
        PhoneInput,
        authenticate_user,
        request_login_code,
    )
except ModuleNotFoundError as exc:
    if exc.name != "routes.auth_routes":
        raise
    legacy_phone_routes = False
else:
    legacy_phone_routes = True
from routes.conversation_routes import (
    DirectConversationInput,
    get_or_create_direct_conversation,
    list_conversation_messages,
    list_users,
)
from sockets.conversation_events import register_conversation_events


USER_A = "20000000-0000-4000-8000-000000000001"
USER_B = "10000000-0000-4000-8000-000000000001"


def clear_chat_data():
    with chat_dbutils.DATA_LOCK:
        chat_dbutils.CONVERSATIONS.clear()
        chat_dbutils.CONVERSATION_PAIRS.clear()
        chat_dbutils.MESSAGES.clear()


class FakeSocketServer:
    def __init__(self):
        self.handlers = {}
        self.rooms = []
        self.events = []

    def on(self, name):
        def register(handler):
            self.handlers[name] = handler
            return handler

        return register

    async def enter_room(self, sid, room):
        self.rooms.append((sid, room))

    async def emit(self, event, data, room=None):
        self.events.append((event, data, room))


class ChatApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        clear_chat_data()

    async def test_api_lists_test_accounts_and_creates_same_direct_conversation(self):
        response = await list_users()
        users = response["users"]
        client_account = next(user for user in users if user["role"] == "client")
        companion_account = next(
            user
            for user in users
            if user["role"] == "companion" and user["companion_id"] == "c1"
        )
        self.assertEqual(client_account["id"], USER_A)
        self.assertEqual(client_account["phone"], "9000000100")
        self.assertEqual(companion_account["id"], USER_B)
        self.assertEqual(companion_account["phone"], "9000000101")

        self.assertTrue(any(user["role"] == "client" for user in users))

        first = await get_or_create_direct_conversation(
            DirectConversationInput(user_id=USER_A, peer_id=USER_B)
        )
        second = await get_or_create_direct_conversation(
            DirectConversationInput(user_id=USER_B, peer_id=USER_A)
        )
        self.assertEqual(first["conversation"]["id"], second["conversation"]["id"])

    async def test_api_lists_messages_from_backend_data(self):
        conversation = await get_or_create_direct_conversation(
            DirectConversationInput(user_id=USER_A, peer_id=USER_B)
        )
        response = await list_conversation_messages(conversation["conversation"]["id"])
        self.assertEqual(response, {"messages": []})

    @unittest.skipUnless(legacy_phone_routes, "Legacy fixture phone authentication routes are retired")
    async def test_login_code_request_checks_phone_exists(self):
        response = await request_login_code(PhoneInput(phone="9000000101"))
        self.assertEqual(response["message"], "Phone number accepted")

        with self.assertRaises(HTTPException) as unknown_phone:
            await request_login_code(PhoneInput(phone="9000000199"))
        self.assertEqual(unknown_phone.exception.status_code, 401)

    @unittest.skipUnless(legacy_phone_routes, "Legacy fixture phone authentication routes are retired")
    async def test_auth_resolves_test_account_and_rejects_bad_credentials(self):
        response = await authenticate_user(
            LoginInput(phone="9000000101", code=TEST_OTP_CODE)
        )
        self.assertEqual(response["user"]["id"], USER_B)
        self.assertEqual(response["user"]["role"], "companion")

        with self.assertRaises(HTTPException) as wrong_code:
            await authenticate_user(
                LoginInput(phone="9000000101", code="000000")
            )
        self.assertEqual(wrong_code.exception.status_code, 401)

        with self.assertRaises(HTTPException) as unknown_phone:
            await authenticate_user(
                LoginInput(phone="9000000199", code=TEST_OTP_CODE)
            )
        self.assertEqual(unknown_phone.exception.status_code, 401)


class ConversationSocketTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        clear_chat_data()
        self.server = FakeSocketServer()
        register_conversation_events(self.server)
        self.conversation = chat_dbutils.create_direct_conversation(USER_A, USER_B)

    async def test_join_returns_history_and_rejects_nonparticipants(self):
        join = self.server.handlers["join_conversation"]
        response = await join(
            "socket-a",
            {"conversation_id": self.conversation["id"], "user_id": USER_A},
        )
        self.assertEqual(response, {"messages": []})
        self.assertEqual(
            self.server.rooms,
            [("socket-a", f"conversation_{self.conversation['id']}")],
        )

        rejected = await join(
            "socket-outsider",
            {"conversation_id": self.conversation["id"], "user_id": str(uuid4())},
        )
        self.assertIn("error", rejected)

    async def test_send_delivers_one_idempotently_to_the_conversation_room(self):
        send = self.server.handlers["send_message"]
        payload = {
            "conversation_id": self.conversation["id"],
            "message": "Hello",
            "message_id": str(uuid4()),
            "sender_id": USER_A,
            "receiver_id": USER_B,
        }

        first = await send("socket-a", payload)
        retry = await send("socket-a", payload)

        self.assertEqual(first["status"], "Message sent successfully")
        self.assertFalse(first["duplicate"])
        self.assertTrue(retry["duplicate"])
        self.assertEqual(len(self.server.events), 1)
        self.assertEqual(len(chat_dbutils.get_conversation_messages(self.conversation["id"])), 1)

    async def test_send_rejects_a_receiver_outside_the_conversation(self):
        send = self.server.handlers["send_message"]
        response = await send(
            "socket-a",
            {
                "conversation_id": self.conversation["id"],
                "message": "Hello",
                "message_id": str(uuid4()),
                "sender_id": USER_A,
                "receiver_id": str(uuid4()),
            },
        )
        self.assertIn("error", response)
        self.assertEqual(self.server.events, [])


if __name__ == "__main__":
    unittest.main()
