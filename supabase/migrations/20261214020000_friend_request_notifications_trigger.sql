-- Migration: Server-side in-app notifications & Web Push on friend_requests INSERT/ACCEPT
-- Fixes HTTP 403 when non-admin users tried to insert into public.notifications for another user.

CREATE OR REPLACE FUNCTION public.notify_on_friend_request_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name text;
  v_target_user_id uuid;
  v_title text;
  v_message text;
  v_type text;
  v_tag text;
  v_headers jsonb;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    SELECT COALESCE(NULLIF(name, ''), '@' || NULLIF(username, ''), email, 'A member')
      INTO v_actor_name
      FROM public.profiles
      WHERE id = NEW.sender_id;

    v_target_user_id := NEW.receiver_id;
    v_title := 'New Friend Request';
    v_message := COALESCE(v_actor_name, 'A member') || ' sent you a friend request.';
    v_type := 'info';
    v_tag := 'friend-request';
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM 'accepted' AND NEW.status = 'accepted' THEN
    SELECT COALESCE(NULLIF(name, ''), '@' || NULLIF(username, ''), email, 'A member')
      INTO v_actor_name
      FROM public.profiles
      WHERE id = NEW.receiver_id;

    v_target_user_id := NEW.sender_id;
    v_title := 'Friend Request Accepted';
    v_message := COALESCE(v_actor_name, 'A member') || ' accepted your friend request. You can now chat!';
    v_type := 'success';
    v_tag := 'friend-accepted';
  ELSE
    RETURN NEW;
  END IF;

  -- 1. Insert in-app notification row for the recipient
  INSERT INTO public.notifications (user_id, title, message, type, link, read, created_at)
  VALUES (v_target_user_id, v_title, v_message, v_type, '/app/chat', false, now());

  -- 2. Dispatch Web Push via send-push Edge Function (non-blocking)
  BEGIN
    v_headers := public.get_supabase_http_headers();
    PERFORM net.http_post(
      url := 'https://eofbdmhjirbtidtucqkp.supabase.co/functions/v1/send-push',
      headers := v_headers,
      body := jsonb_build_object(
        'user_ids', jsonb_build_array(v_target_user_id),
        'title', v_title,
        'body', v_message,
        'url', '/app/chat',
        'tag', v_tag,
        'notification_type', v_type
      )
    );
  EXCEPTION WHEN OTHERS THEN
    -- Never fail the friend_requests transaction if push dispatch fails
    NULL;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_friend_request_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_friend_request_change ON public.friend_requests;
CREATE TRIGGER trg_notify_friend_request_change
  AFTER INSERT OR UPDATE ON public.friend_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_friend_request_change();
