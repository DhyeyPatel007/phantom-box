import React from 'react';
import { FlaskConical, CheckCircle2, XCircle, ArrowUpRight } from 'lucide-react';
import type { HypothesisRecord } from '../engine/discoveryPlan';

interface HypothesisCardProps {
  hypotheses: HypothesisRecord[];
  onSelectRefutedProbe: (probeSeq: number) => void;
}

export const HypothesisCard: React.FC<HypothesisCardProps> = ({
  hypotheses,
  onSelectRefutedProbe,
}) => {
  const activeOrSupported =
    [...hypotheses].reverse().find((h) => h.status === 'SUPPORTED') ??
    [...hypotheses].reverse().find((h) => h.status === 'ACTIVE') ??
    null;

  const refutedList = hypotheses.filter((h) => h.status === 'REFUTED');

  return (
    <section className="pb-card rounded-lg p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#141413]" />
          <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-[#141413]">
            Versioned Hypothesis & Checksum Formula
          </h2>
        </div>
        {activeOrSupported && (
          <span
            title={
              activeOrSupported.supportedByProbeSeqs.length > 0
                ? `Supported by logged probes: ${activeOrSupported.supportedByProbeSeqs.map((s) => `#${s}`).join(', ')}`
                : 'Awaiting supporting probe evidence'
            }
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-mono-tabular font-semibold ${
              activeOrSupported.status === 'SUPPORTED'
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                : 'border-[#FDE047] bg-[#FEFCE8] text-[#A16207]'
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {activeOrSupported.version} · {activeOrSupported.supportedByProbeSeqs.length} supported
          </span>
        )}
      </div>

      {activeOrSupported ? (
        <div className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#141413]">
              {activeOrSupported.title}
            </span>
            <span className="font-mono-tabular text-[11px] font-semibold text-[#6E6E68]">
              {activeOrSupported.version}
            </span>
          </div>
          <code className="mt-2 block rounded border border-[#DFDFD8] bg-[#FFFFFF] px-3 py-2 font-mono-tabular text-[12px] font-medium text-[#141413] overflow-x-auto">
            {activeOrSupported.formula}
          </code>
        </div>
      ) : (
        <div className="rounded-md border border-dashed border-[#DFDFD8] bg-[#FAFAF8] px-3 py-3 text-[12px] text-[#6E6E68]">
          No hypotheses drafted yet. Waiting for initial framing probe from port :9090.
        </div>
      )}

      {/* Clickable Refuted Hypothesis Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
          Refuted ({refutedList.length}):
        </span>
        {refutedList.length === 0 ? (
          <span className="text-[12px] text-[#6E6E68]">None falsified yet</span>
        ) : (
          refutedList.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => h.refutedByProbeSeq !== undefined && onSelectRefutedProbe(h.refutedByProbeSeq)}
              title={h.refutationReason || 'Jump to disproving probe'}
              className="pb-tactile-btn inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-mono-tabular font-semibold text-[#B91C1C] hover:border-[#B91C1C] cursor-pointer"
            >
              <XCircle className="h-3 w-3 shrink-0" />
              <span>{h.version}</span>
              {h.refutedByProbeSeq !== undefined && (
                <span className="opacity-75">#{h.refutedByProbeSeq}</span>
              )}
              <ArrowUpRight className="h-3 w-3 opacity-75" />
            </button>
          ))
        )}
      </div>
    </section>
  );
};
