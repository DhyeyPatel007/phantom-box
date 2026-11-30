import React, { useState } from 'react';
import { Check, ChevronDown, Copy, EyeOff, Eye, Gauge, Lock, PauseCircle, Sparkles } from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import { shortHash } from '../engine/crypto';

export type ScreenId = 'connect' | 'briefing' | 'run' | 'freeze' | 'verdict';

interface TopBarProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  canVisit: Record<ScreenId, boolean>;
  stageState: StageAnimState;
  onInspectAgent: (id: AgentId) => void;
  engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  modelId: string;
  providerConnected: boolean;
  providerError: string | null;
  onOpenModelModal: () => void;
  logHeadHash: string;
  skepticView: boolean;
  onToggleSkepticView: () => void;
  pacing: '1x' | '0.5x';
  onTogglePacing: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  replayMode: boolean;
}

const STEPS: Array<{ id: ScreenId; num: number; label: string }> = [
  { id: 'connect', num: 1, label: 'Connect' },
  { id: 'briefing', num: 2, label: 'Briefing' },
  { id: 'run', num: 3, label: 'Run' },
  { id: 'freeze', num: 4, label: 'Freeze' },
  { id: 'verdict', num: 5, label: 'Verdict' },
];

const MINI_AGENTS: Array<{ id: AgentId; initial: string; color: string; name: string }> = [
  { id: 'thor', initial: 'Th', color: '#3B5978', name: 'Thor' },
  { id: 'tony', initial: 'To', color: '#B91C1C', name: 'Tony' },
  { id: 'reed', initial: 'Re', color: '#1D4ED8', name: 'Reed' },
  { id: 'doom', initial: 'Do', color: '#166534', name: 'Doom' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeScreen,
  onNavigate,
  canVisit,
  stageState,
  onInspectAgent,
  engineMode,
  modelId,
  providerConnected,
  providerError,
  onOpenModelModal,
  logHeadHash,
  skepticView,
  onToggleSkepticView,
  pacing,
  onTogglePacing,
  reducedMotion,
  onToggleReducedMotion,
  replayMode,
}) => {
  const [copiedHash, setCopiedHash] = useState(false);

  const handleCopyHash = () => {
    if (!logHeadHash) return;
    navigator.clipboard?.writeText(logHeadHash).catch(() => {});
    setCopiedHash(true);
    window.setTimeout(() => setCopiedHash(false), 1500);
  };

  return (
    <header className="h-[52px] shrink-0 border-b border-[#DFDFD8] bg-[#FFFFFF] px-4 flex items-center justify-between gap-3 z-30">
      {/* Left: Wordmark + 4 mini character status badges */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('connect')}
          className="font-display text-[15px] font-bold tracking-[-0.02em] text-[#141413] whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer"
        >
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] border-[1.5px] border-[#141413] bg-[#141413] text-[10px] font-bold text-[#FFFFFF]">
            PB
          </span>
          PHANTOM-BOX
        </button>

        <div className="h-4 w-px bg-[#DFDFD8] shrink-0" aria-hidden="true" />

        <div className="hidden xl:flex items-center gap-1" aria-label="Agent quick status">
          {MINI_AGENTS.map((a) => {
            const telemetry = stageState.agents[a.id];
            const active =
              telemetry.animation !== 'agent_idle' && telemetry.animation !== 'frozen_locked';
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onInspectAgent(a.id)}
                title={`${a.name} · ${telemetry.liveAction}`}
                aria-label={`Inspect ${a.name}: ${telemetry.liveAction}`}
                className="pb-tactile-btn flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-1.5 py-0.5 text-[10px] font-semibold text-[#141413] hover:border-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: active ? a.color : '#A8A8A0',
                  }}
                />
                <span>{a.initial}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Center: Interactive 5-Step Stepper */}
      <nav aria-label="Workbench workflow steps" className="flex items-center gap-0.5 shrink-0">
        {STEPS.map((step, idx) => {
          const isCurrent = activeScreen === step.id;
          const allowed = canVisit[step.id];
          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                disabled={!allowed}
                onClick={() => allowed && onNavigate(step.id)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`pb-tactile-btn px-2 py-1 rounded text-[12px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 ${
                  isCurrent
                    ? 'bg-[#141413] text-[#FFFFFF]'
                    : allowed
                    ? 'text-[#3F3F3B] hover:bg-[#F3F2EC] hover:text-[#141413] cursor-pointer'
                    : 'text-[#A8A8A0] cursor-not-allowed'
                }`}
              >
                <span className="font-mono-tabular text-[11px] opacity-75">{step.num}</span>
                <span>{step.label}</span>
              </button>
              {idx < STEPS.length - 1 && (
                <span className="text-[#DFDFD8] text-[11px] select-none" aria-hidden="true">
                  ·
                </span>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* Right: Telemetry Chips & Lab Toggles */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Clickable Model Connector Chip */}
        <button
          type="button"
          onClick={onOpenModelModal}
          aria-label="Configure or swap AI model connector"
          className={`pb-tactile-btn flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            providerError
              ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#DC2626]'
              : 'border-[#DFDFD8] bg-[#FAFAF8] text-[#141413] hover:border-[#141413]'
          }`}
        >
          <span
            className="h-2 w-2 rounded-full shrink-0"
            style={{
              backgroundColor: providerError
                ? '#DC2626'
                : engineMode === 'LIVE_GEMINI' && providerConnected
                ? '#059669'
                : '#1D4ED8',
            }}
          />
          <span className="font-mono-tabular max-w-[132px] truncate">
            {engineMode === 'LIVE_GEMINI' ? modelId : 'DEMO ENGINE'}
          </span>
          <ChevronDown className="h-3 w-3 text-[#6E6E68]" />
        </button>

        {/* HINTS: 0 Locked Badge */}
        <div
          title="Zero hints policy: Agents receive zero source code or protocol hints"
          className="hidden lg:flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-1 text-[11px] font-mono-tabular font-semibold text-[#141413] whitespace-nowrap shrink-0"
        >
          <Lock className="h-3 w-3 text-[#6E6E68]" />
          <span>HINTS: 0</span>
        </div>

        {/* Live LOG HEAD SHA-256 Chip */}
        <button
          type="button"
          onClick={handleCopyHash}
          title={`Evidence Log Head SHA-256: ${logHeadHash || 'GENESIS'} (click to copy)`}
          aria-label="Copy evidence log head SHA-256 hash"
          className="hidden xl:flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-1 text-[11px] font-mono-tabular text-[#3F3F3B] hover:border-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="text-[#6E6E68]">HEAD</span>
          <span className="font-semibold text-[#141413]">{shortHash(logHeadHash, 7)}</span>
          {copiedHash ? (
            <Check className="h-3 w-3 text-[#047857]" />
          ) : (
            <Copy className="h-3 w-3 text-[#6E6E68]" />
          )}
        </button>

        {/* Skeptic View Toggle */}
        <button
          type="button"
          onClick={onToggleSkepticView}
          aria-pressed={skepticView}
          title="Skeptic View: hide stage characters while preserving 100% of cryptographic evidence"
          className={`pb-tactile-btn flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            skepticView
              ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
              : 'border-[#DFDFD8] bg-[#FFFFFF] text-[#3F3F3B] hover:border-[#141413]'
          }`}
        >
          {skepticView ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          <span>Skeptic</span>
        </button>

        {/* 1x / 0.5x Pacing Toggle */}
        <button
          type="button"
          onClick={onTogglePacing}
          aria-label={`Toggle pacing speed, currently ${pacing}`}
          title="Toggle live investigation pacing (1x normal / 0.5x inspection)"
          className="pb-tactile-btn flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2 py-1 text-[11px] font-mono-tabular font-semibold text-[#3F3F3B] hover:border-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Gauge className="h-3 w-3 text-[#6E6E68]" />
          <span>{pacing}</span>
        </button>

        {/* Reduced Motion Toggle */}
        <button
          type="button"
          onClick={onToggleReducedMotion}
          aria-pressed={reducedMotion}
          title="Reduced Motion: disable spatial animations and render static state badges"
          className={`pb-tactile-btn flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            reducedMotion
              ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
              : 'border-[#DFDFD8] bg-[#FFFFFF] text-[#3F3F3B] hover:border-[#141413]'
          }`}
        >
          {reducedMotion ? <PauseCircle className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
          <span className="hidden xl:inline">{reducedMotion ? 'Motion Off' : 'Motion'}</span>
        </button>

        {/* LIVE / REPLAY Badge */}
        <span
          data-testid="live-replay-badge"
          className={`rounded border px-2 py-1 text-[10px] font-mono-tabular font-bold tracking-[0.06em] whitespace-nowrap shrink-0 ${
            replayMode
              ? 'border-[#F59E0B] bg-[#FFFBEB] text-[#92400E]'
              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
          }`}
        >
          {replayMode ? 'REPLAY' : 'LIVE'}
        </span>
      </div>
    </header>
  );
};
