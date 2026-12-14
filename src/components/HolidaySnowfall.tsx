import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useHolidaySettings, type ResolvedHolidayTheme } from '../hooks/useHolidaySettings';

type ParticleShape = 'circle' | 'heart' | 'petal' | 'sparkle';

interface Particle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  opacity: number;
  swayOffset: number;
  rot: number;
  rotSpeed: number;
  color: string;
}

const THEME_CONFIG: Record<ResolvedHolidayTheme, { shape: ParticleShape; palette: string[] }> = {
  snowfall: {
    shape: 'circle',
    palette: ['rgba(255, 255, 255, ', 'rgba(219, 234, 254, ', 'rgba(186, 230, 253, '],
  },
  winter_gold: {
    shape: 'circle',
    palette: ['rgba(255, 255, 255, ', 'rgba(254, 243, 199, ', 'rgba(253, 224, 71, '],
  },
  new_year: {
    shape: 'sparkle',
    palette: ['rgba(255, 255, 255, ', 'rgba(167, 243, 208, ', 'rgba(253, 224, 71, ', 'rgba(191, 219, 254, '],
  },
  valentine_hearts: {
    shape: 'heart',
    palette: ['rgba(244, 63, 94, ', 'rgba(251, 113, 133, ', 'rgba(225, 29, 72, '],
  },
  easter_pastel: {
    shape: 'petal',
    palette: ['rgba(253, 224, 71, ', 'rgba(196, 181, 253, ', 'rgba(110, 231, 183, ', 'rgba(249, 168, 212, '],
  },
  eid_gold: {
    shape: 'sparkle',
    palette: ['rgba(253, 224, 71, ', 'rgba(16, 185, 129, ', 'rgba(251, 191, 36, '],
  },
};

const INTENSITY_COUNTS = {
  subtle: 36,
  medium: 65,
  festive: 105,
};

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(rot) * 0.25);
  ctx.beginPath();
  const t = s * 0.3;
  ctx.moveTo(0, t);
  ctx.bezierCurveTo(0, 0, -s, 0, -s, t);
  ctx.bezierCurveTo(-s, s * 0.9, 0, s * 1.15, 0, s * 1.4);
  ctx.bezierCurveTo(0, s * 1.15, s, s * 0.9, s, t);
  ctx.bezierCurveTo(s, 0, 0, 0, 0, t);
  ctx.fill();
  ctx.restore();
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
    ctx.lineTo(Math.cos(a + Math.PI / 4) * (s * 0.35), Math.sin(a + Math.PI / 4) * (s * 0.35));
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Full-viewport non-interactive holiday particle overlay.
 * Supports Christmas snowfall, New Year, Valentine's, Easter, and Eid themes.
 */
export default function HolidaySnowfall() {
  const { settings, active, resolvedTheme } = useHolidaySettings();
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

    const cfg = THEME_CONFIG[resolvedTheme] || THEME_CONFIG.snowfall;
    const count = INTENSITY_COUNTS[settings.intensity] || INTENSITY_COUNTS.medium;

    const createParticle = (startTop = false): Particle => ({
      x: Math.random() * width,
      y: startTop ? -10 - Math.random() * 40 : Math.random() * height,
      r: cfg.shape === 'circle' ? 1.2 + Math.random() * 1.8 : 2.1 + Math.random() * 1.9,
      speedY: 0.45 + Math.random() * 1.05,
      speedX: (Math.random() - 0.5) * 0.35,
      opacity: 0.35 + Math.random() * 0.5,
      swayOffset: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.03,
      color: cfg.palette[Math.floor(Math.random() * cfg.palette.length)],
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
        p.rot += p.rotSpeed;

        if (p.y > height + 10) {
          p.y = -10;
          p.x = Math.random() * width;
        }
        if (p.x > width + 10) p.x = -10;
        if (p.x < -10) p.x = width + 10;

        ctx.fillStyle = `${p.color}${p.opacity})`;
        if (cfg.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (cfg.shape === 'heart') {
          drawHeart(ctx, p.x, p.y, p.r, p.rot);
        } else if (cfg.shape === 'petal') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 0.9, p.r * 0.48, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          drawSparkle(ctx, p.x, p.y, p.r, p.rot);
        }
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
  }, [shouldRender, resolvedTheme, settings.intensity]);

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
