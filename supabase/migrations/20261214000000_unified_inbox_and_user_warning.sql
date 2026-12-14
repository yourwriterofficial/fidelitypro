-- Migration: Unified Support Inbox + Messages (Turninstructor-style) & Per-User Deactivation Warning
--
-- 1. Per-user deactivation warning controls on public.profiles
-- 2. Unified email_threads & email_messages tables with RLS for admins and thread owners

-- ── 1. Per-User Deactivation Warning Controls ────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deactivation_warning_enabled boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivation_warning_hours integer,
  ADD COLUMN IF NOT EXISTS deactivation_warning_message text;

-- ── 2. Unified Support Email Threads & Messages ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_threads (
  id text PRIMARY KEY,
  mailbox_id text NOT NULL DEFAULT 'mb_support',
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'in_app_support')),
  subject text NOT NULL DEFAULT '(No Subject)',
  customer_email text NOT NULL,
  customer_name text NOT NULL DEFAULT 'Customer',
  customer_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'resolved')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  unread boolean NOT NULL DEFAULT true,
  messages_count integer NOT NULL DEFAULT 0,
  tags text[] NOT NULL DEFAULT '{}',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_threads_status_last
  ON public.email_threads (status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_threads_customer_user
  ON public.email_threads (customer_user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_threads_customer_email
  ON public.email_threads (lower(customer_email));

CREATE TABLE IF NOT EXISTS public.email_messages (
  id text PRIMARY KEY,
  thread_id text NOT NULL REFERENCES public.email_threads (id) ON DELETE CASCADE,
  mailbox_id text NOT NULL DEFAULT 'mb_support',
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  from_address text NOT NULL,
  from_name text NOT NULL DEFAULT '',
  to_addresses text[] NOT NULL DEFAULT '{}',
  cc_addresses text[] NOT NULL DEFAULT '{}',
  subject text NOT NULL DEFAULT '(No Subject)',
  body_text text NOT NULL DEFAULT '',
  body_html text NOT NULL DEFAULT '',
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  delivery text DEFAULT 'email',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_messages_thread_created
  ON public.email_messages (thread_id, created_at ASC);

ALTER TABLE public.email_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;

-- Admins have full access
DROP POLICY IF EXISTS "Admins manage email threads" ON public.email_threads;
CREATE POLICY "Admins manage email threads" ON public.email_threads
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins manage email messages" ON public.email_messages;
CREATE POLICY "Admins manage email messages" ON public.email_messages
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Users can view and reply to their own support threads
DROP POLICY IF EXISTS "Users view own email threads" ON public.email_threads;
CREATE POLICY "Users view own email threads" ON public.email_threads
  FOR SELECT USING (
    customer_user_id = auth.uid()
    OR lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Users insert own email threads" ON public.email_threads;
CREATE POLICY "Users insert own email threads" ON public.email_threads
  FOR INSERT WITH CHECK (
    customer_user_id = auth.uid()
    OR lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Users view own email messages" ON public.email_messages;
CREATE POLICY "Users view own email messages" ON public.email_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.email_threads t
      WHERE t.id = email_messages.thread_id
        AND (
          t.customer_user_id = auth.uid()
          OR lower(t.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        )
    )
  );

DROP POLICY IF EXISTS "Users insert own email messages" ON public.email_messages;
CREATE POLICY "Users insert own email messages" ON public.email_messages
  FOR INSERT WITH CHECK (
    direction = 'inbound'
    AND EXISTS (
      SELECT 1 FROM public.email_threads t
      WHERE t.id = email_messages.thread_id
        AND (
          t.customer_user_id = auth.uid()
          OR lower(t.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        )
    )
  );
