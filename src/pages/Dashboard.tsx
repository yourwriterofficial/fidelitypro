import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { supabase } from '../lib/supabaseClient';
import {
  Wallet, TrendingUp, Bell, PieChart, ArrowRight, ArrowUpRight,
  Layers, Home, ArrowLeftRight, Building, Lock, CheckCircle2, Plus
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useAnnouncements } from '../hooks/useAnnouncements';
import InactivityBanner from '../components/InactivityBanner';

function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse bg-slate-200/80 rounded-xl ${className}`} />;
}

function StatCard({
  icon, label, value, sub, badge, loading, linkTo,
}: {
  icon: React.ReactNode; label: string; value: string; sub?: string;
  badge?: string; loading?: boolean; linkTo?: string;
}) {
  const content = (
    <div className="bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 shadow-xs hover:shadow-sm transition-all p-5 h-full flex flex-col justify-between group">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{label}</span>
          <div className="p-2 rounded-xl bg-slate-50 text-slate-700 border border-slate-100 group-hover:bg-emerald-50 group-hover:text-brand group-hover:border-emerald-100 transition-colors">
            {icon}
          </div>
        </div>
        {loading ? (
          <Skeleton className="h-7 w-28 my-1" />
        ) : (
          <p className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">{value}</p>
        )}
        <div className="flex items-center justify-between mt-2.5 pt-2.5 border-t border-slate-100 text-xs">
          <span className="text-slate-500 truncate">{sub}</span>
          {badge && (
            <span className="font-semibold text-brand bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full text-[11px] shrink-0">
              {badge}
            </span>
          )}
        </div>
      </div>
      {linkTo && (
        <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-600 group-hover:text-brand transition-colors">
          <span>View details</span>
          <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
        </div>
      )}
    </div>
  );

  return linkTo ? <Link to={linkTo} className="block h-full">{content}</Link> : content;
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 text-white border border-slate-800 shadow-xl rounded-xl p-3 text-xs">
      <p className="font-medium text-slate-400 mb-1">{label}</p>
      <p className="text-sm font-bold text-emerald-400 tabular-nums">${Number(payload[0].value).toLocaleString()}</p>
    </div>
  );
}

export default function Dashboard() {
  const { profile, refreshProfile, isImpersonating } = useAuthStore();
  const { data: announcements = [] } = useAnnouncements();
  const [investments, setInvestments] = useState<any[]>([]);
  const [stakingOrders, setStakingOrders] = useState<any[]>([]);
  const [propertyInvestments, setPropertyInvestments] = useState<any[]>([]);
  const [p2pCount, setP2pCount] = useState(0);
  const [totalInvested, setTotalInvested] = useState(0);
  const [stakingTotal, setStakingTotal] = useState(0);
  const [propertyTotal, setPropertyTotal] = useState(0);
  const [totalPortfolio, setTotalPortfolio] = useState(0);
  const [loading, setLoading] = useState(true);
  const [chartData, setChartData] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'all' | 'properties' | 'staking' | 'investments'>('all');

  const fetchData = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const { data: orders } = await supabase
        .from('orders').select('*').eq('user_id', profile.id).eq('status', 'active');
      setInvestments(orders || []);
      const invested = orders?.reduce((sum, inv) => sum + inv.amount, 0) || 0;
      setTotalInvested(invested);

      const { data: staking } = await supabase
        .from('staking_orders').select('*').eq('user_id', profile.id).eq('status', 'active');
      setStakingOrders(staking || []);
      const stakingSum = staking?.reduce((s, o) => s + o.amount, 0) || 0;
      setStakingTotal(stakingSum);

      const { data: props } = await supabase
        .from('property_investments').select('*, property:property_id(*)').eq('user_id', profile.id).eq('status', 'active');
      setPropertyInvestments(props || []);
      const propSum = props?.reduce((s, p) => s + p.amount_paid, 0) || 0;
      setPropertyTotal(propSum);

      try {
        const { count } = await supabase
          .from('p2p_orders').select('*', { count: 'exact', head: true })
          .eq('user_id', profile.id);
        setP2pCount(count || 0);
      } catch {
        setP2pCount(0);
      }

      const wallet = profile.wallet_balance || 0;
      setTotalPortfolio(wallet + invested + stakingSum + propSum);

      const { data: transactions } = await supabase
        .from('transactions').select('amount, created_at')
        .eq('user_id', profile.id).order('created_at', { ascending: true }).limit(30);

      if (transactions && transactions.length > 0) {
        const dayMap: { [key: string]: number } = {};
        const now = new Date();
        for (let i = 6; i >= 0; i--) {
          const d = new Date(now);
          d.setDate(d.getDate() - i);
          dayMap[d.toLocaleDateString('en-US', { weekday: 'short' })] = 0;
        }
        transactions.forEach(t => {
          const date = new Date(t.created_at).toLocaleDateString('en-US', { weekday: 'short' });
          if (dayMap[date] !== undefined) dayMap[date] += t.amount;
        });
        const chartArray = Object.keys(dayMap).map(day => ({ day, value: 0 }));
        let cum = 0;
        chartArray.forEach((item, i) => { cum += dayMap[item.day] || 0; chartArray[i].value = cum; });
        setChartData(chartArray);
      } else {
        setChartData([
          { day: 'Mon', value: 0 }, { day: 'Tue', value: 200 }, { day: 'Wed', value: 450 },
          { day: 'Thu', value: 600 }, { day: 'Fri', value: 820 }, { day: 'Sat', value: 1050 }, { day: 'Sun', value: 1250 },
        ]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshProfile();
    fetchData();
  }, [profile?.id]);

  const fmt = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
  const activePositionsCount = propertyInvestments.length + stakingOrders.length + investments.length;

  if (!profile) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <InactivityBanner />

      {isImpersonating && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between text-xs text-amber-900 font-medium">
          <span>Viewing as <strong>{profile.email}</strong></span>
          <button onClick={() => useAuthStore.getState().clearImpersonation()} className="underline font-bold">Stop</button>
        </div>
      )}

      {announcements.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-2">
          <h2 className="text-xs font-bold text-slate-700 flex items-center gap-1.5 uppercase tracking-wider">
            <Bell size={14} className="text-amber-500" /> Platform Notices
          </h2>
          <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
            {announcements.map((a) => (
              <div key={a.id} className={`p-3 rounded-xl text-xs ${a.is_pinned ? 'bg-amber-50/70 border border-amber-200/70' : 'bg-slate-50 border border-slate-100'}`}>
                <p className="font-bold text-slate-900">{a.title}</p>
                <p className="text-slate-600 mt-0.5 leading-relaxed">{a.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Executive Portfolio Hero */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 text-white p-4 sm:p-6 shadow-md border border-emerald-600/30">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6">
          <div className="space-y-2 sm:space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100 font-medium">
              <span>Welcome back, {profile.name?.split(' ')[0] || 'Investor'}</span>
              {profile.username && (
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-[11px]">
                  @{profile.username}
                </span>
              )}
              <span className="text-emerald-200/60">·</span>
              <span className="text-emerald-50">{activePositionsCount} active position{activePositionsCount === 1 ? '' : 's'}</span>
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wider text-emerald-100/80 font-semibold">
                Total Portfolio Value
              </p>
              {loading ? (
                <div className="h-10 w-44 bg-white/15 rounded-xl animate-pulse mt-1" />
              ) : (
                <div className="flex items-baseline gap-2.5 mt-0.5 sm:mt-1 flex-wrap">
                  <h1 className="text-2xl sm:text-4xl font-bold tracking-tight tabular-nums text-white">
                    {fmt(totalPortfolio)}
                  </h1>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-full">
                    <Wallet size={12} /> Liquid: {fmt(profile.wallet_balance || 0)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/app/wallet"
              className="inline-flex items-center gap-1.5 bg-white hover:bg-emerald-50 text-[#00674F] font-semibold px-4 py-2.5 rounded-xl text-xs transition shadow-sm"
            >
              <Plus size={14} /> Deposit / Wallet
            </Link>
            <Link
              to="/app/invest"
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 font-semibold px-3.5 py-2.5 rounded-xl text-xs transition"
            >
              <TrendingUp size={14} /> ROI Plans
            </Link>
            <Link
              to="/app/properties"
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 font-semibold px-3.5 py-2.5 rounded-xl text-xs transition"
            >
              <Home size={14} /> Properties
            </Link>
            <Link
              to="/app/staking"
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 font-semibold px-3.5 py-2.5 rounded-xl text-xs transition"
            >
              <Layers size={14} /> Staking
            </Link>
            <Link
              to="/app/p2p"
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 font-semibold px-3.5 py-2.5 rounded-xl text-xs transition"
            >
              <ArrowLeftRight size={14} /> P2P
            </Link>
          </div>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={<PieChart size={17} />}
          label="Total Portfolio NAV"
          value={fmt(totalPortfolio)}
          sub="Combined balance"
          badge="Net Total"
          loading={loading}
          linkTo="/app/my-portfolio"
        />
        <StatCard
          icon={<Home size={17} />}
          label="Real Estate"
          value={fmt(propertyTotal)}
          sub={`${propertyInvestments.length} fractional deeds`}
          badge="9–14% Yield"
          loading={loading}
          linkTo="/app/properties"
        />
        <StatCard
          icon={<Layers size={17} />}
          label="Locked Savings"
          value={fmt(stakingTotal)}
          sub={`${stakingOrders.length} active locks`}
          badge="Up to 18% APY"
          loading={loading}
          linkTo="/app/staking"
        />
        <StatCard
          icon={<Wallet size={17} />}
          label="Liquid Wallet"
          value={fmt(profile.wallet_balance || 0)}
          sub={`${p2pCount} P2P orders`}
          badge="Instant"
          loading={loading}
          linkTo="/app/wallet"
        />
      </div>

      {/* Chart + Asset Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-bold text-slate-900 text-base">Portfolio Performance</h2>
              <p className="text-xs text-slate-400 mt-0.5">7-day transaction and asset trend</p>
            </div>
            <span className="text-xs font-semibold bg-emerald-50 text-brand border border-emerald-100 px-3 py-1 rounded-full flex items-center gap-1">
              <ArrowUpRight size={12} /> Live
            </span>
          </div>
          {loading ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="brandGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00674F" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#00674F" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => `$${v}`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Area type="monotone" dataKey="value" stroke="#00674F" strokeWidth={2.5} fill="url(#brandGrad)" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-slate-900 text-base mb-1">Asset Allocation</h2>
            <p className="text-xs text-slate-400 mb-5">Distribution across categories</p>
            <div className="space-y-3.5">
              {[
                { label: 'Real Estate', value: propertyTotal, color: 'bg-amber-500' },
                { label: 'Locked Savings', value: stakingTotal, color: 'bg-indigo-500' },
                { label: 'ROI Plans', value: totalInvested, color: 'bg-brand' },
                { label: 'Liquid Wallet', value: profile.wallet_balance || 0, color: 'bg-teal-500' },
              ].map(({ label, value, color }) => {
                const pct = totalPortfolio > 0 ? ((value / totalPortfolio) * 100).toFixed(1) : '0';
                return (
                  <div key={label}>
                    <div className="flex justify-between items-center mb-1 text-xs">
                      <span className="text-slate-600 flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${color}`} /> {label}
                      </span>
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="font-semibold text-slate-900">{fmt(value)}</span>
                        <span className="text-[10px] text-slate-400 font-medium w-9 text-right">{pct}%</span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${color} rounded-full transition-all duration-700`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="pt-4 mt-4 border-t border-slate-100 flex justify-between items-center">
            <span className="font-semibold text-slate-700 text-sm">Total Assets</span>
            <span className="font-bold text-brand text-base tabular-nums">{fmt(totalPortfolio)}</span>
          </div>
        </div>
      </div>

      {/* Compact Investment Portals */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/app/properties"
          className="bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 p-5 shadow-xs hover:shadow-sm transition flex items-start justify-between gap-4 group"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <Building size={15} /> Real Estate Portfolio
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Fractional deeds from $500 with 9.0% – 14.5% target annual rental yield.
            </p>
          </div>
          <ArrowRight size={15} className="text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
        </Link>

        <Link
          to="/app/staking"
          className="bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 p-5 shadow-xs hover:shadow-sm transition flex items-start justify-between gap-4 group"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
              <Lock size={15} /> Locked Savings &amp; APY
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Fixed 7–365 day locks with daily compound yield and principal return at maturity.
            </p>
          </div>
          <ArrowRight size={15} className="text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
        </Link>

        <Link
          to="/app/p2p"
          className="bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 p-5 shadow-xs hover:shadow-sm transition flex items-start justify-between gap-4 group"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
              <ArrowLeftRight size={15} /> P2P Escrow Desk
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Trade USDT and fiat directly with verified investors at 0% exchange fee.
            </p>
          </div>
          <ArrowRight size={15} className="text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
        </Link>
      </div>

      {/* Active Holdings Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 text-base">Active Positions &amp; Holdings</h2>
            <p className="text-xs text-slate-400">All live holdings across portfolio categories</p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            {(['all', 'properties', 'staking', 'investments'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1.5 rounded-lg transition-all capitalize ${
                  activeTab === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Asset</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Category</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Value</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Yield</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(activeTab === 'all' || activeTab === 'properties') && propertyInvestments.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-slate-900 flex items-center gap-2">
                      <Home size={15} className="text-amber-600 shrink-0" />
                      <span>{p.property?.title || 'Real Estate Fractional Share'}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200/60 px-2.5 py-0.5 rounded-full">
                        Property
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900 tabular-nums">{fmt(p.amount_paid)}</td>
                    <td className="px-5 py-3.5 text-amber-700 font-medium">Rental Dividend</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-brand text-xs font-medium rounded-full">
                        <CheckCircle2 size={11} /> Active
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link to="/app/properties" className="text-xs font-semibold text-brand hover:underline">
                        Details →
                      </Link>
                    </td>
                  </tr>
                ))}

                {(activeTab === 'all' || activeTab === 'staking') && stakingOrders.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-slate-900 flex items-center gap-2">
                      <Layers size={15} className="text-indigo-600 shrink-0" />
                      <span>{s.product_name || `Fixed Lock ${s.lock_days}d`}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200/60 px-2.5 py-0.5 rounded-full">
                        Locked Savings
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900 tabular-nums">{fmt(s.amount)}</td>
                    <td className="px-5 py-3.5 text-indigo-700 font-bold">{s.apy}% APY</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-brand text-xs font-medium rounded-full">
                        <CheckCircle2 size={11} /> Locked
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link to="/app/staking" className="text-xs font-semibold text-brand hover:underline">
                        Details →
                      </Link>
                    </td>
                  </tr>
                ))}

                {(activeTab === 'all' || activeTab === 'investments') && investments.map(inv => (
                  <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-slate-900 flex items-center gap-2">
                      <TrendingUp size={15} className="text-brand shrink-0" />
                      <span>{inv.product_name}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-xs font-semibold text-brand bg-brand/10 border border-brand/20 px-2.5 py-0.5 rounded-full">
                        ROI Plan
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900 tabular-nums">{fmt(inv.amount)}</td>
                    <td className="px-5 py-3.5 text-brand font-bold">{inv.daily_return}% / day</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-brand text-xs font-medium rounded-full">
                        <CheckCircle2 size={11} /> Active
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link to="/app/my-portfolio" className="text-xs font-semibold text-brand hover:underline">
                        Details →
                      </Link>
                    </td>
                  </tr>
                ))}

                {propertyInvestments.length === 0 && stakingOrders.length === 0 && investments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-slate-400 text-sm">
                      <p className="mb-2">No active positions yet.</p>
                      <div className="flex flex-wrap justify-center gap-3 mt-2">
                        <Link to="/app/properties" className="text-xs font-semibold text-amber-700 hover:underline">
                          + Browse Real Estate
                        </Link>
                        <span className="text-slate-300">•</span>
                        <Link to="/app/staking" className="text-xs font-semibold text-indigo-700 hover:underline">
                          + Staking Locks
                        </Link>
                        <span className="text-slate-300">•</span>
                        <Link to="/app/p2p" className="text-xs font-semibold text-teal-700 hover:underline">
                          + P2P Market
                        </Link>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
