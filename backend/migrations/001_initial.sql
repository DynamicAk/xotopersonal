CREATE TABLE users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name VARCHAR(80) NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX users_display_name_prefix_idx
    ON users (lower(display_name) text_pattern_ops);
CREATE INDEX users_email_prefix_idx
    ON users (email text_pattern_ops);

CREATE TABLE direct_conversations (
    id UUID PRIMARY KEY,
    user_one_id UUID NOT NULL REFERENCES users(id),
    user_two_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT direct_conversations_distinct_users CHECK (user_one_id < user_two_id),
    CONSTRAINT direct_conversations_unique_pair UNIQUE (user_one_id, user_two_id)
);

CREATE INDEX direct_conversations_user_two_idx
    ON direct_conversations (user_two_id);

CREATE TABLE messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES direct_conversations(id),
    sender_id UUID NOT NULL REFERENCES users(id),
    content VARCHAR(4000),
    attachment_key TEXT,
    attachment_name VARCHAR(255),
    attachment_content_type VARCHAR(127),
    attachment_size_bytes INTEGER,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    edited_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT messages_have_content_or_attachment CHECK (
        is_deleted OR content IS NOT NULL OR attachment_key IS NOT NULL
    ),
    CONSTRAINT messages_attachment_metadata_complete CHECK (
        (attachment_key IS NULL AND attachment_name IS NULL
            AND attachment_content_type IS NULL AND attachment_size_bytes IS NULL)
        OR
        (attachment_key IS NOT NULL AND attachment_name IS NOT NULL
            AND attachment_content_type IS NOT NULL
            AND attachment_size_bytes IS NOT NULL AND attachment_size_bytes > 0)
    )
);

CREATE INDEX messages_conversation_created_idx
    ON messages (conversation_id, created_at DESC, id DESC);
