import React, { useEffect, useRef } from 'react';
import { Gift, Sparkles, X } from 'lucide-react';

interface WrappedGiftCardProps {
  clicks: number;
  shakeKey: number;
  listView?: boolean;
  onTap: () => void;
}

const TAP_PROMPTS = [
  'For Zidan · Tap to unwrap',
  'Ooh, careful… tap again!',
  'Keep going!',
  'Almost there…',
  'One more tap!',
];

export const WrappedGiftCard: React.FC<WrappedGiftCardProps> = ({
  clicks,
  shakeKey,
  listView = false,
  onTap,
}) => {
  const stage = Math.min(clicks, 5);
  const promptText = TAP_PROMPTS[Math.min(clicks, TAP_PROMPTS.length - 1)];
  const stageScaleClass =
    stage === 1
      ? 'gift-stage-1'
      : stage === 2
      ? 'gift-stage-2'
      : stage === 3
      ? 'gift-stage-3'
      : stage >= 4
      ? 'gift-stage-4'
      : '';
  const shakeClass =
    shakeKey > 0 && stage >= 1 ? `gift-shake-${Math.min(stage, 5)}` : '';

  return (
    <div className={`${listView ? 'w-full' : 'mb-4 break-inside-avoid'} py-1`}>
      <button
        key={shakeKey}
        type="button"
        onClick={onTap}
        aria-label="Unwrap Zidan's birthday gift note"
        style={{
          transformOrigin: 'center center',
          background:
            'radial-gradient(80% 70% at 22% 18%, rgba(56, 189, 248, 0.24) 0%, transparent 60%), radial-gradient(75% 75% at 85% 85%, rgba(20, 184, 166, 0.26) 0%, transparent 62%), linear-gradient(145deg, #071A33 0%, #0B2545 55%, #0D3852 100%)',
        }}
        className={`group relative flex min-h-[210px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-cyan-300/30 p-6 text-center shadow-lg transition-transform duration-200 hover:border-cyan-200/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400 cursor-pointer ${stageScaleClass} ${shakeClass}`}
      >
        {/* Subtle navy satin diagonal sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            background:
              'linear-gradient(125deg, transparent 25%, rgba(255,255,255,0.22) 48%, transparent 72%)',
          }}
        />

        {/* Classic red vertical satin ribbon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 w-7 -translate-x-1/2 shadow-md"
          style={{
            background:
              'linear-gradient(90deg, #991B1B 0%, #DC2626 30%, #EF4444 50%, #DC2626 70%, #991B1B 100%)',
          }}
        />

        {/* Classic red horizontal satin ribbon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-7 -translate-y-1/2 shadow-md"
          style={{
            background:
              'linear-gradient(180deg, #991B1B 0%, #DC2626 28%, #EF4444 50%, #DC2626 72%, #991B1B 100%)',
          }}
        />

        {/* Crisp satin bow SVG centered where ribbons cross */}
        <div className="relative z-10 flex flex-col items-center">
          <svg
            width="92"
            height="68"
            viewBox="0 0 92 68"
            fill="none"
            aria-hidden="true"
            className="drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-105"
          >
            <defs>
              <linearGradient id="bow-loop-l" x1="10" y1="8" x2="46" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F87171" />
                <stop offset="48%" stopColor="#DC2626" />
                <stop offset="100%" stopColor="#991B1B" />
              </linearGradient>
              <linearGradient id="bow-loop-r" x1="82" y1="8" x2="46" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F87171" />
                <stop offset="48%" stopColor="#DC2626" />
                <stop offset="100%" stopColor="#991B1B" />
              </linearGradient>
              <linearGradient id="bow-knot" x1="38" y1="22" x2="54" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#EF4444" />
                <stop offset="100%" stopColor="#7F1D1D" />
              </linearGradient>
            </defs>
            {/* Hanging ribbon tails */}
            <path d="M41 36L24 62L33 58L38 64L45 38Z" fill="#B91C1C" />
            <path d="M51 36L68 62L59 58L54 64L47 38Z" fill="#991B1B" />
            {/* Left loop */}
            <path
              d="M45 31C32 9 8 10 9 25C10 38 30 39 45 33Z"
              fill="url(#bow-loop-l)"
              stroke="#FCA5A5"
              strokeWidth="0.8"
              strokeOpacity="0.6"
            />
            {/* Right loop */}
            <path
              d="M47 31C60 9 84 10 83 25C82 38 62 39 47 33Z"
              fill="url(#bow-loop-r)"
              stroke="#FCA5A5"
              strokeWidth="0.8"
              strokeOpacity="0.6"
            />
            {/* Inner fold shadows */}
            <path d="M42 32C32 23 22 22 18 27C23 32 33 34 42 33Z" fill="#7F1D1D" fillOpacity="0.45" />
            <path d="M50 32C60 23 70 22 74 27C69 32 59 34 50 33Z" fill="#7F1D1D" fillOpacity="0.45" />
            {/* Center knot */}
            <rect
              x="38"
              y="22"
              width="16"
              height="18"
              rx="6"
              fill="url(#bow-knot)"
              stroke="#FCA5A5"
              strokeWidth="0.8"
              strokeOpacity="0.55"
            />
          </svg>

          {/* Gift Tag */}
          <div className="mt-3 rounded-lg border border-sky-200/35 bg-[#061327]/90 px-3.5 py-1.5 backdrop-blur-md shadow-md">
            <p className="font-display text-xs font-semibold tracking-wide text-sky-50">
              {promptText}
            </p>
          </div>
        </div>
      </button>
    </div>
  );
};

interface GiftConfirmModalProps {
  open: boolean;
  onYes: () => void;
  onNo: () => void;
}

export const GiftConfirmModal: React.FC<GiftConfirmModalProps> = ({
  open,
  onYes,
  onNo,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gift-confirm-title"
    >
      <div
        className="cove-glass gift-reveal-card w-full max-w-sm rounded-2xl border p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-red-700 text-white shadow-md">
          <Gift className="h-6 w-6" />
        </div>
        <h3
          id="gift-confirm-title"
          className="mt-4 font-display text-lg font-semibold text-slate-900 dark:text-sky-50"
        >
          Are you really sure you want to open this gift?
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-sky-200/75">
          Once you pull the ribbon, there is no going back… well, unless you replay it later.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onNo}
            className="rounded-lg border border-sky-200/80 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-sky-300/20 dark:text-sky-100 dark:hover:bg-white/10 whitespace-nowrap"
          >
            No, wait
          </button>
          <button
            type="button"
            onClick={onYes}
            className="rounded-lg bg-gradient-to-r from-red-600 to-rose-600 px-5 py-2 text-sm font-semibold text-white shadow-md hover:from-red-500 hover:to-rose-500 cove-transition whitespace-nowrap"
          >
            Yes, open it!
          </button>
        </div>
      </div>
    </div>
  );
};

interface GiftRevealModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
}

function ConfettiCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#2DD4BF', '#38BDF8', '#F59E0B', '#EF4444', '#F87171', '#F0F9FF'];
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.42;

    const particles = Array.from({ length: 110 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 110 + (Math.random() - 0.5) * 0.4;
      const speed = 4 + Math.random() * 10;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4.5,
        size: 5 + Math.random() * 6,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        alpha: 1,
      };
    });

    let rafId = 0;
    const start = performance.now();

    const frame = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let alive = false;
      for (const p of particles) {
        p.vy += 0.22;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        if (elapsed > 1400) {
          p.alpha = Math.max(0, 1 - (elapsed - 1400) / 1400);
        }
        if (p.alpha > 0.02 && p.y < canvas.height + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx.restore();
        }
      }

      if (alive && elapsed < 3000) {
        rafId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[79]"
    />
  );
}

export const GiftRevealModal: React.FC<GiftRevealModalProps> = ({
  open,
  title,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[78] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gift-reveal-title"
      onClick={onClose}
    >
      <ConfettiCanvas />
      <div
        className="gift-reveal-card relative z-[80] w-full max-w-lg overflow-hidden rounded-3xl border border-cyan-300/35 shadow-2xl"
        style={{
          background:
            'radial-gradient(90% 80% at 15% 12%, rgba(56, 189, 248, 0.22) 0%, transparent 58%), radial-gradient(80% 75% at 88% 88%, rgba(20, 184, 166, 0.24) 0%, transparent 62%), linear-gradient(155deg, #071934 0%, #0A2546 54%, #0C3A52 100%)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top classic crimson ribbon accent strip */}
        <div
          aria-hidden="true"
          className="h-2.5 w-full"
          style={{
            background: 'linear-gradient(90deg, #991B1B 0%, #DC2626 50%, #991B1B 100%)',
          }}
        />

        <div className="p-7 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-300">
              <Sparkles className="h-4 w-4" />
              <span>Birthday Gift for Zidan</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-sky-200/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <h2
            id="gift-reveal-title"
            className="mt-3 font-display text-3xl font-bold tracking-tight text-sky-50"
          >
            {title || 'Happy Birthday, Zidan!'}
          </h2>

          <div className="mt-5 space-y-4 text-[15.5px] leading-relaxed text-sky-50/90">
            <p>Happy birthday, my man!</p>
            <p>
              This notebook is a gift just for you. I hope you&apos;re always happy, that we stay close friends, stay in touch, and keep supporting each other through everything ahead.
            </p>
            <p>
              Wishing you an amazing year filled with great ideas, success, and joy.
            </p>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-cyan-300/20 pt-5">
            <div>
              <span className="block text-[11px] text-sky-200/60">With friendship,</span>
              <span className="font-display text-lg font-semibold text-teal-300">
                Ahmed Assem
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-md hover:from-cyan-400 hover:to-teal-300 cove-transition whitespace-nowrap"
            >
              Keep in My Notes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
