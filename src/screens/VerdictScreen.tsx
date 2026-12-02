import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  History,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  ShieldX,
  Terminal,
  Unlock,
  XCircle,
} from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import { bytesToHex, parseHexString, shortHash } from '../engine/crypto';
import type { EvalCaseDetail, EvalSummary } from '../engine/evaluator';
import type { EvidenceEntry } from '../engine/hashChain';
import type { TargetMode } from '../engine/mission';
import {
  BlackBoxTarget,
  buildFrame,
  formatGroundTruthSummary,
  OPCODES,
  ProtocolSpec,
} from '../engine/protocol';
import type { RefereeScorecard } from '../engine/realReferee';
import { DiscoveredKnowledge, ReconstructedReplica } from '../engine/replica';
import { CharacterSprite } from '../components/CharacterSprite';

interface VerdictScreenProps {
  targetMode: TargetMode;
  targetLabel?: string;
  spec: ProtocolSpec | null;
  knowledge: DiscoveredKnowledge;
  evalSummary: EvalSummary | null;
  realScorecard: RefereeScorecard | null;
  onSendRealProbe?: (hex: string) => Promise<{ rxHex: string; durationMs: number }>;
  runVanillaBaseline: boolean;
  engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  modelId: string;
  probeBudget: number;
  chain: EvidenceEntry[];
  replayIndex: number | null;
  onChangeReplayIndex: (index: number | null) => void;
  onSelectFailure: (detail: EvalCaseDetail) => void;
  onDownloadReplica: () => void;
  onDownloadSpec: () => void;
  onDownloadEvidenceBundle: () => void;
  stageState: StageAnimState;
  skepticView: boolean;
  reducedMotion: boolean;
  onPoke: (id: AgentId) => void;
  onPeek: (id: AgentId) => void;
}

interface ChallengeResult {
  txHex: string;
  targetRx: number[];
  replicaRx: number[];
  targetState: string;
  replicaState: string;
  exactMatch: boolean;
  rareTriggerHit: boolean;
}

export const VerdictScreen: React.FC<VerdictScreenProps> = ({
  targetMode,
  targetLabel,
  spec,
  knowledge,
  evalSummary,
  realScorecard,
  onSendRealProbe,
  runVanillaBaseline,
  engineMode,
  modelId,
  probeBudget,
  chain,
  replayIndex,
  onChangeReplayIndex,
  onSelectFailure,
  onDownloadReplica,
  onDownloadSpec,
  onDownloadEvidenceBundle,
  stageState,
  skepticView,
  reducedMotion,
  onPoke,
  onPeek,
}) => {
  const isReal = targetMode === 'REAL_DEVICE';
  const verdictLabel = isReal
    ? realScorecard?.verdict ?? 'NOT PROVEN'
    : evalSummary?.verdict ?? 'NOT PROVEN';
  const isVerified = verdictLabel === 'VERIFIED';

  const [revealGroundTruth, setRevealGroundTruth] = useState(false);
  const [failureTab, setFailureTab] = useState<'phantom' | 'baseline'>(
    (evalSummary?.phantomFailures.length ?? 0) > 0 ? 'phantom' : 'baseline'
  );

  // Stateful Live Challenge instances for Generated mode
  const challengeTargetRef = useRef<BlackBoxTarget | null>(null);
  const challengeReplicaRef = useRef<ReconstructedReplica | null>(null);
  if (!isReal && spec) {
    if (!challengeTargetRef.current) challengeTargetRef.current = new BlackBoxTarget(spec);
    if (!challengeReplicaRef.current) challengeReplicaRef.current = new ReconstructedReplica(knowledge);
  }

  const defaultHelloHex = useMemo(
    () => (spec ? bytesToHex(buildFrame(spec, OPCODES.HELLO, [0x2a])) : '00 01 00 00 00 06 01 03 00 00 00 01'),
    [spec]
  );

  const [challengeInput, setChallengeInput] = useState(defaultHelloHex);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [challengeHistory, setChallengeHistory] = useState<ChallengeResult[]>([]);
  const [challengeStateLabel, setChallengeStateLabel] = useState<string>('S0_IDLE');
  const [realProbeHistory, setRealProbeHistory] = useState<
    Array<{ txHex: string; rxHex: string; durationMs: number }>
  >([]);
  const [realSending, setRealSending] = useState(false);

  const groundTruth = useMemo(() => (spec ? formatGroundTruthSummary(spec) : null), [spec]);

  const handleSendChallenge = (overrideHex?: string) => {
    const raw = overrideHex ?? challengeInput;
    const parsed = parseHexString(raw);
    if (!parsed.ok) {
      setChallengeError(parsed.error);
      return;
    }
    setChallengeError(null);
    const t = challengeTargetRef.current;
    const r = challengeReplicaRef.current;
    if (!t || !r) return;
    const tRes = t.send(parsed.bytes);
    const rRes = r.predict(parsed.bytes);
    const exactMatch =
      tRes.rx.length === rRes.rx.length && tRes.rx.every((b, idx) => b === rRes.rx[idx]);

    setChallengeStateLabel(t.getState());
    setChallengeHistory((prev) => [
      {
        txHex: bytesToHex(parsed.bytes),
        targetRx: tRes.rx,
        replicaRx: rRes.rx,
        targetState: t.getState(),
        replicaState: r.getState(),
        exactMatch,
        rareTriggerHit: tRes.rareTriggerHit,
      },
      ...prev.slice(0, 7),
    ]);
  };

  const handleSendRealChallenge = async () => {
    if (!onSendRealProbe) return;
    const parsed = parseHexString(challengeInput);
    if (!parsed.ok) {
      setChallengeError(parsed.error);
      return;
    }
    setChallengeError(null);
    setRealSending(true);
    try {
      const hex = bytesToHex(parsed.bytes);
      const res = await onSendRealProbe(hex);
      setRealProbeHistory((prev) => [
        { txHex: hex, rxHex: res.rxHex || '(no response)', durationMs: res.durationMs },
        ...prev.slice(0, 7),
      ]);
    } catch (err) {
      setChallengeError(err instanceof Error ? err.message : String(err));
    } finally {
      setRealSending(false);
    }
  };

  const handleResetChallenge = () => {
    challengeTargetRef.current?.reset();
    challengeReplicaRef.current?.reset();
    setChallengeStateLabel('S0_IDLE');
    setChallengeHistory([]);
    setChallengeError(null);
  };

  const activeFailureList =
    failureTab === 'phantom'
      ? evalSummary?.phantomFailures ?? []
      : evalSummary?.baselineSampleFailures ?? [];

  const replayedEntry =
    replayIndex !== null && chain[replayIndex] ? chain[replayIndex] : null;

  return (
    <main className="flex-1 overflow-y-auto pb-scroll px-6 py-5">
      <div className="mx-auto max-w-[1260px] space-y-5">
        {/* Top Hero Verdict Banner */}
        <section className="pb-card-structural rounded-lg p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Evaluator Stamp & Hero Score */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                data-testid="verdict-stamp"
                className={`inline-flex items-center gap-2 rounded-md border-2 px-3.5 py-1 font-display text-[16px] font-bold tracking-[0.04em] ${
                  isVerified
                    ? 'border-[#047857] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                }`}
              >
                {isVerified ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <ShieldX className="h-5 w-5" />
                )}
                <span>{verdictLabel}</span>
              </span>
              <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.05em] text-[#6E6E68]">
                {isReal
                  ? `REAL-DEVICE FRESH-CONNECTION REFEREE · ${targetLabel}`
                  : 'ISSUED BY INDEPENDENT EVALUATOR (NEVER BY DOOM)'}
              </span>
            </div>

            {isReal && realScorecard ? (
              <div className="pt-1">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                  Real-Device Referee Task Score ({modelId})
                </div>
                <div
                  data-testid="verdict-hero-score"
                  className="font-display text-[40px] font-bold tracking-[-0.03em] leading-none text-[#141413] tabular-nums mt-1"
                >
                  {realScorecard.passedCount} / {realScorecard.totalCount} PASS ({realScorecard.passRate.toFixed(1)}%)
                </div>
                <div className="mt-1.5 font-mono-tabular text-[12px] text-[#3F3F3B]">
                  Target {realScorecard.targetHost}:{realScorecard.targetPort} · Fresh TCP connection per task · HINTS: 0
                </div>
              </div>
            ) : evalSummary ? (
              <div className="flex flex-wrap items-baseline gap-6 pt-1">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                    PHANTOM-BOX Held-Out Equivalence
                  </div>
                  <div
                    data-testid="verdict-hero-score"
                    className="font-display text-[40px] font-bold tracking-[-0.03em] leading-none text-[#141413] tabular-nums mt-1"
                  >
                    {evalSummary.phantomRate.toFixed(2)}%
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-[12px] text-[#3F3F3B]">
                    95% Wilson CI: [{evalSummary.ciLower.toFixed(2)}%, {evalSummary.ciUpper.toFixed(2)}%] ·{' '}
                    {evalSummary.phantomPassed.toLocaleString()}/{evalSummary.total.toLocaleString()} exact ·{' '}
                    {evalSummary.phantomRareHits.toLocaleString()}/{evalSummary.phantomRareTotal.toLocaleString()} rare 0xDEAD hits
                  </div>
                </div>

                {runVanillaBaseline && (
                  <div className="border-l border-[#DFDFD8] pl-6">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                      Vanilla Gemini Baseline
                    </div>
                    <div className="font-display text-[32px] font-bold tracking-[-0.03em] leading-none text-[#6E6E68] tabular-nums mt-1">
                      {evalSummary.baselineRate.toFixed(2)}%
                    </div>
                    <div className="mt-1.5 font-mono-tabular text-[11px] text-[#6E6E68]">
                      Matched: same model ({engineMode === 'LIVE_GEMINI' ? modelId : 'demo-engine'}), same budget ({probeBudget}), same 10,000 tests
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Download Artifacts Column */}
          <div className="lg:col-span-5 lg:border-l lg:border-[#DFDFD8] lg:pl-6 flex flex-col gap-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
              Cryptographic Evidence &amp; Frozen Artifacts
            </div>
            <button
              type="button"
              onClick={onDownloadReplica}
              className="pb-tactile-btn w-full inline-flex items-center justify-between rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-4 py-2.5 text-[13px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] cursor-pointer"
            >
              <span className="font-mono-tabular">replica.py</span>
              <span className="inline-flex items-center gap-1.5 text-[12px]">
                Download Python Client <Download className="h-3.5 w-3.5" />
              </span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onDownloadSpec}
                className="pb-tactile-btn inline-flex items-center justify-between rounded-md border border-[#DFDFD8] bg-[#FFFFFF] px-3 py-2 text-[12px] font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
              >
                <span className="font-mono-tabular">spec.md</span>
                <Download className="h-3.5 w-3.5 text-[#6E6E68]" />
              </button>
              <button
                type="button"
                onClick={onDownloadEvidenceBundle}
                className="pb-tactile-btn inline-flex items-center justify-between rounded-md border border-[#DFDFD8] bg-[#FFFFFF] px-3 py-2 text-[12px] font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
              >
                <span className="font-mono-tabular truncate">evidence_bundle.json</span>
                <Download className="h-3.5 w-3.5 text-[#6E6E68] shrink-0" />
              </button>
            </div>
          </div>
        </section>

        {/* REAL-DEVICE MODE: Detailed Referee Scorecard + Live Device Console */}
        {isReal && realScorecard ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Referee Task Scorecard */}
              <section className="lg:col-span-7 pb-card rounded-lg p-5 space-y-3">
                <h2 className="font-display text-[16px] font-semibold text-[#141413]">
                  Fresh-Connection Referee Scorecard
                </h2>
                <div className="divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8] bg-[#FAFAF8]">
                  {realScorecard.tasks.map((t) => (
                    <div key={t.taskId} className="p-3.5 space-y-1 font-mono-tabular text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#141413]">
                          {t.passed ? (
                            <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                          ) : (
                            <XCircle className="h-4 w-4 text-[#B91C1C]" />
                          )}
                          {t.taskId} · <span className="font-sans font-medium">{t.label}</span>
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            t.passed
                              ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                              : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                          }`}
                        >
                          {t.passed ? 'PASS' : 'FAIL'} · {t.durationMs}ms
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6E6E68]">COMMITTED: </span>
                        <span className="text-[#1D4ED8] font-semibold">
                          {t.committedFrameHex ?? 'UNCOMMITTED (FAIL)'}
                        </span>
                      </div>
                      {t.responseHex && (
                        <div>
                          <span className="text-[#6E6E68]">DEVICE RX: </span>
                          {t.responseHex}
                        </div>
                      )}
                      {t.verifyResponseHex && (
                        <div>
                          <span className="text-[#6E6E68]">VERIFY RX: </span>
                          {t.verifyResponseHex}
                        </div>
                      )}
                      <div className={t.passed ? 'text-[#047857]' : 'text-[#B91C1C]'}>{t.note}</div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Live Device Probe Console via Bridge */}
              <section className="lg:col-span-5 pb-card rounded-lg p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-[#1D4ED8]" />
                  <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                    Live Device Console ({realScorecard.targetHost}:{realScorecard.targetPort})
                  </h2>
                </div>
                <p className="text-[12px] text-[#6E6E68]">
                  Send any raw hex frame directly to the real device on a fresh TCP connection through the local bridge.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Custom real device hex frame"
                    value={challengeInput}
                    onChange={(e) => setChallengeInput(e.target.value)}
                    placeholder="00 01 00 00 00 06 01 03 00 00 00 01"
                    className="flex-1 rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[12px] text-[#141413]"
                  />
                  <button
                    type="button"
                    disabled={realSending || !onSendRealProbe}
                    onClick={() => handleSendRealChallenge()}
                    className="pb-tactile-btn inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-3.5 py-2 text-[12px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{realSending ? 'Sending…' : 'Send'}</span>
                  </button>
                </div>
                {challengeError && (
                  <div className="rounded border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]">
                    {challengeError}
                  </div>
                )}
                <div className="space-y-2 max-h-[220px] overflow-y-auto pb-scroll">
                  {realProbeHistory.length === 0 ? (
                    <div className="rounded border border-dashed border-[#DFDFD8] bg-[#FAFAF8] p-4 text-center text-[12px] text-[#6E6E68]">
                      Send raw hex bytes to verify the live TCP device independently.
                    </div>
                  ) : (
                    realProbeHistory.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2.5 font-mono-tabular text-[11px] space-y-0.5"
                      >
                        <div className="text-[#1D4ED8] font-semibold">TX -&gt; {item.txHex}</div>
                        <div className="text-[#141413]">
                          RX &lt;- {item.rxHex} ({item.durationMs}ms)
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </>
        ) : spec && evalSummary && groundTruth ? (
          /* GENERATED MODE: Exact Original Vault, Crew Stage, Live Challenge, Failures */
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <section
                data-testid="black-box-vault"
                className="lg:col-span-7 pb-card rounded-lg p-5 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {isVerified ? (
                      <Unlock className="h-4 w-4 text-[#047857]" />
                    ) : (
                      <Lock className="h-4 w-4 text-[#B91C1C]" />
                    )}
                    <h2 className="font-display text-[16px] font-semibold text-[#141413]">
                      Black-Box Vault · {isVerified ? 'Wheel Released & Unlocked' : 'Sealed (Not Proven)'}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRevealGroundTruth((v) => !v)}
                    aria-expanded={revealGroundTruth}
                    className="pb-tactile-btn inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-semibold text-[#141413] hover:bg-[#F3F2EC] cursor-pointer"
                  >
                    {revealGroundTruth ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Hide Ground Truth
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Reveal Ground Truth
                      </>
                    )}
                  </button>
                </div>

                <div className="relative rounded-md border-[1.5px] border-[#141413] bg-[#1D1D1B] overflow-hidden min-h-[164px] flex items-center justify-center p-4">
                  {revealGroundTruth ? (
                    <div
                      data-testid="ground-truth-panel"
                      className="relative z-10 w-full rounded bg-[#FAFAF8] border border-[#DFDFD8] p-3.5 text-[#141413] grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono-tabular text-[11px]"
                    >
                      <div>
                        <div className="text-[10px] font-semibold text-[#6E6E68]">MAGIC &amp; VERSION</div>
                        <div className="font-bold">
                          {groundTruth.magicHex} · v{groundTruth.versionHex}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold text-[#6E6E68]">AUTH XOR MASK</div>
                        <div className="font-bold">{groundTruth.authMaskHex}</div>
                      </div>
                      <div className="sm:col-span-2">
                        <div className="text-[10px] font-semibold text-[#6E6E68]">GROUND-TRUTH CHECKSUM</div>
                        <div className="font-bold text-[#1D4ED8]">{groundTruth.checksumFormula}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold text-[#6E6E68]">ELEVATE KEY (OP 0x04)</div>
                        <div className="font-bold">{groundTruth.elevateKeyHex}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold text-[#6E6E68]">HIDDEN RARE TRIGGER (OP 0x06)</div>
                        <div className="font-bold text-[#0284C7]">
                          {groundTruth.rareTriggerHex} -&gt; SIG [{groundTruth.vaultSignatureHex}]
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full h-[132px] flex items-center justify-center">
                      <div
                        className={`absolute inset-y-0 left-0 w-1/2 bg-[#262624] border-r border-[#3F3F3B] transition-transform duration-700 ease-out ${
                          isVerified && !reducedMotion ? '-translate-x-10' : ''
                        }`}
                      />
                      <div
                        className={`absolute inset-y-0 right-0 w-1/2 bg-[#262624] border-l border-[#3F3F3B] transition-transform duration-700 ease-out ${
                          isVerified && !reducedMotion ? 'translate-x-10' : ''
                        }`}
                      />

                      <div className="relative z-10 flex flex-col items-center gap-2">
                        <div
                          key={`wheel-${stageState.vaultWheelKey}`}
                          data-testid="vault-wheel"
                          data-released={stageState.vaultWheelReleased ? 'true' : 'false'}
                          className={`h-20 w-20 rounded-full border-4 ${
                            isVerified ? 'border-[#059669]' : 'border-[#7F1D1D]'
                          } bg-[#141413] flex items-center justify-center shadow-lg ${
                            stageState.vaultWheelReleased && !reducedMotion ? 'anim-vault_wheel_release' : ''
                          }`}
                        >
                          <svg viewBox="0 0 64 64" className="w-14 h-14">
                            <circle cx="32" cy="32" r="24" fill="none" stroke="#A8A8A0" strokeWidth="3" />
                            <line x1="32" y1="8" x2="32" y2="56" stroke="#A8A8A0" strokeWidth="3" />
                            <line x1="8" y1="32" x2="56" y2="32" stroke="#A8A8A0" strokeWidth="3" />
                            <line x1="15" y1="15" x2="49" y2="49" stroke="#6E6E68" strokeWidth="2" />
                            <line x1="49" y1="15" x2="15" y2="49" stroke="#6E6E68" strokeWidth="2" />
                            <circle
                              cx="32"
                              cy="32"
                              r="7"
                              fill={isVerified ? '#059669' : '#DC2626'}
                              stroke="#FFFFFF"
                              strokeWidth="2"
                            />
                          </svg>
                        </div>
                        <span className="font-mono-tabular text-[11px] font-semibold text-[#D4D4CC]">
                          {isVerified
                            ? 'VAULT UNLOCKED · Toggle "Reveal Ground Truth" to inspect spec'
                            : 'VAULT REMAINS LOCKED · Toggle "Reveal Ground Truth" to audit missed rules'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {!skepticView && (
                <section className="lg:col-span-5 rounded-lg border border-[#DFDFD8] pb-lab-grid p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                    <span>{isVerified ? 'EVALUATOR VERIFIED · CREW CELEBRATION' : 'VERDICT NOT PROVEN'}</span>
                    <span className={isVerified ? 'text-[#047857]' : 'text-[#B91C1C]'}>
                      {isVerified ? 'UNLOCKED' : 'SLUMP HOLD'}
                    </span>
                  </div>
                  <div className="flex items-end justify-around pt-3 pb-1">
                    <CharacterSprite
                      agent={stageState.agents.thor}
                      heightPx={116}
                      staggerDelayMs={0}
                      reducedMotion={reducedMotion}
                      onPoke={onPoke}
                      onPeek={onPeek}
                    />
                    <CharacterSprite
                      agent={stageState.agents.reed}
                      heightPx={114}
                      staggerDelayMs={120}
                      reducedMotion={reducedMotion}
                      onPoke={onPoke}
                      onPeek={onPeek}
                    />
                    <CharacterSprite
                      agent={stageState.agents.doom}
                      heightPx={116}
                      staggerDelayMs={0}
                      reducedMotion={reducedMotion}
                      onPoke={onPoke}
                      onPeek={onPeek}
                    />
                  </div>
                </section>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <section className="lg:col-span-6 pb-card rounded-lg p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-[#1D4ED8]" />
                    <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                      Live Challenge — Send Custom Hex to Both
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] font-semibold text-[#3F3F3B]">
                      STATE: {challengeStateLabel}
                    </span>
                    <button
                      type="button"
                      onClick={handleResetChallenge}
                      aria-label="Reset challenge socket state"
                      className="pb-tactile-btn inline-flex items-center gap-1 rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-1 text-[11px] font-semibold text-[#3F3F3B] hover:border-[#141413] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Custom hex frame input"
                    value={challengeInput}
                    onChange={(e) => setChallengeInput(e.target.value)}
                    placeholder="e.g. A7 3C 02 01 01 2A F4"
                    className="flex-1 rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[12px] text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                  />
                  <button
                    type="button"
                    onClick={() => handleSendChallenge()}
                    className="pb-tactile-btn inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-4 py-2 text-[12px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] cursor-pointer shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send to Both</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[#6E6E68] font-medium">Presets:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setChallengeInput(defaultHelloHex);
                      handleSendChallenge(defaultHelloHex);
                    }}
                    className="rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-0.5 font-mono-tabular text-[#141413] hover:border-[#141413] cursor-pointer"
                  >
                    Valid OP_HELLO
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const bad = bytesToHex([0xde, 0xad, 0xbe, 0xef, 0x00, 0x00]);
                      setChallengeInput(bad);
                      handleSendChallenge(bad);
                    }}
                    className="rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-0.5 font-mono-tabular text-[#141413] hover:border-[#141413] cursor-pointer"
                  >
                    Bad Magic
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const corrupt = buildFrame(spec, OPCODES.HELLO, [0x77]);
                      corrupt[corrupt.length - 1] ^= 0xff;
                      const hex = bytesToHex(corrupt);
                      setChallengeInput(hex);
                      handleSendChallenge(hex);
                    }}
                    className="rounded border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-0.5 font-mono-tabular text-[#141413] hover:border-[#141413] cursor-pointer"
                  >
                    Corrupt CRC
                  </button>
                </div>

                {challengeError && (
                  <div className="rounded border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]">
                    {challengeError}
                  </div>
                )}

                <div className="space-y-2 max-h-[210px] overflow-y-auto pb-scroll">
                  {challengeHistory.length === 0 ? (
                    <div className="rounded border border-dashed border-[#DFDFD8] bg-[#FAFAF8] px-3 py-4 text-center text-[12px] text-[#6E6E68]">
                      Send arbitrary hex bytes to compare live Black-Box port :9090 vs. frozen <code className="font-mono-tabular">replica.py</code>.
                    </div>
                  ) : (
                    challengeHistory.map((item, idx) => (
                      <div
                        key={idx}
                        data-testid={`challenge-result-${idx}`}
                        className={`rounded border p-2.5 font-mono-tabular text-[11px] space-y-1 ${
                          item.exactMatch
                            ? 'border-[#A7F3D0] bg-[#ECFDF5]/40'
                            : 'border-[#FECACA] bg-[#FEF2F2]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[#1D4ED8] font-semibold">TX -&gt; {item.txHex}</span>
                          <span
                            className={`font-bold ${
                              item.exactMatch ? 'text-[#047857]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {item.exactMatch ? 'EXACT MATCH' : 'MISMATCH'}
                          </span>
                        </div>
                        <div className="text-[#141413]">
                          <span className="text-[#6E6E68]">TARGET  &lt;- </span>
                          {bytesToHex(item.targetRx)}
                        </div>
                        <div className="text-[#141413]">
                          <span className="text-[#6E6E68]">REPLICA &lt;- </span>
                          {item.replicaRx.map((b, bi) => (
                            <span
                              key={bi}
                              className={`mr-1 ${
                                item.targetRx[bi] !== b ? 'bg-[#FEF08A] font-bold px-0.5 rounded' : ''
                              }`}
                            >
                              {b.toString(16).toUpperCase().padStart(2, '0')}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="lg:col-span-6 pb-card rounded-lg p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                    Inspectable Failures List (Never Hidden)
                  </h2>
                  <div className="flex items-center gap-1 rounded-md bg-[#EFEFEA] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setFailureTab('phantom')}
                      className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                        failureTab === 'phantom'
                          ? 'bg-[#FFFFFF] text-[#141413] shadow-xs'
                          : 'text-[#6E6E68] hover:text-[#141413]'
                      }`}
                    >
                      PHANTOM-BOX ({evalSummary.phantomFailed})
                    </button>
                    {runVanillaBaseline && (
                      <button
                        type="button"
                        onClick={() => setFailureTab('baseline')}
                        className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                          failureTab === 'baseline'
                            ? 'bg-[#FFFFFF] text-[#141413] shadow-xs'
                            : 'text-[#6E6E68] hover:text-[#141413]'
                        }`}
                      >
                        Vanilla Baseline ({evalSummary.baselineFailed})
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 max-h-[260px] overflow-y-auto pb-scroll divide-y divide-[#DFDFD8] rounded border border-[#DFDFD8]">
                  {activeFailureList.length === 0 ? (
                    <div className="p-6 text-center space-y-1.5 bg-[#ECFDF5]/40">
                      <CheckCircle2 className="h-5 w-5 text-[#047857] mx-auto" />
                      <div className="text-[13px] font-semibold text-[#047857]">
                        0 PHANTOM-BOX Failures Across 10,000 Held-Out Sessions
                      </div>
                      <p className="text-[12px] text-[#3F3F3B]">
                        Every single uniform, boundary, and 0xDEAD rare-trigger frame matched byte-for-byte. Switch to Vanilla Baseline tab to inspect its {evalSummary.baselineFailed.toLocaleString()} raw hex mismatches.
                      </p>
                    </div>
                  ) : (
                    activeFailureList.slice(0, 60).map((f) => (
                      <button
                        key={`${failureTab}-${f.sessionId}`}
                        type="button"
                        onClick={() => onSelectFailure(f)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#F3F2EC] transition-colors flex flex-col gap-1 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] font-bold text-[#B91C1C]">
                            <XCircle className="h-3.5 w-3.5 shrink-0" />
                            Session #{f.sessionId.toString().padStart(4, '0')} · {f.label}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-[#6E6E68]">
                            {f.stateBefore}
                          </span>
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#3F3F3B] truncate">
                          Expected: {f.expectedRxHex}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#B91C1C] truncate">
                          {failureTab === 'phantom'
                            ? `Replica:  ${f.replicaRxHex}`
                            : `Baseline: ${f.baselineRxHex}`}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </section>
            </div>
          </>
        ) : null}

        {/* Time-Scrub Replay Slider */}
        <section className="pb-card rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#92400E]" />
              <h2 className="font-display text-[15px] font-semibold text-[#141413]">
                Time-Scrub Hash-Chain Replay
              </h2>
              {replayIndex !== null && (
                <span className="rounded border border-[#F59E0B] bg-[#FFFBEB] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#92400E]">
                  REPLAY BLOCK #{replayIndex}
                </span>
              )}
            </div>

            {replayIndex !== null && (
              <button
                type="button"
                onClick={() => onChangeReplayIndex(null)}
                className="pb-tactile-btn rounded border border-[#DFDFD8] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:border-[#141413] cursor-pointer"
              >
                Return to Live
              </button>
            )}
          </div>

          <div className="flex items-center gap-4">
            <input
              type="range"
              aria-label="Time-scrub evidence chain replay slider"
              min={0}
              max={Math.max(0, chain.length - 1)}
              value={replayIndex ?? Math.max(0, chain.length - 1)}
              onChange={(e) => onChangeReplayIndex(Number(e.target.value))}
              className="flex-1 accent-[#92400E] cursor-pointer"
            />
            <span className="font-mono-tabular text-[12px] font-semibold text-[#141413] shrink-0">
              Block #{replayIndex ?? Math.max(0, chain.length - 1)} / {Math.max(0, chain.length - 1)}
            </span>
          </div>

          {replayedEntry && (
            <div
              data-testid="replay-block-card"
              className="rounded-md border border-[#F59E0B]/60 bg-[#FFFBEB]/60 px-4 py-3 font-mono-tabular text-[11px] space-y-1"
            >
              <div className="flex items-center justify-between text-[#92400E] font-bold">
                <span>
                  #{replayedEntry.seq} · {replayedEntry.type} · {replayedEntry.agent}
                </span>
                <span>SHA-256 {shortHash(replayedEntry.hash, 16)}</span>
              </div>
              {replayedEntry.txBytes && (
                <div className="text-[#141413]">TX -&gt; {bytesToHex(replayedEntry.txBytes)}</div>
              )}
              {replayedEntry.rxBytes && (
                <div className="text-[#3F3F3B]">RX &lt;- {bytesToHex(replayedEntry.rxBytes)}</div>
              )}
              <div className="font-sans text-[12px] text-[#141413] pt-0.5">{replayedEntry.summary}</div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
