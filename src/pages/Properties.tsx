import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  Building2, Plus, ShieldCheck, ArrowRight, AlertCircle, ChevronLeft, ChevronRight 
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useAccountRestriction } from '../hooks/useAccountRestriction';
import { useProperties } from '../hooks/useProperties';
import type { Property } from '../types/property';
import { PropertyCard } from '../components/properties/PropertyCard';
import { PropertyFilters } from '../components/properties/PropertyFilters';
import { PropertyInvestModal } from '../components/properties/PropertyInvestModal';
import { CustomAcquisitionModal } from '../components/properties/CustomAcquisitionModal';
import { MyPropertiesSection } from '../components/properties/MyPropertiesSection';

export default function Properties() {
  const { profile } = useAuthStore();
  const { propertyRestricted } = useAccountRestriction();

  const {
    loading,
    scrollSpeed,
    myInvestments,
    myCustomRequests,
    selectedTab,
    setSelectedTab,
    currentPage,
    setCurrentPage,
    filters,
    handleFilterChange,
    handleResetFilters,
    hasActiveFilters,
    likedIds,
    likingId,
    handleLike,
    handleInvestSubmit,
    handleCustomRequestSubmit,
    submittingInvest,
    submittingCustom,
    customSuccess,
    setCustomSuccess,
    houseCount,
    carCount,
    filteredProperties,
    paginatedProperties,
    totalPages,
  } = useProperties();

  // Modals state
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [investModalOpen, setInvestModalOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const location = useLocation();

  const scrollToDeeds = () => {
    // Defer until the deeds section has rendered with the latest data.
    setTimeout(() => {
      document.getElementById('my-deeds')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  };

  // Deep link from the purchase notification: /app/properties#my-deeds
  useEffect(() => {
    if (!loading && location.hash === '#my-deeds') scrollToDeeds();
  }, [loading, location.hash]);

  // Restriction Guard
  if (profile && (!profile.can_property || propertyRestricted)) {
    return (
      <div className="max-w-lg mx-auto mt-16 p-8 text-center bg-white rounded-3xl border border-slate-200/80 shadow-sm">
        <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertCircle size={32} className="text-rose-500" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Property Investments Suspended</h2>
        <p className="text-slate-500 text-sm mt-2 leading-relaxed">
          {propertyRestricted
            ? 'Property investment features are suspended due to account inactivity. Please top up your wallet to restore access.'
            : (profile.restriction_reason || 'Contact support to unlock property investments.')
          }
        </p>
        {profile.fee_required > 0 && (
          <p className="mt-3 text-sm text-slate-600 bg-slate-50 p-3 rounded-2xl">
            A deposit of <strong>${profile.fee_required}</strong> is required to unlock.
          </p>
        )}
        <Link to="/app" className="mt-5 inline-block text-brand text-sm font-semibold hover:underline">
          ← Back to Dashboard
        </Link>
      </div>
    );
  }

  // Loading Skeleton
  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 animate-pulse">
        <div className="h-10 bg-slate-200 rounded-2xl w-72" />
        <div className="h-28 bg-slate-200 rounded-3xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-96 bg-slate-200 rounded-3xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-16 space-y-6">
      {/* ── EXECUTIVE MARKETPLACE HERO ─────────────────────────────────── */}
      <div className="rounded-2xl bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 text-white p-4 sm:p-6 shadow-md border border-emerald-600/30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
          <div className="space-y-1.5 sm:space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100 font-medium">
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold text-white">
                Deed Marketplace
              </span>
              <span className="text-emerald-200/60">·</span>
              <span className="text-emerald-50">{houseCount} Properties</span>
              <span className="text-emerald-200/60">·</span>
              <span className="text-emerald-50">{carCount} Vehicles</span>
              <span className="text-emerald-200/60">·</span>
              <span className="text-emerald-50">{myInvestments.length} Owned</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-white">
              Property &amp; Vehicle Exchange
            </h1>
            <p className="text-emerald-50/90 text-xs sm:text-sm leading-relaxed">
              Acquire fractional real estate and luxury vehicles with 20% down, or submit external MLS/dealer listings for corporate escrow.
            </p>
          </div>

          <button
            onClick={() => {
              setCustomSuccess(false);
              setCustomModalOpen(true);
            }}
            className="bg-white hover:bg-emerald-50 text-[#00674F] font-semibold text-xs sm:text-sm px-5 py-3 rounded-xl shadow-sm transition flex items-center gap-2 shrink-0 self-start lg:self-auto"
          >
            <Plus size={16} />
            <span>Request Assisted Escrow</span>
          </button>
        </div>
      </div>

      {/* ── MY FRACTIONAL DEEDS & ASSISTED ORDERS ──────────────────────────
          Shown above the catalog so purchased assets and title deeds are
          immediately visible instead of buried below pagination. */}
      <div id="my-deeds" className="scroll-mt-24">
        <MyPropertiesSection
          investments={myInvestments}
          customRequests={myCustomRequests}
          onRequestCustom={() => {
            setCustomSuccess(false);
            setCustomModalOpen(true);
          }}
        />
      </div>

      {/* ── COMPACT EXTERNAL LISTING ESCROW BAR ──────────────────────────── */}
      <div className="bg-white rounded-2xl px-5 py-4 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-brand border border-emerald-100 shrink-0">
            <ShieldCheck size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              External Property or Vehicle Escrow
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Found a listing on Zillow, Realtor, or AutoTrader? Paste the URL and fund a 20% deposit with up to a 5-year plan.
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            setCustomSuccess(false);
            setCustomModalOpen(true);
          }}
          className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
        >
          <span>Paste Listing Link</span>
          <ArrowRight size={14} />
        </button>
      </div>

      {/* ── UNIFIED CATEGORY TABS & SEARCH FILTERS ───────────────────────── */}
      <PropertyFilters
        selectedTab={selectedTab}
        onTabChange={(tab) => {
          setSelectedTab(tab);
          setCurrentPage(1);
        }}
        houseCount={houseCount}
        carCount={carCount}
        filters={filters}
        onFilterChange={handleFilterChange}
        onResetFilters={handleResetFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {/* ── PROPERTIES & ASSETS CATALOG GRID ─────────────────────────────── */}
      {filteredProperties.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
            <Building2 size={26} />
          </div>
          <h3 className="text-base font-bold text-slate-800">
            No {selectedTab === 'Car' ? 'vehicles' : 'properties'} match your filters
          </h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Try adjusting your search query, price parameters, or reset active filters.
          </p>
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className="mt-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
            >
              Clear All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {paginatedProperties.map((p) => (
              <PropertyCard
                key={p.id}
                property={p}
                scrollSpeed={scrollSpeed}
                isLiked={likedIds.has(p.id)}
                isLiking={likingId === p.id}
                onLike={handleLike}
                onSelect={(selected) => {
                  setSelectedProperty(selected);
                  setInvestModalOpen(true);
                }}
              />
            ))}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex justify-center items-center gap-2 pt-4">
              <button
                disabled={currentPage === 1}
                onClick={() => {
                  setCurrentPage((prev) => Math.max(1, prev - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 text-slate-700 shadow-xs"
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>

              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                  <button
                    key={page}
                    onClick={() => {
                      setCurrentPage(page);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`w-9 h-9 text-xs font-extrabold rounded-xl transition ${
                      currentPage === page
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    {page}
                  </button>
                ))}
              </div>

              <button
                disabled={currentPage === totalPages}
                onClick={() => {
                  setCurrentPage((prev) => Math.min(totalPages, prev + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 text-slate-700 shadow-xs"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── MODALS ──────────────────────────────────────────────────────── */}
      {selectedProperty && (
        <PropertyInvestModal
          property={selectedProperty}
          isOpen={investModalOpen}
          onClose={() => {
            setInvestModalOpen(false);
            setSelectedProperty(null);
          }}
          scrollSpeed={scrollSpeed}
          walletBalance={profile?.wallet_balance || 0}
          isLiked={likedIds.has(selectedProperty.id)}
          isLiking={likingId === selectedProperty.id}
          onLike={handleLike}
          onSubmitInvest={async (amount, termMonths) => {
            await handleInvestSubmit(selectedProperty, amount, termMonths);
            setInvestModalOpen(false);
            scrollToDeeds();
          }}
          submitting={submittingInvest}
        />
      )}

      <CustomAcquisitionModal
        isOpen={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        walletBalance={profile?.wallet_balance || 0}
        onSubmit={handleCustomRequestSubmit}
        submitting={submittingCustom}
        success={customSuccess}
      />
    </div>
  );
}
