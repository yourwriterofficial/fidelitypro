import { supabase } from './supabaseClient';
import { toast } from 'sonner';

export interface NotifyParams {
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'alert';
  link?: string;
}

let cachedLockedSettings: Record<string, boolean> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 300000; // 5 minutes in milliseconds

/**
 * Checks if a specific notification type (email or push) is enabled for a user.
 * It first checks if the preference is locked (forced ON) by the admin.
 * If not locked, it falls back to the user's saved preferences.
 */
export async function isNotificationEnabled(
  userId: string,
  prefKey: 'email_info' | 'email_warning' | 'email_success' | 'email_alert' | 'push_info' | 'push_warning' | 'push_success' | 'push_alert'
): Promise<boolean> {
  try {
    const now = Date.now();
    let lockedConfig = cachedLockedSettings;

    // 1. Fetch locked config (if cache expired) and user preference in parallel
    const lockPromise = (!lockedConfig || (now - cacheTimestamp > CACHE_TTL))
      ? supabase.from('settings').select('value').eq('key', 'locked_notifications').maybeSingle()
      : Promise.resolve({ data: null, error: null });

    const [lockRes, prefRes] = await Promise.all([
      lockPromise,
      supabase.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle()
    ]);

    // Update cache if we fetched new locked settings
    if (lockRes?.data?.value) {
      try {
        lockedConfig = JSON.parse(lockRes.data.value);
        cachedLockedSettings = lockedConfig;
        cacheTimestamp = now;
      } catch (e) {
        console.error('[notify] Failed to parse locked_notifications setting:', e);
      }
    }

    // 2. If locked by admin, it is forced ON (true)
    if (lockedConfig && lockedConfig[prefKey] === true) {
      return true;
    }

    // 3. Otherwise, check user preference
    if (prefRes?.data) {
      return prefRes.data[prefKey] !== false;
    }
    
    // Default to true if no preference row exists
    return true;
  } catch (e) {
    console.error('[notify] Error in isNotificationEnabled:', e);
    return true; // Safe fallback
  }
}

/**
 * Simple client-side rate limiter for outbound notification triggers.
 * Limit: 5 dispatches per 60 seconds per client browser. This guards
 * against a single-recipient call site looping/misfiring — it must NOT be
 * applied per-recipient inside a bulk fan-out (see notifyUsers/notifyAdmins
 * below), or broadcasting to more than 5 users silently drops everyone
 * past the 5th.
 */
function checkRateLimit(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return true; // SSR or server context: bypass
  }
  try {
    const key = 'notification_rate_limit_timestamps';
    const now = Date.now();
    const windowMs = 60000;
    const limit = 5;

    const raw = localStorage.getItem(key);
    let timestamps: number[] = raw ? JSON.parse(raw) : [];

    timestamps = timestamps.filter(t => (now - t) < windowMs);

    if (timestamps.length >= limit) {
      console.warn(`[notify] Rate limit reached.`);
      return false;
    }

    timestamps.push(now);
    localStorage.setItem(key, JSON.stringify(timestamps));
    return true;
  } catch (e) {
    return true; // Fail-safe
  }
}

/**
 * Inserts the in-app notification in Supabase and invokes the send-push
 * edge function to dispatch web push, with no rate limiting — callers
 * (notifyUser for single-recipient call sites, notifyUsers/notifyAdmins for
 * bulk fan-out) are responsible for their own rate-limit policy.
 */
async function dispatchNotification(params: NotifyParams): Promise<void> {
  const { userId, title, message, type, link } = params;

  // 1. Write to database notifications table
  const { error } = await supabase.from('notifications').insert({
    user_id: userId,
    title,
    message,
    type,
    link: link || null,
    read: false,
    created_at: new Date().toISOString(),
  });
  if (error) {
    console.error('[notify] Failed to write to notifications table:', error);
    throw error;
  }

  // 2. Call send-push edge function (respecting push preferences & admin locks)
  try {
    const key = `push_${type}` as const;
    const pushEnabled = await isNotificationEnabled(userId, key);

    if (pushEnabled) {
      const { error: pushError } = await supabase.functions.invoke('send-push', {
        body: {
          user_ids: [userId],
          title,
          body: message,
          url: link || '/app',
          tag: type,
          notification_type: type,
        },
      });
      if (pushError) {
        console.warn('[notify] Push notification edge function returned error (non-fatal):', pushError);
      }
    }
  } catch (e) {
    console.warn('[notify] Push notification invoke failed (non-fatal):', e);
  }
}

/**
 * Sends a notification to a single recipient, rate-limited per browser.
 */
export async function notifyUser(params: NotifyParams): Promise<void> {
  if (!checkRateLimit()) {
    toast.error('Notification rate limit reached. Please wait a moment.');
    return;
  }
  await dispatchNotification(params);
}

/** Sends an email to a user, respecting their notification preferences & admin locks */
export async function sendEmailToUser(
  userId: string,
  type: 'info' | 'warning' | 'success' | 'alert',
  subject: string,
  htmlContent: string
): Promise<boolean> {
  if (!checkRateLimit()) {
    toast.error('Email rate limit reached. Please wait a moment.');
    return false;
  }
  try {
    // 1. Get user profile and email
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('email')
      .eq('id', userId)
      .single();
    
    if (profErr || !profile?.email) return false;

    // 2. Check notification preferences (respecting admin locks)
    const key = `email_${type}` as const;
    const emailEnabled = await isNotificationEnabled(userId, key);
    
    if (!emailEnabled) {
      console.log(`[notify] Email notification for type ${type} is disabled by user ${userId}`);
      return false;
    }

    // 3. Send email
    const res = await sendEmailAndLog(profile.email, subject, htmlContent);
    if (res?.error) throw res.error;
    return true;
  } catch (err) {
    console.error('[notify] sendEmailToUser failed:', err);
    return false;
  }
}

/**
 * Queues a "new message" email for a user. The server holds it for 5 minutes
 * (enforced by a DB trigger) and cancels it if the source message is deleted
 * in the meantime. Respects the user's notification preferences & admin locks.
 */
export async function queueMessageEmailToUser(
  userId: string,
  sourceMessageId: string,
  type: 'info' | 'warning' | 'success' | 'alert',
  subject: string,
  htmlContent: string
): Promise<boolean> {
  try {
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('email')
      .eq('id', userId)
      .single();
    if (profErr || !profile?.email) return false;

    const emailEnabled = await isNotificationEnabled(userId, `email_${type}` as const);
    if (!emailEnabled) return false;

    const { error } = await supabase.from('message_email_queue').insert({
      user_id: userId,
      source_message_id: sourceMessageId,
      recipient: profile.email,
      subject,
      html: htmlContent,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[notify] queueMessageEmailToUser failed:', err);
    return false;
  }
}

export interface NotifyBatchResult {
  total: number;
  inserted: number;
  pushOk: boolean;
  pushError?: string;
}

export interface EmailBatchResult {
  sent: number;
  skippedByPref: number;
  failed: number;
}

/** Sends a notification to multiple users (batched DB insert + batched push fan-out) */
export async function notifyUsers(userIds: string[], params: Omit<NotifyParams, 'userId'>): Promise<NotifyBatchResult> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { total: 0, inserted: 0, pushOk: true };
  }

  const nowIso = new Date().toISOString();
  const rows = uniqueIds.map(userId => ({
    user_id: userId,
    title: params.title,
    message: params.message,
    type: params.type,
    link: params.link || null,
    read: false,
    created_at: nowIso,
  }));

  const { error: insertError } = await supabase.from('notifications').insert(rows);
  if (insertError) {
    console.error('[notifyUsers] Batch notifications insert failed:', insertError);
    throw insertError;
  }

  let pushOk = true;
  let pushError: string | undefined;
  const chunkSize = 50;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    try {
      const { error } = await supabase.functions.invoke('send-push', {
        body: {
          user_ids: chunk,
          title: params.title,
          body: params.message,
          url: params.link || '/app',
          tag: params.type,
          notification_type: params.type,
        },
      });
      if (error) {
        pushOk = false;
        pushError = error.message || 'Push service error';
        console.warn('[notifyUsers] send-push error:', error);
      }
    } catch (err: any) {
      pushOk = false;
      pushError = err?.message || 'Failed to invoke send-push';
      console.warn('[notifyUsers] send-push exception:', err);
    }
  }

  return { total: uniqueIds.length, inserted: uniqueIds.length, pushOk, pushError };
}

/** Sends an email alert to multiple users (bulk fan-out, respecting user email preferences & admin locks) */
export async function sendEmailsToUsers(
  userIds: string[],
  type: 'info' | 'warning' | 'success' | 'alert',
  subject: string,
  htmlContent: string
): Promise<EmailBatchResult> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, skippedByPref: 0, failed: 0 };

  const { data: profiles, error: profErr } = await supabase
    .from('profiles')
    .select('id, email')
    .in('id', uniqueIds);
  if (profErr) throw profErr;

  let sent = 0;
  let skippedByPref = 0;
  let failed = 0;
  const key = `email_${type}` as const;

  const chunkSize = 5;
  const list = profiles || [];
  for (let i = 0; i < list.length; i += chunkSize) {
    const chunk = list.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (profile) => {
        if (!profile.email) {
          failed += 1;
          return;
        }
        try {
          const enabled = await isNotificationEnabled(profile.id, key);
          if (!enabled) {
            skippedByPref += 1;
            return;
          }
          const res = await sendEmailAndLog(profile.email, subject, htmlContent);
          if (res?.error) {
            failed += 1;
          } else {
            sent += 1;
          }
        } catch (err) {
          console.error(`[notify] sendEmailsToUsers failed for ${profile.email}:`, err);
          failed += 1;
        }
      })
    );
  }

  return { sent, skippedByPref, failed };
}

/** Sends an in-app and web-push notification to all admin profiles */
export async function notifyAdmins(params: Omit<NotifyParams, 'userId'>): Promise<void> {
  const { title, message, type = 'alert', link = '/admin' } = params;
  try {
    // 1. Fetch admin IDs if queryable from current session
    let adminIds: string[] = [];
    try {
      const { data: admins } = await supabase
        .from('profiles')
        .select('id')
        .eq('is_admin', true);
      if (admins?.length) {
        adminIds = admins.map(a => a.id);
      }
    } catch {
      // Non-admins may not be able to list other profiles via RLS; send-push edge function will resolve them
    }

    // 2. Try writing in-app notifications directly (will succeed for admin users, or fall back to edge function for non-admins)
    if (adminIds.length > 0) {
      try {
        const inserts = adminIds.map(adminId => ({
          user_id: adminId,
          title,
          message,
          type: type || 'alert',
          link: link || '/admin',
          read: false,
          created_at: new Date().toISOString(),
        }));
        await supabase.from('notifications').insert(inserts);
      } catch (err) {
        // Expected if non-admin is calling; send-push edge function uses service role to insert
        console.warn('[notifyAdmins] Direct notifications insert bypassed by RLS; edge function will handle it:', err);
      }
    }

    // 3. Dispatch web push (and server-side in-app fallback via service role)
    await supabase.functions.invoke('send-push', {
      body: {
        to_admins: true,
        user_ids: adminIds,
        title,
        body: message,
        url: link || '/admin',
        tag: 'admin-alert',
        notification_type: 'alert',
      },
    });
  } catch (e) {
    console.error('[notifyAdmins] failed:', e);
  }
}

/** 
 * Admin Notification Configuration
 * Push notifications and in-app alerts remain active.
 * Email dispatch to admins is disabled by default.
 */
export const ADMIN_EMAIL_NOTIFICATIONS_ENABLED = false;

/** Sends an email notification to all admin profiles (toggled off per admin preference) */
export async function notifyAdminsWithEmail(subject: string, htmlContent: string): Promise<void> {
  if (!ADMIN_EMAIL_NOTIFICATIONS_ENABLED) {
    // Admin email notifications are toggled off. Push and in-app alerts handle real-time dispatch.
    return;
  }
  try {
    // 1. Fetch all admin emails
    const { data: admins, error: fetchError } = await supabase
      .from('profiles')
      .select('email')
      .eq('is_admin', true);

    if (fetchError) throw fetchError;
    if (!admins) return;

    const adminEmails = admins.map(a => a.email).filter(Boolean);

    // 2. Invoke send-email for each admin
    await Promise.all(adminEmails.map(async (email) => {
      try {
        await sendEmailAndLog(email, subject, htmlContent);
      } catch (err) {
        console.warn(`[notifyAdminsWithEmail] Failed to send email to ${email}:`, err);
      }
    }));
  } catch (e) {
    console.error('[notifyAdminsWithEmail] failed:', e);
  }
}

/** Logs and sends an email via Deno Edge function */
export async function sendEmailAndLog(to: string, subject: string, htmlContent: string): Promise<any> {
  try {
    // 1. Invoke send-email Edge function
    const res = await supabase.functions.invoke('send-email', {
      body: {
        to,
        subject,
        html: htmlContent,
      },
    });

    // 2. Log details to email_logs database table
    const { error } = await supabase.from('email_logs').insert({
      recipient: to,
      subject,
      body: htmlContent
    });
    if (error) {
      console.warn('[sendEmailAndLog] Failed to insert log to database:', error);
    }
    
    return res;
  } catch (err) {
    console.error('[sendEmailAndLog] Failed:', err);
    throw err;
  }
}

