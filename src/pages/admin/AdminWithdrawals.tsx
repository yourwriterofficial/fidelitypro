import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuthStore } from '../../store/authStore';
import { toast } from 'sonner';
import { CheckCircle, XCircle } from 'lucide-react';
import { notifyUser } from '../../lib/notify';
import AdminPageHeader from '../../components/admin/AdminPageHeader';

interface Withdrawal {
  id: string;
  user_id: string;
  amount: number;
  address: string;
  status: string;
  created_at: string;
  profiles?: { name: string; email: string };
}

export default function AdminWithdrawals() {
  const { user } = useAuthStore();
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const fetchWithdrawals = async () => {
    setLoading(true);
    let query = supabase
      .from('withdrawals')
      .select('*, profiles(name, email)')
      .order('created_at', { ascending: false });
    if (filter !== 'all') {
      query = query.eq('status', filter);
    }
    const { data, error } = await query;
    if (error) {
      console.error(error);
      toast.error('Failed to load withdrawals');
    } else {
      setWithdrawals(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchWithdrawals();
  }, [filter]);


  const logAdminAction = async (action: string, details: string, targetId: string) => {
    if (!user) return;
    await supabase.from('admin_actions').insert({
      admin_id: user.id,
      action: action,
      target_table: 'withdrawals',
      target_id: targetId,
      details: { details },
    });
  };

  const [processingId, setProcessingId] = useState<string | null>(null);

  const updateWithdrawalStatus = async (withdrawalId: string, newStatus: string) => {
    if (processingId) return;
    setProcessingId(withdrawalId);
    try {
      // Concurrency check: only update if status is 'pending'
      const { data, error } = await supabase
        .from('withdrawals')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', withdrawalId)
        .eq('status', 'pending')
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        toast.error('This withdrawal request has already been processed.');
        fetchWithdrawals();
        return;
      }

      const withdrawal = withdrawals.find(w => w.id === withdrawalId);

      if (newStatus === 'approved' && withdrawal) {
        await supabase.rpc('deduct_wallet_balance', {
          user_id: withdrawal.user_id,
          amount: withdrawal.amount,
        });
        await supabase.from('transactions').insert({
          user_id: withdrawal.user_id,
          type: 'withdrawal',
          amount: -withdrawal.amount,
          description: 'Withdrawal approved',
          status: 'completed',
        });
        // Dispatch in-app and web push alert to user
        await notifyUser({
          userId: withdrawal.user_id,
          title: 'Withdrawal Approved & Sent',
          message: `Your withdrawal of $${withdrawal.amount.toLocaleString()} has been approved and dispatched to ${withdrawal.address}.`,
          type: 'success',
          link: '/app/wallet',
        });
      } else if (newStatus === 'rejected' && withdrawal) {
        // Dispatch in-app and web push alert to user
        await notifyUser({
          userId: withdrawal.user_id,
          title: 'Withdrawal Rejected',
          message: `Your withdrawal request for $${withdrawal.amount.toLocaleString()} has been rejected. Please contact compliance for details.`,
          type: 'alert',
          link: '/app/wallet',
        });
      }

      await logAdminAction(
        `withdrawal_${newStatus}`,
        `Withdrawal ${newStatus} for ${withdrawal?.profiles?.name || withdrawal?.user_id} of $${withdrawal?.amount}`,
        withdrawalId
      );

      toast.success(`Withdrawal ${newStatus}`);
      fetchWithdrawals();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setProcessingId(null);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
  };

  if (loading) return (
    <div className="space-y-4">
      <div className="h-28 rounded-3xl bg-emerald-900/10 animate-pulse" />
      <div className="h-64 rounded-2xl bg-gray-100 animate-pulse" />
    </div>
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Treasury & Payouts"
        title="Withdrawals"
        subtitle="Review, approve, or reject member withdrawal requests."
        actions={
          <div className="flex gap-1.5 flex-wrap bg-white/10 p-1 rounded-xl backdrop-blur-sm">
            {['all', 'pending', 'approved', 'rejected'].map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition capitalize ${filter === s ? 'bg-white text-emerald-900 shadow-sm' : 'text-emerald-100 hover:bg-white/10'}`}
              >
                {s}
              </button>
            ))}
          </div>
        }
      />

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50/80 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
              <tr>
                <th className="text-left p-4 font-semibold">Name</th>
                <th className="text-left p-4 font-semibold">Email</th>
                <th className="text-left p-4 font-semibold">Amount</th>
                <th className="text-left p-4 font-semibold">Address</th>
                <th className="text-left p-4 font-semibold">Status</th>
                <th className="text-left p-4 font-semibold">Date</th>
                <th className="text-right p-4 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {withdrawals.map((w) => (
                <tr key={w.id} className="hover:bg-emerald-50/30 transition">
                  <td className="p-4 font-semibold text-gray-900">{w.profiles?.name || 'N/A'}</td>
                  <td className="p-4 text-gray-500">{w.profiles?.email || 'N/A'}</td>
                  <td className="p-4 font-bold text-gray-900 tabular-nums">{formatCurrency(w.amount)}</td>
                  <td className="p-4 max-w-xs truncate font-mono text-xs text-gray-600">{w.address}</td>
                  <td className="p-4">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      w.status === 'approved' ? 'bg-emerald-50 text-emerald-700' :
                      w.status === 'pending' ? 'bg-amber-50 text-amber-700' :
                      w.status === 'rejected' ? 'bg-red-50 text-red-700' :
                      'bg-blue-50 text-blue-700'
                    }`}>
                      {w.status}
                    </span>
                  </td>
                  <td className="p-4 text-gray-500">{new Date(w.created_at).toLocaleDateString()}</td>
                  <td className="p-4 text-right space-x-2">
                    {w.status === 'pending' && (
                      <>
                        <button
                          onClick={() => updateWithdrawalStatus(w.id, 'approved')}
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition disabled:opacity-40"
                          disabled={processingId === w.id}
                          title="Approve"
                        >
                          <CheckCircle size={18} />
                        </button>
                        <button
                          onClick={() => updateWithdrawalStatus(w.id, 'rejected')}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition disabled:opacity-40"
                          disabled={processingId === w.id}
                          title="Reject"
                        >
                          <XCircle size={18} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {withdrawals.length === 0 && <p className="p-8 text-gray-500 text-center">No withdrawals found.</p>}
      </div>
    </div>
  );
}