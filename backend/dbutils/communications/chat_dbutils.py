from copy import deepcopy
from threading import RLock
from uuid import NAMESPACE_URL, uuid5

from data.test_auth_data import TEST_ACCOUNTS


CONVERSATIONS = {}
CONVERSATION_PAIRS = {}
MESSAGES = {}
ACTIVE_USERS = set()
DATA_LOCK = RLock()

_USER_IDS = {user["id"] for user in TEST_ACCOUNTS}


def list_test_accounts():
    with DATA_LOCK:
        return deepcopy(TEST_ACCOUNTS)


def get_test_user_by_phone(phone):
    with DATA_LOCK:
        user = next((user for user in TEST_ACCOUNTS if user["phone"] == phone), None)
        return deepcopy(user) if user else None


def create_direct_conversation(user_id, peer_id):
    if user_id == peer_id:
        raise ValueError("A conversation needs two different participants")
    if user_id not in _USER_IDS or peer_id not in _USER_IDS:
        raise ValueError("Both participants must be registered test accounts")

    pair = tuple(sorted((user_id, peer_id)))
    with DATA_LOCK:
        conversation_id = CONVERSATION_PAIRS.get(pair)
        if conversation_id is None:
            conversation_id = str(
                uuid5(NAMESPACE_URL, f"xoto-chat:{pair[0]}:{pair[1]}")
            )
            CONVERSATION_PAIRS[pair] = conversation_id
            CONVERSATIONS[conversation_id] = {
                "id": conversation_id,
                "participants": list(pair),
            }
            MESSAGES[conversation_id] = []
        return deepcopy(CONVERSATIONS[conversation_id])


def create_conversation(conversation_id, participants):
    unique_participants = sorted(set(participants))
    if len(unique_participants) != 2 or any(
        participant not in _USER_IDS for participant in unique_participants
    ):
        raise ValueError("Conversation participants must be two registered test accounts")

    with DATA_LOCK:
        conversation = CONVERSATIONS.get(conversation_id)
        if conversation and conversation["participants"] != unique_participants:
            raise ValueError("Conversation ID does not match its participants")
        if not conversation:
            CONVERSATIONS[conversation_id] = {
                "id": conversation_id,
                "participants": unique_participants,
            }
            MESSAGES.setdefault(conversation_id, [])
        return deepcopy(CONVERSATIONS[conversation_id])


def get_conversation(conversation_id):
    with DATA_LOCK:
        conversation = CONVERSATIONS.get(conversation_id)
        return deepcopy(conversation) if conversation else None


def get_conversation_participants(conversation_id):
    conversation = get_conversation(conversation_id)
    return conversation["participants"] if conversation else None


def store_message(message_data):
    conversation_id = message_data["conversation_id"]
    message_id = message_data["message_id"]
    conversation = get_conversation(conversation_id)
    if not conversation:
        raise ValueError("Conversation does not exist")
    if message_data["sender"] not in conversation["participants"]:
        raise ValueError("Sender is not a conversation participant")

    with DATA_LOCK:
        for conversation_messages in MESSAGES.values():
            existing = next(
                (
                    item
                    for item in conversation_messages
                    if item["message_id"] == message_id
                ),
                None,
            )
            if existing:
                if any(
                    existing[field] != message_data[field]
                    for field in ("conversation_id", "sender", "message")
                ):
                    raise ValueError("Message ID has already been used")
                return deepcopy(existing), False

        stored_message = deepcopy(message_data)
        MESSAGES[conversation_id].append(stored_message)
        return deepcopy(stored_message), True


def get_message_status(message_id):
    with DATA_LOCK:
        for messages in MESSAGES.values():
            for message in messages:
                if message["message_id"] == message_id:
                    return message["status"]
    return None


def update_message_status(message_id, status):
    with DATA_LOCK:
        for messages in MESSAGES.values():
            for message in messages:
                if message["message_id"] == message_id:
                    message["status"] = status
                    return True
    return False


def get_conversation_messages(conversation_id, current_earliest_timestamp=None):
    with DATA_LOCK:
        messages = list(MESSAGES.get(conversation_id, []))
        if current_earliest_timestamp:
            messages = [
                message
                for message in messages
                if message["created_at"] < current_earliest_timestamp
            ]
        return deepcopy(
            sorted(
                messages,
                key=lambda message: (
                    message["created_at"],
                    message["message_id"],
                ),
            )
        )


def update_message(message_id, new_message):
    with DATA_LOCK:
        for messages in MESSAGES.values():
            for message in messages:
                if message["message_id"] == message_id and not message["is_deleted"]:
                    message["message"] = new_message
                    return True
    return False


def delete_message(message_id):
    with DATA_LOCK:
        for messages in MESSAGES.values():
            for message in messages:
                if message["message_id"] == message_id:
                    message["is_deleted"] = True
                    message["message"] = ""
                    return True
    return False


def get_unread_count(conversation_id, user_id):
    return sum(
        message["sender"] != user_id and message["status"].upper() != "READ"
        for message in get_conversation_messages(conversation_id)
    )


def update_user_active_status(user_id, is_active):
    with DATA_LOCK:
        if is_active:
            ACTIVE_USERS.add(user_id)
        else:
            ACTIVE_USERS.discard(user_id)


def is_user_active(user_id):
    with DATA_LOCK:
        return user_id in ACTIVE_USERS
