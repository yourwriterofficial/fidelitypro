import SiteTranslator from '../components/SiteTranslator';
import { Link } from 'react-router-dom';
import {
  ArrowRight, TrendingUp, Shield, Mail, Phone, MapPin, RefreshCw,
  ArrowUp, ArrowDown, Globe, Award, Clock, Lock, MessageSquare,
  PieChart, Menu, X, ChevronDown, Star, CheckCircle,
  Home, Layers, ArrowLeftRight, Users, BarChart3,
} from 'lucide-react';
import { useState, useEffect, useRef, useCallback } from 'react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface MarketData {
  btc:    { price: number; change: number };
  eth:    { price: number; change: number };
  sp500:  { price: number; change: number };
  dow:    { price: number; change: number };
  nasdaq: { price: number; change: number };
  gold:   { price: number; change: number };
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

function useIntersection(ref: React.RefObject<Element>, rootMargin = '0px') {
  const [isVisible, setIsVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setIsVisible(true); obs.disconnect(); } },
      { rootMargin }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref, rootMargin]);
  return isVisible;
}

function useCountUp(target: number, isVisible: boolean, duration = 1800) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!isVisible) return;
    let start = 0;
    const step = target / (duration / 16);
    const timer = setInterval(() => {
      start += step;
      if (start >= target) { setCount(target); clearInterval(timer); }
      else setCount(Math.floor(start));
    }, 16);
    return () => clearInterval(timer);
  }, [isVisible, target, duration]);
  return count;
}

// ─── Market Ticker ───────────────────────────────────────────────────────────

const initialMarketData: MarketData = {
  btc:    { price: 62500,  change: -2.1  },
  eth:    { price: 1665,   change: -3.8  },
  sp500:  { price: 7365,   change: -1.44 },
  dow:    { price: 51666,  change: -0.09 },
  nasdaq: { price: 25587,  change: -2.21 },
  gold:   { price: 2342,   change:  0.32 },
};

const tickers = [
  { key: 'btc'    as const, label: 'BTC/USD'   },
  { key: 'eth'    as const, label: 'ETH/USD'   },
  { key: 'sp500'  as const, label: 'S&P 500'   },
  { key: 'dow'    as const, label: 'Dow Jones' },
  { key: 'nasdaq' as const, label: 'Nasdaq'    },
  { key: 'gold'   as const, label: 'Gold'      },
];

function MarketTicker() {
  const [data, setData] = useState<MarketData>(initialMarketData);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshData = useCallback(() => {
    setIsRefreshing(true);
    setData(prev => ({
      btc:    { price: prev.btc.price    + (Math.random() - 0.5) * 100, change: prev.btc.change    + (Math.random() - 0.5) * 0.2  },
      eth:    { price: prev.eth.price    + (Math.random() - 0.5) * 5,   change: prev.eth.change    + (Math.random() - 0.5) * 0.2  },
      sp500:  { price: prev.sp500.price  + (Math.random() - 0.5) * 10,  change: prev.sp500.change  + (Math.random() - 0.5) * 0.1  },
      dow:    { price: prev.dow.price    + (Math.random() - 0.5) * 20,  change: prev.dow.change    + (Math.random() - 0.5) * 0.05 },
      nasdaq: { price: prev.nasdaq.price + (Math.random() - 0.5) * 30,  change: prev.nasdaq.change + (Math.random() - 0.5) * 0.1  },
      gold:   { price: prev.gold.price   + (Math.random() - 0.5) * 2,   change: prev.gold.change   + (Math.random() - 0.5) * 0.05 },
    }));
    setTimeout(() => setIsRefreshing(false), 600);
  }, []);

  useEffect(() => {
    const id = setInterval(refreshData, 30000);
    return () => clearInterval(id);
  }, [refreshData]);

  const fmt = (n: number) =>
    n >= 1000
      ? n.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const fmtChg = (c: number) => `${c >= 0 ? '+' : ''}${c.toFixed(2)}%`;

  const items = [...tickers, ...tickers];

  return (
    <div className="bg-[#004d3b] border-b border-emerald-800/70 py-2 overflow-hidden">
      <div className="flex items-center">
        <div className="shrink-0 bg-emerald-500 text-white text-[10px] font-extrabold tracking-wider px-3 py-1 z-10 mr-3 rounded-r-full shadow-xs">
          LIVE
        </div>
        <div className="flex gap-8 animate-marquee whitespace-nowrap">
          {items.map(({ key, label }, i) => {
            const item = data[key];
            const pos  = item.change >= 0;
            return (
              <span key={i} className="inline-flex items-center gap-2">
                <span className="text-emerald-200/80 text-xs font-medium">{label}</span>
                <span className="text-white font-semibold text-sm tabular-nums">{fmt(item.price)}</span>
                <span className={`text-xs font-semibold inline-flex items-center gap-0.5 ${pos ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {pos ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
                  {fmtChg(item.change)}
                </span>
                <span className="text-emerald-700">•</span>
              </span>
            );
          })}
        </div>
        <button
          onClick={refreshData}
          disabled={isRefreshing}
          className="shrink-0 ml-3 mr-2 text-emerald-200 hover:text-white transition disabled:opacity-40"
          title="Refresh market prices"
        >
          <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
        </button>
      </div>
    </div>
  );
}

// ─── Animated Stat ────────────────────────────────────────────────────────────

function AnimatedStat({ value, suffix, label }: { value: number; suffix: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useIntersection(ref as React.RefObject<Element>, '-50px');
  const count   = useCountUp(value, visible);
  return (
    <div ref={ref} className="text-center bg-white rounded-2xl border border-emerald-100 p-4 sm:p-5 shadow-xs">
      <p className="text-2xl sm:text-3xl font-extrabold text-[#00674F] tabular-nums">{count.toLocaleString()}{suffix}</p>
      <p className="text-xs sm:text-sm text-gray-500 font-medium mt-1">{label}</p>
    </div>
  );
}

// ─── Fade-in wrapper ──────────────────────────────────────────────────────────

function FadeIn({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useIntersection(ref as React.RefObject<Element>, '-60px');
  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(24px)',
        transition: `opacity 0.6s ease ${delay}ms, transform 0.6s ease ${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

// ─── FAQ ──────────────────────────────────────────────────────────────────────

const faqs = [
  { q: 'How do I get started?',                  a: 'Create a free account, fund your wallet via bank transfer or USDT, then choose how to deploy your money — invest in plans, lock savings in Staking, browse property listings, or trade on the P2P marketplace. The whole process takes under 10 minutes.' },
  { q: 'How does Property investment work?',     a: 'Browse curated real-estate listings, buy fractional ownership shares, and earn regular rental-income distributions. Properties are independently valued and all title documentation is verified.' },
  { q: 'What is Staking (Locked Savings)?',      a: 'Lock a portion of your funds for a chosen term (7–365 days) and earn a fixed daily APY higher than standard investment plans. Your principal is fully returned at maturity.' },
  { q: 'How does the P2P marketplace work?',     a: 'Post buy or sell offers for USDT at your chosen rate. When matched, funds are held in escrow by RPM until both parties confirm, ensuring a safe, zero-counterparty-risk trade.' },
  { q: 'How are investment returns calculated?', a: "Returns are calculated daily based on your chosen plan's rate and compounded automatically. You can withdraw earnings at any time." },
  { q: 'How long do withdrawals take?',          a: 'Crypto withdrawals process within 24 hours. Bank withdrawals typically clear in 2–3 business days depending on your institution.' },
];

function FAQSection() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="py-16 sm:py-20 bg-white">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-10 sm:mb-12">
          <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
            FAQ
          </span>
          <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">Common questions</h2>
        </div>
        <div className="space-y-3">
          {faqs.map((faq, i) => (
            <FadeIn key={i} delay={i * 50}>
              <div className={`bg-white border rounded-2xl overflow-hidden transition ${open === i ? 'border-emerald-300 shadow-sm' : 'border-gray-200 hover:border-emerald-200'}`}>
                <button
                  onClick={() => setOpen(open === i ? null : i)}
                  className="w-full flex justify-between items-center px-5 sm:px-6 py-4 text-left gap-3"
                >
                  <span className="font-semibold text-gray-900 text-sm sm:text-base">{faq.q}</span>
                  <ChevronDown
                    size={18}
                    className={`text-emerald-600 shrink-0 transition-transform duration-300 ${open === i ? 'rotate-180' : ''}`}
                  />
                </button>
                <div
                  className="overflow-hidden transition-all duration-300"
                  style={{ maxHeight: open === i ? '220px' : '0px' }}
                >
                  <p className="px-5 sm:px-6 pb-4 text-sm text-gray-600 leading-relaxed">{faq.a}</p>
                </div>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const investmentPlans = [
  {
    name: 'Starter',
    rate: '3%',
    period: 'daily',
    min: '$500',
    max: '$4,999',
    duration: '30 days',
    features: ['Daily ROI payouts', 'Basic portfolio dashboard', 'Email support'],
    highlight: false,
  },
  {
    name: 'Growth',
    rate: '5%',
    period: 'daily',
    min: '$5,000',
    max: '$49,999',
    duration: '60 days',
    features: ['Daily ROI payouts', 'Advanced analytics', 'Priority support', 'Referral bonuses'],
    highlight: true,
  },
  {
    name: 'Premium',
    rate: '8%',
    period: 'daily',
    min: '$50,000',
    max: 'Unlimited',
    duration: '90 days',
    features: ['Daily ROI payouts', 'Dedicated account manager', '24/7 phone support', 'Custom strategies', 'Referral bonuses'],
    highlight: false,
  },
];

const testimonials = [
  { name: 'James O.',   location: 'New York, USA',  text: 'Started with a property share and now have a diversified portfolio across staking and investments. RPM makes it genuinely easy to grow wealth across multiple asset classes.',  stars: 5 },
  { name: 'Amara K.',  location: 'London, UK',      text: 'The P2P marketplace is brilliant. I sold USDT at a great rate with zero risk thanks to the escrow system. The staking yields are also consistently impressive.',            stars: 5 },
  { name: 'Carlos M.', location: 'Toronto, Canada', text: "Bought fractional property shares and locked savings in staking. Both are performing well. The dashboard shows everything at a glance — it's incredibly well designed.", stars: 5 },
];

const products = [
  {
    id: 'properties',
    icon: <Home size={26} />,
    label: 'Properties',
    tagline: 'Own a piece of real estate',
    desc: 'Browse curated property listings, invest in fractional shares, and earn regular rental income distributions — all without the hassle of direct ownership.',
    stats: [{ v: '£2.4M+', l: 'Property value' }, { v: '9–14%', l: 'Annual yield' }, { v: '48h', l: 'Settlement' }],
    color: 'from-amber-500 to-orange-500',
    border: 'border-amber-200/80 hover:border-amber-300',
    text: 'text-amber-700',
  },
  {
    id: 'staking',
    icon: <Layers size={26} />,
    label: 'Locked Savings',
    tagline: 'Lock funds, earn more',
    desc: 'Commit capital for a fixed term (7–365 days) and earn superior fixed APY — higher than standard plans. Principal is guaranteed back at maturity.',
    stats: [{ v: 'Up to 18%', l: 'APY' }, { v: '7–365d', l: 'Lock terms' }, { v: '100%', l: 'Principal back' }],
    color: 'from-indigo-500 to-purple-600',
    border: 'border-indigo-200/80 hover:border-indigo-300',
    text: 'text-indigo-700',
  },
  {
    id: 'p2p',
    icon: <ArrowLeftRight size={26} />,
    label: 'P2P Trading',
    tagline: 'Trade USDT peer-to-peer',
    desc: 'Post buy/sell offers at your rate, get matched instantly, and trade safely with escrow protection. No exchange fees, no slippage.',
    stats: [{ v: '0%', l: 'Exchange fee' }, { v: 'Escrow', l: 'Protected' }, { v: '< 5min', l: 'Avg. match' }],
    color: 'from-teal-500 to-emerald-600',
    border: 'border-teal-200/80 hover:border-teal-300',
    text: 'text-teal-700',
  },
  {
    id: 'invest',
    icon: <TrendingUp size={26} />,
    label: 'Investment Plans',
    tagline: 'Daily compounding returns',
    desc: 'Pick a managed investment plan from Starter to Premium and earn daily ROI payouts with 100% principal protection and transparent fee structures.',
    stats: [{ v: '3–8%', l: 'Daily return' }, { v: '30–90d', l: 'Durations' }, { v: '100%', l: 'Principal secured' }],
    color: 'from-[#00674F] to-emerald-500',
    border: 'border-emerald-200/80 hover:border-emerald-300',
    text: 'text-emerald-700',
  },
];

export default function Landing() {
  const [navScrolled, setNavScrolled]   = useState(false);
  const [mobileOpen,  setMobileOpen]    = useState(false);

  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-white overflow-x-hidden w-full">
      {/* ── Nav ── */}
      <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        navScrolled ? 'bg-white/95 backdrop-blur-md shadow-sm border-b border-emerald-100' : 'bg-white/95 backdrop-blur-sm border-b border-gray-200/70'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            {/* Logo */}
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 bg-gradient-to-br from-[#00674F] to-emerald-600 rounded-xl flex items-center justify-center shadow-sm">
                <span className="text-white font-extrabold text-lg tracking-tight">R</span>
              </div>
              <span className="text-xl font-extrabold text-gray-900 tracking-tight">RPM</span>
              <span className="hidden lg:inline-block text-[10px] font-bold text-emerald-800 uppercase tracking-wider bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                Wealth
              </span>
            </Link>

            {/* Desktop links */}
            <div className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-600">
              <a href="#markets"      className="hover:text-[#00674F] transition">Markets</a>
              <a href="#products"     className="hover:text-[#00674F] transition">Products</a>
              <a href="#plans"        className="hover:text-[#00674F] transition">Plans</a>
              <a href="#how-it-works" className="hover:text-[#00674F] transition">How It Works</a>
              <a href="#faq"          className="hover:text-[#00674F] transition">FAQ</a>
              <Link to="/app/chat?tab=support" className="flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 font-bold transition bg-emerald-50 hover:bg-emerald-100 px-3 py-1 rounded-full border border-emerald-200/80 shadow-xs" title="24/7 Live Support Concierge">
                <MessageSquare size={14} className="text-emerald-600" /> Support Desk
              </Link>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              <Link to="/app/chat?tab=support" className="md:hidden p-2 text-emerald-700 hover:bg-emerald-50 rounded-lg transition" title="24/7 Live Support Desk">
                <MessageSquare size={20} />
              </Link>
              <SiteTranslator />
              <Link to="/login" className="hidden sm:inline-block text-sm font-semibold text-gray-700 hover:text-[#00674F] transition px-3 py-1.5">
                Log In
              </Link>
              <Link to="/signup" className="bg-gradient-to-r from-[#00674F] to-emerald-600 hover:opacity-95 text-white px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition">
                Open Account
              </Link>
              <button
                className="md:hidden p-2 text-gray-600 hover:text-[#00674F] transition"
                onClick={() => setMobileOpen(v => !v)}
                aria-label="Toggle menu"
              >
                {mobileOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        <div className={`md:hidden overflow-hidden transition-all duration-300 bg-white border-t border-gray-100 ${mobileOpen ? 'max-h-96' : 'max-h-0'}`}>
          <div className="px-5 py-4 space-y-3 text-sm font-medium text-gray-700">
            {[['#markets','Markets'],['#products','Products'],['#plans','Plans'],['#how-it-works','How It Works'],['#faq','FAQ']].map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMobileOpen(false)} className="block py-1 hover:text-[#00674F] transition">{label}</a>
            ))}
            <Link to="/app/chat?tab=support" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 py-2 text-emerald-700 font-bold bg-emerald-50 px-3 rounded-xl border border-emerald-200/70">
              <MessageSquare size={16} /> 24/7 Live Support Desk
            </Link>
            <Link to="/login"  onClick={() => setMobileOpen(false)} className="block py-1 hover:text-[#00674F] transition">Log In</Link>
            <Link to="/signup" onClick={() => setMobileOpen(false)} className="block mt-2 bg-[#00674F] text-white text-center py-2.5 rounded-xl font-bold">Open Account</Link>
          </div>
        </div>
      </nav>

      {/* ── Ticker ── */}
      <div id="markets" className="pt-16">
        <MarketTicker />
      </div>

      {/* ── Hero ── */}
      <section className="relative pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-50/70 via-white to-white -z-10" />
        <div className="absolute top-0 right-0 w-[560px] h-[560px] bg-emerald-200/25 rounded-full blur-[120px] -z-10" />
        <div className="absolute bottom-0 left-0 w-[400px] h-[400px] bg-teal-100/35 rounded-full blur-[100px] -z-10" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-10 lg:gap-14 items-center">
            {/* Left */}
            <div>
              <div className="inline-flex items-center gap-2.5 bg-white border border-emerald-200/80 px-4 py-1.5 rounded-full text-sm mb-6 shadow-xs">
                <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                <span className="text-gray-800 font-semibold text-xs sm:text-sm">Trusted by 12,847+ investors</span>
                <span className="text-emerald-300">•</span>
                <span className="text-emerald-700 font-bold text-xs">A+ Rated</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08] mb-5 text-gray-900">
                Properties. Savings.{' '}
                <span className="bg-gradient-to-r from-[#00674F] via-emerald-600 to-teal-500 text-transparent bg-clip-text">
                  P2P. Invest.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-gray-600 mb-7 max-w-lg leading-relaxed">
                One platform for real-estate fractional ownership, locked savings with fixed APY, peer-to-peer USDT trading, and managed investment plans — all with daily returns and zero hidden fees.
              </p>

              {/* Product pills */}
              <div className="flex flex-wrap gap-2 mb-8">
                {[
                  { icon: <Home size={13} />, label: 'Properties', color: 'bg-amber-50 text-amber-700 border-amber-200' },
                  { icon: <Layers size={13} />, label: 'Staking', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
                  { icon: <ArrowLeftRight size={13} />, label: 'P2P', color: 'bg-teal-50 text-teal-700 border-teal-200' },
                  { icon: <TrendingUp size={13} />, label: 'Invest', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                ].map(({ icon, label, color }) => (
                  <span key={label} className={`inline-flex items-center gap-1.5 border px-3 py-1 rounded-full text-xs font-semibold ${color}`}>
                    {icon}{label}
                  </span>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-3.5">
                <Link to="/signup" className="px-7 py-3.5 bg-gradient-to-r from-[#00674F] to-emerald-600 hover:opacity-95 text-white font-bold rounded-xl text-sm sm:text-base shadow-md shadow-emerald-900/10 transition flex items-center justify-center gap-2">
                  Open Your Account <ArrowRight size={18} />
                </Link>
                <a href="#products" className="px-7 py-3.5 bg-white border border-gray-200 hover:border-emerald-300 text-gray-700 hover:text-[#00674F] font-semibold rounded-xl text-sm sm:text-base transition flex items-center justify-center gap-2 shadow-xs">
                  Explore Products
                </a>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-6 text-xs sm:text-sm text-gray-500 font-medium">
                <div className="flex items-center gap-2"><Lock size={15} className="text-emerald-600" /><span>256‑bit SSL</span></div>
                <div className="flex items-center gap-2"><Shield size={15} className="text-emerald-600" /><span>FDIC Insured</span></div>
                <div className="flex items-center gap-2"><Clock size={15} className="text-emerald-600" /><span>24/7 Support</span></div>
              </div>
            </div>

            {/* Right – Executive Emerald Portfolio Snapshot */}
            <div className="relative" style={{ animation: 'float 4s ease-in-out infinite' }}>
              <div className="bg-white rounded-3xl shadow-xl border border-emerald-100 overflow-hidden">
                <div className="bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 p-6 text-white">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-100">
                      <PieChart size={16} />
                      <span>Portfolio Snapshot</span>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full backdrop-blur-sm">
                      Estimated
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="text-xs text-emerald-100/80">Total Portfolio Value</p>
                      <p className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-0.5">$184,290</p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400/20 text-emerald-100 text-xs font-bold border border-emerald-300/30">
                      <ArrowUp size={12} /> +14.8% YTD
                    </span>
                  </div>
                </div>

                <div className="p-6 space-y-4">
                  <div className="space-y-3">
                    {[
                      { label: 'Properties',  val: '$68,400',  pct: 37, color: 'bg-amber-500',   icon: <Home size={12} /> },
                      { label: 'Staking',     val: '$52,100',  pct: 28, color: 'bg-indigo-500',  icon: <Layers size={12} /> },
                      { label: 'P2P Trades',  val: '$31,890',  pct: 17, color: 'bg-teal-500',    icon: <ArrowLeftRight size={12} /> },
                      { label: 'Investments', val: '$31,900',  pct: 18, color: 'bg-emerald-600', icon: <TrendingUp size={12} /> },
                    ].map(({ label, val, pct, color, icon }) => (
                      <div key={label}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs text-gray-500 font-medium flex items-center gap-1.5">{icon} {label}</span>
                          <span className="text-xs font-bold text-gray-900 tabular-nums">{val}</span>
                        </div>
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className={`h-full ${color} rounded-full`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Sparkline */}
                  <div className="pt-2 h-12 flex items-end gap-1.5">
                    {[40, 55, 48, 62, 58, 72, 67, 80, 74, 88, 82, 95].map((h, i) => (
                      <div key={i} className="flex-1 bg-emerald-500/20 hover:bg-emerald-500/40 transition rounded-sm" style={{ height: `${h}%` }} />
                    ))}
                  </div>

                  <div className="pt-3 border-t border-gray-100">
                    <Link to="/signup" className="block w-full text-center bg-gradient-to-r from-[#00674F] to-emerald-600 hover:opacity-95 text-white font-bold py-3 rounded-xl text-sm transition shadow-sm">
                      View Your Portfolio
                    </Link>
                  </div>
                </div>
              </div>

              {/* Floating badge */}
              <div className="absolute -bottom-3 -right-2 sm:-right-3 bg-white rounded-2xl shadow-lg border border-emerald-100 px-4 py-2.5 flex items-center gap-3">
                <div className="flex -space-x-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-100 border-2 border-white flex items-center justify-center text-[10px] font-bold text-emerald-800">JD</div>
                  <div className="w-7 h-7 rounded-full bg-amber-100 border-2 border-white flex items-center justify-center text-[10px] font-bold text-amber-700">MK</div>
                  <div className="w-7 h-7 rounded-full bg-indigo-100 border-2 border-white flex items-center justify-center text-[10px] font-bold text-indigo-700">TR</div>
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-800">1,247 joined</p>
                  <p className="text-[10px] text-gray-400">this week</p>
                </div>
              </div>
            </div>
          </div>

          {/* Stats */}
          <div className="mt-14 pt-6 grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
            <AnimatedStat value={12847}  suffix="+" label="Active Investors" />
            <AnimatedStat value={10}     suffix="M+" label="Total Invested ($)" />
            <AnimatedStat value={98}     suffix=".7%" label="Satisfaction Rate" />
            <AnimatedStat value={4}      suffix=".9★" label="Average Rating" />
          </div>
        </div>
      </section>

      {/* ── Our Products ── */}
      <section id="products" className="py-16 sm:py-20 bg-emerald-50/35">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-12">
            <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
              Our Products
            </span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">Four ways to grow your wealth</h2>
            <p className="text-gray-600 mt-3 max-w-2xl mx-auto text-sm sm:text-base">
              Properties, Staking, P2P trading, and managed Investments — each designed for a different risk profile and time horizon.
            </p>
          </FadeIn>
          <div className="grid md:grid-cols-2 gap-6 sm:gap-8">
            {products.map((p, i) => (
              <FadeIn key={p.id} delay={i * 70}>
                <div className={`bg-white rounded-3xl border ${p.border} shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 p-6 sm:p-8 h-full flex flex-col`}>
                  <div className="flex items-start gap-4 mb-4">
                    <div className={`w-13 h-13 rounded-2xl bg-gradient-to-br ${p.color} flex items-center justify-center text-white shadow-md shrink-0`}>
                      {p.icon}
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-gray-900">{p.label}</h3>
                      <p className={`text-sm font-semibold ${p.text}`}>{p.tagline}</p>
                    </div>
                  </div>
                  <p className="text-gray-600 text-sm leading-relaxed mb-6 flex-1">{p.desc}</p>
                  <div className="grid grid-cols-3 gap-3 mb-6 pt-4 border-t border-gray-100">
                    {p.stats.map(({ v, l }) => (
                      <div key={l} className="text-center bg-gray-50/70 rounded-xl py-2.5 px-2">
                        <p className={`text-base sm:text-lg font-extrabold ${p.text}`}>{v}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">{l}</p>
                      </div>
                    ))}
                  </div>
                  <Link to="/signup" className={`block text-center py-3 rounded-xl font-bold text-sm transition bg-gradient-to-r ${p.color} text-white hover:opacity-95 shadow-sm`}>
                    Get Started <ArrowRight size={14} className="inline ml-1" />
                  </Link>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section id="features" className="py-16 sm:py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-12">
            <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
              Why RPM
            </span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">Built for every investor</h2>
            <p className="text-gray-600 mt-3 max-w-2xl mx-auto text-sm sm:text-base">Security, transparency, and performance across all four asset verticals — in one platform.</p>
          </FadeIn>
          <div className="grid md:grid-cols-3 gap-6 sm:gap-8">
            {[
              { icon: <Home size={22} />, title: 'Real Estate Access',    desc: 'Fractional property ownership from as little as $500. Earn rental income without the burden of landlord responsibilities.' },
              { icon: <Shield size={22} />,  title: 'Capital Protection',    desc: 'Your principal is secured with audited strategies. Staking guarantees full principal return at maturity.' },
              { icon: <MessageSquare size={22} />, title: 'Dedicated Support',     desc: 'Reach our team 24/7 via live chat, email, or phone — real humans who know each product inside out.' },
              { icon: <Layers size={22} />,  title: 'Flexible Lock Savings',  desc: 'Choose your staking term — from 7 days to 12 months — and earn superior APY on idle funds.' },
              { icon: <ArrowLeftRight size={22} />, title: 'Safe P2P Trading',     desc: 'Escrow-protected peer-to-peer USDT marketplace. Trade at your rate with zero counterparty risk.' },
              { icon: <BarChart3 size={22} />, title: 'Real-Time Dashboard',  desc: 'Monitor all four portfolios — properties, staking, P2P, investments — in one unified dashboard.' },
            ].map((f, i) => (
              <FadeIn key={i} delay={i * 70}>
                <div className="bg-white p-7 rounded-2xl shadow-xs border border-gray-200/80 hover:border-emerald-200 hover:shadow-md hover:-translate-y-1 transition-all duration-300 h-full">
                  <div className="w-12 h-12 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center justify-center text-[#00674F] mb-4">{f.icon}</div>
                  <h3 className="text-lg font-bold text-gray-900 mb-2">{f.title}</h3>
                  <p className="text-gray-600 text-sm leading-relaxed">{f.desc}</p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ── Plans ── */}
      <section id="plans" className="py-16 sm:py-20 bg-emerald-50/35">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-12">
            <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
              Investment Plans
            </span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">Choose your growth path</h2>
            <p className="text-gray-600 mt-3 max-w-2xl mx-auto text-sm sm:text-base">All plans include daily payouts and 100% principal protection. Or explore Properties, Staking, and P2P for alternative returns.</p>
          </FadeIn>
          <div className="grid md:grid-cols-3 gap-6 sm:gap-8 items-stretch mb-10">
            {investmentPlans.map((plan, i) => (
              <FadeIn key={plan.name} delay={i * 90}>
                <div className={`relative flex flex-col rounded-3xl border p-7 sm:p-8 h-full transition-all duration-300 hover:shadow-xl hover:-translate-y-1 ${
                  plan.highlight
                    ? 'bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 border-emerald-600 text-white shadow-xl shadow-emerald-900/15 md:scale-[1.03]'
                    : 'bg-white border-gray-200/80 shadow-sm'
                }`}>
                  {plan.highlight && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white text-[#00674F] text-xs font-extrabold px-4 py-1 rounded-full shadow-md border border-emerald-100">
                      Most Popular
                    </div>
                  )}
                  <div className="mb-6">
                    <h3 className={`text-xl font-bold mb-1 ${plan.highlight ? 'text-white' : 'text-gray-900'}`}>{plan.name}</h3>
                    <div className="flex items-baseline gap-1.5 mt-3">
                      <span className={`text-5xl font-extrabold tracking-tight ${plan.highlight ? 'text-emerald-200' : 'text-[#00674F]'}`}>{plan.rate}</span>
                      <span className={`text-sm font-medium ${plan.highlight ? 'text-emerald-100/80' : 'text-gray-500'}`}>{plan.period}</span>
                    </div>
                    <p className={`text-sm mt-2 font-medium ${plan.highlight ? 'text-emerald-100/90' : 'text-gray-500'}`}>
                      {plan.min} – {plan.max} · {plan.duration}
                    </p>
                  </div>
                  <ul className="space-y-3 flex-1 mb-8">
                    {plan.features.map(feat => (
                      <li key={feat} className="flex items-center gap-2.5 text-sm">
                        <CheckCircle size={16} className={plan.highlight ? 'text-emerald-200 shrink-0' : 'text-emerald-600 shrink-0'} />
                        <span className={plan.highlight ? 'text-emerald-50' : 'text-gray-600'}>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/signup"
                    className={`block text-center py-3 rounded-xl font-bold text-sm transition ${
                      plan.highlight
                        ? 'bg-white text-[#00674F] hover:bg-emerald-50 shadow-md'
                        : 'bg-emerald-50 text-[#00674F] hover:bg-[#00674F] hover:text-white border border-emerald-200'
                    }`}
                  >
                    Get Started
                  </Link>
                </div>
              </FadeIn>
            ))}
          </div>

          {/* Alternative product teasers */}
          <FadeIn>
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                { icon: <Home size={18} />, label: 'Properties', sub: 'From $500 · 9–14% annual yield', color: 'text-amber-700 bg-white border-amber-200/80 hover:border-amber-300' },
                { icon: <Layers size={18} />, label: 'Locked Savings', sub: 'Up to 18% APY · 7–365 day terms', color: 'text-indigo-700 bg-white border-indigo-200/80 hover:border-indigo-300' },
                { icon: <ArrowLeftRight size={18} />, label: 'P2P Marketplace', sub: '0% fee · Escrow protected', color: 'text-teal-700 bg-white border-teal-200/80 hover:border-teal-300' },
              ].map(({ icon, label, sub, color }) => (
                <Link key={label} to="/signup" className={`flex items-center gap-3 border rounded-2xl p-5 hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 ${color}`}>
                  <div className="shrink-0">{icon}</div>
                  <div>
                    <p className="font-bold text-sm text-gray-900">{label}</p>
                    <p className="text-xs text-gray-500">{sub}</p>
                  </div>
                  <ArrowRight size={14} className="ml-auto text-gray-400 shrink-0" />
                </Link>
              ))}
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ── How It Works ── */}
      <section id="how-it-works" className="py-16 sm:py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-12">
            <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
              How It Works
            </span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">Start earning in 3 simple steps</h2>
          </FadeIn>
          <div className="grid md:grid-cols-3 gap-8 sm:gap-10 relative mb-14">
            <div className="hidden md:block absolute top-8 left-1/6 right-1/6 h-0.5 bg-gradient-to-r from-transparent via-emerald-200 to-transparent" />
            {[
              { step: '1', title: 'Create Account', desc: 'Sign up in minutes with just your email. No KYC delays — start exploring immediately.' },
              { step: '2', title: 'Fund Your Wallet', desc: 'Deposit via bank transfer, wire, or cryptocurrency (USDT TRC20/ERC20).' },
              { step: '3', title: 'Choose Your Product', desc: 'Pick from Properties, Staking, P2P trading, or Investment Plans — or combine all four.' },
            ].map((item, i) => (
              <FadeIn key={item.step} delay={i * 100} className="text-center">
                <div className="w-15 h-15 bg-gradient-to-br from-[#00674F] to-emerald-600 rounded-2xl flex items-center justify-center text-2xl font-extrabold text-white mx-auto mb-4 shadow-lg shadow-emerald-900/15">
                  {item.step}
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">{item.title}</h3>
                <p className="text-gray-600 text-sm max-w-xs mx-auto">{item.desc}</p>
              </FadeIn>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { icon: <Home size={20} />, label: 'Properties', steps: ['Browse listings', 'Buy fractional shares', 'Earn rental income'], color: 'border-amber-200 bg-amber-50/60', text: 'text-amber-700' },
              { icon: <Layers size={20} />, label: 'Staking',    steps: ['Choose lock term', 'Deposit funds', 'Receive fixed APY daily'], color: 'border-indigo-200 bg-indigo-50/60', text: 'text-indigo-700' },
              { icon: <ArrowLeftRight size={20} />, label: 'P2P',       steps: ['Post buy/sell offer', 'Get matched', 'Escrow releases funds'], color: 'border-teal-200 bg-teal-50/60', text: 'text-teal-700' },
              { icon: <TrendingUp size={20} />, label: 'Invest',     steps: ['Pick a plan', 'Funds go to work', 'Withdraw daily returns'], color: 'border-emerald-200 bg-emerald-50/60', text: 'text-emerald-700' },
            ].map(({ icon, label, steps, color, text }) => (
              <FadeIn key={label}>
                <div className={`rounded-2xl border p-5 ${color} h-full`}>
                  <div className={`flex items-center gap-2 mb-4 ${text}`}>
                    {icon}
                    <span className="font-bold text-sm">{label}</span>
                  </div>
                  <ol className="space-y-2">
                    {steps.map((s, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                        <span className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white bg-gradient-to-br ${
                          text === 'text-amber-700' ? 'from-amber-500 to-orange-500' :
                          text === 'text-indigo-700' ? 'from-indigo-500 to-purple-600' :
                          text === 'text-teal-700' ? 'from-teal-500 to-emerald-600' :
                          'from-[#00674F] to-emerald-500'
                        }`}>{i + 1}</span>
                        {s}
                      </li>
                    ))}
                  </ol>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ── Why RPM ── */}
      <section className="py-16 sm:py-20 bg-emerald-50/35">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-12">
            <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
              Why Us
            </span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">A better way to invest</h2>
          </FadeIn>
          <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {[
              { icon: <Award    size={20} />, title: 'A+ Rated',                 desc: 'Independent third‑party rating for financial stability and trustworthiness.' },
              { icon: <Globe    size={20} />, title: 'Global Access',             desc: 'Invest from anywhere in the world with multi‑currency support.' },
              { icon: <Lock     size={20} />, title: 'Bank‑Grade Security',       desc: '256‑bit encryption, cold storage, and regular security audits.' },
              { icon: <Users    size={20} />, title: 'Community of 12k+ Members', desc: 'Join a growing community of investors across Properties, Staking, P2P, and more.' },
            ].map((item, i) => (
              <FadeIn key={i} delay={i * 70}>
                <div className="flex items-start gap-4 bg-white p-5 rounded-2xl border border-gray-200/80 shadow-xs hover:border-emerald-200 hover:shadow-md transition-all duration-300 hover:-translate-y-0.5">
                  <div className="w-10 h-10 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center justify-center text-[#00674F] shrink-0">{item.icon}</div>
                  <div>
                    <h4 className="font-bold text-gray-900">{item.title}</h4>
                    <p className="text-sm text-gray-500 mt-0.5">{item.desc}</p>
                  </div>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ── Testimonials ── */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-12">
            <span className="inline-block text-[#00674F] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold tracking-widest text-[11px] uppercase">
              Testimonials
            </span>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mt-3">What our investors say</h2>
          </FadeIn>
          <div className="grid md:grid-cols-3 gap-6 sm:gap-8">
            {testimonials.map((t, i) => (
              <FadeIn key={i} delay={i * 90}>
                <div className="bg-white p-7 rounded-2xl border border-gray-200/80 shadow-xs hover:border-emerald-200 hover:shadow-md transition-all duration-300 hover:-translate-y-1 h-full flex flex-col">
                  <div className="flex gap-0.5 mb-4">
                    {Array.from({ length: t.stars }).map((_, s) => (
                      <Star key={s} size={15} className="text-amber-400 fill-amber-400" />
                    ))}
                  </div>
                  <p className="text-gray-600 text-sm leading-relaxed flex-1">"{t.text}"</p>
                  <div className="mt-5 flex items-center gap-3 pt-4 border-t border-gray-100">
                    <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-[#00674F] font-bold text-sm">
                      {t.name.charAt(0)}
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 text-sm">{t.name}</p>
                      <p className="text-gray-400 text-xs">{t.location}</p>
                    </div>
                  </div>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <FAQSection />

      {/* ── CTA ── */}
      <section className="py-16 sm:py-20 bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 relative overflow-hidden">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative">
          <FadeIn>
            <h2 className="text-3xl md:text-5xl font-extrabold text-white mb-4 leading-tight">
              Ready to grow<br />your wealth?
            </h2>
            <p className="text-emerald-100 text-base sm:text-lg mb-6">Join thousands of investors already earning through Properties, Staking, P2P, and Investments.</p>
            <div className="flex flex-wrap justify-center gap-2.5 mb-8">
              {[
                { icon: <Home size={14} />, label: 'Properties' },
                { icon: <Layers size={14} />, label: 'Staking' },
                { icon: <ArrowLeftRight size={14} />, label: 'P2P' },
                { icon: <TrendingUp size={14} />, label: 'Invest' },
              ].map(({ icon, label }) => (
                <span key={label} className="inline-flex items-center gap-1.5 bg-white/15 border border-white/25 text-white text-xs font-semibold px-3.5 py-1.5 rounded-full backdrop-blur-sm">
                  {icon}{label}
                </span>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link to="/signup" className="inline-flex items-center justify-center gap-2 bg-white text-[#00674F] hover:bg-emerald-50 px-8 py-4 rounded-xl font-extrabold text-base shadow-lg transition">
                Open Account Free <ArrowRight size={18} />
              </Link>
              <a href="#products" className="inline-flex items-center justify-center gap-2 bg-white/15 hover:bg-white/25 text-white border border-white/25 px-8 py-4 rounded-xl font-semibold text-base transition backdrop-blur-sm">
                Explore Products
              </a>
            </div>
            <p className="mt-6 text-emerald-200/80 text-sm">No hidden fees. Cancel anytime.</p>
          </FadeIn>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="bg-[#06281f] text-emerald-100/75 pt-14 pb-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-4 gap-10">
            <div>
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-9 h-9 bg-emerald-600 rounded-xl flex items-center justify-center shadow-sm">
                  <span className="text-white font-extrabold text-lg tracking-tight">R</span>
                </div>
                <span className="text-xl font-extrabold text-white tracking-tight">RPM</span>
              </div>
              <p className="text-sm text-emerald-100/70 mb-3 leading-relaxed">Properties, Staking, P2P trading, and managed investments — one platform for long‑term wealth growth.</p>
              <a href="mailto:support@remaprofitmachine.com" className="inline-flex items-center gap-2 text-sm text-emerald-100/80 hover:text-white transition">
                <Mail size={14} /><span>support@remaprofitmachine.com</span>
              </a>
              <div className="mt-2 flex items-center gap-2 text-sm text-emerald-200/60">
                <Phone size={13} /><span>+1 (800) 555‑0199</span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-sm text-emerald-200/60">
                <MapPin size={13} /><span>Boston, MA</span>
              </div>
            </div>

            <div>
              <h4 className="text-white font-bold mb-3 text-sm">Products</h4>
              <ul className="space-y-2 text-sm">
                <li><a href="#products" className="hover:text-white transition flex items-center gap-1.5"><Home size={12} />Properties</a></li>
                <li><a href="#products" className="hover:text-white transition flex items-center gap-1.5"><Layers size={12} />Staking</a></li>
                <li><a href="#products" className="hover:text-white transition flex items-center gap-1.5"><ArrowLeftRight size={12} />P2P Trading</a></li>
                <li><a href="#plans"    className="hover:text-white transition flex items-center gap-1.5"><TrendingUp size={12} />Investment Plans</a></li>
                <li><a href="#how-it-works" className="hover:text-white transition">How It Works</a></li>
                <li><a href="#faq"          className="hover:text-white transition">FAQ</a></li>
              </ul>
            </div>
            <div>
              <h4 className="text-white font-bold mb-3 text-sm">Company</h4>
              <ul className="space-y-2 text-sm">
                <li><Link to="/about"   className="hover:text-white transition">About</Link></li>
                <li><Link to="/contact" className="hover:text-white transition">Contact</Link></li>
                <li><Link to="/careers" className="hover:text-white transition">Careers</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-white font-bold mb-3 text-sm">Legal</h4>
              <ul className="space-y-2 text-sm">
                <li><Link to="/terms"    className="hover:text-white transition">Terms of Service</Link></li>
                <li><Link to="/privacy"  className="hover:text-white transition">Privacy Policy</Link></li>
                <li><Link to="/security" className="hover:text-white transition">Security</Link></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-emerald-900/80 mt-10 pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-emerald-200/50">
            <span>&copy; {new Date().getFullYear()} RPM (Rema Profit Machine). All rights reserved.</span>
            <div className="flex items-center gap-2 text-emerald-200/60">
              <Lock size={11} />
              <span>256-bit SSL Secured</span>
              <span className="mx-2">·</span>
              <Shield size={11} />
              <span>FDIC Insured</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Keyframes */}
      <style>{`
        @keyframes marquee {
          0%   { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .animate-marquee {
          animation: marquee 30s linear infinite;
          display: inline-flex;
          gap: 2rem;
        }
        @keyframes float {
          0%, 100% { transform: translateY(0px); }
          50%       { transform: translateY(-8px); }
        }
      `}</style>
    </div>
  );
}
