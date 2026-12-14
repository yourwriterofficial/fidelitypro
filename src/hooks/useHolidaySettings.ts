import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

export type HolidayMode = 'auto' | 'on' | 'off';
export type HolidayKey = 'christmas_new_year' | 'valentines' | 'easter' | 'eid';
export type HolidayTheme =
  | 'auto'
  | 'snowfall'
  | 'winter_gold'
  | 'new_year'
  | 'valentine_hearts'
  | 'easter_pastel'
  | 'eid_gold';
export type ResolvedHolidayTheme = Exclude<HolidayTheme, 'auto'>;
export type HolidayIntensity = 'subtle' | 'medium' | 'festive';

export interface HolidaySettings {
  mode: HolidayMode;
  theme: HolidayTheme;
  intensity: HolidayIntensity;
  showOnAdmin: boolean;
  bannerText: string;
  startDate: string;
  endDate: string;
  enabledHolidays: Record<HolidayKey, boolean>;
}

export const DEFAULT_ENABLED_HOLIDAYS: Record<HolidayKey, boolean> = {
  christmas_new_year: true,
  valentines: true,
  easter: true,
  eid: true,
};

export const DEFAULT_HOLIDAY_SETTINGS: HolidaySettings = {
  mode: 'auto',
  theme: 'auto',
  intensity: 'medium',
  showOnAdmin: true,
  bannerText: '',
  startDate: '',
  endDate: '',
  enabledHolidays: { ...DEFAULT_ENABLED_HOLIDAYS },
};

export const HOLIDAY_UPDATED_EVENT = 'rpm_holiday_settings_updated';

/**
 * Computes Easter Sunday for a given Gregorian year (Anonymous Gregorian algorithm).
 */
export function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

function isSameCalendarDayRange(now: Date, start: Date, end: Date): boolean {
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  return n >= s && n <= e;
}

function getIslamicMonthDay(now: Date): { month: number; day: number } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    if (!Number.isNaN(month) && !Number.isNaN(day)) return { month, day };
  } catch {
    // Intl islamic calendar not supported
  }
  return null;
}

export interface ResolvedHolidayState {
  active: boolean;
  activeHoliday: HolidayKey | 'custom' | null;
  resolvedTheme: ResolvedHolidayTheme;
  defaultBannerText: string;
}

/**
 * Resolves whether a holiday celebration is active, which holiday matched, and its theme.
 */
export function resolveHolidayState(settings: HolidaySettings, now = new Date()): ResolvedHolidayState {
  const enabled = { ...DEFAULT_ENABLED_HOLIDAYS, ...(settings.enabledHolidays || {}) };
  const manualTheme: ResolvedHolidayTheme | null =
    settings.theme && settings.theme !== 'auto' ? settings.theme : null;

  if (settings.mode === 'off') {
    return { active: false, activeHoliday: null, resolvedTheme: manualTheme || 'snowfall', defaultBannerText: '' };
  }

  if (settings.mode === 'on') {
    return {
      active: true,
      activeHoliday: 'custom',
      resolvedTheme: manualTheme || 'snowfall',
      defaultBannerText: '',
    };
  }

  // Custom date range if both are provided
  if (settings.startDate && settings.endDate) {
    const start = new Date(`${settings.startDate}T00:00:00`);
    const end = new Date(`${settings.endDate}T23:59:59`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && now >= start && now <= end) {
      return {
        active: true,
        activeHoliday: 'custom',
        resolvedTheme: manualTheme || 'snowfall',
        defaultBannerText: '',
      };
    }
  }

  const month = now.getMonth(); // 0 = Jan, 11 = Dec
  const day = now.getDate();

  // 1. Valentine's Day (Feb 13 - Feb 14)
  if (enabled.valentines && month === 1 && (day === 13 || day === 14)) {
    return {
      active: true,
      activeHoliday: 'valentines',
      resolvedTheme: manualTheme || 'valentine_hearts',
      defaultBannerText: "Happy Valentine's Day",
    };
  }

  // 2. Easter (Good Friday through Easter Monday)
  if (enabled.easter) {
    const easter = getEasterSunday(now.getFullYear());
    const goodFriday = new Date(easter);
    goodFriday.setDate(easter.getDate() - 2);
    const easterMonday = new Date(easter);
    easterMonday.setDate(easter.getDate() + 1);
    if (isSameCalendarDayRange(now, goodFriday, easterMonday)) {
      return {
        active: true,
        activeHoliday: 'easter',
        resolvedTheme: manualTheme || 'easter_pastel',
        defaultBannerText: 'Happy Easter',
      };
    }
  }

  // 3. Eid al-Fitr (Shawwal 1-2) & Eid al-Adha (Dhul Hijjah 10-12)
  if (enabled.eid) {
    const islamic = getIslamicMonthDay(now);
    const isEidFitr = islamic?.month === 10 && islamic.day >= 1 && islamic.day <= 2;
    const isEidAdha = islamic?.month === 12 && islamic.day >= 10 && islamic.day <= 12;
    if (isEidFitr || isEidAdha) {
      return {
        active: true,
        activeHoliday: 'eid',
        resolvedTheme: manualTheme || 'eid_gold',
        defaultBannerText: 'Eid Mubarak',
      };
    }
  }

  // 4. Christmas & New Year window (Dec 1 - Jan 7)
  if (enabled.christmas_new_year && (month === 11 || (month === 0 && day <= 7))) {
    const isNewYearDays = month === 0 && day <= 2;
    return {
      active: true,
      activeHoliday: 'christmas_new_year',
      resolvedTheme: manualTheme || (isNewYearDays ? 'new_year' : 'snowfall'),
      defaultBannerText: isNewYearDays ? 'Happy New Year' : "Season's Greetings",
    };
  }

  return { active: false, activeHoliday: null, resolvedTheme: manualTheme || 'snowfall', defaultBannerText: '' };
}

export function isHolidayPeriodActive(settings: HolidaySettings, now = new Date()): boolean {
  return resolveHolidayState(settings, now).active;
}

function mergeHolidaySettings(raw: Partial<HolidaySettings>): HolidaySettings {
  return {
    ...DEFAULT_HOLIDAY_SETTINGS,
    ...raw,
    enabledHolidays: {
      ...DEFAULT_ENABLED_HOLIDAYS,
      ...(raw.enabledHolidays || {}),
    },
  };
}

export function emitHolidaySettingsUpdated(next: HolidaySettings) {
  if (typeof window !== 'undefined') {
    const normalized = mergeHolidaySettings(next);
    try {
      localStorage.setItem('rpm_holiday_settings_cache', JSON.stringify(normalized));
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(HOLIDAY_UPDATED_EVENT, { detail: normalized }));
  }
}

export function useHolidaySettings() {
  const [settings, setSettings] = useState<HolidaySettings>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('rpm_holiday_settings_cache');
        if (cached) return mergeHolidaySettings(JSON.parse(cached));
      } catch {
        // ignore
      }
    }
    return DEFAULT_HOLIDAY_SETTINGS;
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const { data } = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'holiday_celebration')
          .maybeSingle();

        if (!cancelled && data?.value) {
          const parsed = mergeHolidaySettings(JSON.parse(data.value));
          setSettings(parsed);
          try {
            localStorage.setItem('rpm_holiday_settings_cache', JSON.stringify(parsed));
          } catch {
            // ignore
          }
        }
      } catch {
        // Non-fatal: fall back to defaults/cache
      }
    };

    load();

    const onUpdated = (e: Event) => {
      const custom = e as CustomEvent<HolidaySettings>;
      if (custom.detail) {
        setSettings(mergeHolidaySettings(custom.detail));
      }
    };

    window.addEventListener(HOLIDAY_UPDATED_EVENT, onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(HOLIDAY_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const resolved = resolveHolidayState(settings);

  return {
    settings,
    active: resolved.active,
    resolvedTheme: resolved.resolvedTheme,
    activeHoliday: resolved.activeHoliday,
    defaultBannerText: resolved.defaultBannerText,
  };
}
