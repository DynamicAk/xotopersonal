import os
import unittest
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from unittest.mock import patch

import jwt
from pydantic import ValidationError
from starlette.requests import Request

import main

if not hasattr(main, "chat_socket"):
    raise unittest.SkipTest("Legacy JWT and raw WebSocket tests require the retired chat server")

from main import (
    PASSWORDS,
    ConversationRecord,
    RegisterInput,
    SendMessageInput,
    UserRecord,
    app,
    chat_socket,
    create_direct_conversation,
    decode_token,
    lifespan,
    list_messages,
    register,
    send_message,
    store,
    store_message,
)
from starlette.websockets import WebSocketDisconnect


class FakeWebSocket:
    def __init__(self, app, frames):
        self.app = app
        self.frames = frames
        self.headers = {}
        self.sent_events = []

    async def accept(self):
        pass

    async def receive_json(self):
        if not self.frames:
            raise WebSocketDisconnect()
        return self.frames.pop(0)

    async def send_json(self, event):
        self.sent_events.append(event)

    async def close(self, code, reason):
        self.closed = (code, reason)


class AuthTests(unittest.TestCase):
    def test_access_token_requires_valid_signature_and_expiration(self):
        secret = "a" * 32
        user_id = uuid4()
        token = jwt.encode(
            {
                "sub": str(user_id),
                "iat": datetime.now(timezone.utc),
                "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            },
            secret,
            algorithm="HS256",
        )
        self.assertEqual(decode_token(token, secret), user_id)
        with self.assertRaises(ValueError):
            decode_token(token, "b" * 32)
        expired = jwt.encode(
            {
                "sub": str(user_id),
                "iat": datetime.now(timezone.utc) - timedelta(minutes=10),
                "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
            },
            secret,
            algorithm="HS256",
        )
        with self.assertRaises(ValueError):
            decode_token(expired, secret)

    def test_password_hash_verifies_only_matching_password(self):
        hashed = PASSWORDS.hash("correct horse battery staple")
        self.assertTrue(PASSWORDS.verify("correct horse battery staple", hashed))
        self.assertFalse(PASSWORDS.verify("incorrect password", hashed))


class MessageInputTests(unittest.TestCase):
    def test_message_requires_nonempty_text(self):
        with self.assertRaises(ValidationError):
            SendMessageInput(content="  ")

    def test_message_trims_text(self):
        payload = SendMessageInput(content="  hello  ")
        self.assertEqual(payload.content, "hello")

    def test_messages_are_kept_in_memory_and_idempotent(self):
        store.users.clear()
        store.users_by_email.clear()
        store.conversations.clear()
        store.conversation_pairs.clear()
        store.messages.clear()
        sender = UserRecord(uuid4(), "sender@example.com", "Sender", "hash")
        recipient = UserRecord(uuid4(), "recipient@example.com", "Recipient", "hash")
        store.users[sender.id] = sender
        store.users[recipient.id] = recipient
        conversation = ConversationRecord(
            uuid4(), sender.id, recipient.id, datetime.now(timezone.utc)
        )
        store.conversations[conversation.id] = conversation
        message = SendMessageInput(content="Hello")

        first, participants, created = store_message(
            sender.id, conversation.id, message
        )
        retry, _, retry_created = store_message(sender.id, conversation.id, message)

        self.assertEqual(participants, [sender.id, recipient.id])
        self.assertTrue(created)
        self.assertFalse(retry_created)
        self.assertIs(first, retry)
        self.assertIn(message.id, store.messages)


class InMemoryChatFlowTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        store.users.clear()
        store.users_by_email.clear()
        store.conversations.clear()
        store.conversation_pairs.clear()
        store.messages.clear()

    async def test_chat_flow_runs_without_database_configuration(self):
        with patch.dict(os.environ, {"JWT_SECRET": "s" * 32}, clear=True):
            async with lifespan(app):
                request = Request({"type": "http", "app": app, "headers": []})
                first = await register(
                    RegisterInput(
                        email="first@example.com",
                        display_name="First",
                        password="first secure password",
                    ),
                    request,
                )
                second = await register(
                    RegisterInput(
                        email="second@example.com",
                        display_name="Second",
                        password="second secure password",
                    ),
                    request,
                )
                conversation = await create_direct_conversation(
                    second.user.id, request, first.user
                )
                repeated_conversation = await create_direct_conversation(
                    first.user.id, request, second.user
                )
                sent = await send_message(
                    conversation.id,
                    SendMessageInput(content=" Hello "),
                    first.user,
                )
                history = await list_messages(
                    conversation.id, request, second.user, limit=50
                )
                websocket_message_id = uuid4()
                websocket = FakeWebSocket(
                    app,
                    [
                        {"type": "auth", "token": first.access_token},
                        {
                            "type": "message",
                            "id": str(websocket_message_id),
                            "conversation_id": str(conversation.id),
                            "content": "Realtime hello",
                        },
                    ],
                )
                await chat_socket(websocket)

        self.assertEqual(conversation.id, repeated_conversation.id)
        self.assertEqual(sent.content, "Hello")
        self.assertEqual([message.id for message in history], [sent.id])
        self.assertEqual(
            [event["type"] for event in websocket.sent_events],
            ["ready", "message"],
        )
        self.assertEqual(
            websocket.sent_events[1]["message"]["id"], str(websocket_message_id)
        )

    def test_registration_normalizes_email_without_changing_password(self):
        payload = RegisterInput(
            email=" User@example.com ",
            display_name=" Chat User ",
            password="  a long password  ",
        )
        self.assertEqual(payload.email, "user@example.com")
        self.assertEqual(payload.display_name, "Chat User")
        self.assertEqual(payload.password.get_secret_value(), "  a long password  ")


if __name__ == "__main__":
    unittest.main()
