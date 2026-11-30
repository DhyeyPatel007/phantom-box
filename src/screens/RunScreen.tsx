import React from 'react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import type { HypothesisRecord } from '../engine/discoveryPlan';
import type { ChainVerificationResult, EvidenceEntry } from '../engine/hashChain';
import type { FsmState } from '../engine/protocol';
import { LabStage } from '../components/LabStage';
import { FsmGraphCard } from '../components/FsmGraphCard';
import { HypothesisCard } from '../components/HypothesisCard';
import { EvidenceRail } from '../components/EvidenceRail';

interface RunScreenProps {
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
      {/* Left Workspace: Lab Stage + Live SVG FSM Graph + Versioned Hypothesis Card */}
      <main className="flex-1 min-w-0 overflow-y-auto pb-scroll px-5 py-4 space-y-4">
        <LabStage
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          activeFsmState={activeFsmState}
          probesSent={probesSent}
          probeBudget={probeBudget}
          frozen={false}
          onPoke={onPoke}
          onPeek={onPeek}
        />

        <FsmGraphCard
          discoveredStates={discoveredStates}
          activeState={activeFsmState}
          rareTriggerDiscovered={rareTriggerDiscovered}
        />

        <HypothesisCard
          hypotheses={hypotheses}
          onSelectRefutedProbe={(seq) => onHighlightSeq(seq)}
        />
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
