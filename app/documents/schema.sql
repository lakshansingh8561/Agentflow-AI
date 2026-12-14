
-- ============================================
-- AGENTFLOW AI
-- PHASE 1 DATABASE SCHEMA
-- PostgreSQL
-- ============================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================
-- 1. USERS TABLE
-- Authentication and account information
-- ============================================

CREATE TABLE public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    email VARCHAR(255) NOT NULL UNIQUE,

    password_hash TEXT NOT NULL,

    is_verified BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================
-- 2. PROFILES TABLE
-- User personal information
-- ============================================

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY,

    full_name VARCHAR(100) NOT NULL,

    username VARCHAR(50) UNIQUE,

    avatar_url TEXT,

    bio TEXT,

    phone VARCHAR(20),

    timezone VARCHAR(100) NOT NULL DEFAULT 'UTC',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_profile_user
        FOREIGN KEY (id)
        REFERENCES public.users(id)
        ON DELETE CASCADE
);

-- ============================================
-- 3. WORKSPACES TABLE
-- ============================================

CREATE TABLE public.workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(150) NOT NULL,

    description TEXT,

    owner_id UUID NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_workspace_owner
        FOREIGN KEY (owner_id)
        REFERENCES public.users(id)
        ON DELETE CASCADE
);

-- ============================================
-- 4. WORKSPACE MEMBERS TABLE
-- ============================================

CREATE TABLE public.workspace_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,

    user_id UUID NOT NULL,

    role VARCHAR(20) NOT NULL DEFAULT 'member',

    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_member_workspace
        FOREIGN KEY (workspace_id)
        REFERENCES public.workspaces(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_member_user
        FOREIGN KEY (user_id)
        REFERENCES public.users(id)
        ON DELETE CASCADE,

    CONSTRAINT valid_member_role
        CHECK (role IN ('owner', 'admin', 'member')),

    CONSTRAINT unique_workspace_member
        UNIQUE (workspace_id, user_id)
);

-- ============================================
-- 5. INDEXES
-- ============================================

CREATE INDEX idx_users_email
ON public.users(email);

CREATE INDEX idx_profiles_username
ON public.profiles(username);

CREATE INDEX idx_workspaces_owner
ON public.workspaces(owner_id);

CREATE INDEX idx_workspace_members_user
ON public.workspace_members(user_id);

CREATE INDEX idx_workspace_members_workspace
ON public.workspace_members(workspace_id);

-- ============================================
-- 6. UPDATED_AT FUNCTION
-- ============================================

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- 7. UPDATED_AT TRIGGERS
-- ============================================

CREATE TRIGGER update_users_timestamp
BEFORE UPDATE ON public.users
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_profiles_timestamp
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_workspaces_timestamp
BEFORE UPDATE ON public.workspaces
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

-- ============================================
-- END AGENTFLOW PHASE 1 SCHEMA
-- ============================================
