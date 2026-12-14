import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Inbox, Mail, MessageSquare, RefreshCw, Search, Users } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuthStore } from '../../store/authStore';
import {
  type EmailThread,
  getInboxThreads,
  getUnreadInboxCount,
  hydrateInboxFromSupabase,
} from '../../lib/supportInboxService';
import AdminChat from './AdminChat';
import AdminSupportInbox from './AdminSupportInbox';

type ChannelView = 'unified' | 'chat' | 'email';

interface LiveChatSummary {
  userId: string;
  name: string;
  email: string;
  lastBody: string;
  lastAt: string;
  unreadCount: number;
  lastFromMe: boolean;
}

interface DirectChatSummary {
  partnerId: string;
  name: string;
  email: string;
  lastBody: string;
  lastAt: string;
  unreadCount: number;
  lastFromMe: boolean;
}

export default function AdminUnifiedInbox() {
  const location = useLocation();
  const navigate = useNavigate();

  const initialView: ChannelView = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const channel = params.get('channel');
    if (channel === 'chat' || params.get('user') || location.pathname === '/admin/chat') {
      return 'chat';
    }
    if (channel === 'email') return 'email';
    return 'unified';
  }, [location.pathname, location.search]);

  const { profile } = useAuthStore();
  const [view, setView] = useState<ChannelView>(initialView);
  const [search, setSearch] = useState('');
  const [emailThreads, setEmailThreads] = useState<EmailThread[]>([]);
  const [liveChats, setLiveChats] = useState<LiveChatSummary[]>([]);
  const [directChats, setDirectChats] = useState<DirectChatSummary[]>([]);
  const [loadingUnified, setLoadingUnified] = useState(false);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const loadUnifiedData = async () => {
    setLoadingUnified(true);
    try {
      const dmQuery = profile?.id
        ? supabase
            .from('direct_messages')
            .select('*')
            .or(`sender_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
            .order('created_at', { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] as any[] });

      const [hydratedEmails, msgsRes, profilesRes, dmsRes] = await Promise.all([
        hydrateInboxFromSupabase(),
        supabase.from('messages').select('*').order('created_at', { ascending: false }).limit(300),
        supabase.from('profiles').select('id, name, email, username'),
        dmQuery,
      ]);

      setEmailThreads(hydratedEmails);

      const profileMap = new Map<string, { name: string; email: string }>();
      for (const p of profilesRes.data || []) {
        profileMap.set(p.id, { name: p.name || p.username || 'Investor', email: p.email || '' });
      }

      const byUser = new Map<string, LiveChatSummary>();
      for (const m of msgsRes.data || []) {
        const existing = byUser.get(m.user_id);
        const isUnread = !m.read && m.sender_id === m.user_id;
        if (!existing) {
          const prof = profileMap.get(m.user_id);
          byUser.set(m.user_id, {
            userId: m.user_id,
            name: prof?.name || 'Investor',
            email: prof?.email || '',
            lastBody: m.body || '',
            lastAt: m.created_at,
            unreadCount: isUnread ? 1 : 0,
            lastFromMe: m.sender_id !== m.user_id,
          });
        } else if (isUnread) {
          existing.unreadCount += 1;
        }
      }
      setLiveChats(Array.from(byUser.values()));

      const dmByPartner = new Map<string, DirectChatSummary>();
      if (profile?.id) {
        for (const dm of dmsRes.data || []) {
          const partnerId = dm.sender_id === profile.id ? dm.receiver_id : dm.sender_id;
          const existing = dmByPartner.get(partnerId);
          const isUnread = dm.receiver_id === profile.id && !dm.read;
          if (!existing) {
            const prof = profileMap.get(partnerId);
            dmByPartner.set(partnerId, {
              partnerId,
              name: prof?.name || 'Member',
              email: prof?.email || '',
              lastBody: dm.body || '',
              lastAt: dm.created_at,
              unreadCount: isUnread ? 1 : 0,
              lastFromMe: dm.sender_id === profile.id,
            });
          } else if (isUnread) {
            existing.unreadCount += 1;
          }
        }
      }
      setDirectChats(Array.from(dmByPartner.values()));
    } catch {
      setEmailThreads(getInboxThreads());
    } finally {
      setLoadingUnified(false);
    }
  };

  useEffect(() => {
    loadUnifiedData();
    const onRefresh = () => {
      setEmailThreads(getInboxThreads());
    };
    window.addEventListener('rpm_inbound_email', onRefresh);
    return () => window.removeEventListener('rpm_inbound_email', onRefresh);
  }, []);

  const unreadEmailCount = useMemo(
    () => (emailThreads.length ? emailThreads.filter((t) => t.unread && t.status !== 'resolved').length : getUnreadInboxCount()),
    [emailThreads]
  );
  const unreadChatTotal = useMemo(
    () => liveChats.reduce((acc, c) => acc + c.unreadCount, 0) + directChats.reduce((acc, d) => acc + d.unreadCount, 0),
    [liveChats, directChats]
  );

  const unifiedItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const items = [
      ...liveChats.map((c) => ({
        key: `chat:${c.userId}`,
        channel: 'chat' as const,
        title: c.name,
        subtitle: c.email || 'In-App Support Chat',
        preview: c.lastFromMe ? `You: ${c.lastBody}` : c.lastBody,
        at: c.lastAt,
        unread: c.unreadCount > 0,
        unreadCount: c.unreadCount,
        status: 'open',
        userId: c.userId,
      })),
      ...directChats.map((d) => ({
        key: `dm:${d.partnerId}`,
        channel: 'dm' as const,
        title: d.name,
        subtitle: d.email ? `${d.email} · Direct Peer Chat` : 'Direct Peer Chat',
        preview: d.lastFromMe ? `You: ${d.lastBody}` : d.lastBody,
        at: d.lastAt,
        unread: d.unreadCount > 0,
        unreadCount: d.unreadCount,
        status: 'open',
        partnerId: d.partnerId,
      })),
      ...emailThreads.map((t) => {
        const lastMsg = t.messages[t.messages.length - 1];
        const previewText = lastMsg?.bodyText || '';
        return {
          key: `email:${t.id}`,
          channel: 'email' as const,
          title: t.subject || '(No Subject)',
          subtitle: `${t.customerName} (${t.customerEmail})`,
          preview: lastMsg?.direction === 'outbound' ? `Sent: ${previewText}` : previewText,
          at: t.lastMessageAt,
          unread: t.unread,
          unreadCount: t.unread ? 1 : 0,
          status: t.status,
          threadId: t.id,
        };
      }),
    ];

    const filtered = q
      ? items.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            i.subtitle.toLowerCase().includes(q) ||
            i.preview.toLowerCase().includes(q)
        )
      : items;

    return filtered.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [liveChats, directChats, emailThreads, search]);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-0 sm:gap-3 h-full">
      {/* Compact Black Admin Bar */}
      <div className="bg-gray-900 text-white px-3 sm:px-5 py-2.5 sm:py-3 rounded-none sm:rounded-2xl flex items-center justify-between gap-2 shrink-0 shadow-sm">
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">Support &amp; Messages</h1>
        </div>
        <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setView('unified')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition flex items-center gap-1.5 ${
              view === 'unified' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            <Inbox size={13} />
            <span>All</span>
            {(unreadChatTotal + unreadEmailCount) > 0 && (
              <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full leading-none">
                {unreadChatTotal + unreadEmailCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setView('chat')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition flex items-center gap-1.5 ${
              view === 'chat' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            <MessageSquare size={13} />
            <span className="hidden xs:inline">Live Chat</span>
            <span className="xs:hidden">Chat</span>
            {unreadChatTotal > 0 && (
              <span className="bg-gray-900 text-white border border-white/20 text-[10px] px-1.5 py-0.5 rounded-full leading-none">
                {unreadChatTotal}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setView('email')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition flex items-center gap-1.5 ${
              view === 'email' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            <Mail size={13} />
            <span className="hidden xs:inline">Support Email</span>
            <span className="xs:hidden">Email</span>
            {unreadEmailCount > 0 && (
              <span className="bg-blue-600 text-white text-[10px] px-1.5 py-0.5 rounded-full leading-none">
                {unreadEmailCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {view === 'unified' ? (
        <div className="flex-1 min-h-0 flex flex-col bg-white rounded-none sm:rounded-2xl border-y sm:border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-3 sm:p-4 border-b border-gray-100 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
            <div className="relative flex-1 min-w-0">
              <Search size={15} className="absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chats and emails..."
                className="w-full pl-9 pr-3 py-2 text-base sm:text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              />
            </div>
            <button
              type="button"
              onClick={loadUnifiedData}
              disabled={loadingUnified}
              className="px-3 py-2 text-xs font-semibold border border-gray-200 rounded-xl hover:bg-gray-50 flex items-center gap-1.5 text-gray-700 shrink-0"
            >
              <RefreshCw size={14} className={loadingUnified ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>

          {unifiedItems.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-10 text-center text-sm text-gray-500">
              {loadingUnified ? 'Loading conversations...' : 'No conversations match your filter.'}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-gray-100">
              {unifiedItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.channel === 'chat' && 'userId' in item) {
                      navigate(`/admin/inbox?channel=chat&user=${encodeURIComponent(item.userId)}`);
                      setView('chat');
                    } else if (item.channel === 'dm') {
                      navigate('/app/chat');
                    } else if ('threadId' in item) {
                      navigate(`/admin/inbox?channel=email&thread=${encodeURIComponent(item.threadId)}`);
                      setView('email');
                    }
                  }}
                  className="w-full text-left px-3.5 sm:px-4 py-3.5 hover:bg-gray-50 transition flex items-start justify-between gap-3 sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                          item.channel === 'chat'
                            ? 'bg-gray-900 text-white border-gray-900'
                            : item.channel === 'dm'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {item.channel === 'chat' ? <MessageSquare size={11} /> : item.channel === 'dm' ? <Users size={11} /> : <Mail size={11} />}
                        {item.channel === 'chat' ? 'Support Chat' : item.channel === 'dm' ? 'Direct Chat' : 'Email'}
                      </span>
                      <span className={`text-sm truncate ${item.unread ? 'font-bold text-gray-900' : 'font-semibold text-gray-800'}`}>
                        {item.title}
                      </span>
                      {item.unread && (
                        <span className="h-2 w-2 rounded-full bg-red-500 shrink-0" title="Unread" />
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">{item.subtitle}</p>
                    {item.preview && (
                      <p className="text-xs text-gray-600 mt-1 line-clamp-1">{item.preview}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[11px] text-gray-400">
                      {new Date(item.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </span>
                    {item.unreadCount > 0 && (
                      <div className="mt-1 inline-block bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                        {item.unreadCount}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : view === 'chat' ? (
        <AdminChat className="flex-1 min-h-0" />
      ) : (
        <AdminSupportInbox className="flex-1 min-h-0" />
      )}
    </div>
  );
}
