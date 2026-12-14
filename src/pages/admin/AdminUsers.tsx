import { confirmAction } from '../../components/ui/ConfirmDialog';
import { useEffect, useState, useRef } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuthStore } from '../../store/authStore';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Ban, UserCheck, Eye, Languages, Edit, Plus, Minus, Save, X, Mail, Lock, Key, Check, CheckCheck, Trash2, Bell, BellRing, Clock, ChevronDown, ChevronUp,
  Printer, ShieldCheck
} from 'lucide-react';
import { sendEmailAndLog, queueMessageEmailToUser } from '../../lib/notify';
import { formatLastSeen as formatLastSeenUtil } from '../../lib/chatDate';

interface User {
  id: string;
  name: string;
  username?: string | null;
  email: string;
  wallet_balance: number;
  is_admin: boolean;
  banned: boolean;
  ban_reason: string;
  can_withdraw: boolean;
  can_invest: boolean;
  can_stake: boolean;
  can_property: boolean;
  restriction_reason: string;
  fee_required: number;
  kyc_status?: string;
  kyc_level?: number;
  created_at: string;
  last_seen?: string;
  can_translate?: boolean;
  browser_language?: string;
  preferred_translation_lang?: string;
  deactivation_warning_enabled?: boolean | null;
  deactivation_warning_hours?: number | null;
  deactivation_warning_message?: string | null;
}

interface Investment {
  id: string;
  product_name: string;
  amount: number;
  daily_return: number;
  duration_days: number;
  status: string;
  start_date: string;
  end_date: string;
}

interface StakingOrder {
  id: string;
  amount: number;
  apy: number;
  lock_days: number;
  status: string;
  start_date: string;
  end_date: string;
}

interface PropertyInvestment {
  id: string;
  property_title: string;
  amount_paid: number;
  remaining_balance: number;
  status: string;
  term_months?: number;
  monthly_payment?: number;
  property?: {
    title: string;
    price: number;
  };
}

export default function AdminUsers() {
  const { user } = useAuthStore();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  interface OnlineUser {
    user_id: string;
    name: string;
    email: string;
    current_page: string;
    last_active: string;
  }
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [visitorSearch, setVisitorSearch] = useState('');
  const [watchedUserIds, setWatchedUserIds] = useState<Set<string>>(new Set());
  const [expandedVisitorId, setExpandedVisitorId] = useState<string | null>(null);
  const [visitorHistory, setVisitorHistory] = useState<Record<string, { path: string; created_at: string }[]>>({});
  const [loadingHistoryFor, setLoadingHistoryFor] = useState<string | null>(null);
  const previousOnlineIdsRef = useRef<Set<string>>(new Set());
  const lastAlertedAtRef = useRef<Record<string, number>>({});
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('profile');

  // Real-time Chat Tab inside User Modal
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatChannelRef = useRef<any>(null);
  const [editData, setEditData] = useState<Partial<User>>({});
  const [topupAmount, setTopupAmount] = useState('');
  const [deductAmount, setDeductAmount] = useState('');
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [stakingOrders, setStakingOrders] = useState<StakingOrder[]>([]);
  const [propertyInvestments, setPropertyInvestments] = useState<PropertyInvestment[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [tempPassword, setTempPassword] = useState('');
  const [settingPassword, setSettingPassword] = useState(false);
  const navigate = useNavigate();

  // Email templates state
  const [emailTemplates, setEmailTemplates] = useState<any[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  // Create new user states
  const [newUserModalOpen, setNewUserModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserBalance, setNewUserBalance] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);


  const formatLastSeen = (dateStr?: string) => {
    return formatLastSeenUtil(dateStr);
  };

  const formatDuration = (ms: number) => {
    const totalSeconds = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return m === 0 ? `${s}s` : `${m}m ${s}s`;
  };

  // Keep a ref mirror of watchedUserIds so the presence handler (set up once)
  // always reads the latest watch list without needing to resubscribe.
  const watchedUserIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    watchedUserIdsRef.current = watchedUserIds;
  }, [watchedUserIds]);

  const fetchWatchedUsers = async () => {
    if (!user?.id) return;
    const { data } = await supabase.from('admin_watched_users').select('target_user_id').eq('admin_id', user.id);
    setWatchedUserIds(new Set((data || []).map((r: any) => r.target_user_id)));
  };

  const toggleWatch = async (targetUserId: string, targetName: string) => {
    if (!user?.id) return;
    const isWatching = watchedUserIds.has(targetUserId);
    try {
      if (isWatching) {
        await supabase.from('admin_watched_users').delete().eq('admin_id', user.id).eq('target_user_id', targetUserId);
        setWatchedUserIds(prev => { const next = new Set(prev); next.delete(targetUserId); return next; });
        toast.success(`Stopped watching ${targetName}`);
      } else {
        await supabase.from('admin_watched_users').insert({ admin_id: user.id, target_user_id: targetUserId });
        setWatchedUserIds(prev => new Set(prev).add(targetUserId));
        toast.success(`Watching ${targetName} — you'll be alerted when they come online`);
      }
    } catch (err: any) {
      toast.error('Failed to update watch: ' + err.message);
    }
  };

  const fetchVisitHistory = async (userId: string) => {
    setLoadingHistoryFor(userId);
    try {
      const { data } = await supabase
        .from('user_page_visits')
        .select('path, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10);
      setVisitorHistory(prev => ({ ...prev, [userId]: data || [] }));
    } finally {
      setLoadingHistoryFor(null);
    }
  };

  const expandedVisitorIdRef = useRef<string | null>(null);
  useEffect(() => {
    expandedVisitorIdRef.current = expandedVisitorId;
  }, [expandedVisitorId]);

  const toggleVisitorExpanded = (userId: string) => {
    if (expandedVisitorId === userId) {
      setExpandedVisitorId(null);
      return;
    }
    setExpandedVisitorId(userId);
    fetchVisitHistory(userId);
  };

  useEffect(() => {
    fetchUsers();
    fetchTemplates();
    fetchWatchedUsers();

    // 1. Subscribe to presence tracking channel. `supabase.channel(topic)`
    // returns the EXISTING channel object for a topic that's already
    // registered rather than creating a new one, and `removeChannel()` tears
    // one down asynchronously — so under React Strict Mode's dev-only
    // mount→cleanup→mount double-invoke, this remount's `channel()` call can
    // get back the previous mount's still-subscribed channel before its
    // teardown lands, and calling `.on()` on an already-subscribed channel
    // throws (see the equivalent guard in Layout.tsx). Only wire up
    // listeners/subscribe when it's genuinely fresh ('closed').
    const presenceChannel = supabase.channel('online_users');
    if (presenceChannel.state === 'closed') {
      presenceChannel
        .on('presence', { event: 'sync' }, () => {
          const state = presenceChannel.presenceState();
          const list: OnlineUser[] = [];
          Object.keys(state).forEach((key) => {
            const presenceList = state[key] as any[];
            if (presenceList && presenceList.length > 0) {
              // Prefer the most recently active entry rather than assuming
              // index 0 — presence.track() can leave more than one entry
              // under the same key (see the note on the equivalent code in
              // Layout.tsx), and current_page here is only used as an initial
              // fallback anyway; the realtime_page_visits subscription below
              // is what actually keeps it live.
              const latest = presenceList.reduce((a: any, b: any) =>
                new Date(b.last_active || 0).getTime() > new Date(a.last_active || 0).getTime() ? b : a
              );
              list.push({
                user_id: key,
                name: latest.name || 'User',
                email: latest.email || '',
                current_page: latest.current_page || '',
                last_active: latest.last_active || '',
              });
            }
          });
          setOnlineUsers(prev => list.map(u => {
            // Carry forward a fresher current_page already learned from the
            // page-visits feed if presence's own snapshot is older.
            const existing = prev.find(p => p.user_id === u.user_id);
            return existing && new Date(existing.last_active) > new Date(u.last_active || 0)
              ? { ...u, current_page: existing.current_page, last_active: existing.last_active }
              : u;
          }));

          // Detect users who just transitioned offline -> online and give
          // any admin watching them an immediate toast if they happen to be
          // looking at this page. The persisted notification + push is
          // dispatched server-side (a Postgres trigger on profiles.last_seen),
          // independent of any admin having a tab open.
          const newOnlineIds = new Set(list.map(l => l.user_id));
          const prevOnlineIds = previousOnlineIdsRef.current;
          const watched = watchedUserIdsRef.current;
          const now = Date.now();
          list.forEach(ou => {
            if (prevOnlineIds.has(ou.user_id)) return;
            if (!watched.has(ou.user_id)) return;
            const lastAlerted = lastAlertedAtRef.current[ou.user_id] || 0;
            if (now - lastAlerted < 5 * 60 * 1000) return;
            lastAlertedAtRef.current[ou.user_id] = now;

            const displayName = ou.name || ou.email || 'A watched user';
            toast(`${displayName} just came online`, {
              description: `Now viewing ${ou.current_page || 'the site'}`,
            });
          });
          previousOnlineIdsRef.current = newOnlineIds;
        })
        .subscribe();
    }

    // 2. Live-refresh current_page for every online visitor the moment they
    // navigate, and refresh the expanded visitor's page history too. This
    // (not presence.track(), which only reflects the page a connection
    // opened on) is what makes "Viewing: X" update in real time.
    const visitsChannel = supabase
      .channel('realtime_page_visits')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_page_visits' }, (payload: any) => {
        const visitedUserId = payload.new?.user_id;
        if (!visitedUserId) return;
        setOnlineUsers(prev => prev.map(u =>
          u.user_id === visitedUserId
            ? { ...u, current_page: payload.new.path, last_active: payload.new.created_at }
            : u
        ));
        if (visitedUserId === expandedVisitorIdRef.current) {
          fetchVisitHistory(visitedUserId);
        }
      })
      .subscribe();

    // 3. Subscribe to profiles changes to track last_seen updates instantly
    const profilesChannel = supabase
      .channel('profiles_realtime_sync')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
        const updated = payload.new as User;
        setUsers(prev => prev.map(u => u.id === updated.id ? { ...u, ...updated } : u));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(presenceChannel);
      supabase.removeChannel(visitsChannel);
      supabase.removeChannel(profilesChannel);
    };
  }, [user?.id]);

  const fetchTemplates = async () => {
    const { data } = await supabase.from('email_templates').select('*');
    setEmailTemplates(data || []);
  };

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) {
      setEmailSubject('');
      setEmailMessage('');
      return;
    }
    const template = emailTemplates.find(t => t.id === templateId);
    if (template) {
      setEmailSubject(template.subject || '');
      let body = template.body_html || template.body_text || '';
      // Replace template variables
      body = body
        .replace(/{{name}}/g, selectedUser?.name || 'User')
        .replace(/{{site_url}}/g, window.location.origin)
        .replace(/{{amount}}/g, '$100.00')
        .replace(/{{plan_name}}/g, 'Premium Plan')
        .replace(/{{daily_return}}/g, '2.5')
        .replace(/{{duration_days}}/g, '30')
        .replace(/{{address}}/g, '0x1234567890abcdef...');
      setEmailMessage(body);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim() || !newUserPassword.trim()) {
      toast.error('Name, email and password are required');
      return;
    }
    setCreatingUser(true);
    try {
      const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

      const signupHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
      };
      if (SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.startsWith('sb_')) {
        signupHeaders['Authorization'] = `Bearer ${SUPABASE_ANON_KEY}`;
      }
      const response = await fetch(`${SUPABASE_URL}/functions/v1/signup`, {
        method: 'POST',
        headers: signupHeaders,
        body: JSON.stringify({
          email: newUserEmail,
          password: newUserPassword,
          full_name: newUserName,
          ref_code: null,
        }),
      });

      let result: any = {};
      try {
        result = await response.json();
      } catch (err) {
        console.warn('Response was not JSON:', err);
      }

      if (!response.ok) {
        throw new Error(result.error || result.message || `Signup failed (${response.status})`);
      }

      const newUserId = result.user?.id;
      if (newUserId && newUserBalance) {
        const balanceVal = parseFloat(newUserBalance);
        if (!isNaN(balanceVal) && balanceVal > 0) {
          await supabase.rpc('add_wallet_balance', { user_id: newUserId, amount: balanceVal });
          await supabase.from('transactions').insert({
            user_id: newUserId,
            type: 'admin',
            amount: balanceVal,
            description: 'Initial wallet balance credit',
            status: 'completed',
          });
        }
      }

      toast.success('User created successfully');
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserBalance('');
      setNewUserModalOpen(false);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create user');
    } finally {
      setCreatingUser(false);
    }
  };

  const fetchUsers = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error(error);
      toast.error('Failed to load users');
    } else {
      setUsers(data || []);
    }
    setLoading(false);
  };

  const toggleTranslator = async (userId: string, currentStatus: boolean, userName: string) => {
    try {
      const nextStatus = !currentStatus;
      const { error } = await supabase
        .from('profiles')
        .update({ can_translate: nextStatus })
        .eq('id', userId);
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, can_translate: nextStatus } : u));
      if (selectedUser && selectedUser.id === userId) {
        setSelectedUser({ ...selectedUser, can_translate: nextStatus });
        setEditData(prev => ({ ...prev, can_translate: nextStatus }));
      }
      toast.success(nextStatus ? `Live translator gifted to ${userName}` : `Live translator revoked for ${userName}`);
    } catch (err: any) {
      toast.error(err.message || 'Could not update translator access');
    }
  };

  const toggleDeactivationWarning = async (userId: string, currentEnabled: boolean, userName: string) => {
    try {
      const nextEnabled = !currentEnabled;
      const { error } = await supabase
        .from('profiles')
        .update({ deactivation_warning_enabled: nextEnabled })
        .eq('id', userId);
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, deactivation_warning_enabled: nextEnabled } : u));
      if (selectedUser && selectedUser.id === userId) {
        setSelectedUser({ ...selectedUser, deactivation_warning_enabled: nextEnabled });
        setEditData(prev => ({ ...prev, deactivation_warning_enabled: nextEnabled }));
      }
      toast.success(nextEnabled ? `Deactivation warning enabled for ${userName}` : `Deactivation warning disabled for ${userName}`);
    } catch (err: any) {
      toast.error(err.message || 'Could not update deactivation warning (apply latest migration first)');
    }
  };

  const openUserModal = async (user: User) => {
    setSelectedUser(user);
    setEditData({
      name: user.name,
      username: user.username || '',
      email: user.email,
      is_admin: user.is_admin,
      banned: user.banned,
      ban_reason: user.ban_reason,
      can_withdraw: user.can_withdraw,
      can_invest: user.can_invest,
      can_stake: user.can_stake,
      can_property: user.can_property,
      restriction_reason: user.restriction_reason || '',
      fee_required: user.fee_required || 0,
      deactivation_warning_enabled: user.deactivation_warning_enabled !== false,
      deactivation_warning_hours: user.deactivation_warning_hours ?? null,
      deactivation_warning_message: user.deactivation_warning_message || '',
    });
    setTopupAmount('');
    setDeductAmount('');
    setActiveTab('profile');
    setModalOpen(true);
    await fetchUserDetails(user.id);
  };

  const fetchUserDetails = async (userId: string) => {
    setLoadingDetails(true);
    try {
      const { data: invData } = await supabase
        .from('orders')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      setInvestments(invData || []);

      const { data: stakingData } = await supabase
        .from('staking_orders')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      setStakingOrders(stakingData || []);

      const { data: propData } = await supabase
        .from('property_investments')
        .select('*, property:property_id(title, price)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      setPropertyInvestments(propData || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDetails(false);
    }
  };

  const fetchChatMessages = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setChatMessages(data || []);
      
      // Mark read
      await supabase
        .from('messages')
        .update({ read: true })
        .eq('user_id', userId)
        .eq('sender_id', userId)
        .eq('read', false);
        
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } catch (err) {
      console.error('Error loading user chat:', err);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    const ok = await confirmAction({
      title: 'Delete Chat Message',
      message: 'Are you sure you want to permanently delete this message?',
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      // .select() returns deleted rows so an RLS-blocked delete is reported.
      // The DB trigger also removes the linked notification and queued email.
      const { data: deleted, error } = await supabase
        .from('messages')
        .delete()
        .eq('id', messageId)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) throw new Error('Message could not be deleted (permission denied).');
      toast.success('Message deleted');
      setChatMessages(prev => prev.filter(m => m.id !== messageId));
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete message');
    }
  };

  const sendModalChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser?.id || !chatText.trim() || !user?.id || sendingChat) return;
    setSendingChat(true);
    const textToSend = chatText.trim();
    try {
      const { data: newMsg, error } = await supabase
        .from('messages')
        .insert({
          user_id: selectedUser.id,
          sender_id: user.id,
          body: textToSend,
          read: false
        })
        .select()
        .single();

      if (error) throw error;
      setChatText('');
      setChatMessages(prev => [...prev, newMsg]);
      
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);

      // Trigger push notification to user
      try {
        await supabase.functions.invoke('send-push', {
          body: {
            user_ids: [selectedUser.id],
            title: 'RPM Support Center',
            body: textToSend,
            url: '/app/chat',
            tag: `chat-reply`,
            notification_type: 'info'
          }
        });
      } catch (pushErr) {
        console.warn('Push notify to user failed:', pushErr);
      }

      // Insert in-app notification for user
      try {
        await supabase.from('notifications').insert({
          user_id: selectedUser.id,
          title: 'New Support Message',
          message: `Support: "${textToSend.substring(0, 40)}${textToSend.length > 40 ? '...' : ''}"`,
          type: 'info',
          link: '/app/chat',
          read: false,
          source_message_id: newMsg.id
        });
      } catch (notifErr) {
        console.warn('Failed to insert user notification:', notifErr);
      }

      // Queue email alert to user: held 5 minutes server-side and cancelled
      // if this message is deleted before then.
      if (selectedUser.email) {
        try {
          const safeText = textToSend
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/\n/g, '<br />');
          await queueMessageEmailToUser(
            selectedUser.id,
            newMsg.id,
            'info',
            'New message from RPM Support',
            `
                <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #f0f0f0; border-radius: 8px;">
                  <h2 style="color: #0f172a;">New Message from RPM Support</h2>
                  <p>Our support team has sent you a new reply:</p>
                  <blockquote style="background: #f8fafc; border-left: 4px solid #0f172a; padding: 12px; margin: 16px 0; font-style: italic;">
                    "${safeText}"
                  </blockquote>
                  <p style="margin-top: 24px;">
                    <a href="${window.location.origin}/app/chat" 
                       style="background: #0f172a; color: #ffffff; padding: 10px 16px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
                       Open Support Chat
                    </a>
                  </p>
                </div>
              `
          );
        } catch (emailErr) {
          console.warn('Email notify to user failed:', emailErr);
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to send message');
    } finally {
      setSendingChat(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'chat' && selectedUser?.id) {
      fetchChatMessages(selectedUser.id);

      if (chatChannelRef.current) {
        supabase.removeChannel(chatChannelRef.current);
      }

      chatChannelRef.current = supabase
        .channel(`admin_user_modal_chat:${selectedUser.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages', filter: `user_id=eq.${selectedUser.id}` },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              const newMsg = payload.new;
              setChatMessages(prev => {
                if (prev.some(m => m.id === newMsg.id)) return prev;
                return [...prev, newMsg];
              });
              
              setTimeout(() => {
                chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
              }, 100);

              // Mark read if it came from the user
              if (newMsg.sender_id === selectedUser.id) {
                supabase
                  .from('messages')
                  .update({ read: true })
                  .eq('user_id', selectedUser.id)
                  .eq('sender_id', selectedUser.id)
                  .eq('read', false)
                  .then();
              }
            } else if (payload.eventType === 'UPDATE') {
              const updatedMsg = payload.new;
              setChatMessages(prev => prev.map(m => m.id === updatedMsg.id ? updatedMsg : m));
            }
          }
        )
        .subscribe();
    } else {
      if (chatChannelRef.current) {
        supabase.removeChannel(chatChannelRef.current);
        chatChannelRef.current = null;
      }
    }

    return () => {
      if (chatChannelRef.current) {
        supabase.removeChannel(chatChannelRef.current);
      }
    };
  }, [activeTab, selectedUser?.id]);

  const saveProfile = async () => {
    if (!selectedUser) return;
    const rawUsername = (editData.username || '').trim().replace(/^@+/, '').toLowerCase();
    if (rawUsername && !/^[a-z0-9_]{3,24}$/.test(rawUsername)) {
      toast.error('Username must be 3–24 characters (letters, numbers, underscores only)');
      return;
    }
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          name: editData.name,
          username: rawUsername || null,
          is_admin: editData.is_admin,
          banned: editData.banned,
          ban_reason: editData.ban_reason,
          can_withdraw: editData.can_withdraw,
          can_invest: editData.can_invest,
          can_stake: editData.can_stake,
          can_property: editData.can_property,
          restriction_reason: editData.restriction_reason,
          fee_required: editData.fee_required,
          deactivation_warning_enabled: editData.deactivation_warning_enabled !== false,
          deactivation_warning_hours:
            editData.deactivation_warning_hours !== null && editData.deactivation_warning_hours !== undefined && Number(editData.deactivation_warning_hours) > 0
              ? Number(editData.deactivation_warning_hours)
              : null,
          deactivation_warning_message: editData.deactivation_warning_message?.trim() || null,
        })
        .eq('id', selectedUser.id);
      if (error) throw error;
      toast.success('Profile updated');
      fetchUsers();
      setSelectedUser({ ...selectedUser, ...editData, username: rawUsername || null });
    } catch (err: any) {
      if (err?.code === '23505') {
        toast.error(`Username @${rawUsername} is already taken`);
      } else {
        toast.error(err.message);
      }
    }
  };

  const handleTopup = async () => {
    if (!selectedUser) return;
    const amount = parseFloat(topupAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    try {
      const { error: balErr } = await supabase.rpc('add_wallet_balance', { user_id: selectedUser.id, amount });
      if (balErr) throw balErr;
      const { error: txErr } = await supabase.from('transactions').insert({
        user_id: selectedUser.id,
        type: 'admin',
        amount,
        description: 'Admin wallet top-up',
        status: 'completed',
      });
      if (txErr) throw new Error(`Balance credited but history entry failed: ${txErr.message}`);
      toast.success(`Added $${amount} to wallet`);
      setTopupAmount('');

      // Automatically clear restrictions if top-up amount satisfies fee_required
      const fee = selectedUser.fee_required || 0;
      if (fee > 0 && amount >= fee) {
        const { error: profileErr } = await supabase.from('profiles').update({
          fee_required: 0,
          can_invest: true,
          can_withdraw: true,
          can_stake: true,
          can_property: true,
          restriction_reason: '',
        }).eq('id', selectedUser.id);
        if (profileErr) console.error('Error clearing profile restrictions:', profileErr);
        else toast.success('Account restrictions cleared successfully');
      }

      await fetchUsers();
      const updated = users.find(u => u.id === selectedUser.id);
      if (updated) setSelectedUser(updated);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDeduct = async () => {
    if (!selectedUser) return;
    const amount = parseFloat(deductAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    if (amount > (selectedUser.wallet_balance || 0)) {
      toast.error('Insufficient balance');
      return;
    }
    try {
      const { error: balErr } = await supabase.rpc('deduct_wallet_balance', { user_id: selectedUser.id, amount });
      if (balErr) throw balErr;
      const { error: txErr } = await supabase.from('transactions').insert({
        user_id: selectedUser.id,
        type: 'admin',
        amount: -amount,
        description: 'Admin wallet deduction',
        status: 'completed',
      });
      if (txErr) throw new Error(`Balance deducted but history entry failed: ${txErr.message}`);
      toast.success(`Deducted $${amount} from wallet`);
      setDeductAmount('');
      await fetchUsers();
      const updated = users.find(u => u.id === selectedUser.id);
      if (updated) setSelectedUser(updated);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const sendEmail = async () => {
    if (!selectedUser) return;
    if (!emailSubject || !emailMessage) {
      toast.error('Subject and message required');
      return;
    }
    setSendingEmail(true);
    try {
      const { error } = await sendEmailAndLog(
        selectedUser.email,
        emailSubject,
        `<p>${emailMessage.replace(/\n/g, '<br>')}</p>`
      );
      if (error) throw error;
      toast.success('Email sent');
      setEmailSubject('');
      setEmailMessage('');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSendingEmail(false);
    }
  };

  const resetPassword = async () => {
    if (!selectedUser) return;
    try {
      toast.loading('Generating password reset link...', { id: 'reset-pwd' });
      const { data, error } = await supabase.functions.invoke('admin-action', {
        body: {
          action: 'reset-password',
          email: selectedUser.email,
          redirectTo: `${window.location.origin}/reset-password`
        }
      });
      if (error) throw error;
      if (data?.link) {
        await navigator.clipboard.writeText(data.link);
        toast.success('Reset link copied to clipboard!', { id: 'reset-pwd' });
      } else {
        toast.success('Reset email instructions sent!', { id: 'reset-pwd' });
      }
    } catch (err: any) {
      toast.error('Failed to reset password: ' + err.message, { id: 'reset-pwd' });
    }
  };

  const generateMagicLink = async () => {
    if (!selectedUser) return;
    try {
      toast.loading('Generating magic link...', { id: 'magic-link' });
      const { data, error } = await supabase.functions.invoke('admin-action', {
        body: {
          action: 'magic-link',
          email: selectedUser.email,
          redirectTo: `${window.location.origin}/app`
        }
      });
      if (error) throw error;
      if (data?.link) {
        await navigator.clipboard.writeText(data.link);
        toast.success('Magic link copied to clipboard!', { id: 'magic-link' });
      } else {
        toast.success('Magic link generated!', { id: 'magic-link' });
      }
    } catch (err: any) {
      toast.error('Failed to generate magic link: ' + err.message, { id: 'magic-link' });
    }
  };

  // Build a readable but strong temporary password (letters + digits, no
  // ambiguous chars) that an admin can hand to a user to log in with right away.
  const generateTempPassword = () => {
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let out = '';
    const rand = new Uint32Array(10);
    crypto.getRandomValues(rand);
    for (let i = 0; i < 10; i++) out += chars[rand[i] % chars.length];
    // Guarantee it clears Supabase's 6-char minimum and reads as a temp pass.
    return `Rpm-${out}`;
  };

  const buildTempPasswordEmail = (name: string, email: string, pwd: string) => `
    <div style="font-family: 'Inter', Helvetica, Arial, sans-serif; background-color: #f9fafb; padding: 40px 20px; color: #1f2937;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); border: 1px solid #f3f4f6;">
        <div style="background-color: #0f172a; padding: 32px; text-align: center;">
          <span style="color: #ffffff; font-size: 24px; font-weight: 800; letter-spacing: -0.5px; font-family: sans-serif;">RPM</span>
        </div>
        <div style="padding: 40px 32px;">
          <h2 style="font-size: 20px; font-weight: 700; color: #111827; margin-top: 0; margin-bottom: 16px;">A temporary password was set for your account, ${name}</h2>
          <p style="font-size: 15px; line-height: 1.6; color: #4b5563; margin-bottom: 24px;">Our support team has set a temporary password for your account so you can get back in right away. Use the credentials below to log in, then change your password from Settings.</p>
          <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px 24px; margin-bottom: 28px;">
            <p style="font-size: 13px; color: #6b7280; margin: 0 0 6px 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em;">Username / Email</p>
            <p style="font-size: 15px; color: #111827; margin: 0 0 16px 0; font-weight: 600;">${email}</p>
            <p style="font-size: 13px; color: #6b7280; margin: 0 0 6px 0; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em;">Temporary Password</p>
            <p style="font-size: 18px; color: #111827; margin: 0; font-weight: 700; font-family: 'Courier New', monospace; letter-spacing: 0.02em;">${pwd}</p>
          </div>
          <div style="text-align: center; margin-bottom: 32px;">
            <a href="${window.location.origin}/login" style="display: inline-block; background-color: #10b981; color: #ffffff; padding: 14px 28px; font-weight: 600; font-size: 15px; border-radius: 12px; text-decoration: none; box-shadow: 0 4px 6px -1px rgba(16, 185, 129, 0.2);">Log In Now</a>
          </div>
          <p style="font-size: 14px; line-height: 1.5; color: #6b7280; margin-bottom: 0;">For your security, please change this password from <strong>Settings</strong> immediately after logging in. If you did not request this, contact our support team right away.</p>
        </div>
        <div style="background-color: #f3f4f6; padding: 24px; text-align: center; border-top: 1px solid #e5e7eb;">
          <p style="font-size: 12px; color: #9ca3af; margin: 0;">&copy; 2026 RPM. All rights reserved.</p>
        </div>
      </div>
    </div>
  `;

  const setUserPassword = async () => {
    if (!selectedUser) return;
    const pwd = (tempPassword.trim() || generateTempPassword());
    if (pwd.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    const ok = await confirmAction({
      title: 'Issue Temporary Password',
      message: `Set a temporary password for ${selectedUser.name || selectedUser.email}?\n\nThey can log in with it immediately and change it later.\n\nTemporary Password: ${pwd}`,
      confirmText: 'Set Password',
      variant: 'warning',
    });
    if (!ok) {
      return;
    }
    setSettingPassword(true);
    try {
      toast.loading('Setting temporary password...', { id: 'set-pwd' });
      const { error } = await supabase.functions.invoke('admin-action', {
        body: {
          action: 'set-password',
          userId: selectedUser.id,
          password: pwd,
        }
      });
      if (error) throw error;
      setTempPassword(pwd);
      try { await navigator.clipboard.writeText(pwd); } catch { /* clipboard may be blocked */ }

      // Email the user their new credentials and instructions to change it
      try {
        await sendEmailAndLog(
          selectedUser.email,
          'Your temporary RPM password',
          buildTempPasswordEmail(selectedUser.name || selectedUser.email, selectedUser.email, pwd)
        );
      } catch (emailErr) {
        console.warn('[setUserPassword] Failed to email temp password:', emailErr);
      }

      toast.success(`Temp password set, emailed & copied: ${pwd}`, { id: 'set-pwd', duration: 12000 });
    } catch (err: any) {
      toast.error('Failed to set password: ' + err.message, { id: 'set-pwd' });
    } finally {
      setSettingPassword(false);
    }
  };

  const updateInvestmentStatus = async (investmentId: string, newStatus: string) => {
    try {
      const { error } = await supabase.from('orders').update({ status: newStatus }).eq('id', investmentId);
      if (error) throw error;
      toast.success('Investment updated');
      if (selectedUser) await fetchUserDetails(selectedUser.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const updateStakingStatus = async (stakingId: string, newStatus: string) => {
    try {
      const { error } = await supabase.from('staking_orders').update({ status: newStatus }).eq('id', stakingId);
      if (error) throw error;
      toast.success('Staking order updated');
      if (selectedUser) await fetchUserDetails(selectedUser.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const updatePropertyStatus = async (propertyId: string, newStatus: string) => {
    try {
      const { error } = await supabase.from('property_investments').update({ status: newStatus }).eq('id', propertyId);
      if (error) throw error;
      toast.success('Property investment updated');
      if (selectedUser) await fetchUserDetails(selectedUser.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const [editingInvestment, setEditingInvestment] = useState<any>(null);
  const [editInvestmentForm, setEditInvestmentForm] = useState({
    price: '',
    amount_paid: '',
    term_months: '24',
    remaining_balance: '',
    monthly_payment: '',
    status: '',
  });

  const openEditInvestment = (p: any) => {
    setEditingInvestment(p);
    setEditInvestmentForm({
      price: (p.property?.price || p.price || 0).toString(),
      amount_paid: p.amount_paid?.toString() || '0',
      term_months: (p.term_months || 24).toString(),
      remaining_balance: p.remaining_balance?.toString() || '0',
      monthly_payment: p.monthly_payment?.toString() || '0',
      status: p.status || 'pending',
    });
  };

  const handleEditInvestmentFormChange = (field: string, value: string) => {
    setEditInvestmentForm(prev => {
      const updated = { ...prev, [field]: value };
      const priceVal = parseFloat(updated.price) || 0;
      const paidVal = parseFloat(updated.amount_paid) || 0;
      const termVal = parseInt(updated.term_months) || 12;

      const remainingVal = Math.max(0, priceVal - paidVal);
      const monthlyVal = termVal > 0 ? parseFloat((remainingVal / termVal).toFixed(2)) : 0;

      updated.remaining_balance = remainingVal.toString();
      updated.monthly_payment = monthlyVal.toString();
      return updated;
    });
  };

  const handleSaveInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvestment) return;
    try {
      const remaining = parseFloat(editInvestmentForm.remaining_balance) || 0;
      const monthly = parseFloat(editInvestmentForm.monthly_payment) || 0;
      const { error } = await supabase
        .from('property_investments')
        .update({
          amount_paid: parseFloat(editInvestmentForm.amount_paid) || 0,
          remaining_balance: remaining,
          term_months: parseInt(editInvestmentForm.term_months) || 24,
          monthly_payment: monthly,
          status: editInvestmentForm.status,
        })
        .eq('id', editingInvestment.id);

      if (error) throw error;
      toast.success('Investment updated successfully!');
      setEditingInvestment(null);
      if (selectedUser) await fetchUserDetails(selectedUser.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const impersonateUser = (user: User) => {
    const { impersonateUser } = useAuthStore.getState();
    const profile = {
      id: user.id,
      name: user.name,
      email: user.email,
      wallet_balance: user.wallet_balance,
      is_admin: user.is_admin,
      banned: user.banned,
      can_withdraw: user.can_withdraw,
      can_invest: user.can_invest,
      can_stake: user.can_stake,
      can_property: user.can_property,
      restriction_reason: user.restriction_reason,
      fee_required: user.fee_required,
      created_at: user.created_at,
    };
    impersonateUser(profile);
    navigate('/app');
    toast.success(`Impersonating ${user.name || user.email}`);
  };

  const toggleBan = async (userId: string, banned: boolean) => {
    const newStatus = !banned;
    const reason = newStatus ? prompt('Ban reason:') : '';
    if (newStatus && !reason) return;
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ banned: newStatus, ban_reason: reason || null })
        .eq('id', userId);
      if (error) throw error;
      toast.success(newStatus ? 'User banned' : 'User unbanned');
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
  };

  if (loading) return <div>Loading...</div>;

  return (
    <div className="space-y-6">
      {/* Executive Emerald Header */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 p-5 sm:p-7 text-white shadow-lg">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200">Directory & Presence</p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">Users & Access</h1>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                {users.length} Total Accounts
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                {onlineUsers.length} Online Now
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => navigate('/admin/receipts')}
              className="bg-white/15 hover:bg-white/25 text-white border border-white/20 px-4 py-2.5 rounded-xl flex items-center gap-2 transition text-xs font-bold shrink-0 backdrop-blur-sm"
              title="Legal Disbursement Receipts Desk (Dean McMahon, Esq.)"
            >
              <ShieldCheck size={16} className="text-emerald-200" />
              <span>Disbursement Receipts</span>
            </button>
            <button
              onClick={() => setNewUserModalOpen(true)}
              className="bg-white text-emerald-900 hover:bg-emerald-50 px-4 py-2.5 rounded-xl flex items-center gap-2 transition text-xs sm:text-sm font-bold shrink-0 shadow-sm"
            >
              <Plus size={16} /> Create User
            </button>
          </div>
        </div>
      </div>

      {/* Live Visitors Hub */}
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <h3 className="text-sm font-bold flex items-center gap-2 text-gray-900">
            <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse shrink-0" />
            Live Visitors ({onlineUsers.length})
          </h3>
          <div className="flex items-center gap-1.5">
            {watchedUserIds.size > 0 && (
              <span className="text-[11px] bg-amber-50 border border-amber-200 text-amber-700 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                <BellRing size={11} /> {watchedUserIds.size} watched
              </span>
            )}
            <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider">Real-time Presence</span>
          </div>
        </div>

        <input
          type="text"
          value={visitorSearch}
          onChange={(e) => setVisitorSearch(e.target.value)}
          placeholder="Search visitors by name or email…"
          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
        />

        <div className="space-y-2 max-h-[420px] overflow-y-auto overscroll-contain pr-1">
          {onlineUsers.length === 0 ? (
            <p className="text-gray-400 text-xs py-8 text-center font-medium">No visitors currently active online.</p>
          ) : (
            (() => {
              const search = visitorSearch.trim().toLowerCase();
              const filtered = onlineUsers.filter(ou => {
                if (!search) return true;
                const matchedUser = users.find(u => u.id === ou.user_id);
                const name = (ou.name || matchedUser?.name || '').toLowerCase();
                const email = (ou.email || matchedUser?.email || '').toLowerCase();
                return name.includes(search) || email.includes(search);
              });
              const sorted = [...filtered].sort((a, b) => {
                const aWatched = watchedUserIds.has(a.user_id) ? 1 : 0;
                const bWatched = watchedUserIds.has(b.user_id) ? 1 : 0;
                return bWatched - aWatched;
              });
              if (sorted.length === 0) {
                return <p className="text-gray-400 text-xs py-8 text-center font-medium">No visitors match "{visitorSearch}".</p>;
              }
              return sorted.map(ou => {
                const matchedUser = users.find(u => u.id === ou.user_id);
                const name = ou.name || matchedUser?.name || 'Active Visitor';
                const email = ou.email || matchedUser?.email || 'Monitoring page...';
                const isWatched = watchedUserIds.has(ou.user_id);
                const isExpanded = expandedVisitorId === ou.user_id;

                const getPageLabel = (path: string) => {
                  if (path === '/app') return 'Dashboard';
                  if (path.startsWith('/app/wallet')) return 'Wallet';
                  if (path.startsWith('/app/staking')) return 'Staking';
                  if (path.startsWith('/app/invest')) return 'Invest';
                  if (path.startsWith('/app/my-portfolio')) return 'Portfolio';
                  if (path.startsWith('/app/properties')) return 'Properties';
                  if (path.startsWith('/app/p2p')) return 'P2P Express';
                  if (path.startsWith('/app/referral')) return 'Referrals';
                  if (path.startsWith('/app/chat')) return 'Inbox';
                  if (path.startsWith('/app/investor-chat')) return 'Investor Lounge';
                  if (path.startsWith('/app/settings')) return 'Settings';
                  if (path.startsWith('/app/notifications')) return 'Notification Center';
                  if (path.startsWith('/app/history')) return 'History';
                  if (path.startsWith('/admin')) return 'Admin Panel';
                  return path || 'Unknown Page';
                };

                return (
                  <div key={ou.user_id} className="bg-gray-50/70 hover:bg-emerald-50/40 rounded-2xl border border-gray-200/80 transition overflow-hidden">
                    <div className="flex items-center justify-between p-3">
                      <button
                        type="button"
                        onClick={() => toggleVisitorExpanded(ou.user_id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 pr-2 text-left"
                      >
                        <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-xs shrink-0">
                          {name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold truncate text-gray-900 flex items-center gap-1">
                            {name}
                            {isWatched && <BellRing size={11} className="text-amber-500 shrink-0" />}
                          </p>
                          <p className="text-[11px] text-gray-500 truncate">{email}</p>
                          <div className="mt-1">
                            <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-md text-[10px] font-bold">
                              Viewing: {getPageLabel(ou.current_page)}
                            </span>
                          </div>
                        </div>
                        {isExpanded ? <ChevronUp size={15} className="text-gray-400 shrink-0" /> : <ChevronDown size={15} className="text-gray-400 shrink-0" />}
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {matchedUser && (
                          <button
                            type="button"
                            onClick={() => toggleWatch(matchedUser.id, name)}
                            title={isWatched ? 'Stop watching' : 'Watch — get alerted when they come online'}
                            className={`p-1.5 rounded-lg border transition ${isWatched ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-white border-gray-200 text-gray-400 hover:text-amber-600'}`}
                          >
                            {isWatched ? <BellRing size={13} /> : <Bell size={13} />}
                          </button>
                        )}
                        {matchedUser && (
                          <button
                            type="button"
                            onClick={() => openUserModal(matchedUser)}
                            className="text-[11px] bg-white hover:bg-emerald-50 border border-gray-200 text-emerald-700 font-bold px-2.5 py-1.5 rounded-lg transition"
                          >
                            Inspect
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3 pb-3 border-t border-gray-200/70 pt-2.5 bg-white">
                        <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400 mb-2 flex items-center gap-1">
                          <Clock size={10} /> Recent page history
                        </p>
                        {loadingHistoryFor === ou.user_id ? (
                          <p className="text-gray-400 text-[11px] py-2">Loading history…</p>
                        ) : (visitorHistory[ou.user_id] || []).length === 0 ? (
                          <p className="text-gray-400 text-[11px] py-2">No recorded visits yet.</p>
                        ) : (
                          <div className="space-y-2">
                            {(visitorHistory[ou.user_id] || []).map((v, i, arr) => {
                              const isCurrent = i === 0;
                              const next = i > 0 ? arr[i - 1] : null;
                              const durationMs = next
                                ? new Date(next.created_at).getTime() - new Date(v.created_at).getTime()
                                : null;
                              return (
                                <div key={i} className="text-[11px] border-l-2 border-emerald-200 pl-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-gray-800 font-semibold truncate max-w-[65%] flex items-center gap-1.5">
                                      {getPageLabel(v.path)}
                                      {isCurrent && (
                                        <span className="text-emerald-600 font-bold text-[10px] flex items-center gap-1">
                                          <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" /> here now
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-gray-400 tabular-nums shrink-0">{formatLastSeen(v.created_at)}</span>
                                  </div>
                                  {next && (
                                    <p className="text-gray-500 mt-0.5">
                                      spent {formatDuration(durationMs!)}, then moved to{' '}
                                      <span className="text-gray-700 font-medium">{getPageLabel(next.path)}</span>
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              });
            })()
          )}
        </div>
      </div>

      {/* Desktop Users Table */}
      <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-gray-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50/80 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
              <tr>
                <th className="text-left p-4 font-semibold">Member</th>
                <th className="text-left p-4 font-semibold">Balance</th>
                <th className="text-left p-4 font-semibold">Role</th>
                <th className="text-left p-4 font-semibold">Last Active</th>
                <th className="text-left p-4 font-semibold">Status</th>
                <th className="text-right p-4 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-emerald-50/30 transition">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-xs shrink-0">
                        {(u.name || u.email || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900 truncate">{u.name || 'Investor'}</p>
                        <p className="text-xs text-gray-500 truncate">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4 font-semibold text-gray-900 tabular-nums">{formatCurrency(u.wallet_balance)}</td>
                  <td className="p-4">
                    {u.is_admin ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">Admin</span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">Investor</span>
                    )}
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    {onlineUsers.some(ou => ou.user_id === u.id) ? (
                      <span className="text-emerald-600 font-bold flex items-center gap-1.5 text-xs">
                        <span className="w-2 h-2 bg-emerald-500 rounded-full animate-ping shrink-0" />
                        Online
                      </span>
                    ) : (
                      <span
                        className="text-gray-400 font-medium text-xs"
                        title={u.last_seen ? new Date(u.last_seen).toLocaleString() : 'Never active'}
                      >
                        {formatLastSeen(u.last_seen)}
                      </span>
                    )}
                  </td>
                  <td className="p-4">
                    {u.banned ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700">Banned</span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">Active</span>
                    )}
                  </td>
                  <td className="p-4 text-right space-x-1.5 whitespace-nowrap">
                    <button onClick={() => openUserModal(u)} className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 transition" title="Edit user">
                      <Edit size={16} />
                    </button>
                    {!u.is_admin && (
                      <button onClick={() => toggleBan(u.id, u.banned)} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition" title={u.banned ? 'Unban' : 'Ban'}>
                        {u.banned ? <UserCheck size={16} /> : <Ban size={16} />}
                      </button>
                    )}
                    <button
                      onClick={() => toggleTranslator(u.id, !!u.can_translate, u.name || u.email)}
                      className={`p-1.5 rounded-lg transition ${u.can_translate ? 'text-indigo-600 bg-indigo-50' : 'text-gray-400 hover:text-indigo-600 hover:bg-gray-50'}`}
                      title={u.can_translate ? 'Live Translator active (click to revoke)' : 'Gift Live Translator to user'}
                    >
                      <Languages size={16} />
                    </button>
                    {!u.is_admin && (
                      <button
                        onClick={() => toggleDeactivationWarning(u.id, u.deactivation_warning_enabled !== false, u.name || u.email)}
                        className={`p-1.5 rounded-lg transition ${u.deactivation_warning_enabled !== false ? 'text-amber-600 bg-amber-50' : 'text-gray-300 hover:text-amber-600 hover:bg-gray-50'}`}
                        title={u.deactivation_warning_enabled !== false ? 'Deactivation Warning ON (click to disable)' : 'Deactivation Warning OFF (click to enable)'}
                      >
                        <Clock size={16} />
                      </button>
                    )}
                    <button onClick={() => impersonateUser(u)} className="p-1.5 rounded-lg text-purple-600 hover:bg-purple-50 transition" title="Impersonate user">
                      <Eye size={16} />
                    </button>
                    <button
                      onClick={() => {
                        const name = u.name || u.email.split('@')[0];
                        const ref = `RPM-ACC-${u.id.slice(0, 6).toUpperCase()}-2026`;
                        const amt = u.wallet_balance || 78958.0;
                        navigate(`/admin/receipts?userId=${u.id}&name=${encodeURIComponent(name)}&ref=${encodeURIComponent(ref)}&amount=${amt}`);
                      }}
                      className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                      title={`Issue Legal Disbursement Receipt for ${u.name || u.email}`}
                    >
                      <Printer size={16} />
                    </button>
                    <button
                      onClick={() => toggleWatch(u.id, u.name || u.email)}
                      className={`p-1.5 rounded-lg transition ${watchedUserIds.has(u.id) ? 'text-amber-600 bg-amber-50' : 'text-gray-400 hover:text-amber-600 hover:bg-gray-50'}`}
                      title={watchedUserIds.has(u.id) ? 'Stop watching (online alerts)' : 'Watch — get alerted when they come online'}
                    >
                      {watchedUserIds.has(u.id) ? <BellRing size={16} /> : <Bell size={16} />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {users.length === 0 && <p className="p-8 text-gray-500 text-center">No users.</p>}
      </div>

      {/* Mobile Users Cards */}
      <div className="md:hidden space-y-3">
        {users.map((u) => (
          <div key={u.id} className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-xs shrink-0">
                  {(u.name || u.email || 'U').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-gray-900 text-sm truncate">{u.name || 'Investor'}</p>
                  <p className="text-xs text-gray-500 truncate">{u.email}</p>
                </div>
              </div>
              {u.banned ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 shrink-0">Banned</span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 shrink-0">Active</span>
              )}
            </div>
            <div className="flex items-center justify-between text-xs text-gray-600 pt-2 border-t border-gray-100">
              <span>Balance: <strong className="text-gray-900">{formatCurrency(u.wallet_balance)}</strong></span>
              <span>{u.is_admin ? 'Admin' : 'Investor'} · {onlineUsers.some(ou => ou.user_id === u.id) ? 'Online' : formatLastSeen(u.last_seen)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100">
              <button
                onClick={() => openUserModal(u)}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Edit size={14} /> Manage User
              </button>
              <button onClick={() => impersonateUser(u)} className="p-2 rounded-xl border border-gray-200 text-purple-600" title="Impersonate">
                <Eye size={15} />
              </button>
              {!u.is_admin && (
                <button
                  onClick={() => toggleDeactivationWarning(u.id, u.deactivation_warning_enabled !== false, u.name || u.email)}
                  className={`p-2 rounded-xl border border-gray-200 ${u.deactivation_warning_enabled !== false ? 'text-amber-600 bg-amber-50' : 'text-gray-400'}`}
                  title="Deactivation Warning"
                >
                  <Clock size={15} />
                </button>
              )}
            </div>
          </div>
        ))}
        {users.length === 0 && <p className="p-8 text-gray-500 text-center bg-white rounded-2xl border">No users.</p>}
      </div>

      {/* Edit User Modal */}
      {modalOpen && selectedUser && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl border border-gray-200 flex flex-col">
            {/* Emerald Modal Header */}
            <div className="bg-gradient-to-r from-[#00674F] via-emerald-700 to-teal-800 px-5 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center font-extrabold text-base shrink-0">
                  {(selectedUser.name || selectedUser.email || 'U').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-bold truncate">{selectedUser.name || 'Investor'}</h2>
                    {onlineUsers.some(ou => ou.user_id === selectedUser.id) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-100 border border-emerald-300/30 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" /> Online
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-emerald-100/90 truncate">{selectedUser.email}</p>
                </div>
              </div>
              <button onClick={() => setModalOpen(false)} className="p-2 hover:bg-white/15 rounded-xl transition shrink-0">
                <X size={20} />
              </button>
            </div>

            {/* Pill Tab Bar */}
            <div className="px-5 sm:px-6 pt-4 pb-2 border-b border-gray-100 bg-gray-50/70 shrink-0">
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {['profile', 'restrictions', 'wallet', 'investments', 'staking', 'properties', 'chat', 'actions'].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                      activeTab === tab
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-gray-600 hover:bg-white hover:text-gray-900'
                    }`}
                  >
                    {tab.charAt(0).toUpperCase() + tab.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">

            {/* Tab Content */}
            {activeTab === 'profile' && (
              <div className="space-y-5">
                <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {onlineUsers.some(ou => ou.user_id === selectedUser.id) ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                        <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                        Online Now
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-200">
                        <span className="w-2 h-2 bg-gray-400 rounded-full" />
                        Offline
                      </span>
                    )}
                    <span className="text-xs text-gray-600 font-medium">
                      Last seen:{' '}
                      <strong className="text-gray-900 font-bold">{formatLastSeen(selectedUser.last_seen)}</strong>
                      {selectedUser.last_seen && (
                        <span className="text-[11px] text-gray-400 ml-1">
                          ({new Date(selectedUser.last_seen).toLocaleString()})
                        </span>
                      )}
                    </span>
                  </div>
                  {selectedUser.created_at && (
                    <span className="text-xs text-gray-500 font-medium">
                      Member since: {new Date(selectedUser.created_at).toLocaleDateString()}
                    </span>
                  )}
                </div>

                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-bold text-gray-900">Member Identity</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Full Name</label>
                      <input
                        type="text"
                        value={editData.name || ''}
                        onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Chat @Username</label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-semibold">@</span>
                        <input
                          type="text"
                          value={(editData.username || '').replace(/^@+/, '')}
                          onChange={(e) => setEditData({ ...editData, username: e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() })}
                          placeholder="username"
                          maxLength={24}
                          className="w-full border border-gray-200 rounded-xl pl-8 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <p className="text-[11px] text-gray-400 mt-1">3–24 chars (a-z, 0-9, _). Used in Chat search.</p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Email Address</label>
                      <input
                        type="email"
                        value={editData.email || ''}
                        disabled
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm bg-gray-50 text-gray-500"
                      />
                      <p className="text-[11px] text-gray-400 mt-1">Managed via Supabase Auth.</p>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-bold text-gray-900">Role &amp; Account Status</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 hover:bg-emerald-50/30 cursor-pointer transition">
                      <div>
                        <p className="text-sm font-semibold text-gray-900">Administrator</p>
                        <p className="text-[11px] text-gray-500">Grants full access to /admin console</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={editData.is_admin || false}
                        onChange={(e) => setEditData({ ...editData, is_admin: e.target.checked })}
                        className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 hover:bg-red-50/40 cursor-pointer transition">
                      <div>
                        <p className="text-sm font-semibold text-gray-900">Suspended / Banned</p>
                        <p className="text-[11px] text-gray-500">Blocks login and platform access</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={editData.banned || false}
                        onChange={(e) => setEditData({ ...editData, banned: e.target.checked })}
                        className="rounded text-red-600 focus:ring-red-500 w-4 h-4"
                      />
                    </label>
                  </div>
                  {editData.banned && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Ban Reason</label>
                      <input
                        type="text"
                        value={editData.ban_reason || ''}
                        onChange={(e) => setEditData({ ...editData, ban_reason: e.target.value })}
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                        placeholder="Reason displayed to user..."
                      />
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-gray-100">
                    <p className="text-xs text-gray-400">Updates identity, role, and account status.</p>
                    <button onClick={saveProfile} className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition shadow-sm">
                      <Save size={16} /> Save Profile
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'restrictions' && (
              <div className="space-y-5">
                <div className="bg-emerald-50/60 border border-emerald-200/80 text-emerald-900 p-4 rounded-2xl text-xs space-y-1">
                  <p className="font-bold">Wallet Deposit Accessibility</p>
                  <p className="leading-relaxed text-emerald-800/90">
                    Users can always visit the Wallet page to view balances and make deposits (needed to pay required fees). Unchecking <strong>Allow Withdrawals</strong> only suspends withdrawal actions while keeping deposits accessible.
                  </p>
                </div>

                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-bold text-gray-900">Feature Permissions</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { key: 'can_withdraw', label: 'Allow Withdrawals', desc: 'Can submit payout requests' },
                      { key: 'can_invest', label: 'Allow Invest', desc: 'Can purchase investment plans' },
                      { key: 'can_stake', label: 'Allow Staking', desc: 'Can lock funds in staking vaults' },
                      { key: 'can_property', label: 'Allow Property Investment', desc: 'Can reserve installment listings' },
                    ].map((perm) => (
                      <label key={perm.key} className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 hover:bg-emerald-50/30 cursor-pointer transition">
                        <div>
                          <p className="text-sm font-semibold text-gray-900">{perm.label}</p>
                          <p className="text-[11px] text-gray-500">{perm.desc}</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={(editData as any)[perm.key] !== false}
                          onChange={(e) => setEditData({ ...editData, [perm.key]: e.target.checked })}
                          className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Restriction Reason</label>
                      <input
                        type="text"
                        value={editData.restriction_reason || ''}
                        onChange={(e) => setEditData({ ...editData, restriction_reason: e.target.value })}
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="e.g., Requires deposit of $50 to unlock"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Fee Required ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={editData.fee_required || 0}
                        onChange={(e) => setEditData({ ...editData, fee_required: parseFloat(e.target.value) || 0 })}
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <p className="text-[11px] text-gray-400 mt-1">Auto-lifts restrictions once deposited.</p>
                    </div>
                  </div>
                </div>

                <div className="bg-amber-50/40 border border-amber-200/80 rounded-2xl p-5 space-y-3">
                  <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <Clock size={16} className="text-amber-600" /> Account Deactivation Warning (Per User)
                  </h4>
                  <label className="flex items-center gap-2.5 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editData.deactivation_warning_enabled !== false}
                      onChange={(e) => setEditData({ ...editData, deactivation_warning_enabled: e.target.checked })}
                      className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                    />
                    <span className="font-medium">Show Account Deactivation Warning banner to this user</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Custom Warning Window (Hours)</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={editData.deactivation_warning_hours ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setEditData({ ...editData, deactivation_warning_hours: raw === '' ? null : Number(raw) });
                        }}
                        className="w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                        placeholder="Default (global setting)"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Custom Warning Message (Optional)</label>
                      <input
                        type="text"
                        value={editData.deactivation_warning_message || ''}
                        onChange={(e) => setEditData({ ...editData, deactivation_warning_message: e.target.value })}
                        className="w-full bg-white border border-gray-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                        placeholder="Leave blank for default warning text"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
                  <p className="text-xs text-gray-400">Saves feature locks, fee requirement, and deactivation warning settings.</p>
                  <button onClick={saveProfile} className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition shadow-sm">
                    <Save size={16} /> Save Restrictions
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'wallet' && (
              <div className="space-y-5">
                <div className="rounded-2xl bg-gradient-to-r from-[#00674F] via-emerald-700 to-teal-800 p-5 text-white shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">Current Wallet Balance</p>
                    <p className="text-3xl font-extrabold mt-1 tabular-nums">{formatCurrency(selectedUser.wallet_balance || 0)}</p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-sm">
                    Instant Ledger Adjustment
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-5 space-y-3">
                    <div>
                      <h4 className="text-sm font-bold text-emerald-950">Credit / Top-Up Balance</h4>
                      <p className="text-xs text-emerald-800/80 mt-0.5">Adds funds instantly and clears fee restrictions if satisfied.</p>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                        className="flex-1 bg-white border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="50.00"
                      />
                      <button onClick={handleTopup} className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-1.5 transition shrink-0">
                        <Plus size={16} /> Add
                      </button>
                    </div>
                  </div>
                  <div className="bg-red-50/50 border border-red-200 rounded-2xl p-5 space-y-3">
                    <div>
                      <h4 className="text-sm font-bold text-red-950">Deduct Funds</h4>
                      <p className="text-xs text-red-800/80 mt-0.5">Removes funds from active wallet balance (cannot go below $0).</p>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={deductAmount}
                        onChange={(e) => setDeductAmount(e.target.value)}
                        className="flex-1 bg-white border border-red-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                        placeholder="25.00"
                      />
                      <button onClick={handleDeduct} className="bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-1.5 transition shrink-0">
                        <Minus size={16} /> Deduct
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'investments' && (
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                {loadingDetails ? (
                  <p className="p-8 text-center text-sm text-gray-500">Loading investments...</p>
                ) : investments.length === 0 ? (
                  <p className="p-8 text-center text-sm text-gray-400">No active or historical investments for this user.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50/80 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500"><tr>
                        <th className="p-3.5 text-left font-semibold">Plan</th>
                        <th className="p-3.5 text-left font-semibold">Amount</th>
                        <th className="p-3.5 text-left font-semibold">Daily %</th>
                        <th className="p-3.5 text-left font-semibold">Status</th>
                        <th className="p-3.5 text-right font-semibold">Action</th>
                      </tr></thead>
                      <tbody className="divide-y divide-gray-100">
                        {investments.map((inv) => (
                          <tr key={inv.id} className="hover:bg-emerald-50/30 transition">
                            <td className="p-3.5 font-semibold text-gray-900">{inv.product_name}</td>
                            <td className="p-3.5 font-bold text-gray-900 tabular-nums">{formatCurrency(inv.amount)}</td>
                            <td className="p-3.5 text-emerald-700 font-semibold">{inv.daily_return}%</td>
                            <td className="p-3.5">
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${inv.status === 'active' ? 'bg-emerald-50 text-emerald-700' : inv.status === 'pending' ? 'bg-amber-50 text-amber-700' : 'bg-gray-100 text-gray-700'}`}>{inv.status}</span>
                            </td>
                            <td className="p-3.5 text-right">
                              <select
                                value={inv.status}
                                onChange={(e) => updateInvestmentStatus(inv.id, e.target.value)}
                                className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                <option value="pending">Pending</option>
                                <option value="active">Active</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'staking' && (
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                {loadingDetails ? (
                  <p className="p-8 text-center text-sm text-gray-500">Loading staking orders...</p>
                ) : stakingOrders.length === 0 ? (
                  <p className="p-8 text-center text-sm text-gray-400">No staking orders for this user.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50/80 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500"><tr>
                        <th className="p-3.5 text-left font-semibold">Amount</th>
                        <th className="p-3.5 text-left font-semibold">APY</th>
                        <th className="p-3.5 text-left font-semibold">Lock Days</th>
                        <th className="p-3.5 text-left font-semibold">Status</th>
                        <th className="p-3.5 text-right font-semibold">Action</th>
                      </tr></thead>
                      <tbody className="divide-y divide-gray-100">
                        {stakingOrders.map((s) => (
                          <tr key={s.id} className="hover:bg-emerald-50/30 transition">
                            <td className="p-3.5 font-bold text-gray-900 tabular-nums">{formatCurrency(s.amount)}</td>
                            <td className="p-3.5 font-semibold text-emerald-700">{s.apy}%</td>
                            <td className="p-3.5 text-gray-700">{s.lock_days}d</td>
                            <td className="p-3.5">
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${s.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-700'}`}>{s.status}</span>
                            </td>
                            <td className="p-3.5 text-right">
                              <select
                                value={s.status}
                                onChange={(e) => updateStakingStatus(s.id, e.target.value)}
                                className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                <option value="active">Active</option>
                                <option value="completed">Completed</option>
                                <option value="withdrawn_early">Withdrawn Early</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'properties' && (
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                {loadingDetails ? (
                  <p className="p-8 text-center text-sm text-gray-500">Loading property investments...</p>
                ) : propertyInvestments.length === 0 ? (
                  <p className="p-8 text-center text-sm text-gray-400">No property investments for this user.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50/80 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500"><tr>
                        <th className="p-3.5 text-left font-semibold">Property</th>
                        <th className="p-3.5 text-left font-semibold">Paid</th>
                        <th className="p-3.5 text-left font-semibold">Remaining</th>
                        <th className="p-3.5 text-left font-semibold">Term</th>
                        <th className="p-3.5 text-left font-semibold">Installment</th>
                        <th className="p-3.5 text-left font-semibold">Status</th>
                        <th className="p-3.5 text-right font-semibold">Action</th>
                      </tr></thead>
                      <tbody className="divide-y divide-gray-100">
                        {propertyInvestments.map((p) => (
                          <tr key={p.id} className="hover:bg-emerald-50/30 transition">
                            <td className="p-3.5 font-semibold text-gray-900">{(p as any).property?.title || 'N/A'}</td>
                            <td className="p-3.5 font-bold text-emerald-700 tabular-nums">{formatCurrency(p.amount_paid)}</td>
                            <td className="p-3.5 font-semibold text-gray-700 tabular-nums">{formatCurrency(p.remaining_balance)}</td>
                            <td className="p-3.5 text-gray-600">{p.term_months ? `${p.term_months}m` : '12m'}</td>
                            <td className="p-3.5 text-gray-700 tabular-nums">{formatCurrency(p.monthly_payment || 0)}/m</td>
                            <td className="p-3.5">
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${p.status === 'active' ? 'bg-emerald-50 text-emerald-700' : p.status === 'pending' ? 'bg-amber-50 text-amber-700' : 'bg-gray-100 text-gray-700'}`}>{p.status}</span>
                            </td>
                            <td className="p-3.5 text-right">
                              <div className="inline-flex items-center gap-2">
                                <select
                                  value={p.status}
                                  onChange={(e) => updatePropertyStatus(p.id, e.target.value)}
                                  className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                  <option value="pending">Pending</option>
                                  <option value="active">Active</option>
                                  <option value="completed">Completed</option>
                                  <option value="defaulted">Defaulted</option>
                                </select>
                                <button
                                  onClick={() => openEditInvestment(p)}
                                  className="text-emerald-700 hover:text-emerald-900 font-semibold text-xs px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg transition"
                                >
                                  Edit Details
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'chat' && (
              <div className="flex flex-col h-[420px] bg-gray-50/70 border border-gray-200 rounded-2xl overflow-hidden">
                {/* Message display area */}
                <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
                  {chatMessages.length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      <p className="text-sm font-semibold text-gray-500">No message history with this user</p>
                      <p className="text-xs text-gray-400 mt-1">Send a message below to start a live support chat.</p>
                    </div>
                  ) : (
                    chatMessages.map((msg, index) => {
                      const isFromCustomer = msg.sender_id === selectedUser?.id;
                      const isFromSupport = !isFromCustomer;
                      const isMe = isFromSupport;
                      return (
                        <div key={msg.id || index} className={`flex ${isMe ? 'justify-end' : 'justify-start'} group relative mb-2`}>
                          {!isMe && (
                            <button
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 rounded-lg hover:bg-gray-100 transition mr-1.5 self-center shrink-0"
                              title="Delete message"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                          <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm relative ${
                            isMe 
                              ? 'bg-emerald-600 text-white rounded-tr-sm' 
                              : 'bg-white text-gray-800 rounded-tl-sm border border-gray-200'
                          }`}>
                            {isFromCustomer && (
                              <div className="flex items-center gap-1 mb-1 text-[10px] font-bold text-gray-500">
                                <span>{selectedUser?.name || 'Customer'}</span>
                              </div>
                            )}
                            {isFromSupport && (
                              <div className="flex items-center gap-1 mb-1 text-[10px] font-bold text-emerald-100">
                                <span>RPM Support</span>
                              </div>
                            )}
                            <p className="leading-relaxed break-words">{msg.body}</p>
                            <div className={`flex items-center justify-end gap-1.5 mt-1 text-[9px] font-medium ${isMe ? 'text-emerald-100/80' : 'text-gray-400'}`}>
                              <span>
                                {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {isMe && (
                                <span title={msg.read ? "Read by user" : "Sent"}>
                                  {msg.read ? (
                                    <CheckCheck size={11} className="text-emerald-200 inline" />
                                  ) : (
                                    <Check size={11} className="text-white/70 inline" />
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                          {isMe && (
                            <button
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 rounded-lg hover:bg-gray-100 transition ml-1.5 self-center shrink-0"
                              title="Delete message"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Input form */}
                <form onSubmit={sendModalChat} className="p-3 bg-white border-t border-gray-200 flex gap-2">
                  <input
                    type="text"
                    value={chatText}
                    onChange={e => setChatText(e.target.value)}
                    placeholder="Type support reply..."
                    className="flex-1 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none"
                    disabled={sendingChat}
                  />
                  <button
                    type="submit"
                    disabled={!chatText.trim() || sendingChat}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-200 text-white rounded-xl px-4 py-2.5 text-xs transition flex items-center justify-center font-bold disabled:text-gray-400"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'actions' && (
              <div className="space-y-5">
                {/* Direct Email Card */}
                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                        <Mail size={18} />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-gray-900">Direct Email</h3>
                        <p className="text-xs text-gray-500">Sends via RPM Mailer directly to {selectedUser.email}</p>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1">Preset Template</label>
                      <select
                        value={selectedTemplateId}
                        onChange={(e) => handleSelectTemplate(e.target.value)}
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="">-- Manual (No Template) --</option>
                        {emailTemplates.map(t => (
                          <option key={t.id} value={t.id}>{t.name} (Preset)</option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      value={emailSubject}
                      onChange={(e) => setEmailSubject(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      placeholder="Email subject"
                    />
                    <textarea
                      value={emailMessage}
                      onChange={(e) => setEmailMessage(e.target.value)}
                      rows={4}
                      className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      placeholder="Message content (supports raw HTML templates)..."
                    />
                    <div className="flex justify-end">
                      <button
                        onClick={sendEmail}
                        disabled={sendingEmail}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition disabled:opacity-70 shadow-sm"
                      >
                        <Mail size={16} /> {sendingEmail ? 'Sending...' : 'Send Email'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Credentials & Access Card */}
                <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                      <Key size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">Credentials & Access</h3>
                      <p className="text-xs text-gray-500">Issue a temporary password, recovery link, or passwordless login link</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 bg-gray-50 border border-gray-200/80 rounded-xl p-3">
                    <input
                      type="text"
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      placeholder="Auto-generate or type a temp password"
                      className="flex-1 min-w-[180px] bg-white px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setTempPassword(generateTempPassword())}
                      className="bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Key size={14} /> Generate
                    </button>
                    <button
                      type="button"
                      onClick={setUserPassword}
                      disabled={settingPassword}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-70 transition"
                    >
                      <Lock size={14} /> {settingPassword ? 'Setting...' : 'Set Temp Password'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      onClick={resetPassword}
                      className="flex items-start gap-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 hover:bg-amber-50 text-left transition"
                    >
                      <div className="p-2 rounded-lg bg-amber-100 text-amber-700 shrink-0"><Lock size={16} /></div>
                      <div>
                        <p className="text-xs font-bold text-gray-900">Reset Password Link</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">Generates & copies a recovery link to clipboard.</p>
                      </div>
                    </button>
                    <button
                      onClick={generateMagicLink}
                      className="flex items-start gap-3 p-3.5 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-left transition"
                    >
                      <div className="p-2 rounded-lg bg-blue-100 text-blue-700 shrink-0"><Key size={16} /></div>
                      <div>
                        <p className="text-xs font-bold text-gray-900">Magic Login Link</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">Generates & copies a passwordless login link.</p>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Danger Zone Card */}
                <div className="bg-red-50/50 border border-red-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-red-900">Danger Zone</h4>
                    <p className="text-xs text-red-700/80 mt-0.5">Permanently and irreversibly removes this user and all associated records.</p>
                  </div>
                  <button
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Delete Member Account',
                        message: `Are you sure you want to permanently delete user account ${selectedUser.name || selectedUser.email}? All account assets, logs, and access will be purged.`,
                        confirmText: 'Delete Account',
                        variant: 'danger',
                      });
                      if (ok) {
                        toast.loading('Deleting user...', { id: 'delete-user' });
                        try {
                          const { error } = await supabase.functions.invoke('admin-action', {
                            body: {
                              action: 'delete-user',
                              userId: selectedUser.id
                            }
                          });
                          if (error) throw error;
                          toast.success('User deleted successfully', { id: 'delete-user' });
                          setModalOpen(false);
                          fetchUsers();
                        } catch (err: any) {
                          toast.error('Failed to delete user: ' + err.message, { id: 'delete-user' });
                        }
                      }
                    }}
                    className="bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shrink-0 transition"
                  >
                    <Ban size={15} /> Delete Account
                  </button>
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {newUserModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-gray-100">
              <h2 className="text-xl font-bold text-gray-900">Create New User</h2>
              <button onClick={() => setNewUserModalOpen(false)} className="p-2 hover:bg-gray-100 rounded-xl transition">
                <X size={18} className="text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700">Full Name</label>
                <input
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="e.g. Jane Doe"
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700">Email Address</label>
                <input
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="jane@example.com"
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700">Password</label>
                <input
                  type="password"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="•••••••• (min 6 characters)"
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700">Initial Wallet Balance (USD, optional)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newUserBalance}
                  onChange={(e) => setNewUserBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="flex-1 bg-brand hover:bg-brand-dark text-white font-semibold py-3 rounded-xl transition disabled:opacity-60 text-sm"
                >
                  {creatingUser ? 'Creating User...' : 'Create User'}
                </button>
                <button
                  type="button"
                  onClick={() => setNewUserModalOpen(false)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-3 rounded-xl transition text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit Property Investment Modal */}
      {editingInvestment && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-gray-100">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Edit Property Investment</h2>
                <p className="text-xs text-gray-400 mt-0.5">{(editingInvestment as any).property?.title || 'N/A'}</p>
              </div>
              <button onClick={() => setEditingInvestment(null)} className="p-2 hover:bg-gray-100 rounded-xl transition">
                <X size={18} className="text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSaveInvestment} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700">Property Price (Main Amount)</label>
                <input
                  type="number"
                  value={editInvestmentForm.price}
                  onChange={(e) => handleEditInvestmentFormChange('price', e.target.value)}
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700">Amount Paid (Amount to be Paid)</label>
                <input
                  type="number"
                  value={editInvestmentForm.amount_paid}
                  onChange={(e) => handleEditInvestmentFormChange('amount_paid', e.target.value)}
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700">Term (months)</label>
                <select
                  value={editInvestmentForm.term_months}
                  onChange={(e) => handleEditInvestmentFormChange('term_months', e.target.value)}
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                >
                  <option value="24">2 Years (24 months)</option>
                  <option value="36">3 Years (36 months)</option>
                  <option value="48">4 Years (48 months)</option>
                  <option value="60">5 Years (60 months)</option>
                  <option value="72">6 Years (72 months)</option>
                </select>
              </div>
              <div className="bg-gray-50 p-4 rounded-xl space-y-2 border">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Remaining Balance:</span>
                  <span className="font-semibold text-gray-800">${parseFloat(editInvestmentForm.remaining_balance).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Calculated Installment:</span>
                  <span className="font-semibold text-gray-800">${parseFloat(editInvestmentForm.monthly_payment).toLocaleString()} / month</span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700">Status</label>
                <select
                  value={editInvestmentForm.status}
                  onChange={(e) => setEditInvestmentForm({ ...editInvestmentForm, status: e.target.value })}
                  className="w-full border rounded-xl px-4 py-2.5 mt-1 focus:ring-2 focus:ring-brand text-sm"
                >
                  <option value="pending">Pending</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="defaulted">Defaulted</option>
                </select>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 bg-brand hover:bg-brand-dark text-white font-semibold py-3 rounded-xl transition text-sm"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={() => setEditingInvestment(null)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-3 rounded-xl transition text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}