import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Cpu,
  Dices,
  KeyRound,
  Lock,
  Plus,
  Radio,
  RotateCcw,
  Server,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import type { BridgeFramingMode } from '../engine/bridgeClient';
import type { ChainVerificationResult, EvidenceEntry } from '../engine/hashChain';
import type { RealTargetSettings, TargetMode } from '../engine/mission';
import type { ProtocolSpec } from '../engine/protocol';
import {
  DEFAULT_MODBUS_REFEREE_TASKS,
  RefereeTaskDefinition,
} from '../engine/realReferee';
import { CharacterSprite } from '../components/CharacterSprite';
import { EvidenceRail } from '../components/EvidenceRail';

const RANDOM_SEEDS = [
  'KRONOS-7',
  'VORTEX-19',
  'HELIOS-4',
  'ORION-88',
  'CIPHER-11',
  'TESSERACT-3',
  'VALKYRIE-6',
  'QUASAR-29',
  'AEGIS-54',
  'OBSIDIAN-9',
];

export interface RealBridgeLockState {
  locked: boolean;
  targetHash: string;
  latencyMs: number | null;
  testing: boolean;
  error: string | null;
}

interface BriefingScreenProps {
  targetMode: TargetMode;
  onChangeTargetMode: (mode: TargetMode) => void;
  seedWord: string;
  onChangeSeedWord: (seed: string) => void;
  probeBudget: number;
  onChangeProbeBudget: (budget: number) => void;
  runVanillaBaseline: boolean;
  onToggleVanillaBaseline: () => void;
  compiledTarget: ProtocolSpec | null;
  onCompileAndLock: () => void;
  // Real-device configuration & bridge lock
  realSettings: RealTargetSettings;
  onChangeRealSettings: (next: RealTargetSettings) => void;
  realBridgeLock: RealBridgeLockState;
  onTestAndLockRealTarget: () => Promise<void>;
  onOpenModelModal: () => void;
  hasLiveApiKey: boolean;
  onStartInvestigation: () => void;
  engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  modelId: string;
  chain: EvidenceEntry[];
  onVerifyChain: () => ChainVerificationResult;
  stageState: StageAnimState;
  skepticView: boolean;
  reducedMotion: boolean;
  onPoke: (id: AgentId) => void;
  onPeek: (id: AgentId) => void;
}

export const BriefingScreen: React.FC<BriefingScreenProps> = ({
  targetMode,
  onChangeTargetMode,
  seedWord,
  onChangeSeedWord,
  probeBudget,
  onChangeProbeBudget,
  runVanillaBaseline,
  onToggleVanillaBaseline,
  compiledTarget,
  onCompileAndLock,
  realSettings,
  onChangeRealSettings,
  realBridgeLock,
  onTestAndLockRealTarget,
  onOpenModelModal,
  hasLiveApiKey,
  onStartInvestigation,
  engineMode,
  modelId,
  chain,
  onVerifyChain,
  stageState,
  skepticView,
  reducedMotion,
  onPoke,
  onPeek,
}) => {
  const [copiedTarget, setCopiedTarget] = useState(false);

  const handleRandomize = () => {
    const candidates = RANDOM_SEEDS.filter((s) => s !== seedWord.toUpperCase());
    const next = candidates[Math.floor(Math.random() * candidates.length)] ?? 'AETHER-9';
    onChangeSeedWord(next);
  };

  const activeTargetHash =
    targetMode === 'GENERATED'
      ? compiledTarget?.targetHash ?? ''
      : realBridgeLock.locked
      ? realBridgeLock.targetHash
      : '';

  const handleCopyTarget = () => {
    if (!activeTargetHash) return;
    navigator.clipboard?.writeText(activeTargetHash).catch(() => {});
    setCopiedTarget(true);
    window.setTimeout(() => setCopiedTarget(false), 1400);
  };

  const updateTask = (idx: number, patch: Partial<RefereeTaskDefinition>) => {
    const nextTasks = realSettings.tasks.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    onChangeRealSettings({ ...realSettings, tasks: nextTasks });
  };

  const handleAddTask = () => {
    const num = realSettings.tasks.length + 1;
    const newTask: RefereeTaskDefinition = {
      id: `custom_task_${num}`,
      label: `Custom Task ${num}`,
      promptGoal: 'a frame that queries the device and returns a valid non-error response',
      check: {
        target: 'response',
        minBytes: 4,
        description: 'len >= 4 bytes returned on fresh TCP connection',
      },
    };
    onChangeRealSettings({ ...realSettings, tasks: [...realSettings.tasks, newTask] });
  };

  const handleRemoveTask = (idx: number) => {
    if (realSettings.tasks.length <= 1) return;
    onChangeRealSettings({
      ...realSettings,
      tasks: realSettings.tasks.filter((_, i) => i !== idx),
    });
  };

  const handleResetDefaultTasks = () => {
    onChangeRealSettings({
      ...realSettings,
      tasks: DEFAULT_MODBUS_REFEREE_TASKS.map((t) => ({
        ...t,
        check: {
          ...t.check,
          byteEquals: t.check.byteEquals ? t.check.byteEquals.map((r) => ({ ...r })) : undefined,
          byteAtLeast: t.check.byteAtLeast ? t.check.byteAtLeast.map((r) => ({ ...r })) : undefined,
          uint16BE: t.check.uint16BE ? t.check.uint16BE.map((r) => ({ ...r })) : undefined,
        },
      })),
    });
  };

  const realReadyToStart =
    targetMode === 'REAL_DEVICE' &&
    realBridgeLock.locked &&
    engineMode === 'LIVE_GEMINI' &&
    hasLiveApiKey &&
    realSettings.tasks.length > 0;

  const canStart =
    targetMode === 'GENERATED' ? Boolean(compiledTarget) : realReadyToStart;

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left Briefing Workspace */}
      <main className="flex-1 min-w-0 overflow-y-auto pb-scroll px-6 py-6">
        <div className="max-w-[780px] mx-auto flex flex-col gap-5">
          {/* Header */}
          <div className="border-b border-[#DFDFD8] pb-4 flex items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Step 02 · Black-Box Target Selection &amp; Briefing
              </div>
              <h1 className="mt-1 font-display text-[22px] font-bold tracking-[-0.02em] text-[#141413]">
                {targetMode === 'GENERATED'
                  ? 'Seed, Compile & Lock the Undocumented Protocol Binary'
                  : 'Connect a Real TCP Protocol Device via Local Bridge'}
              </h1>
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold text-[#1D4ED8] shrink-0">
              {engineMode === 'LIVE_GEMINI' ? `LIVE · ${modelId}` : 'DEMO ENGINE'}
            </span>
          </div>

          {/* Target Type Selector: Generated | Real Device */}
          <div
            role="radiogroup"
            aria-label="Target type"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="radio"
              aria-checked={targetMode === 'GENERATED'}
              data-testid="target-mode-generated"
              onClick={() => onChangeTargetMode('GENERATED')}
              className={`text-left rounded-lg border-[1.5px] p-3.5 transition-colors cursor-pointer ${
                targetMode === 'GENERATED'
                  ? 'border-[#141413] bg-[#FFFFFF] shadow-xs'
                  : 'border-[#DFDFD8] bg-[#FAFAF8] hover:border-[#6E6E68]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-display text-[14px] font-bold text-[#141413]">
                  <Cpu className="h-4 w-4 text-[#1D4ED8]" />
                  Generated Protocol
                </span>
                <span className="font-mono-tabular text-[10px] font-semibold uppercase text-[#6E6E68]">
                  IN-PAGE SIM
                </span>
              </div>
              <p className="mt-1 text-[12px] text-[#6E6E68]">
                Seeded black-box binary with 10,000-session post-commit evaluator &amp; demo mode.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={targetMode === 'REAL_DEVICE'}
              data-testid="target-mode-real"
              onClick={() => onChangeTargetMode('REAL_DEVICE')}
              className={`text-left rounded-lg border-[1.5px] p-3.5 transition-colors cursor-pointer ${
                targetMode === 'REAL_DEVICE'
                  ? 'border-[#141413] bg-[#FFFFFF] shadow-xs'
                  : 'border-[#DFDFD8] bg-[#FAFAF8] hover:border-[#6E6E68]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-display text-[14px] font-bold text-[#141413]">
                  <Server className="h-4 w-4 text-[#047857]" />
                  Real Device (Bridge)
                </span>
                <span className="font-mono-tabular text-[10px] font-semibold uppercase text-[#047857]">
                  LIVE TCP
                </span>
              </div>
              <p className="mt-1 text-[12px] text-[#6E6E68]">
                Live Gemini probes a real TCP server (e.g. Modbus TCP) via local WebSocket bridge + fresh-connection Referee.
              </p>
            </button>
          </div>

          {/* Configuration Card */}
          {targetMode === 'GENERATED' ? (
            <section className="pb-card rounded-lg p-5 space-y-5">
              {/* Viewer Seed Word + Randomize */}
              <div>
                <label
                  htmlFor="seed-word-input"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1.5"
                >
                  Viewer Seed Word (Deterministically Generates Hidden Protocol Spec)
                </label>
                <div className="flex gap-2">
                  <input
                    id="seed-word-input"
                    type="text"
                    value={seedWord}
                    onChange={(e) => onChangeSeedWord(e.target.value)}
                    placeholder="e.g. KRONOS-7"
                    className="flex-1 rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3.5 py-2.5 font-mono-tabular text-[14px] font-semibold tracking-wide text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                  />
                  <button
                    type="button"
                    onClick={handleRandomize}
                    aria-label="Randomize seed word"
                    className="pb-tactile-btn inline-flex items-center gap-1.5 rounded-md border border-[#DFDFD8] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] font-semibold text-[#141413] hover:border-[#141413] hover:bg-[#F3F2EC] cursor-pointer"
                  >
                    <Dices className="h-4 w-4 text-[#1D4ED8]" />
                    <span>Randomize</span>
                  </button>
                </div>
                <p className="mt-1.5 text-[12px] text-[#6E6E68]">
                  Every unique seed generates a distinct 2-byte magic preamble, rolling-XOR + bit-rotation checksum, challenge nonce mask, elevation key, and hidden <code className="font-mono-tabular">0xDEAD</code> rare trigger.
                </p>
              </div>

              {/* Probe Budget Slider (20–150, default 60) */}
              <div className="pt-2 border-t border-[#DFDFD8]">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="probe-budget-slider"
                    className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] flex items-center gap-1.5"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    Probe Budget
                  </label>
                  <span className="font-mono-tabular text-[14px] font-bold text-[#141413]">
                    {probeBudget} probes
                  </span>
                </div>
                <input
                  id="probe-budget-slider"
                  type="range"
                  min={20}
                  max={150}
                  step={2}
                  value={probeBudget}
                  onChange={(e) => onChangeProbeBudget(Number(e.target.value))}
                  className="w-full accent-[#141413] cursor-pointer"
                />
                <div className="mt-1 flex items-center justify-between font-mono-tabular text-[11px] text-[#6E6E68]">
                  <span>20 (tight — may miss rare trigger)</span>
                  <span>60 (default)</span>
                  <span>150 (exhaustive)</span>
                </div>
              </div>

              {/* Run Live Vanilla Baseline Toggle (default ON) */}
              <div className="pt-3 border-t border-[#DFDFD8] flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-semibold text-[#141413]">
                    Run Live Vanilla Baseline
                  </div>
                  <p className="text-[12px] text-[#6E6E68]">
                    Benchmarks a matched 1-shot Vanilla Gemini baseline (same model, same budget, same 10,000 held-out sessions).
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={runVanillaBaseline}
                  aria-label="Run Live Vanilla Baseline"
                  onClick={onToggleVanillaBaseline}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                    runVanillaBaseline
                      ? 'border-[#141413] bg-[#141413]'
                      : 'border-[#DFDFD8] bg-[#EFEFEA]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-[#FFFFFF] shadow transition-transform mt-[3px] ${
                      runVanillaBaseline ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>

              {/* Compile & Lock Target CTA */}
              <div className="pt-3 border-t border-[#DFDFD8] flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onCompileAndLock}
                  className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-semibold text-[#141413] hover:bg-[#F3F2EC] cursor-pointer"
                >
                  <Lock className="h-4 w-4" />
                  <span>{compiledTarget ? 'Re-Compile & Lock Target' : 'Compile & Lock Target'}</span>
                </button>

                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartInvestigation}
                  className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-5 py-2.5 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>Start Investigation</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          ) : (
            <section className="pb-card rounded-lg p-5 space-y-5">
              {/* Local Setup Command Box */}
              <div className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] p-3.5 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                  Local Bridge &amp; Demo Device (Zero External Dependencies)
                </div>
                <div className="font-mono-tabular text-[11.5px] text-[#141413] space-y-1">
                  <div>
                    <span className="text-[#6E6E68]">1. Demo device: </span>
                    <code>python3 bridge/modbus_server.py</code>
                  </div>
                  <div>
                    <span className="text-[#6E6E68]">2. TCP bridge:  </span>
                    <code>node bridge/bridge.mjs</code>
                  </div>
                </div>
              </div>

              {/* Bridge & TCP Target Connection Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label
                    htmlFor="bridge-url-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1"
                  >
                    Local Bridge WebSocket URL
                  </label>
                  <input
                    id="bridge-url-input"
                    type="text"
                    value={realSettings.bridgeUrl}
                    onChange={(e) =>
                      onChangeRealSettings({ ...realSettings, bridgeUrl: e.target.value })
                    }
                    placeholder="ws://127.0.0.1:8765"
                    className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[13px] text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label
                    htmlFor="real-host-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1"
                  >
                    Device Host
                  </label>
                  <input
                    id="real-host-input"
                    type="text"
                    value={realSettings.host}
                    onChange={(e) =>
                      onChangeRealSettings({ ...realSettings, host: e.target.value })
                    }
                    placeholder="127.0.0.1"
                    className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[13px] text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="real-port-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1"
                  >
                    Port
                  </label>
                  <input
                    id="real-port-input"
                    type="number"
                    min={1}
                    max={65535}
                    value={realSettings.port}
                    onChange={(e) =>
                      onChangeRealSettings({
                        ...realSettings,
                        port: Math.max(1, Math.min(65535, Number(e.target.value) || 1502)),
                      })
                    }
                    className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[13px] text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="real-framing-select"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1"
                  >
                    TCP Response Framing
                  </label>
                  <select
                    id="real-framing-select"
                    value={realSettings.framing}
                    onChange={(e) =>
                      onChangeRealSettings({
                        ...realSettings,
                        framing: e.target.value as BridgeFramingMode,
                      })
                    }
                    className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[12px] text-[#141413]"
                  >
                    <option value="auto">auto (length-prefixed + 120ms idle)</option>
                    <option value="mbap">mbap (strict 7-byte header + length)</option>
                    <option value="idle">idle (arbitrary binary stream)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="real-timeout-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1"
                  >
                    Per-Probe Read Timeout (ms)
                  </label>
                  <input
                    id="real-timeout-input"
                    type="number"
                    min={200}
                    max={15000}
                    step={200}
                    value={realSettings.readTimeoutMs}
                    onChange={(e) =>
                      onChangeRealSettings({
                        ...realSettings,
                        readTimeoutMs: Math.max(
                          200,
                          Math.min(15000, Number(e.target.value) || 3000)
                        ),
                      })
                    }
                    className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[12px] text-[#141413]"
                  />
                </div>
              </div>

              {/* Probe Budget Slider */}
              <div className="pt-2 border-t border-[#DFDFD8]">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="real-probe-budget-slider"
                    className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] flex items-center gap-1.5"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    Live Probe Budget
                  </label>
                  <span className="font-mono-tabular text-[14px] font-bold text-[#141413]">
                    {probeBudget} probes
                  </span>
                </div>
                <input
                  id="real-probe-budget-slider"
                  type="range"
                  min={20}
                  max={150}
                  step={2}
                  value={probeBudget}
                  onChange={(e) => onChangeProbeBudget(Number(e.target.value))}
                  className="w-full accent-[#141413] cursor-pointer"
                />
              </div>

              {/* Configurable Referee Task List */}
              <div className="pt-3 border-t border-[#DFDFD8] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                      Real-Device Referee Tasks ({realSettings.tasks.length} blind goals · fresh TCP per task)
                    </div>
                    <p className="text-[11.5px] text-[#6E6E68]">
                      The AI model sees ONLY each task&apos;s goal text — never the protocol name or check rule.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleAddTask}
                      className="inline-flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDefaultTasks}
                      className="inline-flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#3F3F3B] hover:border-[#141413] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Defaults
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {realSettings.tasks.map((task, idx) => (
                    <div
                      key={`${task.id}-${idx}`}
                      className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] p-3 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          aria-label={`Task ${idx + 1} ID`}
                          value={task.id}
                          onChange={(e) => updateTask(idx, { id: e.target.value })}
                          className="w-[150px] rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2 py-1 font-mono-tabular text-[11.5px] font-semibold text-[#141413]"
                        />
                        <input
                          type="text"
                          aria-label={`Task ${idx + 1} Label`}
                          value={task.label}
                          onChange={(e) => updateTask(idx, { label: e.target.value })}
                          className="flex-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2 py-1 text-[12px] font-medium text-[#141413]"
                        />
                        <button
                          type="button"
                          disabled={realSettings.tasks.length <= 1}
                          onClick={() => handleRemoveTask(idx)}
                          aria-label={`Remove task ${task.id}`}
                          className="p-1 text-[#6E6E68] hover:text-[#B91C1C] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        aria-label={`Task ${idx + 1} Goal`}
                        value={task.promptGoal}
                        onChange={(e) => updateTask(idx, { promptGoal: e.target.value })}
                        placeholder="Protocol-blind goal description shown to model"
                        className="w-full rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2.5 py-1.5 text-[11.5px] text-[#3F3F3B]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[10.5px] text-[#6E6E68]">
                        <span>Check: {task.check.description}</span>
                        {task.verifyFollowUpHex && (
                          <span className="text-[#1D4ED8]">
                            Verify read-back: {task.verifyFollowUpHex}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Honest Live-Key Requirement Banner (Zero Silent Demo Fallback) */}
              {(engineMode !== 'LIVE_GEMINI' || !hasLiveApiKey) && (
                <div className="rounded-md border border-[#F59E0B] bg-[#FFFBEB] p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-[12px] text-[#92400E]">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>Live Gemini API Key required.</strong> Real-Device mode never falls back silently to the Demo Engine.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenModelModal}
                    className="pb-tactile-btn inline-flex items-center gap-1.5 rounded border border-[#92400E] bg-[#FFFFFF] px-3 py-1.5 text-[11.5px] font-semibold text-[#92400E] hover:bg-[#FEF3C7] cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Connect Gemini Key
                  </button>
                </div>
              )}

              {/* Bridge Test Error */}
              {realBridgeLock.error && (
                <div
                  data-testid="bridge-error-banner"
                  className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] text-[#B91C1C]"
                >
                  <strong>Bridge / Target Error:</strong> {realBridgeLock.error}
                </div>
              )}

              {/* Test Bridge & Start Real Investigation CTAs */}
              <div className="pt-3 border-t border-[#DFDFD8] flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-testid="test-lock-bridge-btn"
                  disabled={realBridgeLock.testing}
                  onClick={() => {
                    onTestAndLockRealTarget();
                  }}
                  className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-semibold text-[#141413] hover:bg-[#F3F2EC] disabled:opacity-50 cursor-pointer"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {realBridgeLock.testing
                      ? 'Testing Bridge & TCP Device…'
                      : realBridgeLock.locked
                      ? 'Re-Test Bridge & Lock Target'
                      : 'Test Bridge & Lock Target'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="start-real-investigation-btn"
                  disabled={!canStart}
                  onClick={onStartInvestigation}
                  className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-5 py-2.5 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>Start Live Device Investigation</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {/* Armored Vault Fingerprint Panel (Generated OR Real Bridge Locked) */}
          {targetMode === 'GENERATED' && compiledTarget ? (
            <section
              data-testid="vault-fingerprint-card"
              className="pb-card-structural rounded-lg p-5 bg-[#FFFFFF] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[#B91C1C]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    SOURCE DELETED
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[#047857]">
                    <Radio className="h-3.5 w-3.5" />
                    PORT :9090 — 0 BYTES READ
                  </span>
                </div>
                <span className="font-mono-tabular text-[11px] font-semibold text-[#6E6E68]">
                  SEED &ldquo;{compiledTarget.seedWord}&rdquo;
                </span>
              </div>

              <div className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                    TARGET SHA-256 FINGERPRINT (SEALED IN VAULT)
                  </div>
                  <div className="mt-1 font-mono-tabular text-[12px] font-semibold text-[#141413] break-all">
                    {compiledTarget.targetHash}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyTarget}
                  aria-label="Copy TARGET SHA-256 hash"
                  className="pb-tactile-btn shrink-0 inline-flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
                >
                  {copiedTarget ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#047857]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
              </div>

              <p className="text-[12px] text-[#3F3F3B]">
                Ground-truth protocol specification is sealed inside the Evaluator Vault. Agents can interact solely through live binary frames on port :9090.
              </p>
            </section>
          ) : targetMode === 'REAL_DEVICE' && realBridgeLock.locked ? (
            <section
              data-testid="real-target-locked-card"
              className="pb-card-structural rounded-lg p-5 bg-[#FFFFFF] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[#047857]">
                    <Radio className="h-3.5 w-3.5" />
                    BRIDGE LIVE · {realSettings.host}:{realSettings.port}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[#B91C1C]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    HINTS: 0 (PROTOCOL BLIND)
                  </span>
                </div>
                {realBridgeLock.latencyMs !== null && (
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#047857]">
                    TCP connect {realBridgeLock.latencyMs} ms
                  </span>
                )}
              </div>

              <div className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                    REAL-DEVICE COMMITMENT SHA-256 (GENESIS SEALED)
                  </div>
                  <div className="mt-1 font-mono-tabular text-[12px] font-semibold text-[#141413] break-all">
                    {realBridgeLock.targetHash}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyTarget}
                  aria-label="Copy TARGET SHA-256 hash"
                  className="pb-tactile-btn shrink-0 inline-flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
                >
                  {copiedTarget ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#047857]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
              </div>
              <p className="text-[12px] text-[#3F3F3B]">
                Live TCP socket verified through <code className="font-mono-tabular">{realSettings.bridgeUrl}</code>. Every TX/RX frame is logged into the SHA-256 evidence chain and verified on fresh connections by the Referee.
              </p>
            </section>
          ) : (
            <div className="rounded-lg border border-dashed border-[#DFDFD8] bg-[#FAFAF8] px-5 py-4 text-[13px] text-[#6E6E68]">
              {targetMode === 'GENERATED' ? (
                <>
                  Click <strong className="text-[#141413]">Compile &amp; Lock Target</strong> to hash the black-box protocol binary, seal the GENESIS block, and unlock <strong className="text-[#141413]">Start Investigation</strong>.
                </>
              ) : (
                <>
                  Start your local device and bridge, then click <strong className="text-[#141413]">Test Bridge &amp; Lock Target</strong> to verify the raw TCP connection and seal the GENESIS block.
                </>
              )}
            </div>
          )}

          {/* Compact Lab Floor Preview */}
          {!skepticView && (
            <div className="rounded-lg border border-[#DFDFD8] pb-lab-grid px-5 py-3 flex items-end justify-around">
              <CharacterSprite
                agent={stageState.agents.doom}
                heightPx={98}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
                compact
              />
              <CharacterSprite
                agent={stageState.agents.thor}
                heightPx={100}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
                compact
              />
              <CharacterSprite
                agent={stageState.agents.reed}
                heightPx={96}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
                compact
              />
            </div>
          )}
        </div>
      </main>

      {/* Right Pinned GENESIS Evidence Rail */}
      <div className="w-[420px] xl:w-[460px] shrink-0 h-full">
        <EvidenceRail
          chain={chain}
          hypotheses={[]}
          engineMode={engineMode}
          modelId={modelId}
          latestGeminiReading={
            targetMode === 'GENERATED'
              ? compiledTarget
                ? `Target ${compiledTarget.targetHash.slice(0, 12)} locked on port :9090 with 0 bytes read. Ready to launch first framing probe.`
                : 'Waiting for target compilation to seal the GENESIS evidence block.'
              : realBridgeLock.locked
              ? `Real device ${realSettings.host}:${realSettings.port} verified over ${realSettings.bridgeUrl}. ${realSettings.tasks.length} blind tasks armed; HINTS: 0.`
              : 'Waiting for Bridge & TCP target verification to seal the GENESIS evidence block.'
          }
          highlightedSeq={null}
          onHighlightSeq={() => {}}
          onVerifyChain={onVerifyChain}
          runStatus="IDLE"
          providerErrorMessage={null}
          readOnly
        />
      </div>
    </div>
  );
};
