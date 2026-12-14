-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL DEFAULT 'New Conversation',
    "model" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "role" VARCHAR(20) NOT NULL,
    "content" TEXT NOT NULL,
    "structured_output" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_conversations_user" ON "conversations"("user_id");

-- CreateIndex
CREATE INDEX "idx_conversations_updated_at" ON "conversations"("updated_at");

-- CreateIndex
CREATE INDEX "idx_messages_conversation_created" ON "conversation_messages"("conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "fk_conversation_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "conversation_messages" ADD CONSTRAINT "fk_message_conversation" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- =========================================================
-- AGENTFLOW: AI CONVERSATIONS RLS SECURITY
-- =========================================================

-- 1. Enable Row Level Security

ALTER TABLE public.conversations
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conversation_messages
ENABLE ROW LEVEL SECURITY;


-- =========================================================
-- 2. CONVERSATIONS POLICIES
-- =========================================================

-- Users can only view their own conversations.

CREATE POLICY conversations_select_own
ON public.conversations
FOR SELECT
TO authenticated
USING (
    user_id = public.current_app_user()
);


-- Users can create conversations only for themselves.

CREATE POLICY conversations_insert_own
ON public.conversations
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = public.current_app_user()
);


-- Users can update only their own conversations.

CREATE POLICY conversations_update_own
ON public.conversations
FOR UPDATE
TO authenticated
USING (
    user_id = public.current_app_user()
)
WITH CHECK (
    user_id = public.current_app_user()
);


-- Users can delete only their own conversations.

CREATE POLICY conversations_delete_own
ON public.conversations
FOR DELETE
TO authenticated
USING (
    user_id = public.current_app_user()
);


-- =========================================================
-- 3. CONVERSATION MESSAGES POLICIES
-- =========================================================

-- Users can view messages only from their own conversations.

CREATE POLICY conversation_messages_select_own
ON public.conversation_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.conversations AS c
        WHERE c.id = conversation_messages.conversation_id
          AND c.user_id = public.current_app_user()
    )
);


-- Users can insert messages only into their own conversations.

CREATE POLICY conversation_messages_insert_own
ON public.conversation_messages
FOR INSERT
TO authenticated
WITH CHECK (
    role IN ('user', 'assistant')
    AND EXISTS (
        SELECT 1
        FROM public.conversations AS c
        WHERE c.id = conversation_messages.conversation_id
          AND c.user_id = public.current_app_user()
    )
);

-- =========================================================
-- 4. MESSAGE ROLE CONSTRAINT
-- =========================================================

ALTER TABLE public.conversation_messages
ADD CONSTRAINT conversation_messages_role_check
CHECK (
    role IN ('user', 'assistant', 'system')
);


-- =========================================================
-- 5. TABLE PERMISSIONS
-- =========================================================

-- Conversations: full CRUD access, restricted by RLS.


-- Remove default access from untrusted roles.

REVOKE ALL ON TABLE public.conversations
FROM PUBLIC, anon;

REVOKE ALL ON TABLE public.conversation_messages
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.conversations
TO authenticated;


-- Messages: read and insert only.
-- Message deletion happens through conversation deletion.

GRANT SELECT, INSERT
ON TABLE public.conversation_messages
TO authenticated;