import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { supabase } from '../lib/supabaseClient';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { 
  Send, Check, CheckCheck, HelpCircle, RefreshCw, Bell, BellOff,
  Users, UserPlus, Search, X, ShieldAlert, UserCheck, CheckCircle2,
  UserX, MessageSquare, ArrowLeft, Share2, Copy, Lock,
  ShieldCheck
} from 'lucide-react';
import { toast } from 'sonner';
import { notifyUser, notifyAdmins } from '../lib/notify';
import { isDifferentDay, formatChatDateSeparator, formatMessageTime } from '../lib/chatDate';
import AdminChat from './admin/AdminChat';
import ChatTranslationBar from '../components/ChatTranslationBar';
import IncomingTranslation from '../components/IncomingTranslation';
import { getSentTranslation, saveSentTranslation } from '../lib/translator';
import type { EmailThread } from '../lib/supportInboxService';
import { fetchUserSupportEmailThreads } from '../lib/unifiedInboxSync';
import SupportEmailThreadView from '../components/inbox/SupportEmailThreadView';
import { useChatTextSize } from '../lib/chatTextSize';

interface SupportMessage {
  id: string;
  user_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read: boolean;
}

interface DirectMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  created_at: string;
  read: boolean;
}

interface FriendProfile {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  avatar_url?: string;
  browser_language?: string;
}

interface FriendRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  sender_profile?: FriendProfile;
  receiver_profile?: FriendProfile;
}

type ContactRelationship = 'sponsor' | 'referral' | 'friend';

interface FriendUser {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  avatar_url?: string;
  lastMessage?: string;
  lastMessageTime?: string;
  lastMessageIsMe?: boolean;
  unreadCount?: number;
  relationship?: ContactRelationship;
  browser_language?: string;
}

interface NetworkContact {
  id: string;
  name: string;
  email: string;
  avatar_url?: string;
  relationship: 'sponsor' | 'referral';
  joinedAt?: string;
  isConnected?: boolean;
}

const SMART_SUGGESTIONS = [
  "How do I make a deposit?",
  "What is the interest rate on staking plans?",
  "How long do withdrawals take to process?",
  "Can I check my property listing investments?"
];

export default function Chat() {
  const { profile } = useAuthStore();
  const hasTranslationAccess = Boolean(profile?.is_admin || profile?.can_translate || (profile as any)?.has_translator || (profile as any)?.translator_access);
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdminPreview = searchParams.get('view') === 'user';
  const updateChatParams = (next: Record<string, string>) => {
    setSearchParams(isAdminPreview ? { view: 'user', ...next } : next);
  };
  const { subscribed, subscribe, unsubscribe } = usePushNotifications(profile?.id);
  const { textSize, cycleTextSize, textSizeClass, textSizeLabel } = useChatTextSize();

  // Left Sidebar Tab: 'chats' | 'network' | 'support'
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'network' | 'support'>('chats');
  const [activeChat, setActiveChat] = useState<string | null>('support');
  const [activeFriend, setActiveFriend] = useState<FriendUser | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');

  // Messages state
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [emailThreads, setEmailThreads] = useState<EmailThread[]>([]);
  const [activeEmailThreadId, setActiveEmailThreadId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  // Social & Network Contacts state
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [rawRequests, setRawRequests] = useState<FriendRequest[]>([]);
  const [uplineContact, setUplineContact] = useState<NetworkContact | null>(null);
  const [downlineContacts, setDownlineContacts] = useState<NetworkContact[]>([]);
  const [networkLoading, setNetworkLoading] = useState(false);

  // Search & Filter state
  const [chatFilter, setChatFilter] = useState('');
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showRequestsModal, setShowRequestsModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showRequestsModal && !showAddUserModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowRequestsModal(false);
        setShowAddUserModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showRequestsModal, showAddUserModal]);

  const referralLink = useMemo(() => {
    if (!profile?.referral_code) return `${window.location.origin}/signup`;
    return `${window.location.origin}/signup?ref=${profile.referral_code}`;
  }, [profile?.referral_code]);

  const scrollToBottom = () => {
    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  const viewParam = searchParams.get('view');
  const showAdminDesk = Boolean(profile?.is_admin && viewParam !== 'user');

  // ── Fetch Support Messages ──────────────────────────────────────────────────
  const fetchSupportMessages = async () => {
    if (!profile?.id) return;
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: true });

      if (!error && data) {
        setSupportMessages(data);
        if (activeChat === 'support') scrollToBottom();
      }

      // Mark unread support replies from staff as read
      await supabase
        .from('messages')
        .update({ read: true })
        .eq('user_id', profile.id)
        .neq('sender_id', profile.id)
        .eq('read', false);
    } catch (err) {
      console.warn('Failed to load support messages:', err);
    }
  };

  // ── Fetch Network Contacts (Sponsor & Referrals) ────────────────────────────
  const fetchNetworkContacts = async () => {
    if (!profile?.id) return;
    setNetworkLoading(true);
    try {
      // 1. Fetch Upline / Sponsor
      if (profile.referred_by) {
        const { data: upline } = await supabase
          .from('profiles')
          .select('id, name, email, avatar_url, browser_language')
          .eq('id', profile.referred_by)
          .maybeSingle();

        if (upline) {
          setUplineContact({
            id: upline.id,
            name: upline.name || 'Your Sponsor',
            email: upline.email,
            avatar_url: upline.avatar_url,
            relationship: 'sponsor',
          });
        }
      } else {
        setUplineContact(null);
      }

      // 2. Fetch Downlines / Referrals
      const { data: downlines } = await supabase
        .from('referrals')
        .select('id, created_at, referee:referee_id(id, name, email, avatar_url)')
        .eq('referrer_id', profile.id)
        .order('created_at', { ascending: false });

      if (downlines) {
        const formattedDownlines: NetworkContact[] = downlines
          .filter((d: any) => d.referee && d.referee.id)
          .map((d: any) => ({
            id: d.referee.id,
            name: d.referee.name || 'Network Member',
            email: d.referee.email,
            avatar_url: d.referee.avatar_url,
            relationship: 'referral',
            joinedAt: d.created_at,
          }));
        setDownlineContacts(formattedDownlines);
      }
    } catch (err) {
      console.warn('Error loading network contacts:', err);
    } finally {
      setNetworkLoading(false);
    }
  };

  // ── Fetch Friends, Direct Messages & Requests ──────────────────────────────
  const fetchFriendsAndRequests = async () => {
    if (!profile?.id) return;
    try {
      // 1. Fetch friend requests
      const { data: reqs, error: reqsErr } = await supabase
        .from('friend_requests')
        .select('*')
        .or(`sender_id.eq.${profile.id},receiver_id.eq.${profile.id}`);

      if (reqsErr) throw reqsErr;
      setRawRequests(reqs || []);

      const incoming: FriendRequest[] = [];
      const outgoing: FriendRequest[] = [];
      const acceptedFriendIds: string[] = [];

      for (const r of (reqs || [])) {
        if (r.status === 'accepted') {
          const fId = r.sender_id === profile.id ? r.receiver_id : r.sender_id;
          if (!acceptedFriendIds.includes(fId)) {
            acceptedFriendIds.push(fId);
          }
        } else if (r.status === 'pending') {
          if (r.receiver_id === profile.id) incoming.push(r);
          else if (r.sender_id === profile.id) outgoing.push(r);
        }
      }

      // 2. Fetch recent direct messages to populate conversation previews & unread counts
      const { data: recentDms } = await supabase
        .from('direct_messages')
        .select('*')
        .or(`sender_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
        .order('created_at', { ascending: false })
        .limit(250);

      const lastMsgMap = new Map<string, { body: string; created_at: string; sender_id: string }>();
      const unreadMap = new Map<string, number>();

      (recentDms || []).forEach(dm => {
        const partnerId = dm.sender_id === profile.id ? dm.receiver_id : dm.sender_id;
        if (!lastMsgMap.has(partnerId)) {
          lastMsgMap.set(partnerId, { body: dm.body, created_at: dm.created_at, sender_id: dm.sender_id });
        }
        if (dm.receiver_id === profile.id && !dm.read) {
          unreadMap.set(partnerId, (unreadMap.get(partnerId) || 0) + 1);
        }
      });

      // Include all contacts we have accepted or have exchanged messages with
      const allContactIds = Array.from(new Set([
        ...acceptedFriendIds,
        ...Array.from(lastMsgMap.keys()),
        ...incoming.map(i => i.sender_id),
        ...outgoing.map(o => o.receiver_id),
      ]));

      if (allContactIds.length > 0) {
        let { data: userProfiles, error: profErr } = await supabase
          .from('profiles')
          .select('id, name, email, username, avatar_url, browser_language')
          .in('id', allContactIds);
        if (profErr) {
          const fallback = await supabase
            .from('profiles')
            .select('id, name, email, avatar_url, browser_language')
            .in('id', allContactIds);
          userProfiles = fallback.data as any;
        }

        const profileMap = new Map((userProfiles || []).map((p: any) => [p.id, p]));

        // Enrich incoming & outgoing requests
        incoming.forEach(i => { i.sender_profile = profileMap.get(i.sender_id); });
        outgoing.forEach(o => { o.receiver_profile = profileMap.get(o.receiver_id); });

        // Build active friends list
        const activeIds = Array.from(new Set([...acceptedFriendIds, ...Array.from(lastMsgMap.keys())]));
        const friendList: FriendUser[] = activeIds.map(fId => {
          const p = profileMap.get(fId);
          const last = lastMsgMap.get(fId);
          const unread = unreadMap.get(fId) || 0;
          
          let relationship: ContactRelationship = 'friend';
          if (profile.referred_by === fId) {
            relationship = 'sponsor';
          }

          return {
            id: fId,
            name: p?.name || 'Investor Member',
            email: p?.email || '',
            username: p?.username || null,
            avatar_url: p?.avatar_url,
            lastMessage: last?.body,
            lastMessageTime: last?.created_at,
            lastMessageIsMe: last?.sender_id === profile.id,
            unreadCount: unread,
            relationship,
          };
        });

        // Sort by most recent message activity
        friendList.sort((a, b) => {
          const timeA = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
          const timeB = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
          return timeB - timeA;
        });

        setFriends(friendList);
      } else {
        setFriends([]);
      }

      setIncomingRequests(incoming);
      setOutgoingRequests(outgoing);
    } catch (err) {
      console.warn('Failed loading friends/requests:', err);
    }
  };

  // ── Fetch Direct Messages for active friend ────────────────────────────────
  const fetchDirectMessages = async (friendId: string) => {
    if (!profile?.id || !friendId) return;
    try {
      const { data, error } = await supabase
        .from('direct_messages')
        .select('*')
        .or(`and(sender_id.eq.${profile.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${profile.id})`)
        .order('created_at', { ascending: true });

      if (!error && data) {
        setDirectMessages(data);
        scrollToBottom();
      }

      // Mark read in DB
      await supabase
        .from('direct_messages')
        .update({ read: true })
        .eq('sender_id', friendId)
        .eq('receiver_id', profile.id)
        .eq('read', false);
    } catch (err) {
      console.warn('Failed loading direct messages:', err);
    }
  };

  // Initial loads
  useEffect(() => {
    fetchSupportMessages();
    fetchNetworkContacts();
    fetchFriendsAndRequests();
  }, [profile?.id]);

  useEffect(() => {
    if (!profile?.id) return;
    fetchUserSupportEmailThreads(profile.id, profile.email).then(setEmailThreads).catch(() => {});
  }, [profile?.id, profile?.email]);

  // Handle URL query parameters (?tab=support or ?user=<id>)
  useEffect(() => {
    const tab = searchParams.get('tab');
    const userParam = searchParams.get('user');

    if (tab === 'support') {
      setSidebarTab('support');
      setActiveChat('support');
      setActiveFriend(null);
      setMobileView('chat');
    } else if (userParam) {
      setSidebarTab('chats');
      setActiveChat(userParam);
      setMobileView('chat');
    }
  }, [searchParams]);

  // Sync active friend details when activeChat changes
  useEffect(() => {
    if (activeChat === 'support') {
      fetchSupportMessages();
      setActiveFriend(null);
    } else if (activeChat) {
      const friend = friends.find(f => f.id === activeChat);
      if (friend) {
        setActiveFriend(friend);
        fetchDirectMessages(friend.id);
      } else {
        // Active chat might be a network contact not yet in friends list
        supabase
          .from('profiles')
          .select('id, name, email, avatar_url, browser_language')
          .eq('id', activeChat)
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) {
              console.warn('Could not load profile for activeChat:', error);
              return;
            }
            if (data) {
              const tempFriend: FriendUser = {
                id: data.id,
                name: data.name || 'Investor Member',
                email: data.email,
                avatar_url: data.avatar_url,
                relationship: profile?.referred_by === data.id ? 'sponsor' : 'friend',
              };
              setActiveFriend(tempFriend);
              fetchDirectMessages(data.id);
            }
          });
      }
    }
  }, [activeChat, friends]);

  // Real-time Supabase subscriptions
  useEffect(() => {
    if (!profile?.id) return;

    // Support messages channel
    const supportSub = supabase
      .channel(`user-support-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `user_id=eq.${profile.id}` }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const newMsg = payload.new as SupportMessage;
          setSupportMessages(prev => prev.some(m => m.id === newMsg.id) ? prev : [...prev, newMsg]);
          if (activeChat === 'support') {
            scrollToBottom();
            if (newMsg.sender_id !== profile.id) {
              supabase.from('messages').update({ read: true }).eq('id', newMsg.id).then();
            }
          }
        } else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as SupportMessage;
          setSupportMessages(prev => prev.map(m => m.id === updated.id ? updated : m));
        }
      })
      // Realtime DELETE events cannot be filtered by column, so listen unfiltered
      // and drop the message locally by id (payload.old only carries the PK).
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) => {
        const oldId = (payload.old as { id?: string })?.id;
        if (oldId) setSupportMessages(prev => prev.filter(m => m.id !== oldId));
      })
      .subscribe();

    // Direct messages channel
    const directSub = supabase
      .channel(`user-direct-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const newMsg = payload.new as DirectMessage;
          if (
            (newMsg.sender_id === profile.id && newMsg.receiver_id === activeChat) ||
            (newMsg.sender_id === activeChat && newMsg.receiver_id === profile.id)
          ) {
            setDirectMessages(prev => prev.some(m => m.id === newMsg.id) ? prev : [...prev, newMsg]);
            scrollToBottom();
            if (newMsg.receiver_id === profile.id && activeChat === newMsg.sender_id) {
              supabase.from('direct_messages').update({ read: true }).eq('id', newMsg.id).then();
            }
          }
          // Refresh list for last message & unread badge
          fetchFriendsAndRequests();
        } else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as DirectMessage;
          setDirectMessages(prev => prev.map(m => m.id === updated.id ? updated : m));
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string })?.id;
          if (oldId) setDirectMessages(prev => prev.filter(m => m.id !== oldId));
          fetchFriendsAndRequests();
        }
      })
      .subscribe();

    // Friend requests channel
    const reqsSub = supabase
      .channel(`user-requests-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, () => {
        fetchFriendsAndRequests();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(supportSub);
      supabase.removeChannel(directSub);
      supabase.removeChannel(reqsSub);
    };
  }, [profile?.id, activeChat]);

  // Push notifications toggle
  const handlePushToggle = async () => {
    if (subscribed) {
      await unsubscribe();
      toast.success('Push notifications disabled');
    } else {
      await subscribe();
      toast.success('Push notifications active!');
    }
  };

  // Copy personal invite / referral link
  const copyInviteLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    toast.success('Chat invite link copied to clipboard!');
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Share via Web Share API or copy fallback
  const handleShareInvite = () => {
    if (navigator.share) {
      navigator.share({
        title: 'Chat with me on RPM (Rema Profit Machine)',
        text: 'Connect and chat with me directly on Rema Profit Machine to discuss investment strategies and real-time yields.',
        url: referralLink,
      }).catch(() => {});
    } else {
      copyInviteLink();
    }
  };

  // 1-Click Connect & Start Chatting with a Network Contact (Sponsor or Referral)
  const handleConnectAndChat = async (contact: NetworkContact) => {
    if (!profile) return;
    try {
      // Check if already in friend_requests
      const existing = rawRequests.find(r => 
        (r.sender_id === profile.id && r.receiver_id === contact.id) ||
        (r.sender_id === contact.id && r.receiver_id === profile.id)
      );

      if (!existing) {
        // Auto-connect since they belong to the verified network tree
        await supabase.from('friend_requests').insert({
          sender_id: profile.id,
          receiver_id: contact.id,
          status: 'accepted',
        });
      } else if (existing.status !== 'accepted') {
        await supabase
          .from('friend_requests')
          .update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', existing.id);
      }

      const targetFriend: FriendUser = {
        id: contact.id,
        name: contact.name,
        email: contact.email,
        avatar_url: contact.avatar_url,
        relationship: contact.relationship,
      };

      setFriends(prev => {
        if (prev.some(f => f.id === contact.id)) return prev;
        return [targetFriend, ...prev];
      });

      setActiveChat(contact.id);
      setActiveFriend(targetFriend);
      setMobileView('chat');
      updateChatParams({ user: contact.id });
      setSidebarTab('chats');
      fetchDirectMessages(contact.id);
      fetchFriendsAndRequests();
      toast.success(`Connected with ${contact.name}! You can message directly.`);
    } catch (err: any) {
      toast.error(err.message || 'Could not initiate chat');
    }
  };

  // Search users for new friend requests
  const handleSearchUsers = async () => {
    const raw = searchQuery.trim();
    const clean = raw.replace(/^@+/, '');
    if (!clean || !profile) return;
    setSearching(true);
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('search_chat_users', {
        search_query: clean,
      });

      let data: any[] | null = rpcData as any[] | null;
      let error = rpcErr;

      // Fallback if search_chat_users RPC is not yet deployed
      if (rpcErr) {
        const res = await supabase
          .from('profiles')
          .select('id, name, email, username, avatar_url')
          .neq('id', profile.id)
          .or(`name.ilike.%${clean}%,email.ilike.%${clean}%,username.ilike.%${clean}%`)
          .limit(10);
        data = res.data as any[] | null;
        error = res.error;
      }

      if (!error && data) {
        const existingFriendIds = new Set(friends.map(f => f.id));
        setSearchResults(data.filter((u: any) => !existingFriendIds.has(u.id)));
      }
    } catch (err) {
      console.warn('Search error:', err);
    } finally {
      setSearching(false);
    }
  };

  // Send friend request
  const handleSendFriendRequest = async (targetUser: FriendProfile) => {
    if (!profile) return;
    try {
      const { error } = await supabase.from('friend_requests').insert({
        sender_id: profile.id,
        receiver_id: targetUser.id,
        status: 'pending',
      });
      if (error) {
        if (error.code === '23505') {
          toast.info('A connection request has already been sent to this user.');
          return;
        }
        throw error;
      }

      toast.success(`Connection request sent to ${targetUser.name}!`);
      setSearchResults(prev => prev.filter(u => u.id !== targetUser.id));
      await fetchFriendsAndRequests();
    } catch (err: any) {
      toast.error(err.message || 'Failed to send friend request');
    }
  };

  // Respond to friend request (Accept / Decline)
  const handleRespondRequest = async (requestId: string, status: 'accepted' | 'declined', _senderId: string) => {
    try {
      const { error } = await supabase
        .from('friend_requests')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', requestId);

      if (error) throw error;

      setIncomingRequests(prev => prev.filter(r => r.id !== requestId));

      if (status === 'accepted') {
        toast.success('Connection request accepted! You can now message each other.');
      } else {
        toast.info('Connection request declined.');
      }
      await fetchFriendsAndRequests();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update request');
    }
  };

  // Send Message (Support or Direct)
  const handleSendMessage = async (msgText: string) => {
    const cleanText = msgText.trim();
    if (!cleanText || !profile || sending) return;
    setSending(true);
    setText('');

    try {
      if (activeChat === 'support') {
        const { data: insertedMsg, error } = await supabase
          .from('messages')
          .insert({
            user_id: profile.id,
            sender_id: profile.id,
            body: cleanText,
            read: false,
          })
          .select()
          .single();

        if (error) throw error;
        if (insertedMsg) {
          const sentRec = getSentTranslation(cleanText);
          if (sentRec) {
            saveSentTranslation(cleanText, sentRec.originalText, sentRec.targetLangName, insertedMsg.id);
          }
          setSupportMessages(prev => prev.some(m => m.id === insertedMsg.id) ? prev : [...prev, insertedMsg]);
          const userName = profile?.name || profile?.email || 'Investor';
          notifyAdmins({
            title: `[Support Chat] ${userName}`,
            message: `${userName}: "${cleanText.slice(0, 75)}${cleanText.length > 75 ? '...' : ''}"`,
            type: 'alert',
            link: '/admin/chat',
          });
        }
        scrollToBottom();
      } else {
        const targetReceiverId = activeFriend ? activeFriend.id : activeChat;
        if (!targetReceiverId) return;

        const { data: insertedDm, error } = await supabase
          .from('direct_messages')
          .insert({
            sender_id: profile.id,
            receiver_id: targetReceiverId,
            body: cleanText,
            read: false,
          })
          .select()
          .single();

        if (error) throw error;
        if (insertedDm) {
          const sentRec = getSentTranslation(cleanText);
          if (sentRec) {
            saveSentTranslation(cleanText, sentRec.originalText, sentRec.targetLangName, insertedDm.id);
          }
          setDirectMessages(prev => prev.some(m => m.id === insertedDm.id) ? prev : [...prev, insertedDm]);
          notifyUser({
            userId: targetReceiverId,
            title: `New Message from ${profile?.name || 'Contact'}`,
            message: `${cleanText.slice(0, 75)}${cleanText.length > 75 ? '...' : ''}`,
            type: 'info',
            link: '/app/chat',
          });
        }
        scrollToBottom();
        fetchFriendsAndRequests();
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  // Filtered direct chats
  const filteredFriends = useMemo(() => {
    if (!chatFilter.trim()) return friends;
    const q = chatFilter.toLowerCase().trim().replace(/^@+/, '');
    return friends.filter(f =>
      f.name.toLowerCase().includes(q) ||
      f.email.toLowerCase().includes(q) ||
      (f.username && f.username.toLowerCase().includes(q)) ||
      (f.lastMessage && f.lastMessage.toLowerCase().includes(q))
    );
  }, [friends, chatFilter]);

  const totalNetworkCount = (uplineContact ? 1 : 0) + downlineContacts.length;

  if (showAdminDesk) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2">
        <div className="bg-slate-900 text-white px-3 sm:px-4 py-2 flex items-center justify-between gap-2 text-xs font-semibold rounded-none sm:rounded-2xl shadow-sm shrink-0">
          <span className="flex items-center gap-1.5 truncate">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="truncate">Viewing as Admin: Support Tickets Desk</span>
          </span>
          <button 
            onClick={() => setSearchParams({ view: 'user' })}
            className="px-2.5 sm:px-3 py-1 bg-white/15 hover:bg-white/25 text-white rounded-xl text-[11px] sm:text-xs font-bold transition shadow-xs shrink-0 whitespace-nowrap"
          >
            Preview Member Inbox →
          </button>
        </div>
        <AdminChat className="flex-1 min-h-0" />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 flex-1 flex flex-col min-h-0 h-full md:h-[calc(100dvh-120px)] md:min-h-[580px]">
      {profile?.is_admin && (
        <div className="bg-amber-500 text-slate-950 px-3 sm:px-4 py-1.5 rounded-none sm:rounded-2xl mb-0 sm:mb-2 flex items-center justify-between gap-2 text-xs font-bold shadow-xs shrink-0">
          <span className="truncate">Admin Preview: Member Inbox &amp; Network View</span>
          <button 
            onClick={() => setSearchParams({})}
            className="underline hover:text-white shrink-0 whitespace-nowrap"
          >
            Return to Admin Desk →
          </button>
        </div>
      )}
      <div className="w-full min-w-0 flex-1 min-h-0 bg-white border-y md:border border-slate-200 md:shadow-sm rounded-none md:rounded-2xl flex overflow-hidden">
      
      {/* ── LEFT COLUMN: WHATSAPP-STYLE CHATS SIDEBAR ──────────────── */}
      <div className={`w-full min-w-0 md:w-[290px] lg:w-[340px] xl:w-[370px] md:border-r border-slate-200 flex flex-col shrink-0 bg-white ${
        mobileView === 'chat' ? 'hidden md:flex' : 'flex'
      }`}>

        {/* 1. WhatsApp-style Header */}
        <div className="px-4 py-3 bg-[#f0f2f5] border-b border-slate-200/80">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-lg text-slate-900 tracking-tight">Chats</h2>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowRequestsModal(true)}
                className="relative p-2 hover:bg-black/5 text-slate-600 hover:text-slate-900 rounded-full transition"
                title="Friend requests & confirmations"
              >
                <UserCheck size={18} />
                {(incomingRequests.length + outgoingRequests.length) > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 bg-[#25D366] text-white rounded-full text-[10px] font-bold flex items-center justify-center">
                    {incomingRequests.length + outgoingRequests.length}
                  </span>
                )}
              </button>

              <button
                onClick={handleShareInvite}
                className="p-2 hover:bg-black/5 text-slate-600 hover:text-slate-900 rounded-full transition"
                title="Invite people you know"
              >
                <Share2 size={17} />
              </button>

              <button
                onClick={() => { setShowAddUserModal(true); setSearchResults([]); setSearchQuery(''); }}
                className="w-8 h-8 bg-[#00a884] hover:bg-[#008f72] text-white rounded-full flex items-center justify-center transition shadow-xs"
                title="Find someone & send friend request"
              >
                <UserPlus size={16} />
              </button>
            </div>
          </div>
          {sidebarTab === 'network' && (
            <button
              type="button"
              onClick={() => setSidebarTab('chats')}
              className="mt-2 text-xs font-semibold text-[#00a884] hover:underline inline-flex items-center gap-1"
            >
              <ArrowLeft size={12} /> Back to all chats
            </button>
          )}
        </div>

        {/* ── MAIN UNIFIED SIDEBAR (SEARCH + REQUESTS + PINNED SUPPORT + CHATS) ── */}
        {sidebarTab !== 'network' && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Always-visible WhatsApp-style Search Bar */}
            <div className="px-3 py-2 border-b border-slate-100 bg-white">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-3 md:top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={chatFilter}
                  onChange={e => setChatFilter(e.target.value)}
                  placeholder="Search or start new chat"
                  className="w-full pl-9 pr-3 py-2 md:py-1.5 bg-[#f0f2f5] rounded-lg text-base md:text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#00a884]"
                />
              </div>
            </div>

            {/* Chats List */}
            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100">

              {/* Inline Incoming Friend Requests (Accept / Decline right in sidebar) */}
              {incomingRequests.length > 0 && (
                <div className="p-2.5 bg-amber-50/70 border-b border-amber-100 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold text-amber-800">
                      Friend Requests ({incomingRequests.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRequestsModal(true)}
                      className="text-[10px] font-semibold text-amber-700 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  {incomingRequests.slice(0, 2).map(req => (
                    <div key={req.id} className="bg-white rounded-xl p-2.5 border border-amber-200/70 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {req.sender_profile?.name || 'Member'}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {req.sender_profile?.email}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'accepted', req.sender_id)}
                          className="px-2.5 py-1 bg-[#00a884] hover:bg-[#008f72] text-white rounded-lg text-[11px] font-semibold"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'declined', req.sender_id)}
                          className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg"
                          title="Decline"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Pinned Official Support Desk (WhatsApp Pinned Chat Row) */}
              <div>
                <button
                  onClick={() => {
                    setActiveEmailThreadId(null);
                    setActiveChat('support');
                    setActiveFriend(null);
                    setSidebarTab('chats');
                    updateChatParams({ tab: 'support' });
                    setMobileView('chat');
                  }}
                  className={`w-full px-3.5 py-3 flex items-center gap-3 transition text-left ${
                    activeChat === 'support' && !activeEmailThreadId
                      ? 'bg-[#f0f2f5]'
                      : 'bg-white hover:bg-[#f5f6f6]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-full bg-[#00a884] text-white flex items-center justify-center">
                      <ShieldCheck size={20} />
                    </div>
                    <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#25D366] border-2 border-white rounded-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-semibold text-sm text-slate-900 truncate flex items-center gap-1">
                        <span className="truncate">RPM Support Desk</span>
                        <CheckCircle2 size={13} className="text-[#00a884] shrink-0" />
                      </h4>
                      <span className="text-[10px] font-semibold text-[#00a884] bg-emerald-50 px-1.5 py-0.5 rounded shrink-0">
                        Pinned
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {supportMessages.length > 0
                        ? supportMessages[supportMessages.length - 1].body
                        : 'Deposits, staking & account help'}
                    </p>
                  </div>
                </button>
                {emailThreads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveEmailThreadId(t.id);
                      setActiveChat('support');
                      setActiveFriend(null);
                      setMobileView('chat');
                    }}
                    className={`w-full px-3.5 py-2.5 text-left transition flex items-center justify-between gap-2 border-t border-slate-100 ${
                      activeEmailThreadId === t.id
                        ? 'bg-[#f0f2f5]'
                        : 'bg-white hover:bg-[#f5f6f6]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-semibold text-slate-900 truncate block">{t.subject}</span>
                      <span className="text-[11px] text-slate-500 truncate block">
                        {t.messages[t.messages.length - 1]?.bodyText || 'Support email thread'}
                      </span>
                    </div>
                    <span className="text-[10px] font-medium capitalize px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                      {t.status}
                    </span>
                  </button>
                ))}
              </div>

              {/* Outgoing Sent Friend Requests Awaiting Acceptance */}
              {outgoingRequests.length > 0 && (
                <div className="px-3.5 py-2.5 bg-slate-50/70 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600 truncate">
                    <strong className="font-semibold">{outgoingRequests.length}</strong> sent request{outgoingRequests.length > 1 ? 's' : ''} awaiting acceptance
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRequestsModal(true)}
                    className="text-[11px] font-semibold text-[#00a884] hover:underline shrink-0"
                  >
                    Status
                  </button>
                </div>
              )}

              {friends.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-xs font-semibold text-slate-700">No direct chats yet</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed max-w-[230px] mx-auto">
                    Find someone by name or email and send a friend request. Chat unlocks once they accept.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      onClick={() => { setShowAddUserModal(true); setSearchResults([]); setSearchQuery(''); }}
                      className="px-3 py-1.5 bg-[#00a884] hover:bg-[#008f72] text-white font-semibold rounded-full text-xs transition inline-flex items-center gap-1.5"
                    >
                      <UserPlus size={13} />
                      <span>Find Person</span>
                    </button>
                    <button
                      onClick={copyInviteLink}
                      className="px-3 py-1.5 bg-[#f0f2f5] hover:bg-slate-200 text-slate-700 font-semibold rounded-full text-xs transition inline-flex items-center gap-1.5"
                    >
                      <Copy size={12} />
                      <span>{copiedLink ? 'Copied!' : 'Invite'}</span>
                    </button>
                  </div>
                </div>
              ) : filteredFriends.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-8">No chats matching "{chatFilter}"</p>
              ) : (
                filteredFriends.map(f => {
                  const active = activeChat === f.id;
                  return (
                    <button
                      key={f.id}
                      onClick={() => {
                        setActiveChat(f.id);
                        setActiveFriend(f);
                        setMobileView('chat');
                        updateChatParams({ user: f.id });
                      }}
                      className={`w-full px-3.5 py-3 flex items-center gap-3 transition text-left ${
                        active
                          ? 'bg-[#f0f2f5]'
                          : 'bg-white hover:bg-[#f5f6f6]'
                      }`}
                    >
                      {/* Avatar */}
                      <div className="relative shrink-0">
                        <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-sm border border-emerald-200">
                          {f.name.charAt(0).toUpperCase()}
                        </div>
                        {f.unreadCount && f.unreadCount > 0 ? (
                          <span className="absolute -top-1 -right-1 w-5 h-5 bg-brand text-white text-[10px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-white">
                            {f.unreadCount}
                          </span>
                        ) : null}
                      </div>

                      {/* Content */}
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between items-center">
                          <h4 className="font-bold text-xs text-gray-900 truncate flex items-center gap-1.5">
                            <span className="truncate">{f.name}</span>
                          </h4>
                          {f.lastMessageTime && (
                            <span className="text-[10px] text-gray-400 font-medium shrink-0 ml-1">
                              {formatMessageTime(f.lastMessageTime)}
                            </span>
                          )}
                        </div>

                        {/* Relationship Tag */}
                        <div className="flex items-center gap-1.5 mt-0.5 mb-1">
                          {f.relationship === 'sponsor' ? (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                              Your Sponsor
                            </span>
                          ) : f.relationship === 'referral' ? (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Your Referral
                            </span>
                          ) : (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                              Connected Contact
                            </span>
                          )}
                        </div>

                        {/* Message Preview */}
                        <p className={`text-[11px] truncate leading-tight ${
                          f.unreadCount && f.unreadCount > 0 ? 'font-bold text-gray-900' : 'text-gray-500'
                        }`}>
                          {f.lastMessage ? (
                            <span>{f.lastMessageIsMe ? 'You: ' : ''}{f.lastMessage}</span>
                          ) : (
                            <span className="italic text-gray-400">Start conversation...</span>
                          )}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ── TAB 2: PEOPLE YOU KNOW (NETWORK DISCOVERY) ────────────────────── */}
        {sidebarTab === 'network' && (
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
            
            {/* Banner explaining network chat */}
            <div className="p-3.5 bg-gradient-to-br from-indigo-50 to-blue-50/60 border border-indigo-100 rounded-2xl">
              <div className="flex items-start gap-2.5">
                <Users size={16} className="text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-xs text-indigo-950">Your Direct Investment Network</h4>
                  <p className="text-[11px] text-indigo-800/80 mt-0.5 leading-relaxed">
                    Message the person who invited you or investors you introduced. Chat 1-on-1 about yields and strategies!
                  </p>
                </div>
              </div>
            </div>

            {networkLoading ? (
              <div className="py-12 flex flex-col items-center justify-center text-gray-400 space-y-2">
                <RefreshCw size={20} className="animate-spin text-brand" />
                <span className="text-xs font-medium">Loading your network...</span>
              </div>
            ) : (
              <>
            {/* 1. Upline / Sponsor Section */}
            <div className="space-y-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 px-1">
                Your Sponsor / Inviter
              </span>

              {uplineContact ? (
                <div className="p-3 bg-white border border-purple-100 rounded-2xl shadow-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 font-bold flex items-center justify-center text-sm shrink-0 border border-purple-200">
                      {uplineContact.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h5 className="font-bold text-xs text-gray-900 truncate">{uplineContact.name}</h5>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-purple-100 text-purple-800 shrink-0">
                          Sponsor
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-400 truncate mt-0.5">{uplineContact.email}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleConnectAndChat(uplineContact)}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition shrink-0 shadow-xs flex items-center gap-1"
                  >
                    <MessageSquare size={12} />
                    <span>Chat</span>
                  </button>
                </div>
              ) : (
                <div className="p-3 bg-white border border-gray-100 rounded-2xl text-center py-4 text-xs text-gray-400">
                  You joined directly without an inviter code.
                </div>
              )}
            </div>

            {/* 2. Downlines / Referrals Section */}
            <div className="space-y-2">
              <div className="flex justify-between items-center px-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                  People You Introduced ({downlineContacts.length})
                </span>
              </div>

              {downlineContacts.length === 0 ? (
                <div className="p-4 bg-white border border-gray-100 rounded-2xl text-center space-y-2">
                  <Users size={20} className="text-gray-300 mx-auto" />
                  <p className="text-xs text-gray-500 font-medium">No referrals yet</p>
                  <p className="text-[11px] text-gray-400 leading-relaxed">
                    When people sign up with your link, they'll show up here automatically so you can chat with them.
                  </p>
                  <button
                    onClick={copyInviteLink}
                    className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition inline-flex items-center gap-1 mt-1"
                  >
                    <Copy size={12} />
                    <span>Copy Your Invite Link</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {downlineContacts.map(contact => (
                    <div key={contact.id} className="p-3 bg-white border border-gray-100 rounded-2xl shadow-xs flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 font-bold flex items-center justify-center text-sm shrink-0 border border-emerald-200">
                          {contact.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h5 className="font-bold text-xs text-gray-900 truncate">{contact.name}</h5>
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-emerald-50 text-emerald-700 shrink-0">
                              Referral
                            </span>
                          </div>
                          <p className="text-[10px] text-gray-400 truncate mt-0.5">{contact.email}</p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleConnectAndChat(contact)}
                        className="px-3 py-1.5 bg-brand hover:bg-brand-dark text-white rounded-xl text-xs font-bold transition shrink-0 shadow-xs flex items-center gap-1"
                      >
                        <MessageSquare size={12} />
                        <span>Chat</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Invite Link Sharing Strip */}
            <div className="p-4 bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 text-white rounded-2xl shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Share2 size={13} className="text-emerald-200" />
                  <span>Invite Friends to Chat</span>
                </span>
                <span className="text-[10px] text-emerald-200 font-bold">1-Click Share</span>
              </div>
              <p className="text-[11px] text-emerald-100/90 leading-relaxed">
                Send your invite link to colleagues or family so they connect with you instantly on RPM.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={copyInviteLink}
                  className="flex-1 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border border-white/20"
                >
                  <Copy size={12} />
                  <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
                </button>
                <button
                  onClick={handleShareInvite}
                  className="px-3 py-1.5 bg-white text-emerald-900 hover:bg-emerald-50 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
                >
                  <Share2 size={12} />
                  <span>Share</span>
                </button>
              </div>
            </div>
            </>
            )}

          </div>
        )}

        {/* ── TAB 3: CLEAN SUPPORT LIST ──────────────────────────────── */}
        {sidebarTab === 'support' && (
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => {
                setActiveEmailThreadId(null);
                setActiveChat('support');
                setMobileView('chat');
                updateChatParams({ tab: 'support' });
              }}
              className={`w-full px-4 py-3.5 flex items-start gap-3 transition text-left ${
                activeChat === 'support' && !activeEmailThreadId
                  ? 'bg-emerald-50/70'
                  : 'hover:bg-slate-50'
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-brand text-white flex items-center justify-center shrink-0 mt-0.5">
                <MessageSquare size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                    RPM Support Desk
                    <CheckCircle2 size={12} className="text-blue-500 shrink-0" />
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-600 shrink-0">Live</span>
                </div>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {supportMessages.length > 0
                    ? supportMessages[supportMessages.length - 1].body
                    : 'Direct chat with compliance & finance support'}
                </p>
              </div>
            </button>

            {emailThreads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveEmailThreadId(t.id);
                  setActiveChat('support');
                  setMobileView('chat');
                }}
                className={`w-full px-4 py-3.5 text-left transition flex items-start justify-between gap-2 ${
                  activeEmailThreadId === t.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{t.subject}</span>
                    <span className="text-[10px] font-medium capitalize px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                      {t.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {t.messages[t.messages.length - 1]?.bodyText || 'Support email thread'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

      </div>

      {/* ── CENTER / RIGHT: CHAT DISPLAY PANE ──────────────────────────────── */}
      <div className={`flex-1 flex flex-col min-w-0 bg-white ${
        mobileView === 'list' ? 'hidden md:flex' : 'flex'
      }`}>
        
        {/* Minimal fallback if no chat is active */}
        {!activeChat ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-50/40 text-center">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mb-2.5">
              <MessageSquare size={18} />
            </div>
            <p className="text-sm font-semibold text-slate-700">Select a conversation</p>
            <p className="text-xs text-slate-400 mt-0.5">Choose Support or a friend from the left.</p>
          </div>
        ) : activeEmailThreadId && emailThreads.find((t) => t.id === activeEmailThreadId) ? (
          <SupportEmailThreadView
            thread={emailThreads.find((t) => t.id === activeEmailThreadId)!}
            userId={profile?.id || ''}
            userEmail={profile?.email || ''}
            userName={profile?.name || 'Investor'}
            onBack={() => setMobileView('list')}
            onThreadUpdated={(updated) => {
              setEmailThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            }}
          />
        ) : (
          <>
            {/* WhatsApp-style Chat Pane Header */}
            <div className="bg-[#f0f2f5] border-b border-slate-200 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 text-slate-900 shrink-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <button
                  onClick={() => setMobileView('list')}
                  className="p-2 -ml-1 hover:bg-slate-200/60 rounded-lg text-slate-600 md:hidden shrink-0"
                  title="Back to conversation list"
                  aria-label="Back to conversation list"
                >
                  <ArrowLeft size={18} />
                </button>

                {activeChat === 'support' ? (
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 bg-brand rounded-xl flex items-center justify-center text-white shrink-0">
                      <MessageSquare size={17} />
                    </div>
                    <div className="min-w-0">
                      <h1 className="font-bold text-sm flex items-center gap-1.5 truncate text-slate-900">
                        <span className="truncate">RPM Support Desk</span>
                        <CheckCircle2 size={14} className="text-blue-500 shrink-0" />
                      </h1>
                      <p className="text-[11px] text-emerald-600 font-medium flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full shrink-0" />
                        Online · 24/7 Support
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 bg-slate-100 text-slate-700 rounded-xl flex items-center justify-center font-bold text-sm shrink-0">
                      {activeFriend?.name.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h1 className="font-bold text-sm truncate text-slate-900">{activeFriend?.name}</h1>
                        {activeFriend?.relationship === 'sponsor' ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 shrink-0">
                            Sponsor
                          </span>
                        ) : activeFriend?.relationship === 'referral' ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 shrink-0">
                            Referral
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            Connection
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {activeFriend?.email || 'Direct message'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Header Actions: Text Size + Push Alerts */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={cycleTextSize}
                  title={`${textSizeLabel} (tap to resize)`}
                  aria-label={`${textSizeLabel} (tap to resize)`}
                  className={`px-2 py-1.5 rounded-xl text-xs font-bold transition border shrink-0 flex items-center gap-1 ${
                    textSize !== 'sm'
                      ? 'bg-[#00a884] text-white border-[#00a884]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>Aa</span>
                  {textSize !== 'sm' && (
                    <span className="text-[10px] uppercase">{textSize}</span>
                  )}
                </button>

                {activeChat === 'support' && (
                  <button
                    onClick={handlePushToggle}
                    title={subscribed ? "Push notifications active" : "Enable push alerts"}
                    className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition border shrink-0 ${
                      subscribed
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {subscribed ? <Bell size={13} className="shrink-0" /> : <BellOff size={13} className="shrink-0" />}
                    <span className="hidden sm:inline whitespace-nowrap">{subscribed ? 'Push Alerts Active' : 'Enable Push Alerts'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* WhatsApp-style Chat Canvas */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-2.5 sm:p-4 md:p-5 space-y-1.5 bg-[#efeae2]">
              
              {/* Direct Chat Privacy & Relationship Card */}
              {activeChat !== 'support' && activeFriend && (
                <div className="max-w-md mx-auto bg-white border border-gray-200/80 rounded-2xl p-3 sm:p-3.5 text-center shadow-xs space-y-1 mb-3 sm:mb-4">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-1">
                    <Lock size={14} />
                  </div>
                  <h4 className="font-bold text-xs text-gray-900">
                    Direct conversation with {activeFriend.name}
                  </h4>
                  <p className="text-[11px] text-gray-500 leading-relaxed">
                    This is a private 1-on-1 channel. Only you and {activeFriend.name} can view these messages.
                  </p>
                </div>
              )}

              {/* Support Welcome banner */}
              {activeChat === 'support' && (
                <div className="max-w-full sm:max-w-[85%] mx-auto bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border border-slate-200/70 shadow-sm text-center mb-3 sm:mb-6">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 bg-brand/10 text-brand rounded-2xl flex items-center justify-center mx-auto mb-2 sm:mb-3 shadow-inner">
                    <HelpCircle size={18} />
                  </div>
                  <h3 className="font-bold text-slate-800 text-xs sm:text-sm">How can we assist your portfolio today?</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 mt-1 sm:mt-1.5 leading-relaxed">
                    Our executive support team is available 24/7 to assist with deposits, staking yields, property conveyance, or P2P escrow settlements.
                  </p>
                  <div className="mt-3 sm:mt-4 flex flex-wrap justify-center gap-1.5 sm:gap-2">
                    {SMART_SUGGESTIONS.map(s => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setText(s)}
                        className="px-2.5 sm:px-3 py-1.5 bg-slate-100 hover:bg-brand hover:text-white rounded-xl text-[11px] sm:text-xs font-semibold text-gray-700 transition text-left"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Render Active Messages (Support or Direct) */}
              {(activeChat === 'support' ? supportMessages : directMessages).map((msg, index) => {
                const isSupportMode = activeChat === 'support';
                // In Support Chat: user_id is the customer. Any message where sender_id !== user_id is from Support.
                const isFromSupport = isSupportMode ? (msg.sender_id !== (msg as any).user_id) : false;
                const isMe = msg.sender_id === profile?.id;
                const messagesArray = activeChat === 'support' ? supportMessages : directMessages;
                const prevMsg = index > 0 ? messagesArray[index - 1] : null;
                const showDateDivider = !prevMsg || isDifferentDay(prevMsg.created_at, msg.created_at);

                return (
                  <div key={msg.id || index} className="space-y-1.5">
                    {showDateDivider && (
                      <div className="flex items-center justify-center my-2 select-none">
                        <span className="bg-slate-200/80 text-slate-600 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full shadow-xs border border-slate-300/60">
                          {formatChatDateSeparator(msg.created_at)}
                        </span>
                      </div>
                    )}
                    <div className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[78%] sm:max-w-[68%] min-w-[60px] rounded-lg px-2.5 py-1.5 shadow-xs ${textSizeClass} break-words whitespace-pre-wrap ${
                        isMe
                          ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-none'
                          : 'bg-white text-slate-900 rounded-tl-none'
                      }`}>
                        {isSupportMode && isFromSupport && (
                          <div className="flex items-center gap-1 mb-0.5">
                            <span className="text-[10.5px] font-bold text-[#00a884]">RPM Support</span>
                            <CheckCircle2 size={10} className="text-[#00a884]" />
                          </div>
                        )}
                        {isSupportMode && !isFromSupport && !isMe && (
                          <div className="flex items-center gap-1 mb-0.5">
                            <span className="text-[10.5px] font-bold text-slate-600">Customer</span>
                          </div>
                        )}
                        <IncomingTranslation
                          hasAccess={hasTranslationAccess}
                          messageText={msg.body}
                          messageId={msg.id}
                          isMe={isMe}
                          currentUserId={profile?.id}
                          className={textSizeClass}
                          lightBubble={true}
                        />

                        <div className="flex items-center justify-end gap-1 mt-0.5">
                          <span className="text-[9.5px] leading-none tabular-nums text-slate-500">
                            {formatMessageTime(msg.created_at)}
                          </span>
                          {isMe && (
                            <span className="shrink-0">
                              {msg.read ? (
                                <CheckCheck size={13} className="text-[#53bdeb]" />
                              ) : (
                                <Check size={13} className="text-slate-400" />
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            <ChatTranslationBar
              hasAccess={hasTranslationAccess}
              currentDraft={text}
              onApplyTranslation={(translated) => setText(translated)}
              onSendDirectly={(translated) => handleSendMessage(translated)}
              partnerLanguageHint={activeFriend?.browser_language}
              currentUserId={profile?.id}
              className="px-3 sm:px-4 pt-2 sm:pt-3 pb-1 bg-white border-t border-slate-100"
            />
            {/* WhatsApp-style Input Bar */}
            <form
              onSubmit={(e) => { e.preventDefault(); }}
              className="px-3 sm:px-4 py-2 sm:py-2.5 bg-[#f0f2f5] border-t border-slate-200 flex gap-2 sm:gap-2.5 items-end shrink-0"
            >
              <textarea
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  // Enter inserts a normal line break and will never trigger a send.
                  if (e.key === 'Enter') {
                    e.stopPropagation();
                  }
                }}
                placeholder={activeChat === 'support' ? "Type a message to Support..." : `Message ${activeFriend?.name || 'contact'}`}
                className="flex-1 bg-white border border-slate-200/80 rounded-xl px-3.5 sm:px-4 py-2 sm:py-2.5 text-base sm:text-sm focus:outline-none focus:ring-1 focus:ring-[#00a884] resize-none max-h-40 overflow-y-auto [field-sizing:content]"
                disabled={sending}
              />
              <button
                type="button"
                onClick={() => handleSendMessage(text)}
                disabled={!text.trim() || sending}
                className="bg-[#00a884] hover:bg-[#008f72] disabled:bg-slate-300 disabled:text-slate-500 text-white rounded-full w-10 h-10 transition shrink-0 flex items-center justify-center"
              >
                {sending ? <RefreshCw size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </form>
          </>
        )}
      </div>

      {/* ── MODAL: FIND & ADD USERS (PEOPLE YOU KNOW) ─────────────────────── */}
      {showAddUserModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus size={18} className="text-brand" />
                <h3 className="font-bold text-gray-900 text-base">Connect with People You Know</h3>
              </div>
              <button onClick={() => setShowAddUserModal(false)} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                <X size={16} />
              </button>
            </div>

            {/* Quick Network Suggestions Strip */}
            {totalNetworkCount > 0 && (
              <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-2xl space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-900">
                  Quick Connect from Your Network
                </span>
                <div className="space-y-1.5">
                  {uplineContact && (
                    <div className="p-2 bg-white rounded-xl flex items-center justify-between gap-2 border border-indigo-100/60 shadow-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 font-bold flex items-center justify-center text-xs shrink-0">
                          {uplineContact.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">{uplineContact.name} (Sponsor)</p>
                          <p className="text-[10px] text-gray-400 truncate">{uplineContact.email}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => { setShowAddUserModal(false); handleConnectAndChat(uplineContact); }}
                        className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[11px] font-bold"
                      >
                        Chat
                      </button>
                    </div>
                  )}

                  {downlineContacts.slice(0, 2).map(contact => (
                    <div key={contact.id} className="p-2 bg-white rounded-xl flex items-center justify-between gap-2 border border-indigo-100/60 shadow-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center text-xs shrink-0">
                          {contact.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">{contact.name} (Referral)</p>
                          <p className="text-[10px] text-gray-400 truncate">{contact.email}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => { setShowAddUserModal(false); handleConnectAndChat(contact); }}
                        className="px-2.5 py-1 bg-brand hover:bg-brand-dark text-white rounded-lg text-[11px] font-bold"
                      >
                        Chat
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Anti-Spam Guidelines */}
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start gap-2.5 shadow-xs">
              <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong className="font-bold text-amber-950 block">COMMUNITY GUIDELINES:</strong>
                Please only connect with colleagues, acquaintances, or partners you know. Unsolicited messaging or harassment results in immediate account suspension.
              </div>
            </div>

            {/* Search Input */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-3 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSearchUsers()}
                  placeholder="Search by @username, name, or email..."
                  className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-xl text-base sm:text-xs font-medium focus:ring-2 focus:ring-brand outline-none"
                />
              </div>
              <button
                onClick={handleSearchUsers}
                disabled={searching || !searchQuery.trim()}
                className="px-4 py-2.5 bg-brand hover:bg-brand-dark text-white rounded-xl font-bold text-xs transition disabled:opacity-60 shrink-0"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>

            {/* Results */}
            <div className="max-h-56 overflow-y-auto divide-y divide-gray-50 space-y-1">
              {searchResults.length === 0 && searchQuery && !searching && (
                <div className="text-center py-6 space-y-2">
                  <p className="text-xs text-gray-400">No registered members found with that query.</p>
                  <p className="text-[11px] text-gray-500">Not registered yet? Share your invite link so they can join and chat with you.</p>
                  <button
                    onClick={copyInviteLink}
                    className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition"
                  >
                    Copy Chat Invite Link
                  </button>
                </div>
              )}
              {searchResults.map(u => (
                <div key={u.id} className="py-2.5 flex justify-between items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <h5 className="font-bold text-xs text-gray-900 truncate">
                      {u.name}
                      {u.username && (
                        <span className="ml-1.5 text-[11px] font-semibold text-[#00a884]">@{u.username}</span>
                      )}
                    </h5>
                    <p className="text-[10px] text-gray-400 truncate">{u.email}</p>
                  </div>
                  <button
                    onClick={() => handleSendFriendRequest(u)}
                    className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition flex items-center gap-1 shrink-0"
                  >
                    <UserPlus size={12} /> Send Request
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: FRIEND REQUESTS & CONFIRMATIONS ────────────────────────── */}
      {showRequestsModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4"
          onKeyDown={(e) => { if (e.key === 'Escape') setShowRequestsModal(false); }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowRequestsModal(false); }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="font-bold text-gray-900 text-base">Friend Requests &amp; Confirmations</h3>
              <button onClick={() => setShowRequestsModal(false)} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Incoming Requests ({incomingRequests.length})
              </h4>
              {incomingRequests.length === 0 ? (
                <p className="text-xs text-gray-400 py-2">No incoming friend requests.</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {incomingRequests.map(req => (
                    <div key={req.id} className="py-2.5 flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <h5 className="font-bold text-xs text-gray-900 truncate">{req.sender_profile?.name || 'Investor Member'}</h5>
                        <p className="text-[10px] text-gray-400 truncate">{req.sender_profile?.email}</p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => handleRespondRequest(req.id, 'accepted', req.sender_id)}
                          className="px-3 py-1.5 bg-[#00a884] hover:bg-[#008f72] text-white rounded-xl text-xs font-semibold transition flex items-center gap-1"
                        >
                          <UserCheck size={12} /> Accept
                        </button>
                        <button
                          onClick={() => handleRespondRequest(req.id, 'declined', req.sender_id)}
                          className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold transition flex items-center gap-1"
                        >
                          <UserX size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-gray-100 pt-3">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Sent Requests — Awaiting Confirmation ({outgoingRequests.length})
              </h4>
              {outgoingRequests.length === 0 ? (
                <p className="text-xs text-gray-400 py-2">No outgoing requests pending.</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {outgoingRequests.map(req => (
                    <div key={req.id} className="py-2.5 flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <h5 className="font-bold text-xs text-gray-900 truncate">{req.receiver_profile?.name || 'Investor Member'}</h5>
                        <p className="text-[10px] text-gray-400 truncate">{req.receiver_profile?.email}</p>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                        Pending
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
    </div>
  );
}
