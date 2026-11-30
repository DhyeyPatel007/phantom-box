import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Dices,
  Lock,
  Radio,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import type { ChainVerificationResult, EvidenceEntry } from '../engine/hashChain';
import type { ProtocolSpec } from '../engine/protocol';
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

interface BriefingScreenProps {
  seedWord: string;
  onChangeSeedWord: (seed: string) => void;
  probeBudget: number;
  onChangeProbeBudget: (budget: number) => void;
  runVanillaBaseline: boolean;
  onToggleVanillaBaseline: () => void;
  compiledTarget: ProtocolSpec | null;
  onCompileAndLock: () => void;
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
  seedWord,
  onChangeSeedWord,
  probeBudget,
  onChangeProbeBudget,
  runVanillaBaseline,
  onToggleVanillaBaseline,
  compiledTarget,
  onCompileAndLock,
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

  const handleCopyTarget = () => {
    if (!compiledTarget) return;
    navigator.clipboard?.writeText(compiledTarget.targetHash).catch(() => {});
    setCopiedTarget(true);
    window.setTimeout(() => setCopiedTarget(false), 1400);
  };

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left Briefing Workspace */}
      <main className="flex-1 min-w-0 overflow-y-auto pb-scroll px-6 py-6">
        <div className="max-w-[780px] mx-auto flex flex-col gap-5">
          {/* Header */}
          <div className="border-b border-[#DFDFD8] pb-4 flex items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Step 02 · Black-Box Target Compilation &amp; Briefing
              </div>
              <h1 className="mt-1 font-display text-[22px] font-bold tracking-[-0.02em] text-[#141413]">
                Seed, Compile &amp; Lock the Undocumented Protocol Binary
              </h1>
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold text-[#1D4ED8] shrink-0">
              {engineMode === 'LIVE_GEMINI' ? `LIVE · ${modelId}` : 'DEMO ENGINE'}
            </span>
          </div>

          {/* Configuration Card */}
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
                disabled={!compiledTarget}
                onClick={onStartInvestigation}
                className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-5 py-2.5 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Start Investigation</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>

          {/* Armored Vault Fingerprint Panel (appears upon Compile & Lock Target) */}
          {compiledTarget ? (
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
          ) : (
            <div className="rounded-lg border border-dashed border-[#DFDFD8] bg-[#FAFAF8] px-5 py-4 text-[13px] text-[#6E6E68]">
              Click <strong className="text-[#141413]">Compile &amp; Lock Target</strong> to hash the black-box protocol binary, seal the GENESIS block, and unlock <strong className="text-[#141413]">Start Investigation</strong>.
            </div>
          )}

          {/* Compact Lab Floor Preview */}
          {!skepticView && (
            <div className="rounded-lg border border-[#DFDFD8] pb-lab-grid px-5 py-3 flex items-end justify-around">
              <CharacterSprite
                agent={stageState.agents.reed}
                heightPx={96}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
                compact
              />
              <CharacterSprite
                agent={stageState.agents.tony}
                heightPx={96}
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
                agent={stageState.agents.doom}
                heightPx={98}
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
            compiledTarget
              ? `Target ${compiledTarget.targetHash.slice(0, 12)} locked on port :9090 with 0 bytes read. Ready to launch first framing probe.`
              : 'Waiting for target compilation to seal the GENESIS evidence block.'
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
