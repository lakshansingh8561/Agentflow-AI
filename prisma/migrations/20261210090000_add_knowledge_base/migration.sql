BEGIN;

-- =========================================================
-- 1. ENABLE PGVECTOR EXTENSION
-- =========================================================

CREATE EXTENSION IF NOT EXISTS vector;

-- =========================================================
-- 2. DOCUMENTS TABLE
-- =========================================================

CREATE TABLE public.documents (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    workspace_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    file_path TEXT NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    file_size INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    error_message TEXT,
    page_count INTEGER,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT documents_pkey PRIMARY KEY (id),
    CONSTRAINT documents_status_check
        CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
    CONSTRAINT documents_file_size_check
        CHECK (file_size > 0),
    CONSTRAINT fk_document_user
        FOREIGN KEY (user_id) REFERENCES public.users(id)
        ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT fk_document_workspace
        FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id)
        ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX idx_documents_workspace_status
    ON public.documents (workspace_id, status);
CREATE INDEX idx_documents_user
    ON public.documents (user_id);
CREATE INDEX idx_documents_created_at
    ON public.documents (created_at);

-- =========================================================
-- 3. DOCUMENT CHUNKS TABLE
-- =========================================================

CREATE TABLE public.document_chunks (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL,
    workspace_id UUID NOT NULL,
    user_id UUID NOT NULL,
    content TEXT NOT NULL,
    embedding vector(384) NOT NULL,
    page_number INTEGER NOT NULL DEFAULT 1,
    chunk_index INTEGER NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT document_chunks_pkey PRIMARY KEY (id),
    CONSTRAINT unique_document_chunk_index
        UNIQUE (document_id, chunk_index),
    CONSTRAINT document_chunks_page_check
        CHECK (page_number >= 1),
    CONSTRAINT fk_document_chunk_document
        FOREIGN KEY (document_id) REFERENCES public.documents(id)
        ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT fk_document_chunk_workspace
        FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id)
        ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT fk_document_chunk_user
        FOREIGN KEY (user_id) REFERENCES public.users(id)
        ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE INDEX idx_document_chunks_workspace
    ON public.document_chunks (workspace_id);
CREATE INDEX idx_document_chunks_document_page
    ON public.document_chunks (document_id, page_number);
CREATE INDEX idx_document_chunks_embedding_hnsw
    ON public.document_chunks
    USING hnsw (embedding vector_cosine_ops);

-- =========================================================
-- 4. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_chunks TO authenticated;

CREATE POLICY documents_workspace_member_policy
    ON public.documents
    FOR ALL
    TO authenticated
    USING (public.is_workspace_member(workspace_id))
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND user_id = public.current_app_user()
    );

CREATE POLICY document_chunks_workspace_member_policy
    ON public.document_chunks
    FOR ALL
    TO authenticated
    USING (public.is_workspace_member(workspace_id))
    WITH CHECK (
        public.is_workspace_member(workspace_id)
        AND user_id = public.current_app_user()
    );

-- =========================================================
-- 5. PGVECTOR SEMANTIC SEARCH FUNCTION
-- =========================================================

CREATE OR REPLACE FUNCTION public.match_document_chunks(
    p_workspace_id uuid,
    p_query_embedding vector(384),
    p_match_threshold double precision DEFAULT 0.35,
    p_match_count integer DEFAULT 5,
    p_document_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
    chunk_id uuid,
    document_id uuid,
    document_name varchar,
    page_number integer,
    chunk_index integer,
    content text,
    metadata jsonb,
    similarity double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
    SELECT
        dc.id AS chunk_id,
        dc.document_id,
        d.name AS document_name,
        dc.page_number,
        dc.chunk_index,
        dc.content,
        dc.metadata,
        1 - (dc.embedding <=> p_query_embedding) AS similarity
    FROM public.document_chunks AS dc
    INNER JOIN public.documents AS d
        ON d.id = dc.document_id
    WHERE dc.workspace_id = p_workspace_id
      AND d.status = 'ready'
      AND (p_document_ids IS NULL OR dc.document_id = ANY(p_document_ids))
      AND (1 - (dc.embedding <=> p_query_embedding)) >= p_match_threshold
    ORDER BY dc.embedding <=> p_query_embedding ASC
    LIMIT GREATEST(1, LEAST(p_match_count, 50));
$$;

REVOKE ALL ON FUNCTION public.match_document_chunks(uuid, vector, double precision, integer, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.match_document_chunks(uuid, vector, double precision, integer, uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.match_document_chunks(uuid, vector, double precision, integer, uuid[]) TO authenticated;

COMMIT;
