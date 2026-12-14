import { supabase } from './supabaseClient';
import type { EmailMessage, EmailThread } from './supportInboxService';

function isMissingTableError(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('does not exist') || msg.includes('schema cache');
}

function mapRowToThread(row: any, msgs: EmailMessage[]): EmailThread {
  return {
    id: row.id,
    mailboxId: row.mailbox_id || 'mb_support',
    subject: row.subject || '(No Subject)',
    customerEmail: row.customer_email || '',
    customerName: row.customer_name || 'Customer',
    customerUserId: row.customer_user_id || undefined,
    status: row.status || 'open',
    priority: row.priority || 'normal',
    lastMessageAt: row.last_message_at || row.created_at || new Date().toISOString(),
    unread: Boolean(row.unread),
    messagesCount: msgs.length || row.messages_count || 0,
    tags: Array.isArray(row.tags) ? row.tags : [],
    messages: msgs,
  };
}

function mapRowToMessage(row: any): EmailMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    mailboxId: row.mailbox_id || 'mb_support',
    direction: row.direction || 'inbound',
    fromAddress: row.from_address || '',
    fromName: row.from_name || '',
    toAddresses: Array.isArray(row.to_addresses) ? row.to_addresses : [],
    ccAddresses: Array.isArray(row.cc_addresses) ? row.cc_addresses : [],
    subject: row.subject || '(No Subject)',
    bodyText: row.body_text || '',
    bodyHtml: row.body_html || '',
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export async function syncThreadToSupabase(thread: EmailThread): Promise<void> {
  try {
    const { error: threadErr } = await supabase.from('email_threads').upsert(
      {
        id: thread.id,
        mailbox_id: thread.mailboxId,
        channel: 'email',
        subject: thread.subject,
        customer_email: thread.customerEmail,
        customer_name: thread.customerName,
        customer_user_id: thread.customerUserId || null,
        status: thread.status,
        priority: thread.priority,
        unread: thread.unread,
        messages_count: thread.messages.length,
        tags: thread.tags || [],
        last_message_at: thread.lastMessageAt,
      },
      { onConflict: 'id' }
    );
    if (threadErr) {
      if (!isMissingTableError(threadErr)) console.warn('[unifiedInboxSync] thread upsert:', threadErr.message);
      return;
    }

    if (thread.messages.length > 0) {
      const msgRows = thread.messages.map((m) => ({
        id: m.id,
        thread_id: thread.id,
        mailbox_id: m.mailboxId || thread.mailboxId,
        direction: m.direction,
        from_address: m.fromAddress,
        from_name: m.fromName,
        to_addresses: m.toAddresses || [],
        cc_addresses: m.ccAddresses || [],
        subject: m.subject,
        body_text: m.bodyText,
        body_html: m.bodyHtml,
        attachments: m.attachments || [],
        delivery: 'email',
        created_at: m.createdAt,
      }));
      const { error: msgErr } = await supabase.from('email_messages').upsert(msgRows, { onConflict: 'id' });
      if (msgErr && !isMissingTableError(msgErr)) {
        console.warn('[unifiedInboxSync] messages upsert:', msgErr.message);
      }
    }
  } catch {
    // Non-fatal
  }
}

export async function updateThreadInSupabase(
  id: string,
  patch: Partial<{ status: string; priority: string; unread: boolean }>
): Promise<void> {
  try {
    const { error } = await supabase.from('email_threads').update(patch).eq('id', id);
    if (error && !isMissingTableError(error)) {
      console.warn('[unifiedInboxSync] thread update:', error.message);
    }
  } catch {
    // Non-fatal
  }
}

export async function deleteThreadInSupabase(id: string): Promise<void> {
  try {
    const { error } = await supabase.from('email_threads').delete().eq('id', id);
    if (error && !isMissingTableError(error)) {
      console.warn('[unifiedInboxSync] thread delete:', error.message);
    }
  } catch {
    // Non-fatal
  }
}

export async function fetchInboxThreadsFromSupabase(): Promise<EmailThread[] | null> {
  try {
    const { data: threadRows, error: tErr } = await supabase
      .from('email_threads')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(200);

    if (tErr) {
      if (!isMissingTableError(tErr)) console.warn('[unifiedInboxSync] fetch threads:', tErr.message);
      return null;
    }
    if (!threadRows || threadRows.length === 0) return [];

    const threadIds = threadRows.map((t: any) => t.id);
    const { data: msgRows, error: mErr } = await supabase
      .from('email_messages')
      .select('*')
      .in('thread_id', threadIds)
      .order('created_at', { ascending: true });

    if (mErr && !isMissingTableError(mErr)) {
      console.warn('[unifiedInboxSync] fetch messages:', mErr.message);
    }

    const byThread = new Map<string, EmailMessage[]>();
    for (const r of msgRows || []) {
      const m = mapRowToMessage(r);
      const list = byThread.get(m.threadId) || [];
      list.push(m);
      byThread.set(m.threadId, list);
    }

    return threadRows.map((t: any) => mapRowToThread(t, byThread.get(t.id) || []));
  } catch {
    return null;
  }
}

export async function fetchUserSupportEmailThreads(
  userId: string,
  userEmail?: string | null
): Promise<EmailThread[]> {
  try {
    let query = supabase
      .from('email_threads')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(50);

    if (userEmail) {
      query = query.or(`customer_user_id.eq.${userId},customer_email.ilike.${userEmail}`);
    } else {
      query = query.eq('customer_user_id', userId);
    }

    const { data: threadRows, error: tErr } = await query;
    if (tErr) {
      if (!isMissingTableError(tErr)) console.warn('[unifiedInboxSync] fetch user threads:', tErr.message);
      return [];
    }
    if (!threadRows || threadRows.length === 0) return [];

    const threadIds = threadRows.map((t: any) => t.id);
    const { data: msgRows } = await supabase
      .from('email_messages')
      .select('*')
      .in('thread_id', threadIds)
      .order('created_at', { ascending: true });

    const byThread = new Map<string, EmailMessage[]>();
    for (const r of msgRows || []) {
      const m = mapRowToMessage(r);
      const list = byThread.get(m.threadId) || [];
      list.push(m);
      byThread.set(m.threadId, list);
    }

    return threadRows.map((t: any) => mapRowToThread(t, byThread.get(t.id) || []));
  } catch {
    return [];
  }
}

export async function replyToEmailThreadInApp(params: {
  thread: EmailThread;
  userId: string;
  userEmail: string;
  userName: string;
  body: string;
}): Promise<EmailMessage | null> {
  const now = new Date().toISOString();
  const msgId = `em_app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const subject = params.thread.subject.startsWith('Re:')
    ? params.thread.subject
    : `Re: ${params.thread.subject}`;

  const message: EmailMessage = {
    id: msgId,
    threadId: params.thread.id,
    mailboxId: params.thread.mailboxId,
    direction: 'inbound',
    fromAddress: params.userEmail,
    fromName: params.userName,
    toAddresses: ['support@remaprofitmachine.com'],
    subject,
    bodyText: params.body,
    bodyHtml: `<p>${params.body.replace(/\n/g, '<br/>')}</p>`,
    createdAt: now,
  };

  const { error: msgErr } = await supabase.from('email_messages').insert({
    id: message.id,
    thread_id: params.thread.id,
    mailbox_id: params.thread.mailboxId,
    direction: 'inbound',
    from_address: message.fromAddress,
    from_name: message.fromName,
    to_addresses: message.toAddresses,
    subject: message.subject,
    body_text: message.bodyText,
    body_html: message.bodyHtml,
    delivery: 'in_app',
    created_at: now,
  });

  if (msgErr) {
    if (!isMissingTableError(msgErr)) throw msgErr;
    return null;
  }

  await supabase
    .from('email_threads')
    .update({
      unread: true,
      status: 'open',
      last_message_at: now,
      messages_count: (params.thread.messages?.length || 0) + 1,
      customer_user_id: params.userId,
    })
    .eq('id', params.thread.id);

  return message;
}
