import { useState } from 'react';
import { ArrowLeft, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';
import type { EmailThread } from '../../lib/supportInboxService';
import { replyToEmailThreadInApp } from '../../lib/unifiedInboxSync';
import QuotedEmailBody from './QuotedEmailBody';

export default function SupportEmailThreadView({
  thread,
  userId,
  userEmail,
  userName,
  onBack,
  onThreadUpdated,
}: {
  thread: EmailThread;
  userId: string;
  userEmail: string;
  userName: string;
  onBack?: () => void;
  onThreadUpdated: (updated: EmailThread) => void;
}) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = reply.trim();
    if (!body || sending) return;

    setSending(true);
    try {
      const msg = await replyToEmailThreadInApp({
        thread,
        userId,
        userEmail,
        userName,
        body,
      });
      if (!msg) {
        toast.error('Support email threads are not yet enabled on the database.');
        return;
      }
      onThreadUpdated({
        ...thread,
        status: 'open',
        lastMessageAt: msg.createdAt,
        messagesCount: thread.messages.length + 1,
        messages: [...thread.messages, msg],
      });
      setReply('');
      toast.success('Reply sent to Support');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send reply');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden p-1.5 rounded-lg hover:bg-gray-100 text-gray-600"
              aria-label="Back"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="p-2 rounded-xl bg-blue-50 text-blue-600 shrink-0">
            <Mail size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-gray-900 truncate">{thread.subject}</h3>
            <p className="text-xs text-gray-500 truncate">
              Support Ticket · Status: <span className="capitalize font-medium">{thread.status}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50/50">
        {thread.messages.map((m) => {
          const isUser = m.direction === 'inbound';
          return (
            <div key={m.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm border ${
                  isUser
                    ? 'bg-brand text-white border-brand'
                    : 'bg-white text-gray-800 border-gray-200'
                }`}
              >
                <div className={`text-[11px] mb-1 font-medium ${isUser ? 'text-white/80' : 'text-gray-500'}`}>
                  {m.fromName || m.fromAddress} · {new Date(m.createdAt).toLocaleString()}
                </div>
                {m.bodyHtml && !isUser ? (
                  <QuotedEmailBody html={m.bodyHtml} text={m.bodyText} />
                ) : (
                  <p className="whitespace-pre-wrap">{m.bodyText}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={handleSend} className="p-3 border-t border-gray-100 bg-white flex items-center gap-2">
        <input
          type="text"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Reply to this support ticket..."
          className="flex-1 border border-gray-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand/30"
        />
        <button
          type="submit"
          disabled={sending || !reply.trim()}
          className="bg-brand hover:bg-brand-dark text-white px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-1.5 disabled:opacity-60"
        >
          <Send size={15} />
          {sending ? 'Sending...' : 'Send'}
        </button>
      </form>
    </div>
  );
}
