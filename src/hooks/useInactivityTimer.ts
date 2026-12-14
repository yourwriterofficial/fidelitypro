import { useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { supabase } from '../lib/supabaseClient';

export function useInactivityTimer() {
  const { user, profile } = useAuthStore();
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [hasInvestment, setHasInvestment] = useState(false);
  const [gracePeriodHours, setGracePeriodHours] = useState(24);
  const [ready, setReady] = useState(false);

  const warningEnabled = profile?.deactivation_warning_enabled !== false;
  const customHours =
    profile?.deactivation_warning_hours && profile.deactivation_warning_hours > 0
      ? profile.deactivation_warning_hours
      : null;
  const customMessage = profile?.deactivation_warning_message?.trim() || null;

  // 1. Load settings + investment status. Only when this resolves do we allow
  //    the countdown/expiry logic to run.
  useEffect(() => {
    if (!user || !profile) return;
    if (!warningEnabled) {
      setTimeLeft(null);
      setReady(true);
      return;
    }

    let cancelled = false;
    setReady(false);

    const fetchSettingsAndCheck = async () => {
      if (customHours) {
        if (!cancelled) setGracePeriodHours(customHours);
      } else {
        const { data } = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'inactivity_hours')
          .single();
        if (!cancelled && data) setGracePeriodHours(parseInt(data.value) || 24);
      }

      // Does the user have any order/investment? (any status)
      const { data: orders } = await supabase
        .from('orders')
        .select('id')
        .eq('user_id', profile.id)
        .limit(1);

      if (cancelled) return;
      setHasInvestment(!!(orders && orders.length > 0));
      setReady(true);
    };

    fetchSettingsAndCheck();
    return () => { cancelled = true; };
  }, [user, profile, warningEnabled, customHours]);

  // 2. Run the countdown only once the investment check has completed.
  useEffect(() => {
    if (!user || !profile || !ready) return;

    if (!warningEnabled || hasInvestment) {
      setTimeLeft(null);
      return;
    }

    const tick = () => {
      const createdAt = new Date(profile.created_at);
      const graceMs = gracePeriodHours * 60 * 60 * 1000;
      const remaining = graceMs - (Date.now() - createdAt.getTime());
      setTimeLeft(remaining <= 0 ? 0 : Math.floor(remaining / 1000));
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [user, profile, ready, warningEnabled, hasInvestment, gracePeriodHours]);

  return { timeLeft, hasInvestment, warningEnabled, customMessage };
}
