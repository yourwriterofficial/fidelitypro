-- Add unique case-insensitive @username handle to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL AND username <> '';

-- Safe RPC for authenticated members to search other users by @username, name, or email
-- without exposing sensitive profile columns (wallet_balance, is_admin, restrictions, etc.).
CREATE OR REPLACE FUNCTION public.search_chat_users(search_query text)
RETURNS TABLE (
  id uuid,
  name text,
  email text,
  username text,
  avatar_url text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clean_q text := trim(regexp_replace(coalesce(search_query, ''), '^@+', ''));
BEGIN
  IF auth.uid() IS NULL OR length(clean_q) < 1 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.name,
    p.email,
    p.username,
    p.avatar_url
  FROM public.profiles p
  WHERE p.id <> auth.uid()
    AND coalesce(p.banned, false) = false
    AND (
      p.name ILIKE '%' || clean_q || '%'
      OR p.email ILIKE '%' || clean_q || '%'
      OR coalesce(p.username, '') ILIKE '%' || clean_q || '%'
    )
  ORDER BY
    CASE WHEN lower(coalesce(p.username, '')) = lower(clean_q) THEN 0 ELSE 1 END,
    p.name ASC
  LIMIT 10;
END;
$$;

REVOKE ALL ON FUNCTION public.search_chat_users(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_chat_users(text) TO authenticated;
