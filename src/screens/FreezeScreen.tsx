import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import { shortHash } from '../engine/crypto';
import type { EvalSummary } from '../engine/evaluator';
import type { TargetMode } from '../engine/mission';
import type {
  RefereeScorecard,
  RefereeTaskDefinition,
  RefereeTaskResult,
} from '../engine/realReferee';
import { CharacterSprite } from '../components/CharacterSprite';
import { HeatmapCanvas } from '../components/HeatmapCanvas';

interface FreezeScreenProps {
  targetMode: TargetMode;
  targetLabel?: string;
  gatekeeper: {
    unexplainedProbes: number;
    hypothesesConsistent: boolean;
    replayMatched: number;
    replayTotal: number;
    replayRate: number;
  };
  isFrozen: boolean;
  onTriggerFreeze: () => void;
  targetHash: string;
  replicaHash: string;
  specHash: string;
  freezeTimestamp: string | null;
  postCommitSeed: string | null;
  evalRunning: boolean;
  evalSummary: EvalSummary | null;
  phantomCells: Uint8Array;
  baselineCells: Uint8Array;
  heatmapTick: number;
  runVanillaBaseline: boolean;
  onSelectSession: (sessionId: number) => void;
  // Real-Device Referee props
  realTasks?: RefereeTaskDefinition[];
  committedFrames?: Record<string, string>;
  realTaskProgress?: RefereeTaskResult[];
  realScorecard?: RefereeScorecard | null;
  realRefereeError?: string | null;
  onProceedToVerdict: () => void;
  stageState: StageAnimState;
  skepticView: boolean;
  reducedMotion: boolean;
  onPoke: (id: AgentId) => void;
  onPeek: (id: AgentId) => void;
}

export const FreezeScreen: React.FC<FreezeScreenProps> = ({
  targetMode,
  targetLabel,
  gatekeeper,
  isFrozen,
  onTriggerFreeze,
  targetHash,
  replicaHash,
  specHash,
  freezeTimestamp,
  postCommitSeed,
  evalRunning,
  evalSummary,
  phantomCells,
  baselineCells,
  heatmapTick,
  runVanillaBaseline,
  onSelectSession,
  realTasks = [],
  committedFrames = {},
  realTaskProgress = [],
  realScorecard = null,
  realRefereeError = null,
  onProceedToVerdict,
  stageState,
  skepticView,
  reducedMotion,
  onPoke,
  onPeek,
}) => {
  const [copiedChip, setCopiedChip] = useState<string | null>(null);

  const handleCopy = (label: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedChip(label);
    window.setTimeout(() => setCopiedChip(null), 1400);
  };

  const completed = evalSummary?.completed ?? 0;
  const total = evalSummary?.total ?? 10_000;
  const evalDone =
    targetMode === 'GENERATED'
      ? completed >= total && evalSummary !== null && evalSummary.verdict !== 'PENDING'
      : realScorecard !== null && !evalRunning;

  const committedCount = realTasks.filter(
    (t) => typeof committedFrames[t.id] === 'string' && committedFrames[t.id].trim().length > 0
  ).length;

  const checklist =
    targetMode === 'GENERATED'
      ? [
          {
            label: '0 unexplained probes',
            detail: `${gatekeeper.unexplainedProbes} unexplained out of ${gatekeeper.replayTotal} logged`,
            ok: gatekeeper.unexplainedProbes === 0,
          },
          {
            label: 'All hypotheses consistent',
            detail: gatekeeper.hypothesesConsistent
              ? 'Active H2 v3 consistent with every falsified record'
              : 'Unresolved hypothesis conflict',
            ok: gatekeeper.hypothesesConsistent,
          },
          {
            label: '100% replay match on logged probes',
            detail: `${gatekeeper.replayMatched}/${gatekeeper.replayTotal} (${gatekeeper.replayRate.toFixed(1)}%) deterministic match`,
            ok: gatekeeper.replayRate === 100 && gatekeeper.replayTotal > 0,
          },
        ]
      : [
          {
            label: 'Protocol-blind live discovery completed',
            detail: `${gatekeeper.replayTotal} live TCP frames hash-chained against ${targetLabel}`,
            ok: gatekeeper.replayTotal > 0,
          },
          {
            label: 'Task frames committed before Referee',
            detail: `${committedCount}/${realTasks.length} tasks have committed hex frames (missing = FAIL)`,
            ok: committedCount === realTasks.length && realTasks.length > 0,
          },
          {
            label: 'Fresh-connection Referee isolation',
            detail: 'Each task executes on a brand-new TCP connection via local bridge',
            ok: true,
          },
        ];

  return (
    <main className="flex-1 overflow-y-auto pb-scroll px-6 py-5">
      <div className="mx-auto max-w-[1260px] space-y-5">
        {/* Top Row: Heading + Doom Gatekeeper + MODEL FREEZE Slam Seal */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#DFDFD8] pb-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
              {targetMode === 'GENERATED'
                ? 'Step 04 · Cryptographic Model Freeze & 10,000-Session Post-Commit Audit'
                : `Step 04 · Cryptographic Model Freeze & Real-Device Referee (${targetLabel})`}
            </div>
            <h1 className="mt-1 font-display text-[22px] font-bold tracking-[-0.02em] text-[#141413]">
              {targetMode === 'GENERATED'
                ? 'Freeze replica.py & Run Unseen Held-Out Evaluation'
                : 'Freeze Committed Frames & Run Fresh-Connection Referee'}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isFrozen ? (
              <button
                type="button"
                data-testid="slam-freeze-btn"
                onClick={onTriggerFreeze}
                className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-5 py-2.5 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] cursor-pointer"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {targetMode === 'GENERATED'
                    ? 'Slam MODEL FREEZE & Run 10,000 Tests'
                    : `Slam MODEL FREEZE & Run ${realTasks.length}-Task Referee`}
                </span>
              </button>
            ) : (
              <div
                key={stageState.freezeStampKey}
                data-testid="model-freeze-stamp"
                className={`${
                  !reducedMotion ? 'anim-freeze_stamp_slam' : ''
                } inline-flex items-center gap-2 rounded-md border-2 border-[#F59E0B] bg-[#FFFBEB] px-4 py-1.5 font-display text-[15px] font-bold tracking-[0.04em] text-[#92400E] shadow-sm`}
              >
                <Lock className="h-4 w-4" />
                <span>MODEL FREEZE SEALED</span>
              </div>
            )}

            {evalDone && (
              <button
                type="button"
                onClick={onProceedToVerdict}
                className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-4 py-2.5 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] cursor-pointer"
              >
                <span>Open Evaluator Verdict</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Gatekeeper Checklist + 3 Copyable Hash Chips + Post-Commit Seed */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Doom's 3-Point Deterministic Gatekeeper Checklist */}
          <section className="lg:col-span-5 pb-card rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#166534]" />
                <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                  Doom&apos;s 3-Point Gatekeeper Checklist
                </h2>
              </div>
              <span className="font-mono-tabular text-[10px] font-semibold uppercase text-[#166534]">
                DETERMINISTIC
              </span>
            </div>

            <ul className="space-y-2">
              {checklist.map((item) => (
                <li
                  key={item.label}
                  className={`rounded-md border px-3 py-2 flex items-start gap-2.5 ${
                    item.ok
                      ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                      : 'border-[#FECACA] bg-[#FEF2F2]/70'
                  }`}
                >
                  {item.ok ? (
                    <CheckCircle2 className="h-4 w-4 text-[#047857] shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#141413]">{item.label}</div>
                    <div className="font-mono-tabular text-[11px] text-[#3F3F3B]">{item.detail}</div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* 3 Copyable SHA-256 Hash Chips + Post-Commit Test Seed Card */}
          <section className="lg:col-span-7 pb-card rounded-lg p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-2">
                Frozen Artifact SHA-256 Commitments
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { key: 'TARGET', hash: targetHash },
                  { key: 'REPLICA', hash: replicaHash },
                  { key: 'SPEC', hash: specHash },
                ].map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => handleCopy(chip.key, chip.hash)}
                    title={`Copy full ${chip.key} SHA-256: ${chip.hash}`}
                    className="pb-tactile-btn text-left rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 hover:border-[#141413] cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                      <span>{chip.key} SHA-256</span>
                      {copiedChip === chip.key ? (
                        <Check className="h-3 w-3 text-[#047857]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </div>
                    <div className="mt-1 font-mono-tabular text-[12px] font-semibold text-[#141413] truncate">
                      {chip.hash ? shortHash(chip.hash, 16) : 'Awaiting freeze'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* POST-COMMIT TEST SEED Card */}
            <div className="rounded-md border border-[#DFDFD8] bg-[#F7F6F2] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-[10px] font-bold uppercase tracking-[0.06em] text-[#141413]">
                  POST-COMMIT TEST SEED = SHA256(replica || target || ts)
                </span>
                {freezeTimestamp && (
                  <span className="font-mono-tabular text-[10px] text-[#6E6E68]">
                    ts {freezeTimestamp}
                  </span>
                )}
              </div>
              <div
                data-testid="post-commit-seed"
                className="mt-1 font-mono-tabular text-[12px] font-semibold text-[#1D4ED8] break-all"
              >
                {postCommitSeed ??
                  'Computed exclusively AFTER replica.py is cryptographically frozen.'}
              </div>
            </div>
          </section>
        </div>

        {/* GENERATED MODE: 10,000-Session Evaluator + Dual Heatmaps */}
        {targetMode === 'GENERATED' ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Live Evaluation Progress Bars */}
              <section className="lg:col-span-7 pb-card rounded-lg p-4 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                    Live Held-Out Behavioral Equivalence (10,000 Unseen Sessions)
                  </h2>
                  <span
                    data-testid="eval-progress-count"
                    className="font-mono-tabular text-[12px] font-bold text-[#141413]"
                  >
                    {completed.toLocaleString()} / {total.toLocaleString()} evaluated
                  </span>
                </div>

                <div className="space-y-3.5">
                  {/* PHANTOM-BOX Bar (#1D4ED8) */}
                  <div>
                    <div className="flex items-center justify-between text-[12px] mb-1">
                      <span className="font-semibold text-[#141413]">
                        PHANTOM-BOX Frozen <code className="font-mono-tabular">replica.py</code>
                      </span>
                      <span className="font-mono-tabular font-bold text-[#1D4ED8]">
                        {completed > 0 && evalSummary
                          ? `${evalSummary.phantomRate.toFixed(2)}% (${evalSummary.phantomPassed.toLocaleString()} pass · ${evalSummary.phantomRareHits.toLocaleString()} rare hits)`
                          : 'Not yet evaluated'}
                      </span>
                    </div>
                    <div className="h-3 w-full rounded bg-[#EFEFEA] overflow-hidden border border-[#DFDFD8]">
                      <div
                        className="h-full bg-[#1D4ED8] transition-[width] duration-150"
                        style={{
                          width: `${completed > 0 && evalSummary ? evalSummary.phantomRate : 0}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Vanilla Baseline Bar (#94A3B8) */}
                  {runVanillaBaseline && (
                    <div>
                      <div className="flex items-center justify-between text-[12px] mb-1">
                        <span className="font-semibold text-[#3F3F3B]">
                          Vanilla Gemini 1-Shot Baseline
                        </span>
                        <span className="font-mono-tabular font-bold text-[#6E6E68]">
                          {completed > 0 && evalSummary
                            ? `${evalSummary.baselineRate.toFixed(2)}% (${evalSummary.baselinePassed.toLocaleString()} pass)`
                            : 'Not yet evaluated'}
                        </span>
                      </div>
                      <div className="h-3 w-full rounded bg-[#EFEFEA] overflow-hidden border border-[#DFDFD8]">
                        <div
                          className="h-full bg-[#94A3B8] transition-[width] duration-150"
                          style={{
                            width: `${completed > 0 && evalSummary ? evalSummary.baselineRate : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Heatmap Legend */}
                <div className="pt-2 border-t border-[#DFDFD8] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#3F3F3B]">
                  <div className="flex flex-wrap items-center gap-3 font-mono-tabular">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#059669]" /> Pass
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#0284C7]" /> Rare Trigger 0xDEAD
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#DC2626]" /> Fail
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E5E5E0] border border-[#DFDFD8]" /> Pending
                    </span>
                  </div>
                  <span className="text-[#6E6E68]">
                    {evalRunning
                      ? 'Streaming batch evaluation…'
                      : evalDone
                      ? 'Click any cell to inspect Expected vs. Replica byte diff'
                      : 'Slam MODEL FREEZE to begin'}
                  </span>
                </div>
              </section>

              {/* Frozen Character Stance Stage */}
              {!skepticView && (
                <section className="lg:col-span-5 rounded-lg border border-[#DFDFD8] pb-lab-grid px-4 pt-3 pb-2 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[10px] font-mono-tabular font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                    <span>{isFrozen ? 'LOCKED STANCE · ZERO EDITS' : 'READY FOR FREEZE'}</span>
                    <span className="text-[#166534]">
                      {evalRunning ? 'DOOM AUDITING' : isFrozen ? 'SEALED' : 'STANDBY'}
                    </span>
                  </div>
                  <div className="flex items-end justify-around pt-2">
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
                      heightPx={96}
                      reducedMotion={reducedMotion}
                      onPoke={onPoke}
                      onPeek={onPeek}
                      compact
                    />
                    <CharacterSprite
                      agent={stageState.agents.reed}
                      heightPx={92}
                      reducedMotion={reducedMotion}
                      onPoke={onPoke}
                      onPeek={onPeek}
                      compact
                    />
                  </div>
                </section>
              )}
            </div>

            {/* Dual 100x100 Held-Out Heatmaps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <HeatmapCanvas
                title="PHANTOM-BOX Frozen replica.py"
                subtitle={
                  completed > 0 && evalSummary
                    ? `${evalSummary.phantomPassed.toLocaleString()}/${completed.toLocaleString()} exact`
                    : '0/10,000 pending'
                }
                cells={phantomCells}
                renderTick={heatmapTick}
                accentColor="#1D4ED8"
                onSelectSession={onSelectSession}
                testId="heatmap-phantom"
              />

              {runVanillaBaseline ? (
                <HeatmapCanvas
                  title="Vanilla Gemini 1-Shot Baseline"
                  subtitle={
                    completed > 0 && evalSummary
                      ? `${evalSummary.baselinePassed.toLocaleString()}/${completed.toLocaleString()} exact`
                      : '0/10,000 pending'
                  }
                  cells={baselineCells}
                  renderTick={heatmapTick}
                  accentColor="#94A3B8"
                  onSelectSession={onSelectSession}
                  testId="heatmap-baseline"
                />
              ) : (
                <div className="pb-card rounded-lg p-6 flex flex-col items-center justify-center text-center gap-2">
                  <Play className="h-5 w-5 text-[#6E6E68]" />
                  <div className="text-[14px] font-semibold text-[#141413]">
                    Vanilla Baseline Disabled for This Run
                  </div>
                  <p className="text-[12px] text-[#6E6E68] max-w-[36ch]">
                    Enable &ldquo;Run Live Vanilla Baseline&rdquo; in Briefing to run side-by-side 10,000-session baseline comparison.
                  </p>
                </div>
              )}
            </div>
          </>
        ) : (
          /* REAL DEVICE MODE: Fresh-Connection Referee Live Task Board */
          <section className="pb-card rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                  Real-Device Referee Verification ({targetLabel})
                </h2>
                <p className="text-[12px] text-[#6E6E68]">
                  Every task opens a brand-new TCP connection through the bridge, sends the model&apos;s committed frame, and checks real device bytes. Missing frames score FAIL.
                </p>
              </div>
              <span className="font-mono-tabular text-[12px] font-bold text-[#141413]">
                {realScorecard
                  ? `${realScorecard.passedCount}/${realScorecard.totalCount} PASS (${realScorecard.verdict})`
                  : evalRunning
                  ? `${realTaskProgress.length}/${realTasks.length} evaluated…`
                  : 'Awaiting Freeze'}
              </span>
            </div>

            {realRefereeError && (
              <div className="rounded border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] text-[#B91C1C]">
                <strong>Referee Error:</strong> {realRefereeError}
              </div>
            )}

            <div className="divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8] bg-[#FAFAF8]">
              {realTasks.map((task) => {
                const res =
                  realScorecard?.tasks.find((r) => r.taskId === task.id) ??
                  realTaskProgress.find((r) => r.taskId === task.id);
                const committed = committedFrames[task.id] || null;
                return (
                  <div key={task.id} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {res ? (
                          res.passed ? (
                            <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                          ) : (
                            <XCircle className="h-4 w-4 text-[#B91C1C]" />
                          )
                        ) : (
                          <Clock className="h-4 w-4 text-[#6E6E68]" />
                        )}
                        <span className="font-mono-tabular text-[12px] font-bold text-[#141413]">
                          {task.id}
                        </span>
                        <span className="text-[12.5px] font-medium text-[#3F3F3B]">
                          {task.label}
                        </span>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 font-mono-tabular text-[10.5px] font-bold ${
                          res
                            ? res.passed
                              ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                              : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                            : 'bg-[#EFEFEA] text-[#6E6E68] border border-[#DFDFD8]'
                        }`}
                      >
                        {res ? (res.passed ? 'PASS' : 'FAIL') : 'PENDING'}
                      </span>
                    </div>

                    <div className="font-mono-tabular text-[11px] text-[#3F3F3B] space-y-0.5">
                      <div>
                        <span className="text-[#6E6E68]">COMMITTED: </span>
                        {committed ?? 'NONE (will score FAIL)'}
                      </div>
                      {res?.responseHex && (
                        <div>
                          <span className="text-[#6E6E68]">DEVICE RX: </span>
                          {res.responseHex}
                        </div>
                      )}
                      {res?.verifyResponseHex && (
                        <div>
                          <span className="text-[#6E6E68]">VERIFY RX: </span>
                          {res.verifyResponseHex}
                        </div>
                      )}
                      {res && (
                        <div className={res.passed ? 'text-[#047857]' : 'text-[#B91C1C]'}>
                          {res.note}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};
