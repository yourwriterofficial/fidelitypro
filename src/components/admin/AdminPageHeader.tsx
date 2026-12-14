import type { ReactNode } from 'react';

interface AdminPageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  badges?: ReactNode;
  actions?: ReactNode;
}

export default function AdminPageHeader({
  eyebrow = 'RPM Admin Console',
  title,
  subtitle,
  badges,
  actions,
}: AdminPageHeaderProps) {
  return (
    <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#00674F] via-emerald-700 to-teal-800 p-4 sm:p-6 text-white shadow-lg">
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-emerald-200">{eyebrow}</p>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight mt-0.5 truncate">{title}</h1>
          {subtitle && <p className="text-xs sm:text-sm text-emerald-100/90 mt-1 max-w-2xl">{subtitle}</p>}
          {badges && <div className="flex flex-wrap items-center gap-2 mt-2.5">{badges}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </div>
  );
}
