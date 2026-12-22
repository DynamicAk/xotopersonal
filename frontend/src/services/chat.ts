import { compareChatPosition } from "./chat-room.ts";
import { io, type Socket } from "socket.io-client";
import { onIdTokenChanged } from "firebase/auth";
import { firebaseAuth, firebaseIdToken } from "./firebase.ts";
import type { PresenceStatus } from "./backend.ts";

const presenceLabels = {
  online: "Available",
  away: "Away",
  busy: "Busy",
  offline: "Offline",
  unknown: "Status unavailable",
} as const;
export type ChatPresence = PresenceStatus | "unknown";
export const chatPresenceLabel = (status: ChatPresence = "unknown") =>
  presenceLabels[status];

export type ChatProfessional = {
  id: string;
  photo_file_id?: string;
  display_name: string;
  companion_id: string | null;
  is_therapist: boolean;
  audio_call_enabled: boolean;
  video_call_enabled: boolean;
  availability_status: "available" | "away";
  presence_status?: ChatPresence;
};

export type ChatConversation = {
  id: string;
  conversation_id: string;
  participants: string[];
  user_id: string;
  professional_id: string;
  status: "inactive" | "active" | "blocked";
  request_status: "requested" | "accepted" | "declined" | "ended";
  requested_at: string;
  requester_name?: string;
  professional_name?: string;
};

export type BackendChatMessage = {
  conversation_id: string;
  sender: string;
  message: string;
  message_id: string;
  created_at: string;
  status: string;
  is_deleted: boolean;
};

type MessageCursor = { at: string; id: string };
type HistoryRequest = { conversation_id: string; after?: MessageCursor; before?: MessageCursor };

type JoinResponse = {
  error?: string;
  request_status?: ChatConversation["request_status"];
  conversation?: ChatConversation;
  messages?: BackendChatMessage[];
  has_more?: boolean;
};

type SendResponse = {
  error?: string;
  request_status?: ChatConversation["request_status"];
  status?: string;
  message?: BackendChatMessage;
};

type ServerToClientEvents = {
  chat_request: (data: {
    conversation_id: string;
    requester_id: string;
    requested_at: string;
  }) => void;
  voice_call_request: (data: {
    session_id: string;
    requested_at: string;
  }) => void;
  voice_call_status: (data: { session_id: string; status: string; payment_status?: string | null }) => void;
  directory_changed: () => void;
  session_sync_required: () => void;
  scheduled_booking_changed: (data: { id: string }) => void;
  chat_sync_required: () => void;
  chat_access_changed: (data: { conversation_id: string }) => void;
  receive_message: (message: BackendChatMessage) => void;
  chat_status: (data: {
    conversation_id: string;
    status?: string;
    request_status?: string;
    requested_at?: string;
  }) => void;
  chat_notification: (data: {
    conversation_id: string;
    message_id: string;
  }) => void;
  typing: (data: { sender: string }) => void;
  stop_typing: (data: { sender: string }) => void;
};

type ClientToServerEvents = {
  join_conversation: (
    data: HistoryRequest,
    acknowledge: (response: JoinResponse) => void,
  ) => void;
  conversation_history: (data: HistoryRequest, acknowledge: (response: JoinResponse) => void) => void;
  send_message: (
    data: {
      conversation_id: string;
      message: string;
      message_id: string;
    },
    acknowledge: (response: SendResponse) => void,
  ) => void;
  typing: (data: { conversation_id: string }) => void;
  stop_typing: (data: { conversation_id: string }) => void;
};

type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type ChatConnectionHandlers = {
  onConnectionChange: (connected: boolean) => void;
  onHistory: (messages: BackendChatMessage[]) => void;
  onOlderChange?: (hasOlder: boolean) => void;
  onMessage: (message: BackendChatMessage) => void;
  onStatus: (status: string) => void;
  onTyping: (typing: boolean) => void;
  onError: (error: Error) => void;
};

export type ChatConnection = {
  send: (message: string, messageId: string) => Promise<BackendChatMessage>;
  loadOlder: () => Promise<void>;
  startTyping: () => void;
  stopTyping: () => void;
  close: () => void;
};

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ??
  process.env.NEXT_PUBLIC_CHAT_API_URL ??
  "http://localhost:8000"
).replace(/\/$/, "");
const SOCKET_URL = process.env.NEXT_PUBLIC_CHAT_SOCKET_URL ?? API_URL;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isProfessional(value: unknown): value is ChatProfessional {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.display_name === "string" &&
    (value.companion_id === null || typeof value.companion_id === "string") &&
    typeof value.is_therapist === "boolean" &&
    typeof value.audio_call_enabled === "boolean" &&
    typeof value.video_call_enabled === "boolean" &&
    (value.availability_status === "available" ||
      value.availability_status === "away") &&
    (value.presence_status === undefined ||
      (typeof value.presence_status === "string" &&
        Object.hasOwn(presenceLabels, value.presence_status)))
  );
}

export function isChatConversation(value: unknown): value is ChatConversation {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.conversation_id === "string" &&
    Array.isArray(value.participants) &&
    value.participants.length === 2 &&
    value.participants.every((id) => typeof id === "string") &&
    new Set(value.participants).size === 2 &&
    typeof value.user_id === "string" &&
    typeof value.professional_id === "string" &&
    (value.status === "inactive" ||
      value.status === "active" ||
      value.status === "blocked") &&
    (value.request_status === "requested" ||
      value.request_status === "accepted" ||
      value.request_status === "declined" ||
      value.request_status === "ended") &&
    typeof value.requested_at === "string"
  );
}

export function isBackendChatMessage(
  value: unknown,
): value is BackendChatMessage {
  return (
    isRecord(value) &&
    typeof value.conversation_id === "string" &&
    typeof value.sender === "string" &&
    typeof value.message === "string" &&
    typeof value.message_id === "string" &&
    typeof value.created_at === "string" &&
    typeof value.status === "string" &&
    typeof value.is_deleted === "boolean"
  );
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const token = await firebaseIdToken();
  if (!token) throw new Error("Sign in again to continue.");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...init?.headers,
      },
    });
  } catch {
    throw new Error("Can’t reach Xoto. Check your connection and try again.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      isRecord(body) && typeof body.detail === "string"
        ? body.detail
        : `Chat request failed (${response.status})`;
    throw new Error(detail);
  }
  return body;
}

let directoryCache: { uid: string; expires: number; items: ChatProfessional[] } | undefined;
let directoryRequest: { uid: string; version: number; result: Promise<ChatProfessional[]> } | undefined;
let directoryVersion = 0;

export function invalidateChatProfessionals() {
  directoryCache = undefined;
  directoryVersion += 1;
}

export async function listChatProfessionals(): Promise<ChatProfessional[]> {
  const auth = firebaseAuth();
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Sign in to see professionals.");
  if (directoryCache?.uid === uid && directoryCache.expires > Date.now()) return directoryCache.items;
  const version = directoryVersion;
  if (directoryRequest?.uid === uid && directoryRequest.version === version) return directoryRequest.result;
  const result = fetchChatProfessionals().then((items) => {
    if (version === directoryVersion && auth.currentUser?.uid === uid) {
      directoryCache = { uid, items, expires: Date.now() + 60_000 };
    }
    return items;
  }).finally(() => {
    if (directoryRequest?.result === result) directoryRequest = undefined;
  });
  directoryRequest = { uid, version, result };
  return result;
}

const presenceFallbacks = new Map<string, Promise<ChatProfessional[]>>();

export async function loadChatPresenceFallback(): Promise<ChatProfessional[]> {
  const auth = firebaseAuth();
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Sign in to see availability.");
  const pending = presenceFallbacks.get(uid);
  if (pending) return pending;
  const result = fetchChatProfessionals(false).finally(() => presenceFallbacks.delete(uid));
  presenceFallbacks.set(uid, result);
  return result;
}

async function fetchChatProfessionals(realtime = true): Promise<ChatProfessional[]> {
  const professionals: ChatProfessional[] = [];
  let cursor: string | undefined;
  do {
    const query = new URLSearchParams({ limit: "100", realtime: String(realtime) });
    if (cursor) query.set("cursor", cursor);
    const body = await request(`/chat/professionals?${query}`);
    if (
      !isRecord(body) ||
      !Array.isArray(body.items) ||
      !body.items.every(isProfessional) ||
      !(body.next_cursor === null || typeof body.next_cursor === "string")
    ) {
      throw new Error("Chat API returned an invalid professional list.");
    }
    professionals.push(...body.items);
    cursor = body.next_cursor ?? undefined;
  } while (cursor);
  return professionals;
}

export async function getChatProfessional(
  id: string,
  realtime = false,
): Promise<ChatProfessional> {
  const query = realtime ? "?realtime=true" : "";
  const body = await request(`/chat/professionals/${encodeURIComponent(id)}${query}`);
  if (!isProfessional(body)) {
    throw new Error("Chat API returned an invalid professional profile.");
  }
  return body;
}

export async function requestChat(
  professionalId: string,
): Promise<ChatConversation> {
  if (!professionalId.trim())
    throw new Error("Choose a professional before requesting a chat.");
  const body = await request("/chat/conversations", {
    method: "POST",
    body: JSON.stringify({ professional_id: professionalId }),
  });
  if (!isRecord(body) || !isChatConversation(body.conversation)) {
    throw new Error("Chat API returned an invalid conversation.");
  }
  return body.conversation;
}

const chatLists = new Map<string, Promise<unknown>>();

async function requestChatList(path: string): Promise<unknown> {
  const auth = firebaseAuth();
  await auth.authStateReady();
  const key = JSON.stringify([auth.currentUser?.uid, path]);
  const pending = chatLists.get(key);
  if (pending) return pending;
  const result = request(path).finally(() => chatLists.delete(key));
  chatLists.set(key, result);
  return result;
}

export type ConversationPage = { items: ChatConversation[]; next_cursor: string | null };

export async function listChatPage(cursor?: string, requestsOnly = false, limit?: number): Promise<ConversationPage> {
  const query = new URLSearchParams();
  if (cursor) query.set("cursor", cursor);
  if (limit) query.set("limit", String(limit));
  const body = await requestChatList(`/chat/${requestsOnly ? "requests" : "conversations"}?${query}`);
  if (!isRecord(body) || !Array.isArray(body.items) || !body.items.every(isChatConversation)) {
    throw new Error("Chat API returned an invalid conversation page.");
  }
  return { items: body.items, next_cursor: typeof body.next_cursor === "string" ? body.next_cursor : null };
}

export async function listChatConversations(): Promise<ChatConversation[]> {
  return (await listChatPage()).items;
}

export async function getChatConversation(
  conversationId: string,
): Promise<ChatConversation> {
  const body = await request(
    `/chat/conversations/${encodeURIComponent(conversationId)}`,
  );
  if (!isRecord(body) || !isChatConversation(body.conversation)) {
    throw new Error("Chat API returned an invalid conversation.");
  }
  return body.conversation;
}

export async function endChatConversation(
  conversationId: string,
  requestedAt: string,
): Promise<void> {
  const body = await request(
    `/chat/conversations/${encodeURIComponent(conversationId)}/end`,
    {
      method: "POST",
      body: JSON.stringify({ requested_at: requestedAt }),
    },
  );
  if (
    !isRecord(body) ||
    !isChatConversation(body.conversation) ||
    body.conversation.request_status !== "ended"
  ) {
    throw new Error("The server did not confirm that the chat ended.");
  }
}

export async function listChatRequests(limit?: number): Promise<ChatConversation[]> {
  return (await listChatPage(undefined, true, limit)).items;
}

export async function respondToChatRequest(
  conversation: Pick<ChatConversation, "id" | "requested_at">,
  accept: boolean,
): Promise<ChatConversation> {
  const body = await request(
    `/chat/conversations/${encodeURIComponent(conversation.id)}/respond`,
    {
      method: "POST",
      body: JSON.stringify({ accept, requested_at: conversation.requested_at }),
    },
  );
  if (!isRecord(body) || !isChatConversation(body.conversation)) {
    throw new Error("Chat API returned an invalid conversation.");
  }
  return body.conversation;
}

type NotificationHandlers = {
  onSessionSync?: () => void;
  onScheduledBookingChange?: ServerToClientEvents["scheduled_booking_changed"];
  onSessionRequest?: ServerToClientEvents["voice_call_request"];
  onSessionStatus?: ServerToClientEvents["voice_call_status"];
  onChatSync?: () => void;
  onChatRequest?: ServerToClientEvents["chat_request"];
  onChatStatus?: ServerToClientEvents["chat_status"];
  onDirectoryChange?: () => void;
  onDisconnect?: () => void;
  onConnect?: () => void;
  onError?: (error: Error) => void;
};

const notificationSubscribers = new Set<NotificationHandlers>();
let notificationSocket: ChatSocket | undefined;
let stopNotificationAuth: (() => void) | undefined;

export function listenForNotifications(handlers: NotificationHandlers) {
  notificationSubscribers.add(handlers);
  if (!notificationSocket) {
    const notifyError = (error: Error) => {
      for (const subscriber of notificationSubscribers) subscriber.onError?.(error);
    };
    const socket: ChatSocket = io(SOCKET_URL, {
      autoConnect: false,
      auth: (callback) => {
        void firebaseIdToken().then(
          (token) => callback({ token }),
          (error: unknown) => {
            notifyError(error instanceof Error ? error : new Error("Could not authenticate notifications."));
            callback({ token: null });
          },
        );
      },
    });
    notificationSocket = socket;
    socket.on("connect", () => {
      invalidateChatProfessionals();
      for (const subscriber of notificationSubscribers) subscriber.onConnect?.();
    });
    socket.on("disconnect", () => {
      for (const subscriber of notificationSubscribers) subscriber.onDisconnect?.();
    });
    socket.on("connect_error", notifyError);
    socket.on("voice_call_request", (data) => {
      for (const subscriber of notificationSubscribers) subscriber.onSessionRequest?.(data);
    });
    socket.on("voice_call_status", (data) => {
      for (const subscriber of notificationSubscribers) subscriber.onSessionStatus?.(data);
    });
    socket.on("chat_request", (data) => {
      for (const subscriber of notificationSubscribers) subscriber.onChatRequest?.(data);
    });
    socket.on("chat_status", (data) => {
      for (const subscriber of notificationSubscribers) subscriber.onChatStatus?.(data);
    });
    socket.on("chat_sync_required", () => {
      for (const subscriber of notificationSubscribers) subscriber.onChatSync?.();
    });
    socket.on("scheduled_booking_changed", (data) => {
      for (const subscriber of notificationSubscribers) subscriber.onScheduledBookingChange?.(data);
    });
    socket.on("session_sync_required", () => {
      for (const subscriber of notificationSubscribers) subscriber.onSessionSync?.();
    });
    socket.on("directory_changed", () => {
      invalidateChatProfessionals();
      for (const subscriber of notificationSubscribers) subscriber.onDirectoryChange?.();
    });
    try {
      stopNotificationAuth = onIdTokenChanged(firebaseAuth(), (user) => {
        socket.disconnect();
        if (user?.emailVerified) socket.connect();
      }, notifyError);
    } catch (error) {
      queueMicrotask(() => notifyError(error instanceof Error ? error : new Error("Notifications unavailable.")));
    }
  } else if (notificationSocket.connected) {
    queueMicrotask(() => {
      if (notificationSubscribers.has(handlers)) handlers.onConnect?.();
    });
  }

  return () => {
    notificationSubscribers.delete(handlers);
    if (notificationSubscribers.size === 0) {
      stopNotificationAuth?.();
      stopNotificationAuth = undefined;
      notificationSocket?.disconnect();
      notificationSocket = undefined;
    }
  };
}

export function listenForChatRequests(
  onRequest: () => void,
  onError: (error: Error) => void,
) {
  return listenForNotifications({
    onChatSync: onRequest,
    onChatRequest: onRequest,
    onChatStatus: onRequest,
    onConnect: onRequest,
    onError,
  });
}

export type VoiceCallEventHandlers = {
  onRequest: (data: { session_id: string }) => void;
  onStatus: (data: { session_id: string; status: string }) => void;
  onError: (error: Error) => void;
  onConnect?: () => void;
};

export function listenForVoiceCallEvents(handlers: VoiceCallEventHandlers) {
  return listenForNotifications({
    onSessionSync: handlers.onConnect,
    onSessionRequest: handlers.onRequest,
    onSessionStatus: handlers.onStatus,
    onConnect: handlers.onConnect,
    onError: handlers.onError,
  });
}

export function connectChat(
  conversationId: string,
  userId: string,
  handlers: ChatConnectionHandlers,
  requestVersion?: string,
): ChatConnection {
  const socket: ChatSocket = io(SOCKET_URL, {
    autoConnect: false,
    auth: (callback) => {
      void firebaseIdToken().then(
        (token) => callback({ token }),
        (error: unknown) =>
          handlers.onError(
            error instanceof Error
              ? error
              : new Error("Could not authenticate the chat connection."),
          ),
      );
    },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  let joined = false;
  let joining = false;
  let active = false;
  let ended = false;
  let requestedAt = requestVersion;
  let newest: MessageCursor | undefined;
  let oldest: MessageCursor | undefined;
  let olderAvailable = false;
  let browsingOlder = false;
  let connectionVersion = 0;
  const buffered = new Map<string, BackendChatMessage>();

  function moveNewest(message: BackendChatMessage) {
    const cursor = { at: message.created_at, id: message.message_id };
    if (!newest || compareChatPosition(cursor.at, cursor.id, newest.at, newest.id) > 0) newest = cursor;
  }

  function historyRequest(cursor: { before?: MessageCursor; after?: MessageCursor }) {
    return socket.timeout(10_000).emitWithAck("conversation_history", {
      conversation_id: conversationId, ...cursor,
    });
  }

  async function applyJoin(response: JoinResponse, resume: MessageCursor | undefined, version: number) {
    let page = response;
    while (true) {
      if (version !== connectionVersion || !socket.connected || ended) return;
      if (page.error) throw new Error(page.error);
      const messages = (page.messages ?? []).filter(isBackendChatMessage);
      if (!resume) {
        if (messages[0]) oldest = { at: messages[0].created_at, id: messages[0].message_id };
        olderAvailable = page.has_more === true;
        handlers.onOlderChange?.(olderAvailable);
      }
      handlers.onHistory(messages);
      for (const message of messages) moveNewest(message);
      const last = messages.at(-1);
      if (!resume || !page.has_more || !last) break;
      page = await historyRequest({ after: { at: last.created_at, id: last.message_id } });
    }
    joined = true;
    active = response.conversation?.status === "active";
    requestedAt = response.conversation?.requested_at;
    for (const message of buffered.values()) {
      handlers.onMessage(message);
      moveNewest(message);
    }
    buffered.clear();
    if (response.conversation) handlers.onStatus(response.conversation.request_status);
    if (active) handlers.onStatus("active");
    handlers.onConnectionChange(true);
  }

  function chatEnded() {
    if (ended) return;
    ended = true;
    active = false;
    handlers.onStatus("ended");
    socket.disconnect();
  }

  function joinConversation() {
    if (!socket.connected || joined || joining || ended) return;
    joining = true;
    const version = connectionVersion;
    const resume = newest;
    socket
      .timeout(10_000)
      .emit(
        "join_conversation",
        { conversation_id: conversationId, after: resume },
        (timeoutError, response) => {
          if (version !== connectionVersion || !socket.connected || ended) return;
          if (timeoutError || response.error || !response.conversation) joining = false;
          if (timeoutError) {
            joined = false;
            handlers.onConnectionChange(false);
            handlers.onError(
              new Error("The server did not respond while joining the chat."),
            );
            return;
          }
          if (response.request_status === "ended") {
            chatEnded();
            return;
          }
          if (
            response.request_status === "requested" ||
            response.request_status === "declined"
          ) {
            handlers.onStatus(response.request_status);
            return;
          }
          if (response.error || !response.conversation) {
            joined = false;
            handlers.onConnectionChange(false);
            handlers.onError(
              new Error(response.error ?? "Could not join this conversation."),
            );
            return;
          }
          void applyJoin(response, resume, version).catch((error: unknown) => {
            if (version !== connectionVersion || ended) return;
            handlers.onError(error instanceof Error ? error : new Error("Could not synchronize chat messages."));
          }).finally(() => {
            if (version === connectionVersion) joining = false;
          });
        },
      );
  }

  socket.on("connect", joinConversation);

  socket.on("disconnect", () => {
    connectionVersion += 1;
    buffered.clear();
    joined = false;
    joining = false;
    active = false;
    handlers.onConnectionChange(false);
  });

  socket.on("connect_error", (error) => {
    handlers.onConnectionChange(false);
    handlers.onError(error);
  });

  socket.on("receive_message", (message) => {
    if (!isBackendChatMessage(message) || message.conversation_id !== conversationId) return;
    if (joining && !joined) buffered.set(message.message_id, message);
    else if (active && joined) {
      handlers.onMessage(message);
      moveNewest(message);
    }
  });

  socket.on("chat_access_changed", (data) => {
    if (data.conversation_id !== conversationId || ended) return;
    connectionVersion += 1;
    joined = false;
    joining = false;
    active = false;
    buffered.clear();
    handlers.onConnectionChange(false);
    joinConversation();
  });

  socket.on("chat_status", (data) => {
    if (ended || data.conversation_id !== conversationId) return;
    if (data.request_status === "ended") {
      if (
        !requestedAt ||
        !data.requested_at ||
        requestedAt === data.requested_at
      )
        chatEnded();
      return;
    }
    if (data.request_status) handlers.onStatus(data.request_status);
    if (data.status) {
      active = data.status === "active";
      if (!active || joined) handlers.onStatus(data.status);
    }
    if (
      !joined &&
      (data.request_status === "accepted" || data.status === "active")
    ) {
      joinConversation();
    }
  });

  socket.on("typing", (data) => handlers.onTyping(data.sender !== userId));
  socket.on("stop_typing", (data) => {
    if (data.sender !== userId) handlers.onTyping(false);
  });
  socket.connect();

  return {
    async loadOlder() {
      if (browsingOlder || !joined || !active || !oldest || !olderAvailable) return;
      browsingOlder = true;
      const version = connectionVersion;
      try {
        const page = await historyRequest({ before: oldest });
        if (version !== connectionVersion || ended) return;
        if (page.error) throw new Error(page.error);
        const messages = (page.messages ?? []).filter(isBackendChatMessage);
        if (messages[0]) oldest = { at: messages[0].created_at, id: messages[0].message_id };
        olderAvailable = page.has_more === true;
        handlers.onHistory(messages);
        handlers.onOlderChange?.(olderAvailable);
      } catch (error) {
        handlers.onError(error instanceof Error ? error : new Error("Could not load older messages."));
      } finally {
        browsingOlder = false;
      }
    },
    send(message, messageId) {
      return new Promise((resolve, reject) => {
        if (!joined || !active || !socket.connected) {
          reject(new Error("The chat is not active yet."));
          return;
        }
        socket
          .timeout(10_000)
          .emit(
            "send_message",
            { conversation_id: conversationId, message, message_id: messageId },
            (timeoutError, response) => {
              if (timeoutError) {
                reject(
                  new Error(
                    "The server did not acknowledge the message. Try again.",
                  ),
                );
                return;
              }
              if (response.request_status === "ended") chatEnded();
              if (response.error) {
                reject(new Error(response.error));
                return;
              }
              if (
                response.status !== "Message sent successfully" ||
                !isBackendChatMessage(response.message)
              ) {
                reject(new Error("The server did not confirm the message."));
                return;
              }
              resolve(response.message);
            },
          );
      });
    },
    startTyping() {
      if (joined && active)
        socket.emit("typing", { conversation_id: conversationId });
    },
    stopTyping() {
      if (joined && active)
        socket.emit("stop_typing", { conversation_id: conversationId });
    },
    close() {
      socket.disconnect();
    },
  };
}
