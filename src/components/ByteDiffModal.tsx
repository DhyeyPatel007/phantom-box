import React from 'react';
import { X, CheckCircle2, XCircle, Sparkles } from 'lucide-react';
import type { EvalCaseDetail } from '../engine/evaluator';

interface ByteDiffModalProps {
  detail: EvalCaseDetail | null;
  onClose: () => void;
}

function renderHexBytesWithDiff(bytes: number[], reference: number[]) {
  if (bytes.length === 0) {
    return <span className="text-[#6E6E68]">—</span>;
  }
  return (
    <div className="flex flex-wrap gap-1 font-mono-tabular text-[12px]">
      {bytes.map((b, idx) => {
        const diff = reference[idx] !== b;
        return (
          <span
            key={idx}
            className={`px-1.5 py-0.5 rounded-[3px] ${
              diff ? 'bg-[#FEF08A] text-[#141413] font-bold ring-1 ring-[#A16207]/40' : 'text-[#141413]'
            }`}
          >
            {b.toString(16).toUpperCase().padStart(2, '0')}
          </span>
        );
      })}
    </div>
  );
}

export const ByteDiffModal: React.FC<ByteDiffModalProps> = ({ detail, onClose }) => {
  if (!detail) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/35 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Session #${detail.sessionId} byte diff inspector`}
    >
      <div
        className="w-full max-w-[660px] rounded-lg border-[1.5px] border-[#141413] bg-[#FFFFFF] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DFDFD8] bg-[#FAFAF8]">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-[16px] font-bold text-[#141413]">
                Held-Out Session #{detail.sessionId.toString().padStart(4, '0')}
              </h2>
              <span className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EFEFEA] text-[#3F3F3B]">
                {detail.label}
              </span>
              {detail.rareTriggerHit && (
                <span className="inline-flex items-center gap-1 rounded border border-[#BAE6FD] bg-[#F0F9FF] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#0284C7]">
                  <Sparkles className="h-3 w-3" /> 0xDEAD RARE TRIGGER
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[12px] text-[#6E6E68]">
              State before frame #{detail.failedStepIndex + 1}:{' '}
              <span className="font-mono-tabular font-semibold text-[#141413]">{detail.stateBefore}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close byte diff modal"
            className="pb-tactile-btn p-1.5 rounded border border-[#DFDFD8] bg-[#FFFFFF] text-[#3F3F3B] hover:border-[#141413] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* TX Frame */}
          <div className="rounded-md border border-[#DFDFD8] bg-[#F7F6F2] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1D4ED8] mb-1.5">
              TX -&gt; Probe Frame Sent to Target &amp; Replicas
            </div>
            <div className="flex flex-wrap gap-1 font-mono-tabular text-[12px] text-[#141413]">
              {detail.txBytes.map((b, i) => (
                <span key={i} className="px-1.5 py-0.5 rounded-[3px] bg-[#FFFFFF] border border-[#DFDFD8]">
                  {b.toString(16).toUpperCase().padStart(2, '0')}
                </span>
              ))}
            </div>
          </div>

          {/* Expected Ground-Truth RX */}
          <div className="rounded-md border border-[#DFDFD8] bg-[#FFFFFF] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1.5">
              Expected RX &lt;- Black-Box Target Ground Truth
            </div>
            <div className="flex flex-wrap gap-1 font-mono-tabular text-[12px] text-[#141413]">
              {detail.expectedRxBytes.map((b, i) => (
                <span key={i} className="px-1.5 py-0.5 rounded-[3px] bg-[#EFEFEA] font-medium">
                  {b.toString(16).toUpperCase().padStart(2, '0')}
                </span>
              ))}
            </div>
          </div>

          {/* PHANTOM-BOX Replica RX */}
          <div
            className={`rounded-md border p-3 ${
              detail.passed
                ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                : 'border-[#FECACA] bg-[#FEF2F2]/70'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#141413]">
                PHANTOM-BOX Frozen replica.py RX &lt;-
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold ${
                  detail.passed ? 'text-[#047857]' : 'text-[#B91C1C]'
                }`}
              >
                {detail.passed ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> BYTE-EXACT MATCH
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5" /> BYTE MISMATCH
                  </>
                )}
              </span>
            </div>
            {renderHexBytesWithDiff(detail.replicaRxBytes, detail.expectedRxBytes)}
          </div>

          {/* Vanilla Baseline RX */}
          <div
            className={`rounded-md border p-3 ${
              detail.baselinePassed
                ? 'border-[#DFDFD8] bg-[#FAFAF8]'
                : 'border-[#FECACA] bg-[#FEF2F2]/40'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Vanilla Gemini 1-Shot Baseline RX &lt;-
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold ${
                  detail.baselinePassed ? 'text-[#047857]' : 'text-[#B91C1C]'
                }`}
              >
                {detail.baselinePassed ? 'MATCH' : 'DIVERGED'}
              </span>
            </div>
            {renderHexBytesWithDiff(detail.baselineRxBytes, detail.expectedRxBytes)}
          </div>

          <p className="text-[12px] text-[#3F3F3B] leading-relaxed">{detail.reason}</p>
        </div>
      </div>
    </div>
  );
};
