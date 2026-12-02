import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Pause,
  Play,
  ShieldCheck,
  ShieldAlert,
  Square,
  ArrowRight,
  AlertTriangle,
  Sparkles,
  FileWarning,
} from 'lucide-react';
import { bytesToHex, shortHash } from '../engine/crypto';
import type { EvidenceEntry, ChainVerificationResult } from '../engine/hashChain';
import type { HypothesisRecord } from '../engine/discoveryPlan';

interface EvidenceRailProps {
  chain: EvidenceEntry[];
  hypotheses: HypothesisRecord[];
  engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  modelId: string;
  latestGeminiReading: string;
  highlightedSeq: number | null;
  onHighlightSeq: (seq: number | null) => void;
  onVerifyChain: () => ChainVerificationResult;
  runStatus: 'IDLE' | 'RUNNING' | 'PAUSED' | 'PROVIDER_ERROR' | 'COMPLETED' | 'ABORTED';
  providerErrorMessage: string | null;
  onPauseResume?: () => void;
  onStopRun?: () => void;
  onProceedToFreeze?: () => void;
  onOpenSwapModel?: () => void;
  onExportPartialBundle?: () => void;
  readOnly?: boolean;
}

function byteFieldLabel(index: number, totalLen: number): string {
  if (index === 0) return 'MAGIC_HI';
  if (index === 1) return 'MAGIC_LO';
  if (index === 2) return 'VERSION';
  if (index === 3) return 'OPCODE / STATUS';
  if (index === 4) return 'PAYLOAD_LEN';
  if (index === totalLen - 1 && totalLen >= 6) return 'CHECKSUM';
  return `PAYLOAD[${index - 5}]`;
}

export const EvidenceRail: React.FC<EvidenceRailProps> = ({
  chain,
  hypotheses,
  engineMode,
  modelId,
  latestGeminiReading,
  highlightedSeq,
  onHighlightSeq,
  onVerifyChain,
  runStatus,
  providerErrorMessage,
  onPauseResume,
  onStopRun,
  onProceedToFreeze,
  onOpenSwapModel,
  onExportPartialBundle,
  readOnly = false,
}) => {
  const [verifyResult, setVerifyResult] = useState<ChainVerificationResult | null>(null);
  const [copiedSeq, setCopiedSeq] = useState<number | null>(null);
  const [hoveredByte, setHoveredByte] = useState<{
    seq: number;
    dir: 'TX' | 'RX';
    index: number;
    value: number;
    totalLen: number;
  } | null>(null);

  const rowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll to latest event while running (unless user clicked a refuted probe)
  useEffect(() => {
    if (highlightedSeq !== null) {
      const el = rowRefs.current.get(highlightedSeq);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [highlightedSeq]);

  useEffect(() => {
    if (runStatus === 'RUNNING' && highlightedSeq === null && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [chain.length, runStatus, highlightedSeq]);

  const latest = chain[chain.length - 1] ?? null;
  const refutedHypotheses = hypotheses.filter((h) => h.status === 'REFUTED');

  const handleVerify = () => {
    const res = onVerifyChain();
    setVerifyResult(res);
  };

  const handleCopyHex = (entry: EvidenceEntry) => {
    const lines: string[] = [];
    if (entry.txBytes) lines.push(`TX -> ${bytesToHex(entry.txBytes)}`);
    if (entry.rxBytes) lines.push(`RX <- ${bytesToHex(entry.rxBytes)}`);
    const text = lines.join('\n') || entry.summary;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedSeq(entry.seq);
    window.setTimeout(() => setCopiedSeq(null), 1400);
  };

  const verdictStyle = (v?: EvidenceEntry['verdict']) => {
    switch (v) {
      case 'SUPPORTED':
        return 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]';
      case 'REFUTED':
        return 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]';
      case 'DISCOVERY':
        return 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0284C7]';
      case 'ERROR':
        return 'border-[#FCA5A5] bg-[#FEF2F2] text-[#DC2626]';
      default:
        return 'border-[#DFDFD8] bg-[#FAFAF8] text-[#6E6E68]';
    }
  };

  return (
    <aside
      aria-label="Pinned Cryptographic Evidence Rail"
      data-testid="evidence-rail"
      className="h-full flex flex-col bg-[#FFFFFF] border-l border-[#DFDFD8] overflow-hidden"
    >
      {/* Sticky Latest-Event Summary Bar */}
      <div className="shrink-0 border-b border-[#DFDFD8] bg-[#FAFAF8] px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] whitespace-nowrap">
              Evidence Rail
            </span>
            <span className="font-mono-tabular text-[11px] font-semibold text-[#141413] whitespace-nowrap">
              {chain.length} {chain.length === 1 ? 'block' : 'blocks'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleVerify}
            aria-label="Verify SHA-256 hash chain integrity"
            className="pb-tactile-btn inline-flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {verifyResult ? (
              verifyResult.valid ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#047857]" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />
              )
            ) : (
              <ShieldCheck className="h-3.5 w-3.5 text-[#6E6E68]" />
            )}
            <span>Verify Chain</span>
          </button>
        </div>

        {/* Latest-Event Sticky Readout */}
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
          <span className="truncate font-medium text-[#141413]">
            {latest ? `#${latest.seq} · ${latest.summary}` : 'GENESIS awaiting target lock.'}
          </span>
          {latest && (
            <span className="font-mono-tabular text-[10px] text-[#6E6E68] shrink-0">
              {shortHash(latest.hash, 8)}
            </span>
          )}
        </div>

        {/* Cryptographic Verification Result Banner */}
        {verifyResult && (
          <div
            role="status"
            data-testid="chain-verify-banner"
            className={`mt-2 rounded border px-2.5 py-1.5 text-[11px] font-mono-tabular flex items-center justify-between ${
              verifyResult.valid
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                : 'border-[#FCA5A5] bg-[#FEF2F2] text-[#DC2626]'
            }`}
          >
            <span>
              {verifyResult.valid
                ? `SHA-256 CHAIN INTACT · ${verifyResult.verifiedCount}/${verifyResult.verifiedCount} blocks verified`
                : `TAMPER DETECTED at block #${verifyResult.brokenAtSeq}`}
            </span>
            <button
              type="button"
              onClick={() => setVerifyResult(null)}
              className="underline text-[10px] cursor-pointer"
            >
              Hide
            </button>
          </div>
        )}
      </div>

      {/* Synchronized Byte-Index Hover Readout Bar */}
      <div className="shrink-0 min-h-[28px] py-1 border-b border-[#DFDFD8] bg-[#F7F6F2] px-4 flex items-center justify-between gap-2 font-mono-tabular text-[11px] text-[#3F3F3B]">
        {hoveredByte ? (
          <>
            <span className="truncate">
              <strong className="text-[#141413]">{hoveredByte.dir}</strong> byte[{hoveredByte.index}] ·{' '}
              <span className="text-[#1D4ED8] font-semibold">
                {byteFieldLabel(hoveredByte.index, hoveredByte.totalLen)}
              </span>
            </span>
            <span className="shrink-0">
              0x{hoveredByte.value.toString(16).toUpperCase().padStart(2, '0')} · dec {hoveredByte.value} · bin{' '}
              {hoveredByte.value.toString(2).padStart(8, '0')}
            </span>
          </>
        ) : (
          <span className="text-[#6E6E68] truncate">
            Hover any hex byte for offset, field semantics &amp; binary readout
          </span>
        )}
      </div>

      {/* Provider Error Banner (PAUSED — PROVIDER ERROR) */}
      {runStatus === 'PROVIDER_ERROR' && (
        <div
          role="alert"
          className="shrink-0 border-b border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-[12px] text-[#DC2626]"
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              PAUSED — PROVIDER ERROR
            </span>
            {onOpenSwapModel && (
              <button
                type="button"
                onClick={onOpenSwapModel}
                className="pb-tactile-btn rounded border border-[#DC2626] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
              >
                Swap Key / Model
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[#7F1D1D] leading-snug">
            {providerErrorMessage || 'Provider returned 429 or 5xx. Hash-chained checkpoint preserved.'}
          </p>
        </div>
      )}

      {/* Aborted / Incomplete Lock Banner */}
      {runStatus === 'ABORTED' && (
        <div
          role="status"
          data-testid="aborted-banner"
          className="shrink-0 border-b border-[#FDE047] bg-[#FEFCE8] px-4 py-2.5 text-[12px] text-[#A16207]"
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="flex items-center gap-1.5">
              <FileWarning className="h-4 w-4 shrink-0" />
              INCOMPLETE / NO VERDICT — Run Stopped Early
            </span>
            {onExportPartialBundle && (
              <button
                type="button"
                onClick={onExportPartialBundle}
                className="pb-tactile-btn rounded border border-[#A16207] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#A16207] cursor-pointer"
              >
                Export Partial Bundle
              </button>
            )}
          </div>
          <p className="mt-0.5 text-[11px]">
            Freeze and Verdict are locked to preserve evaluation integrity. Partial evidence remains exportable.
          </p>
        </div>
      )}

      {/* Scrollable Hash-Chained TX / RX Raw Hex Stream */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto pb-scroll divide-y divide-[#DFDFD8]">
        {chain.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <div className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
              GENESIS EVIDENCE RAIL
            </div>
            <p className="text-[13px] text-[#6E6E68] max-w-[32ch] mx-auto">
              Compile & Lock Target to seal the GENESIS block. Every TX/RX hex frame will hash-chain here.
            </p>
          </div>
        ) : (
          chain.map((entry) => {
            const isHighlighted = highlightedSeq === entry.seq;
            const diffSet = new Set(entry.diffByteIndices ?? []);
            return (
              <div
                key={`${entry.seq}-${entry.hash}`}
                ref={(el) => {
                  if (el) rowRefs.current.set(entry.seq, el);
                  else rowRefs.current.delete(entry.seq);
                }}
                onClick={() => isHighlighted && onHighlightSeq(null)}
                data-testid={`evidence-row-${entry.seq}`}
                className={`px-4 py-2.5 transition-colors duration-150 ${
                  isHighlighted
                    ? 'bg-[#FEF08A]/55 ring-1 ring-inset ring-[#141413]'
                    : 'hover:bg-[#F3F2EC]'
                }`}
              >
                {/* Row Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono-tabular text-[11px] font-bold text-[#141413]">
                      #{String(entry.seq).padStart(2, '0')}
                    </span>
                    {entry.evidenceId && entry.evidenceId !== entry.purposeTag && (
                      <span className="font-mono-tabular text-[10px] font-bold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded">
                        {entry.evidenceId}
                      </span>
                    )}
                    {entry.purposeTag && (
                      <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wide text-[#3F3F3B] bg-[#EFEFEA] px-1.5 py-0.5 rounded">
                        {entry.purposeTag}
                      </span>
                    )}
                    {entry.verdict && entry.verdict !== 'NEUTRAL' && (
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${verdictStyle(
                          entry.verdict
                        )}`}
                      >
                        {entry.verdict}
                      </span>
                    )}
                    {entry.statusName && (
                      <span className="font-mono-tabular text-[10px] text-[#6E6E68] truncate">
                        {entry.statusName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-tabular text-[10px] text-[#6E6E68]">
                      {shortHash(entry.hash, 6)}
                    </span>
                    {(entry.txBytes || entry.rxBytes) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyHex(entry);
                        }}
                        aria-label={`Copy hex for probe ${entry.seq}`}
                        title="Copy TX/RX hex"
                        className="p-1 rounded hover:bg-[#DFDFD8]/60 text-[#6E6E68] hover:text-[#141413] cursor-pointer"
                      >
                        {copiedSeq === entry.seq ? (
                          <Check className="h-3 w-3 text-[#047857]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* TX -> and RX <- Byte-Interactive Hex Rows */}
                {entry.txBytes && (
                  <div className="mt-1.5 flex items-baseline gap-2 font-mono-tabular text-[12px] tracking-[0.02em]">
                    <span className="text-[10px] font-bold text-[#1D4ED8] w-10 shrink-0">TX -&gt;</span>
                    <div className="flex flex-wrap gap-1">
                      {entry.txBytes.map((b, idx) => {
                        const isDiff = diffSet.has(idx);
                        const isSyncHover = hoveredByte?.index === idx && hoveredByte?.seq === entry.seq;
                        return (
                          <span
                            key={idx}
                            onMouseEnter={() =>
                              setHoveredByte({
                                seq: entry.seq,
                                dir: 'TX',
                                index: idx,
                                value: b,
                                totalLen: entry.txBytes!.length,
                              })
                            }
                            onMouseLeave={() => setHoveredByte(null)}
                            className={`px-1 rounded-[3px] cursor-crosshair transition-colors ${
                              isSyncHover
                                ? 'bg-[#141413] text-[#FFFFFF]'
                                : isDiff
                                ? 'bg-[#FEF08A] text-[#141413] font-semibold'
                                : 'text-[#141413]'
                            }`}
                          >
                            {b.toString(16).toUpperCase().padStart(2, '0')}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {entry.rxBytes && (
                  <div className="mt-1 flex items-baseline gap-2 font-mono-tabular text-[12px] tracking-[0.02em]">
                    <span className="text-[10px] font-bold text-[#047857] w-10 shrink-0">RX &lt;-</span>
                    <div className="flex flex-wrap gap-1">
                      {entry.rxBytes.map((b, idx) => {
                        const isSyncHover = hoveredByte?.index === idx && hoveredByte?.seq === entry.seq;
                        return (
                          <span
                            key={idx}
                            onMouseEnter={() =>
                              setHoveredByte({
                                seq: entry.seq,
                                dir: 'RX',
                                index: idx,
                                value: b,
                                totalLen: entry.rxBytes!.length,
                              })
                            }
                            onMouseLeave={() => setHoveredByte(null)}
                            className={`px-1 rounded-[3px] cursor-crosshair transition-colors ${
                              isSyncHover ? 'bg-[#141413] text-[#FFFFFF]' : 'text-[#3F3F3B]'
                            }`}
                          >
                            {b.toString(16).toUpperCase().padStart(2, '0')}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                <p className="mt-1 text-[12px] text-[#3F3F3B] leading-snug">{entry.summary}</p>

                {entry.observation && (
                  <div className="mt-1 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-1 font-mono-tabular text-[10.5px] text-[#3F3F3B] space-y-0.5">
                    <div>
                      <span className="font-semibold text-[#141413]">CHANGE:</span> {entry.observation.variableChanged}
                    </div>
                    <div>
                      <span className="font-semibold text-[#141413]">EXPECT:</span> {entry.observation.expected}
                    </div>
                  </div>
                )}

                {entry.citedEvidenceIds && entry.citedEvidenceIds.length > 0 && (
                  <div className="mt-1 font-mono-tabular text-[10px] text-[#1D4ED8]">
                    CITES: {entry.citedEvidenceIds.join(', ')}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Separate "GEMINI'S READING" Callout Card */}
      <div className="shrink-0 border-t border-[#DFDFD8] bg-[#FAFAF8] px-4 py-3">
        <div className="rounded-md border border-[#DFDFD8] bg-[#FFFFFF] p-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1D4ED8] flex items-center gap-1.5">
              <Sparkles className="h-3 w-3" />
              GEMINI&apos;S READING
            </span>
            <span className="font-mono-tabular text-[10px] font-semibold text-[#6E6E68]">
              {engineMode === 'LIVE_GEMINI' ? `LIVE GEMINI API · ${modelId}` : 'DEMO ENGINE'}
            </span>
          </div>
          <p className="text-[12px] text-[#141413] leading-relaxed">
            {latestGeminiReading ||
              'Awaiting first live socket TX/RX exchange to synthesize protocol hypothesis.'}
          </p>
        </div>

        {/* Clickable Falsification Log */}
        {refutedHypotheses.length > 0 && (
          <div className="mt-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1">
              Falsification Log (Click to Jump to Disproving Probe)
            </div>
            <div className="flex flex-col gap-1 max-h-[82px] overflow-y-auto pb-scroll">
              {refutedHypotheses.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() =>
                    h.refutedByProbeSeq !== undefined && onHighlightSeq(h.refutedByProbeSeq)
                  }
                  className="text-left rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] text-[#B91C1C] hover:border-[#B91C1C] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate">
                    <strong className="font-mono-tabular">{h.version}</strong> — {h.refutationReason}
                  </span>
                  <span className="font-mono-tabular text-[10px] font-semibold shrink-0">
                    #{h.refutedByProbeSeq}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Run Controls */}
      {!readOnly && (
        <div className="shrink-0 border-t border-[#DFDFD8] bg-[#FFFFFF] px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {(runStatus === 'RUNNING' || runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR') &&
              onPauseResume && (
                <button
                  type="button"
                  onClick={onPauseResume}
                  className="pb-tactile-btn inline-flex items-center gap-1.5 rounded border-[1.5px] border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-semibold text-[#141413] hover:bg-[#F3F2EC] cursor-pointer"
                >
                  {runStatus === 'RUNNING' ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" /> Resume
                    </>
                  )}
                </button>
              )}

            {(runStatus === 'RUNNING' || runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR') &&
              onStopRun && (
                <button
                  type="button"
                  onClick={onStopRun}
                  className="pb-tactile-btn inline-flex items-center gap-1.5 rounded border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1.5 text-[12px] font-semibold text-[#DC2626] hover:border-[#DC2626] cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" /> Stop Run
                </button>
              )}
          </div>

          {runStatus === 'COMPLETED' && onProceedToFreeze && (
            <button
              type="button"
              onClick={onProceedToFreeze}
              className="pb-tactile-btn w-full inline-flex items-center justify-center gap-1.5 rounded border-[1.5px] border-[#141413] bg-[#141413] px-4 py-2 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] cursor-pointer"
            >
              <span>Proceed to Model Freeze</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </aside>
  );
};
