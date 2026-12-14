import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { CheckCircle, XCircle } from 'lucide-react';
import { notifyUser } from '../../lib/notify';
import AdminPageHeader from '../../components/admin/AdminPageHeader';

interface Order {
  id: string;
  user_id: string;
  product_name: string;
  amount: number;
  status: string;
  created_at: string;
  profiles?: { name: string; email: string };
}

export default function AdminOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetchOrders();
  }, [filter]);

  const fetchOrders = async () => {
    setLoading(true);
    let query = supabase
      .from('orders')
      .select('*, profiles(name, email)')
      .order('created_at', { ascending: false });
    if (filter !== 'all') {
      query = query.eq('status', filter);
    }
    const { data, error } = await query;
    if (error) {
      console.error(error);
      toast.error('Failed to load orders');
    } else {
      setOrders(data || []);
    }
    setLoading(false);
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    try {
      const { error } = await supabase
        .from('orders')
        .update({ status: newStatus })
        .eq('id', orderId);
      if (error) throw error;
      // Record transaction and notify user if activating
      if (newStatus === 'active') {
        const order = orders.find(o => o.id === orderId);
        if (order) {
          await supabase.from('transactions').insert({
            user_id: order.user_id,
            type: 'investment',
            amount: order.amount,
            description: `Investment in ${order.product_name} activated`,
            status: 'completed',
          });
          // Dispatch in-app and web push notification to user
          await notifyUser({
            userId: order.user_id,
            title: 'Investment Plan Activated',
            message: `Your investment of $${order.amount.toLocaleString()} in ${order.product_name} has been activated and is now active!`,
            type: 'success',
            link: '/app/my-portfolio',
          });
        }
      } else if (newStatus === 'cancelled') {
        const order = orders.find(o => o.id === orderId);
        if (order) {
          // Dispatch in-app and web push notification to user
          await notifyUser({
            userId: order.user_id,
            title: 'Investment Order Cancelled',
            message: `Your pending investment order of $${order.amount.toLocaleString()} in ${order.product_name} was cancelled.`,
            type: 'alert',
            link: '/app/invest',
          });
        }
      }
      toast.success(`Order ${newStatus === 'active' ? 'activated' : newStatus}`);
      fetchOrders();
    } catch (err: any) {
      toast.error(err.message);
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
        eyebrow="Finance & Allocations"
        title="Orders"
        subtitle="Review, activate, or cancel investor product allocations."
        actions={
          <div className="flex gap-1.5 flex-wrap bg-white/10 p-1 rounded-xl backdrop-blur-sm">
            {['all', 'pending', 'active', 'completed', 'cancelled'].map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition capitalize ${
                  filter === s ? 'bg-white text-emerald-900 shadow-sm' : 'text-emerald-100 hover:bg-white/10'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        }
      />

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200/80 overflow-x-auto">
        <table className="w-full text-sm min-w-[720px]">
          <thead className="bg-gray-50/80 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
            <tr>
              <th className="text-left p-4 font-semibold">User</th>
              <th className="text-left p-4 font-semibold">Plan</th>
              <th className="text-left p-4 font-semibold">Amount</th>
              <th className="text-left p-4 font-semibold">Status</th>
              <th className="text-left p-4 font-semibold">Date</th>
              <th className="text-right p-4 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {orders.map((order) => (
              <tr key={order.id} className="hover:bg-emerald-50/30 transition">
                <td className="p-4 font-semibold text-gray-900">{order.profiles?.name || order.user_id}</td>
                <td className="p-4 text-gray-700">{order.product_name}</td>
                <td className="p-4 font-bold text-gray-900 tabular-nums">{formatCurrency(order.amount)}</td>
                <td className="p-4">
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                    order.status === 'active' ? 'bg-emerald-50 text-emerald-700' :
                    order.status === 'pending' ? 'bg-amber-50 text-amber-700' :
                    order.status === 'completed' ? 'bg-blue-50 text-blue-700' :
                    'bg-gray-100 text-gray-700'
                  }`}>
                    {order.status}
                  </span>
                </td>
                <td className="p-4 text-gray-500">{new Date(order.created_at).toLocaleDateString()}</td>
                <td className="p-4 text-right space-x-2">
                  {order.status === 'pending' && (
                    <button
                      onClick={() => updateOrderStatus(order.id, 'active')}
                      className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                      title="Approve"
                    >
                      <CheckCircle size={18} />
                    </button>
                  )}
                  {order.status === 'pending' && (
                    <button
                      onClick={() => updateOrderStatus(order.id, 'cancelled')}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition"
                      title="Cancel"
                    >
                      <XCircle size={18} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {orders.length === 0 && <p className="p-8 text-gray-500 text-center">No orders found.</p>}
      </div>
    </div>
  );
}