import React, { useEffect, useRef, useState } from 'react';
import {
  CELL_FAIL,
  CELL_PASS,
  CELL_PENDING,
  CELL_RARE_PASS,
  UNIFORM_SESSIONS,
} from '../engine/evaluator';

interface HeatmapCanvasProps {
  title: string;
  subtitle: string;
  cells: Uint8Array;
  renderTick: number;
  accentColor: string;
  onSelectSession: (sessionId: number) => void;
  testId: string;
}

const CELL_RGB: Record<number, [number, number, number]> = {
  [CELL_PENDING]: [229, 229, 224], // #E5E5E0
  [CELL_PASS]: [5, 150, 105], // #059669
  [CELL_FAIL]: [220, 38, 38], // #DC2626
  [CELL_RARE_PASS]: [2, 132, 199], // #0284C7
};

const CELL_LABELS: Record<number, string> = {
  [CELL_PENDING]: 'Pending',
  [CELL_PASS]: 'Pass (byte-exact)',
  [CELL_FAIL]: 'Fail (byte mismatch)',
  [CELL_RARE_PASS]: 'Pass · Rare Trigger 0xDEAD Hit',
};

export const HeatmapCanvas: React.FC<HeatmapCanvasProps> = ({
  title,
  subtitle,
  cells,
  renderTick,
  accentColor,
  onSelectSession,
  testId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const [hovered, setHovered] = useState<{
    sessionId: number;
    row: number;
    col: number;
    status: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 300; // 100 cells * 3px each
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
      imageDataRef.current = null;
    }

    if (!imageDataRef.current) {
      imageDataRef.current = ctx.createImageData(size, size);
    }

    const img = imageDataRef.current;
    const buf = img.data;

    // Fill background #F7F6F2 (247, 246, 242)
    for (let p = 0; p < buf.length; p += 4) {
      buf[p] = 247;
      buf[p + 1] = 246;
      buf[p + 2] = 242;
      buf[p + 3] = 255;
    }

    // Paint 100x100 cells as 2x2 crisp blocks inside 3x3 stride
    for (let i = 0; i < 10_000; i++) {
      const row = (i / 100) | 0;
      const col = i - row * 100;
      const [r, g, b] = CELL_RGB[cells[i]] ?? CELL_RGB[CELL_PENDING];
      const baseY = row * 3;
      const baseX = col * 3;
      for (let dy = 0; dy < 2; dy++) {
        const rowOff = (baseY + dy) * size;
        for (let dx = 0; dx < 2; dx++) {
          const idx = (rowOff + baseX + dx) * 4;
          buf[idx] = r;
          buf[idx + 1] = g;
          buf[idx + 2] = b;
          buf[idx + 3] = 255;
        }
      }
    }

    // Hairline divider separating 8,000 uniform sessions (rows 0..79) from 2,000 edge cases (rows 80..99)
    const divY = 80 * 3 - 1;
    for (let x = 0; x < size; x++) {
      const idx = (divY * size + x) * 4;
      buf[idx] = 90;
      buf[idx + 1] = 90;
      buf[idx + 2] = 86;
      buf[idx + 3] = 255;
    }

    ctx.putImageData(img, 0, 0);
  }, [cells, renderTick]);

  const computeCellFromEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const col = Math.max(0, Math.min(99, Math.floor((relX / rect.width) * 100)));
    const row = Math.max(0, Math.min(99, Math.floor((relY / rect.height) * 100)));
    const sessionId = row * 100 + col;
    return {
      sessionId,
      row,
      col,
      status: cells[sessionId] ?? CELL_PENDING,
      x: relX,
      y: relY,
    };
  };

  return (
    <div className="pb-card rounded-lg p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2.5 w-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <h3 className="font-display text-[14px] font-semibold text-[#141413] truncate">
            {title}
          </h3>
        </div>
        <span className="font-mono-tabular text-[11px] font-medium text-[#6E6E68] shrink-0">
          {subtitle}
        </span>
      </div>

      <div className="relative rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2 flex flex-col items-center">
        <div className="relative w-full max-w-[300px] aspect-square">
          <canvas
            ref={canvasRef}
            data-testid={testId}
            onMouseMove={(e) => setHovered(computeCellFromEvent(e))}
            onMouseLeave={() => setHovered(null)}
            onClick={(e) => {
              const info = computeCellFromEvent(e);
              if (info && info.status !== CELL_PENDING) {
                onSelectSession(info.sessionId);
              }
            }}
            className="w-full h-full block cursor-crosshair rounded-[2px]"
            aria-label={`${title} 100 by 100 held-out session heatmap`}
          />

          {/* Floating Crosshair Hover Tooltip */}
          {hovered && (
            <div
              className="pointer-events-none absolute z-20 rounded border border-[#141413] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] shadow-md whitespace-nowrap"
              style={{
                left: hovered.col > 55 ? undefined : Math.min(180, hovered.x + 12),
                right: hovered.col > 55 ? Math.max(8, 300 - hovered.x + 12) : undefined,
                top: Math.max(4, hovered.y - 36),
              }}
            >
              <div className="font-mono-tabular font-semibold text-[#141413]">
                Session #{hovered.sessionId.toString().padStart(4, '0')} ·{' '}
                {hovered.sessionId < UNIFORM_SESSIONS ? 'Uniform' : 'Edge/Trigger'}
              </div>
              <div className="text-[10px] text-[#3F3F3B]">
                {CELL_LABELS[hovered.status] ?? 'Pending'}
                {hovered.status !== CELL_PENDING ? ' · Click to inspect' : ''}
              </div>
            </div>
          )}
        </div>

        {/* Axis & Split Guide */}
        <div className="mt-2 w-full max-w-[300px] flex items-center justify-between font-mono-tabular text-[10px] text-[#6E6E68]">
          <span>Rows 00–79: 8,000 uniform</span>
          <span>Rows 80–99: 2,000 edge</span>
        </div>
      </div>
    </div>
  );
};
