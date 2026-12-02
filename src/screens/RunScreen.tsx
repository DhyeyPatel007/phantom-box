import React from 'react';
import { CheckCircle2, Clock, Radio } from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import type { HypothesisRecord } from '../engine/discoveryPlan';
import type { ChainVerificationResult, EvidenceEntry } from '../engine/hashChain';
import type { TargetMode } from '../engine/mission';
import type { FsmState } from '../engine/protocol';
import type { RefereeTaskDefinition } from '../engine/realReferee';
import { LabStage } from '../components/LabStage';
import { FsmGraphCard } from '../components/FsmGraphCard';
import { HypothesisCard } from '../components/HypothesisCard';
import { EvidenceRail } from '../components/EvidenceRail';

interface RunScreenProps {
  targetMode: TargetMode;
  targetLabel?: string;
  realTasks?: RefereeTaskDefinition[];
  committedFrames?: Record<string, string>;
  stageState: StageAnimState;
  skepticView: boolean;
  reducedMotion: boolean;
  activeFsmState: FsmState;
  discoveredStates: FsmState[];
  rareTriggerDiscovered: boolean;
  probesSent: number;
  probeBudget: number;
  hypotheses: HypothesisRecord[];
  chain: EvidenceEntry[];
  engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  modelId: string;
  latestGeminiReading: string;
  highlightedSeq: number | null;
  onHighlightSeq: (seq: number | null) => void;
  onVerifyChain: () => ChainVerificationResult;
  runStatus: 'IDLE' | 'RUNNING' | 'PAUSED' | 'PROVIDER_ERROR' | 'COMPLETED' | 'ABORTED';
  providerErrorMessage: string | null;
  onPauseResume: () => void;
  onStopRun: () => void;
  onProceedToFreeze: () => void;
  onOpenSwapModel: () => void;
  onExportPartialBundle: () => void;
  onPoke: (id: AgentId) => void;
  onPeek: (id: AgentId) => void;
}

export const RunScreen: React.FC<RunScreenProps> = ({
  targetMode,
  targetLabel,
  realTasks = [],
  committedFrames = {},
  stageState,
  skepticView,
  reducedMotion,
  activeFsmState,
  discoveredStates,
  rareTriggerDiscovered,
  probesSent,
  probeBudget,
  hypotheses,
  chain,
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
  onPoke,
  onPeek,
}) => {
  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left Workspace: Lab Stage + Live SVG FSM Graph / Real-Device Task Ledger */}
      <main className="flex-1 min-w-0 overflow-y-auto pb-scroll px-5 py-4 space-y-4">
        <LabStage
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          activeFsmState={activeFsmState}
          probesSent={probesSent}
          probeBudget={probeBudget}
          targetMode={targetMode}
          targetLabel={targetLabel}
          frozen={false}
          onPoke={onPoke}
          onPeek={onPeek}
        />

        {targetMode === 'GENERATED' ? (
          <>
            <FsmGraphCard
              discoveredStates={discoveredStates}
              activeState={activeFsmState}
              rareTriggerDiscovered={rareTriggerDiscovered}
            />

            <HypothesisCard
              hypotheses={hypotheses}
              onSelectRefutedProbe={(seq) => onHighlightSeq(seq)}
            />
          </>
        ) : (
          <section className="pb-card rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#047857]" />
                <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                  Real-Device Blind Goal Tasks ({targetLabel})
                </h2>
              </div>
              <span className="font-mono-tabular text-[11px] font-semibold text-[#6E6E68]">
                {Object.values(committedFrames).filter(Boolean).length}/{realTasks.length} committed
              </span>
            </div>
            <p className="text-[12px] text-[#6E6E68]">
              Live Gemini probes the real TCP device through the local bridge with zero protocol hints. When ready, the model commits one hex frame per task for fresh-connection Referee verification.
            </p>
            <div className="divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8] bg-[#FAFAF8]">
              {realTasks.map((task) => {
                const frame = committedFrames[task.id];
                const isCommitted = typeof frame === 'string' && frame.trim().length > 0;
                return (
                  <div key={task.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {isCommitted ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#047857] shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-[#6E6E68] shrink-0" />
                        )}
                        <span className="font-mono-tabular text-[12px] font-bold text-[#141413]">
                          {task.id}
                        </span>
                        <span className="text-[12px] text-[#3F3F3B] truncate">{task.label}</span>
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#6E6E68]">{task.promptGoal}</div>
                      {isCommitted && (
                        <div className="mt-1 font-mono-tabular text-[11px] font-semibold text-[#1D4ED8] break-all">
                          COMMITTED: {frame}
                        </div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
                        isCommitted
                          ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                          : 'bg-[#EFEFEA] text-[#6E6E68] border border-[#DFDFD8]'
                      }`}
                    >
                      {isCommitted ? 'COMMITTED' : 'PENDING'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Right Pinned Evidence Rail (Always Visible) */}
      <div className="w-[450px] xl:w-[500px] shrink-0 h-full">
        <EvidenceRail
          chain={chain}
          hypotheses={hypotheses}
          engineMode={engineMode}
          modelId={modelId}
          latestGeminiReading={latestGeminiReading}
          highlightedSeq={highlightedSeq}
          onHighlightSeq={onHighlightSeq}
          onVerifyChain={onVerifyChain}
          runStatus={runStatus}
          providerErrorMessage={providerErrorMessage}
          onPauseResume={onPauseResume}
          onStopRun={onStopRun}
          onProceedToFreeze={onProceedToFreeze}
          onOpenSwapModel={onOpenSwapModel}
          onExportPartialBundle={onExportPartialBundle}
        />
      </div>
    </div>
  );
};
