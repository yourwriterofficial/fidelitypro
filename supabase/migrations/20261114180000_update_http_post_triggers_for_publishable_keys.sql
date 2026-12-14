-- ==============================================================================
-- Migration: Update net.http_post triggers to use Supabase Publishable Keys
-- Replaces hardcoded legacy anon JWTs in dispatch_admin_push() and
-- process_message_email_queue() with app.settings.supabase_publishable_key and fallback.
-- Opaque sb_publishable_... keys omit the Authorization header.
-- ==============================================================================

-- 1. Helper to construct net.http_post headers
CREATE OR REPLACE FUNCTION public.get_supabase_http_headers()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_key text;
  v_headers jsonb;
BEGIN
  v_key := COALESCE(
    NULLIF(current_setting('app.settings.supabase_publishable_key', true), ''),
    NULLIF(current_setting('app.settings.supabase_anon_key', true), ''),
    NULLIF(current_setting('app.settings.anon_key', true), ''),
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVvZmJkbWhqaXJidGlkdHVjcWtwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxNTk0MzAsImV4cCI6MjA5NzczNTQzMH0.sGuRVekxwUGYPDjaY85DceTBYDpsVX-uaf9qkXoXJDY'
  );

  v_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'apikey', v_key
  );

  IF v_key NOT LIKE 'sb_%' THEN
    v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || v_key);
  END IF;

  RETURN v_headers;
END;
$$;

-- 2. Update dispatch_admin_push
CREATE OR REPLACE FUNCTION public.dispatch_admin_push(
  p_title TEXT,
  p_body TEXT,
  p_link TEXT,
  p_tag TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_ids UUID[];
  v_headers jsonb := public.get_supabase_http_headers();
BEGIN
  SELECT array_agg(DISTINCT id) INTO admin_ids
  FROM public.profiles
  WHERE is_admin = true;

  IF admin_ids IS NULL OR array_length(admin_ids, 1) = 0 THEN
    RETURN;
  END IF;

  -- 1. Insert in-app notifications for all admins
  INSERT INTO public.notifications (user_id, title, message, type, link, read)
  SELECT a, p_title, p_body, 'alert', p_link, false
  FROM unnest(admin_ids) AS a;

  -- 2. Dispatch push notification via pg_net to send-push Edge Function
  PERFORM net.http_post(
    url := 'https://eofbdmhjirbtidtucqkp.supabase.co/functions/v1/send-push',
    headers := v_headers,
    body := jsonb_build_object(
      'user_ids', to_jsonb(admin_ids),
      'title', p_title,
      'body', p_body,
      'url', p_link,
      'tag', p_tag,
      'notification_type', 'alert'
    )
  );
END;
$$;

-- 3. Update process_message_email_queue
CREATE OR REPLACE FUNCTION public.process_message_email_queue()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  sent_count integer := 0;
  v_headers jsonb := public.get_supabase_http_headers();
BEGIN
  FOR r IN
    SELECT id, recipient, subject, html, source_message_id
      FROM public.message_email_queue
     WHERE status = 'pending'
       AND send_after <= now()
     ORDER BY send_after ASC
     LIMIT 50
    FOR UPDATE SKIP LOCKED
  LOOP
    IF r.source_message_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.direct_messages WHERE id = r.source_message_id) THEN
      UPDATE public.message_email_queue SET status = 'cancelled' WHERE id = r.id;
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := 'https://eofbdmhjirbtidtucqkp.supabase.co/functions/v1/send-email',
      headers := v_headers,
      body := jsonb_build_object('to', r.recipient, 'subject', r.subject, 'html', r.html)
    );

    INSERT INTO public.email_logs (recipient, subject, body)
    VALUES (r.recipient, r.subject, r.html);

    UPDATE public.message_email_queue
       SET status = 'sent', sent_at = now()
     WHERE id = r.id;

    sent_count := sent_count + 1;
  END LOOP;

  RETURN sent_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_message_email_queue() FROM PUBLIC, anon, authenticated;
