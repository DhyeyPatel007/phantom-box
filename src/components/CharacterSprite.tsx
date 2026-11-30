import React, { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import type { AgentTelemetry } from '../engine/animationMachine';

const keyedCache = new Map<string, string>();
const inFlightCache = new Map<string, Promise<string>>();

/**
 * Flood-fills the solid light cream backdrop from the image border outward,
 * making exterior pixels transparent with soft anti-aliased feathering while
 * preserving interior whites (Reed's collar/belt/eyes, Tony's arc reactor, etc.)
 * and tightly cropping empty top/bottom padding so all characters stand on the floor.
 */
function keyOutCharacterBackdrop(src: string): Promise<string> {
  const cached = keyedCache.get(src);
  if (cached) return Promise.resolve(cached);
  const existing = inFlightCache.get(src);
  if (existing) return existing;

  const promise = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        // Sample corner background color (average of 4 corners)
        const sampleIdx = [
          0,
          (w - 1) * 4,
          (h - 1) * w * 4,
          ((h - 1) * w + (w - 1)) * 4,
        ];
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;
        for (const idx of sampleIdx) {
          bgR += data[idx];
          bgG += data[idx + 1];
          bgB += data[idx + 2];
        }
        bgR /= 4;
        bgG /= 4;
        bgB /= 4;

        const visited = new Uint8Array(w * h);
        const isBg = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let qHead = 0;
        let qTail = 0;

        const colorDist = (pIdx: number): number => {
          const i = pIdx * 4;
          const dr = data[i] - bgR;
          const dg = data[i + 1] - bgG;
          const db = data[i + 2] - bgB;
          return Math.sqrt(dr * dr + dg * dg + db * db);
        };

        const HARD_THRESH = 34;
        const SOFT_THRESH = 58;

        const enqueueIfBg = (x: number, y: number) => {
          const p = y * w + x;
          if (visited[p]) return;
          visited[p] = 1;
          if (colorDist(p) <= HARD_THRESH) {
            isBg[p] = 1;
            queue[qTail++] = p;
          }
        };

        // Seed flood-fill from all 4 outer edges
        for (let x = 0; x < w; x++) {
          enqueueIfBg(x, 0);
          enqueueIfBg(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          enqueueIfBg(0, y);
          enqueueIfBg(w - 1, y);
        }

        // BFS flood fill
        while (qHead < qTail) {
          const p = queue[qHead++];
          const x = p % w;
          const y = (p - x) / w;

          if (x > 0) enqueueIfBg(x - 1, y);
          if (x < w - 1) enqueueIfBg(x + 1, y);
          if (y > 0) enqueueIfBg(x, y - 1);
          if (y < h - 1) enqueueIfBg(x, y + 1);
        }

        // Soft-feather 1-pixel fringe adjacent to background so edges look silky on #EFEFEA
        let minX = w;
        let maxX = 0;
        let minY = h;
        let maxY = 0;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = y * w + x;
            const i = p * 4;
            if (isBg[p]) {
              data[i + 3] = 0;
              continue;
            }
            // Check if touching background for smooth anti-aliasing
            const touchesBg =
              (x > 0 && isBg[p - 1]) ||
              (x < w - 1 && isBg[p + 1]) ||
              (y > 0 && isBg[p - w]) ||
              (y < h - 1 && isBg[p + w]);
            if (touchesBg) {
              const d = colorDist(p);
              if (d < SOFT_THRESH) {
                const alpha = Math.max(0, Math.min(255, Math.round(((d - HARD_THRESH) / (SOFT_THRESH - HARD_THRESH)) * 255)));
                data[i + 3] = Math.min(data[i + 3], alpha);
              }
            }
            if (data[i + 3] > 24) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);

        // Trim empty vertical/horizontal padding cleanly
        const pad = 4;
        const cx = Math.max(0, minX - pad);
        const cy = Math.max(0, minY - pad);
        const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
        const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

        if (cw > 16 && ch > 16) {
          const cropped = document.createElement('canvas');
          cropped.width = cw;
          cropped.height = ch;
          const cctx = cropped.getContext('2d');
          if (cctx) {
            cctx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
            const url = cropped.toDataURL('image/png');
            keyedCache.set(src, url);
            resolve(url);
            return;
          }
        }

        const fallbackUrl = canvas.toDataURL('image/png');
        keyedCache.set(src, fallbackUrl);
        resolve(fallbackUrl);
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });

  inFlightCache.set(src, promise);
  return promise;
}

interface CharacterSpriteProps {
  agent: AgentTelemetry;
  heightPx?: number;
  staggerDelayMs?: number;
  reducedMotion: boolean;
  onPoke: (agentId: AgentTelemetry['id']) => void;
  onPeek: (agentId: AgentTelemetry['id']) => void;
  showQuip?: boolean;
  compact?: boolean;
}

export const CharacterSprite: React.FC<CharacterSpriteProps> = ({
  agent,
  heightPx = 128,
  staggerDelayMs = 0,
  reducedMotion,
  onPoke,
  onPeek,
  showQuip = true,
  compact = false,
}) => {
  const [keyedSrc, setKeyedSrc] = useState<string>(() => keyedCache.get(agent.imagePath) ?? agent.imagePath);
  const [isKeyed, setIsKeyed] = useState<boolean>(() => keyedCache.has(agent.imagePath));
  const [hovered, setHovered] = useState(false);
  const [activeQuip, setActiveQuip] = useState<string | null>(null);
  const [squishing, setSquishing] = useState(false);

  useEffect(() => {
    let alive = true;
    keyOutCharacterBackdrop(agent.imagePath).then((url) => {
      if (alive) {
        setKeyedSrc(url);
        setIsKeyed(url !== agent.imagePath);
      }
    });
    return () => {
      alive = false;
    };
  }, [agent.imagePath]);

  useEffect(() => {
    if (agent.pokeKey > 0 && agent.quip) {
      setActiveQuip(agent.quip);
      setSquishing(true);
      const t1 = window.setTimeout(() => setSquishing(false), 260);
      const t2 = window.setTimeout(() => setActiveQuip(null), 3200);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, [agent.pokeKey, agent.quip]);

  const animClass = reducedMotion ? '' : `anim-${agent.animation}`;
  const animStyle = {
    '--anim-dur': `${agent.durationMs}ms`,
    '--stagger-delay': `${staggerDelayMs}ms`,
  } as React.CSSProperties;

  const isLocked = agent.animation === 'frozen_locked';

  return (
    <div
      className="relative flex flex-col items-center select-none group"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      data-testid={`character-${agent.id}`}
      data-animation={agent.animation}
    >
      {/* Floating Hover Action Pill ("Name · current live action") */}
      {hovered && !activeQuip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute -top-9 z-30 whitespace-nowrap rounded-md border border-[#141413] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#141413] shadow-md"
        >
          <span className="font-semibold" style={{ color: agent.accentColor }}>
            {agent.name}
          </span>
          <span className="mx-1.5 text-[#6E6E68]">·</span>
          <span className="text-[#3F3F3B]">{agent.liveAction}</span>
        </div>
      )}

      {/* Character-Specific Poke Quip Bubble (does not alter HINTS: 0) */}
      {showQuip && activeQuip && (
        <div
          role="status"
          className="absolute -top-12 z-40 max-w-[220px] rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] leading-snug text-[#141413] shadow-lg"
        >
          <span className="font-semibold" style={{ color: agent.accentColor }}>
            {agent.name}:
          </span>{' '}
          {activeQuip}
        </div>
      )}

      {/* Peek (i) Inspector Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPeek(agent.id);
        }}
        aria-label={`Inspect ${agent.name} telemetry`}
        title={`Inspect ${agent.name} (task, last 3 actions, prompt telemetry)`}
        className="pb-tactile-btn absolute -right-1 top-0 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-[#DFDFD8] bg-[#FFFFFF]/95 text-[#3F3F3B] opacity-75 shadow-xs hover:border-[#141413] hover:text-[#141413] hover:opacity-100 focus-visible:opacity-100"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {/* Character Clickable Body */}
      <button
        type="button"
        onClick={() => onPoke(agent.id)}
        aria-label={`Poke ${agent.name} — ${agent.liveAction}`}
        className="relative flex flex-col items-center cursor-pointer bg-transparent border-0 p-0 focus-visible:rounded-lg"
      >
        <div
          key={`${agent.animation}-${agent.animationKey}`}
          className={`${animClass} ${squishing && !reducedMotion ? 'anim-poke_squish' : ''}`}
          style={animStyle}
        >
          <img
            src={keyedSrc}
            alt={`${agent.name} — ${agent.role}`}
            referrerPolicy="no-referrer"
            draggable={false}
            style={{
              height: `${heightPx}px`,
              width: 'auto',
              mixBlendMode: isKeyed ? 'normal' : 'multiply',
            }}
            className={`object-contain transition-opacity duration-200 ${isLocked ? 'opacity-75' : 'opacity-100'}`}
          />
        </div>

        {/* Soft Elliptical Ground Contact Shadow directly beneath feet */}
        <div
          aria-hidden="true"
          className="-mt-1.5 rounded-full pointer-events-none"
          style={{
            width: `${Math.round(heightPx * 0.68)}px`,
            height: `${Math.max(8, Math.round(heightPx * 0.09))}px`,
            background: 'radial-gradient(ellipse at center, rgba(20,20,19,0.24) 0%, rgba(20,20,19,0.08) 55%, rgba(20,20,19,0) 78%)',
          }}
        />
      </button>

      {/* Clean Floor Nameplate / Reduced Motion Static Status */}
      {!compact && (
        <div className="mt-1.5 flex flex-col items-center text-center">
          <div className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: agent.accentColor }}
            />
            <span className="text-[12px] font-semibold tracking-tight text-[#141413]">
              {agent.name}
            </span>
          </div>
          {reducedMotion ? (
            <span className="mt-0.5 max-w-[130px] truncate font-mono-tabular text-[10px] font-medium text-[#3F3F3B] bg-[#FFFFFF] border border-[#DFDFD8] rounded px-1.5 py-0.5">
              {agent.animation.replace(/^agent_/, '').toUpperCase()}
            </span>
          ) : (
            <span className="text-[10px] font-medium text-[#6E6E68] leading-tight">
              {agent.shortRole}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
