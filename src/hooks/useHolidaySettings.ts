import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

export type HolidayMode = 'auto' | 'on' | 'off';
export type HolidayTheme = 'snowfall' | 'winter_gold' | 'new_year';
export type HolidayIntensity = 'subtle' | 'medium' | 'festive';

export interface HolidaySettings {
  mode: HolidayMode;
  theme: HolidayTheme;
  intensity: HolidayIntensity;
  showOnAdmin: boolean;
  bannerText: string;
  startDate: string;
  endDate: string;
}

export const DEFAULT_HOLIDAY_SETTINGS: HolidaySettings = {
  mode: 'auto',
  theme: 'snowfall',
  intensity: 'medium',
  showOnAdmin: true,
  bannerText: '',
  startDate: '',
  endDate: '',
};

export const HOLIDAY_UPDATED_EVENT = 'rpm_holiday_settings_updated';

export function isHolidayPeriodActive(settings: HolidaySettings, now = new Date()): boolean {
  if (settings.mode === 'off') return false;
  if (settings.mode === 'on') return true;

  // Custom date range if both are provided
  if (settings.startDate && settings.endDate) {
    const start = new Date(`${settings.startDate}T00:00:00`);
    const end = new Date(`${settings.endDate}T23:59:59`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      return now >= start && now <= end;
    }
  }

  // Default seasonal holiday window: Dec 1 – Jan 7
  const month = now.getMonth(); // 0 = Jan, 11 = Dec
  const day = now.getDate();
  return month === 11 || (month === 0 && day <= 7);
}

export function emitHolidaySettingsUpdated(next: HolidaySettings) {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('rpm_holiday_settings_cache', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(HOLIDAY_UPDATED_EVENT, { detail: next }));
  }
}

export function useHolidaySettings() {
  const [settings, setSettings] = useState<HolidaySettings>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('rpm_holiday_settings_cache');
        if (cached) return { ...DEFAULT_HOLIDAY_SETTINGS, ...JSON.parse(cached) };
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
          const parsed = { ...DEFAULT_HOLIDAY_SETTINGS, ...JSON.parse(data.value) };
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
        setSettings({ ...DEFAULT_HOLIDAY_SETTINGS, ...custom.detail });
      }
    };

    window.addEventListener(HOLIDAY_UPDATED_EVENT, onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(HOLIDAY_UPDATED_EVENT, onUpdated);
    };
  }, []);

  return {
    settings,
    active: isHolidayPeriodActive(settings),
  };
}
