import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useHolidaySettings } from '../hooks/useHolidaySettings';

interface Particle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  opacity: number;
  swayOffset: number;
  color: string;
}

const THEME_PALETTES = {
  snowfall: ['rgba(255, 255, 255, ', 'rgba(219, 234, 254, ', 'rgba(186, 230, 253, '],
  winter_gold: ['rgba(255, 255, 255, ', 'rgba(254, 243, 199, ', 'rgba(253, 224, 71, '],
  new_year: ['rgba(255, 255, 255, ', 'rgba(167, 243, 208, ', 'rgba(253, 224, 71, ', 'rgba(191, 219, 254, '],
};

const INTENSITY_COUNTS = {
  subtle: 36,
  medium: 65,
  festive: 105,
};

/**
 * Full-viewport non-interactive holiday snowfall / festive particle overlay.
 * Renders across public, user, and admin routes (respecting showOnAdmin & reduced motion).
 */
export default function HolidaySnowfall() {
  const { settings, active } = useHolidaySettings();
  const location = useLocation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isAdminRoute = location.pathname.startsWith('/admin');
  const shouldRender = active && (!isAdminRoute || settings.showOnAdmin);

  useEffect(() => {
    if (!shouldRender) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const palette = THEME_PALETTES[settings.theme] || THEME_PALETTES.snowfall;
    const count = INTENSITY_COUNTS[settings.intensity] || INTENSITY_COUNTS.medium;

    const createParticle = (startTop = false): Particle => ({
      x: Math.random() * width,
      y: startTop ? -10 - Math.random() * 40 : Math.random() * height,
      r: 1.4 + Math.random() * 2.8,
      speedY: 0.45 + Math.random() * 1.15,
      speedX: (Math.random() - 0.5) * 0.35,
      opacity: 0.35 + Math.random() * 0.55,
      swayOffset: Math.random() * Math.PI * 2,
      color: palette[Math.floor(Math.random() * palette.length)],
    });

    const particles: Particle[] = Array.from({ length: count }, () => createParticle(false));

    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick += 0.015;
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.y += p.speedY;
        p.x += p.speedX + Math.sin(tick + p.swayOffset) * 0.28;

        if (p.y > height + 8) {
          p.y = -8;
          p.x = Math.random() * width;
        }
        if (p.x > width + 8) p.x = -8;
        if (p.x < -8) p.x = width + 8;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `${p.color}${p.opacity})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener('resize', onResize);
    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [shouldRender, settings.theme, settings.intensity]);

  if (!shouldRender) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[60] w-full h-full"
      />
      {settings.bannerText?.trim() && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-4 right-4 z-[61] hidden sm:flex items-center gap-2 rounded-full bg-emerald-950/85 text-white text-xs font-medium px-3.5 py-1.5 shadow-lg border border-emerald-400/30 backdrop-blur-sm"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span>{settings.bannerText.trim()}</span>
        </div>
      )}
    </>
  );
}
