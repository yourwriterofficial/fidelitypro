import { useEffect, useState, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useAuthStore } from '../store/authStore';
import { Bell, Check, CheckCheck, X } from 'lucide-react';
import { toast } from 'sonner';

interface Notification {
  id: string; title: string; message: string;
  type: 'info' | 'warning' | 'success' | 'alert';
  read: boolean; link?: string; created_at: string;
}

interface NotificationBellProps {
  viewAllPath?: string;
}

const TYPE_STYLES: Record<string, { dot: string; bg: string }> = {
  success: { dot: 'bg-emerald-500', bg: 'bg-emerald-50/70' },
  warning: { dot: 'bg-amber-500',   bg: 'bg-amber-50/70'   },
  alert:   { dot: 'bg-red-500',     bg: 'bg-red-50/70'     },
  info:    { dot: 'bg-blue-500',    bg: 'bg-blue-50/70'    },
};

const formatTime = (date: string) => {
  const now = Date.now();
  const diff = Math.max(0, now - new Date(date).getTime());
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
};

const emitNotificationsUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('rpm_notifications_updated'));
  }
};

export default function NotificationBell({ viewAllPath = '/app/notifications' }: NotificationBellProps) {
  const { user } = useAuthStore();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const intervalRef = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [listRes, countRes] = await Promise.all([
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('notifications')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('read', false),
      ]);
      if (listRes.error) {
        console.error('[NotificationBell] fetch list failed:', listRes.error);
        return;
      }
      setNotifications(listRes.data || []);
      if (!countRes.error && countRes.count !== null) {
        setUnreadCount(countRes.count);
      } else {
        setUnreadCount((listRes.data || []).filter((n) => !n.read).length);
      }
    } catch (e) {
      console.error('[NotificationBell] fetch error:', e);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    fetchNotifications();
    intervalRef.current = window.setInterval(fetchNotifications, 15000);

    const onUpdated = () => { void fetchNotifications(); };
    window.addEventListener('rpm_notifications_updated', onUpdated);

    const channel = supabase
      .channel(`notif_bell_${user.id}_${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => { void fetchNotifications(); }
      )
      .subscribe();

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      window.removeEventListener('rpm_notifications_updated', onUpdated);
      supabase.removeChannel(channel);
    };
  }, [user?.id, fetchNotifications]);

  // Calculate dropdown position so it never goes off-screen
  const calcPos = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    const dropW = isMobile ? Math.min(340, window.innerWidth - 24) : 320;
    const gap = 8;
    const top = Math.min(rect.bottom + gap, window.innerHeight - 120);
    const left = Math.max(12, Math.min(rect.right - dropW, window.innerWidth - dropW - 12));
    setDropdownPos({ top, left });
  }, []);

  const handleToggle = () => {
    if (!open) {
      calcPos();
      void fetchNotifications();
    }
    setOpen(prev => !prev);
  };

  // Close on outside click or Escape, recalculate on resize
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current && !buttonRef.current.contains(e.target as Node)
      ) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onResize = () => calcPos();
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open, calcPos]);

  const markAsRead = async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (target?.read) return;
    const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
    if (error) {
      toast.error('Failed to mark as read');
    } else {
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
      emitNotificationsUpdated();
    }
  };

  const markAllAsRead = async () => {
    if (!user?.id || unreadCount === 0) return;
    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', user.id)
      .eq('read', false);
    if (error) {
      toast.error('Failed to mark all as read');
    } else {
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      setUnreadCount(0);
      emitNotificationsUpdated();
      toast.success('All notifications marked as read');
    }
  };

  return (
    <div className="relative">
      {/* Bell button */}
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        aria-label="Notifications"
        aria-expanded={open}
        className={`relative p-2 rounded-xl transition-colors ${open ? 'bg-emerald-50 text-emerald-700' : 'hover:bg-gray-100 text-gray-500 hover:text-gray-800'}`}
      >
        <Bell size={19} className={unreadCount > 0 ? 'text-emerald-700' : 'text-gray-500 hover:text-gray-800'} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[17px] h-[17px] flex items-center justify-center px-1 shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown — fixed so it's never clipped by sidebar or off-screen */}
      {open && (
        <div
          ref={dropdownRef}
          style={{
            position: 'fixed',
            top: dropdownPos.top,
            left: dropdownPos.left,
            width: typeof window !== 'undefined' && window.innerWidth < 640 ? 'calc(100vw - 24px)' : 320,
            maxWidth: 360,
          }}
          className="bg-white rounded-2xl shadow-2xl border border-gray-200 z-[9999] overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50/80 sticky top-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-gray-900">Notifications</h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 bg-red-50 text-red-600 border border-red-100 rounded-full text-[10px] font-bold">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  title="Mark all as read"
                  className="p-1.5 hover:bg-emerald-50 rounded-lg transition text-gray-400 hover:text-emerald-700"
                >
                  <CheckCheck size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1.5 hover:bg-gray-100 rounded-lg transition text-gray-400 hover:text-gray-700"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* List */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-gray-100">
            {notifications.length === 0 ? (
              <div className="py-10 text-center">
                <Bell size={24} className="text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400">No notifications yet</p>
              </div>
            ) : (
              notifications.map(n => {
                const style = TYPE_STYLES[n.type] || TYPE_STYLES.info;
                return (
                  <div key={n.id} className={`group px-4 py-3 transition-colors ${!n.read ? style.bg : 'hover:bg-gray-50/70'}`}>
                    <div className="flex items-start gap-2.5">
                      <div className={`w-2 h-2 rounded-full ${style.dot} mt-1.5 shrink-0`} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold leading-snug ${!n.read ? 'text-gray-900' : 'text-gray-700'}`}>{n.title}</p>
                        <p className="text-xs text-gray-600 mt-0.5 leading-relaxed break-words">{n.message}</p>
                        <div className="flex items-center gap-2.5 mt-1.5">
                          <span className="text-[10px] text-gray-400 font-medium">{formatTime(n.created_at)}</span>
                          {n.link && (
                            <Link
                              to={n.link}
                              onClick={() => {
                                if (!n.read) void markAsRead(n.id);
                                setOpen(false);
                              }}
                              className="text-[11px] text-emerald-700 hover:underline font-semibold"
                            >
                              View →
                            </Link>
                          )}
                        </div>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void markAsRead(n.id)}
                          title="Mark as read"
                          className="p-1.5 hover:bg-white rounded-lg transition text-gray-400 hover:text-emerald-600 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Check size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-gray-100 bg-gray-50/70 flex flex-col gap-1.5 text-center">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-xs text-emerald-700 hover:underline font-semibold"
              >
                Mark all as read
              </button>
            )}
            <Link
              to={viewAllPath}
              onClick={() => setOpen(false)}
              className="text-[10px] text-gray-500 hover:text-emerald-700 font-bold uppercase tracking-wider block"
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
