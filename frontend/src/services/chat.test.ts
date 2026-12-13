import assert from "node:assert/strict";
import { test } from "node:test";
import { isBackendChatMessage, isChatConversation } from "./chat.ts";

const request = {
  id: "c".repeat(64),
  conversation_id: "c".repeat(64),
  participants: ["member-1", "professional-1"],
  user_id: "member-1",
  professional_id: "professional-1",
  status: "inactive",
  request_status: "requested",
  requested_at: "2026-12-08T10:00:00+00:00",
};

test("accepts the persisted chat-request contract", () => {
  assert.equal(isChatConversation(request), true);
});

test("rejects conversation records without both participants or a valid request state", () => {
  assert.equal(isChatConversation({ ...request, participants: ["member-1"] }), false);
  assert.equal(isChatConversation({ ...request, request_status: "waiting" }), false);
});

test("accepts persisted text messages and rejects incomplete messages", () => {
  const message = {
    conversation_id: request.id,
    sender: "member-1",
    message: "Hello",
    message_id: "9ad5e93a-44ce-4f13-a020-1d3cbde73210",
    created_at: "2026-12-08T10:00:00+00:00",
    status: "SENT",
    is_deleted: false,
  };
  assert.equal(isBackendChatMessage(message), true);
  assert.equal(isBackendChatMessage({ ...message, sender: undefined }), false);
});
