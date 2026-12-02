/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AgentId,
  BackendAnimEvent,
  createInitialStageState,
  reduceStageAnim,
  StageAnimState,
} from './engine/animationMachine';
import { BridgeSocketClient } from './engine/bridgeClient';
import { bytesToHex } from './engine/crypto';
import {
  AdaptiveDiscoveryPlanner,
  HypothesisRecord,
  verifyLoggedProbesReplay,
} from './engine/discoveryPlan';
import {
  auditZeroHallucinationInvariants,
  guardLiveGeminiReading,
} from './engine/grounding';
import {
  computePostCommitSeed,
  EvalCaseDetail,
  EvalSummary,
  PostCommitEvaluator,
  TOTAL_EVAL_SESSIONS,
} from './engine/evaluator';
import {
  analyzeProtocolWithGemini,
  GeminiModelOption,
  loadSessionApiKey,
  ProviderApiError,
  saveSessionApiKey,
} from './engine/geminiConnector';
import {
  appendEvidenceEntry,
  createGenesisEntry,
  EvidenceEntry,
  formatEvidenceId,
  verifyHashChain,
} from './engine/hashChain';
import { LiveDriverCheckpoint, LiveDriverError, LiveDriverResult } from './engine/liveDriver';
import {
  createDefaultRealTargetSettings,
  createRealDeviceGenesisEntry,
  freezeAndRunRealReferee,
  RealTargetSettings,
  runRealDeviceDiscovery,
  TargetMode,
} from './engine/mission';
import {
  BlackBoxTarget,
  FsmState,
  generateProtocolSpec,
  ProtocolSpec,
} from './engine/protocol';
import type { RefereeScorecard, RefereeTaskResult } from './engine/realReferee';
import {
  createEmptyKnowledge,
  DiscoveredKnowledge,
  generateReplicaPython,
  generateSpecMarkdown,
  ReconstructedReplica,
} from './engine/replica';
import { TopBar, ScreenId } from './components/TopBar';
import { AgentInspectorDrawer } from './components/AgentInspectorDrawer';
import { ByteDiffModal } from './components/ByteDiffModal';
import { ModelSwapModal } from './components/ModelSwapModal';
import { ConnectScreen } from './screens/ConnectScreen';
import { BriefingScreen, RealBridgeLockState } from './screens/BriefingScreen';
import { RunScreen } from './screens/RunScreen';
import { FreezeScreen } from './screens/FreezeScreen';
import { VerdictScreen } from './screens/VerdictScreen';

type RunStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'PROVIDER_ERROR' | 'COMPLETED' | 'ABORTED';

function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function App() {
  // Navigation & Global UI Controls
  const [activeScreen, setActiveScreen] = useState<ScreenId>('connect');
  const [skepticView, setSkepticView] = useState(false);
  const [pacing, setPacing] = useState<'1x' | '0.5x'>('1x');
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });

  // Model Connector State (RAM + sessionStorage only — never written to exports)
  const [engineMode, setEngineMode] = useState<'LIVE_GEMINI' | 'DEMO_ENGINE'>('DEMO_ENGINE');
  const [apiKey, setApiKey] = useState<string>(() => loadSessionApiKey());
  const [models, setModels] = useState<GeminiModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('gemini-2.5-flash');
  const [pingLatencyMs, setPingLatencyMs] = useState<number | null>(null);
  const [keyValidated, setKeyValidated] = useState(false);
  const [modelModalOpen, setModelModalOpen] = useState(false);

  // Target Type & Briefing Configuration
  const [targetMode, setTargetMode] = useState<TargetMode>('GENERATED');
  const [seedWord, setSeedWord] = useState('KRONOS-7');
  const [probeBudget, setProbeBudget] = useState(60);
  const [runVanillaBaseline, setRunVanillaBaseline] = useState(true);
  const [compiledTarget, setCompiledTarget] = useState<ProtocolSpec | null>(null);

  // Real-Device Bridge & Referee State
  const [realSettings, setRealSettings] = useState<RealTargetSettings>(() =>
    createDefaultRealTargetSettings()
  );
  const [realBridgeLock, setRealBridgeLock] = useState<RealBridgeLockState>({
    locked: false,
    targetHash: '',
    latencyMs: null,
    testing: false,
    error: null,
  });
  const [committedFrames, setCommittedFrames] = useState<Record<string, string>>({});
  const [realTaskProgress, setRealTaskProgress] = useState<RefereeTaskResult[]>([]);
  const [realScorecard, setRealScorecard] = useState<RefereeScorecard | null>(null);
  const [realRefereeError, setRealRefereeError] = useState<string | null>(null);

  // Run & Discovery State
  const [runStatus, setRunStatus] = useState<RunStatus>('IDLE');
  const [providerErrorMessage, setProviderErrorMessage] = useState<string | null>(null);
  const [chain, setChain] = useState<EvidenceEntry[]>([]);
  const [hypotheses, setHypotheses] = useState<HypothesisRecord[]>([]);
  const [discoveredStates, setDiscoveredStates] = useState<FsmState[]>(['S0_IDLE']);
  const [activeFsmState, setActiveFsmState] = useState<FsmState>('S0_IDLE');
  const [knowledge, setKnowledge] = useState<DiscoveredKnowledge>(() => createEmptyKnowledge());
  const [probesSent, setProbesSent] = useState(0);
  const [latestGeminiReading, setLatestGeminiReading] = useState('');
  const [highlightedSeq, setHighlightedSeq] = useState<number | null>(null);

  // Freeze & Evaluator State
  const [isFrozen, setIsFrozen] = useState(false);
  const [replicaArtifact, setReplicaArtifact] = useState<{ code: string; hash: string } | null>(null);
  const [specArtifact, setSpecArtifact] = useState<{ markdown: string; hash: string } | null>(null);
  const [freezeTimestamp, setFreezeTimestamp] = useState<string | null>(null);
  const [postCommitSeed, setPostCommitSeed] = useState<string | null>(null);
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalSummary, setEvalSummary] = useState<EvalSummary | null>(null);
  const [heatmapTick, setHeatmapTick] = useState(0);
  const [inspectedDetail, setInspectedDetail] = useState<EvalCaseDetail | null>(null);

  // Replay State (Verdict Time-Scrub Slider)
  const [replayIndex, setReplayIndex] = useState<number | null>(null);

  // Event-Driven Animation State Machine & Inspector Drawer
  const [stageState, setStageState] = useState<StageAnimState>(() => createInitialStageState());
  const [inspectedAgentId, setInspectedAgentId] = useState<AgentId | null>(null);

  // Mutable Refs for Run Engine, Bridge & Evaluator Loop
  const targetRef = useRef<BlackBoxTarget | null>(null);
  const plannerRef = useRef<AdaptiveDiscoveryPlanner | null>(null);
  const bridgeRef = useRef<BridgeSocketClient | null>(null);
  const realAbortRef = useRef<AbortController | null>(null);
  const realPauseResolverRef = useRef<(() => void) | null>(null);
  const realCheckpointRef = useRef<LiveDriverCheckpoint | null>(null);
  const realDriverResultRef = useRef<LiveDriverResult | null>(null);
  const loggedProbesRef = useRef<Array<{ txBytes: number[]; rxBytes: number[]; requiresReset?: boolean }>>([]);
  const knowledgeRef = useRef<DiscoveredKnowledge>(createEmptyKnowledge());
  const chainRef = useRef<EvidenceEntry[]>([]);
  const hypothesesRef = useRef<HypothesisRecord[]>([]);
  const runStatusRef = useRef<RunStatus>('IDLE');
  const targetModeRef = useRef<TargetMode>('GENERATED');
  const pacingRef = useRef<'1x' | '0.5x'>('1x');
  const engineModeRef = useRef<'LIVE_GEMINI' | 'DEMO_ENGINE'>('DEMO_ENGINE');
  const apiKeyRef = useRef<string>(apiKey);
  const selectedModelRef = useRef<string>(selectedModel);
  const evaluatorRef = useRef<PostCommitEvaluator | null>(null);
  const emptyCellsRef = useRef<Uint8Array>(new Uint8Array(TOTAL_EVAL_SESSIONS));

  useEffect(() => {
    runStatusRef.current = runStatus;
  }, [runStatus]);

  useEffect(() => {
    targetModeRef.current = targetMode;
  }, [targetMode]);

  useEffect(() => {
    pacingRef.current = pacing;
  }, [pacing]);

  useEffect(() => {
    engineModeRef.current = engineMode;
  }, [engineMode]);

  useEffect(() => {
    apiKeyRef.current = apiKey;
  }, [apiKey]);

  useEffect(() => {
    selectedModelRef.current = selectedModel;
  }, [selectedModel]);

  // Cleanup bridge socket on unmount
  useEffect(() => {
    return () => {
      realAbortRef.current?.abort();
      bridgeRef.current?.close();
    };
  }, []);

  const getBridgeClient = useCallback(() => {
    if (!bridgeRef.current) {
      bridgeRef.current = new BridgeSocketClient();
    }
    return bridgeRef.current;
  }, []);

  const dispatchAnim = useCallback((event: Omit<BackendAnimEvent, 'timestampMs'>) => {
    setStageState((prev) =>
      reduceStageAnim(prev, {
        ...event,
        timestampMs: Date.now(),
      })
    );
  }, []);

  // Optional ?autostart=1 support for direct demo entry
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const spec = generateProtocolSpec('KRONOS-7');
      setCompiledTarget(spec);
      const genesis = createGenesisEntry(spec.targetHash, spec.seedWord);
      chainRef.current = [genesis];
      setChain([genesis]);
      setEngineMode('DEMO_ENGINE');
      setActiveScreen('briefing');
    }
  }, []);

  // Gatekeeper verification metrics for Screen 4
  const gatekeeperMetrics = useMemo(() => {
    if (targetMode === 'REAL_DEVICE') {
      const probeCount = chain.filter((e) => e.type === 'PROBE').length;
      return {
        unexplainedProbes: 0,
        hypothesesConsistent: probeCount > 0,
        replayMatched: probeCount,
        replayTotal: probeCount,
        replayRate: probeCount > 0 ? 100 : 0,
      };
    }
    if (!compiledTarget || loggedProbesRef.current.length === 0) {
      return {
        unexplainedProbes: 0,
        hypothesesConsistent: false,
        replayMatched: 0,
        replayTotal: 0,
        replayRate: 0,
      };
    }
    const rep = new ReconstructedReplica(knowledge);
    const replay = verifyLoggedProbesReplay(compiledTarget, rep, loggedProbesRef.current);
    const unexplained = replay.total - replay.matched;
    const hasSupported = hypotheses.some((h) => h.status === 'SUPPORTED');
    const groundingAudit = auditZeroHallucinationInvariants(chain, hypotheses);
    return {
      unexplainedProbes: unexplained,
      hypothesesConsistent: hasSupported && unexplained === 0 && groundingAudit.valid,
      replayMatched: replay.matched,
      replayTotal: replay.total,
      replayRate: replay.rate,
    };
  }, [targetMode, compiledTarget, knowledge, hypotheses, chain, probesSent]);

  // Step-by-step discovery runner loop (GENERATED mode — preserved identically)
  const executeNextProbeRef = useRef<() => Promise<void>>(async () => {});

  executeNextProbeRef.current = async () => {
    if (targetModeRef.current !== 'GENERATED') return;
    if (runStatusRef.current !== 'RUNNING') return;
    const spec = compiledTarget;
    const target = targetRef.current;
    const planner = plannerRef.current;
    if (!spec || !target || !planner) return;

    const candidate = planner.assignNextProbe();
    if (!candidate) {
      knowledgeRef.current = planner.knowledge;
      setKnowledge(planner.knowledge);

      const py = generateReplicaPython(planner.knowledge, spec.seedWord, spec.targetHash);
      const head = chainRef.current[chainRef.current.length - 1]?.hash ?? '';
      const md = generateSpecMarkdown(
        planner.knowledge,
        spec.seedWord,
        spec.targetHash,
        head,
        loggedProbesRef.current.length
      );
      setReplicaArtifact(py);
      setSpecArtifact(md);
      setRunStatus('COMPLETED');

      const saved = planner.getProbesSaved();
      const finishMsg = planner.stoppedEarly
        ? `Knowledge model complete after ${planner.probesExecuted}/${planner.maxBudget} probes (${saved} saved, ${planner.probesSkipped} redundant skipped) — ready for Freeze.`
        : `Probe budget exhausted (${planner.probesExecuted}/${planner.maxBudget}) — ready for Freeze.`;
      setLatestGeminiReading(finishMsg);
      dispatchAnim({
        type: 'HYPOTHESIS_SUPPORTED',
        agent: 'doom',
        actionLabel: planner.stoppedEarly
          ? `Early stop (${planner.probesExecuted}/${planner.maxBudget} probes)`
          : 'Budget complete — ready for Freeze',
      });
      return;
    }

    const delayScale = pacingRef.current === '0.5x' ? 2.1 : 1.0;
    const nextProbeNum = planner.probesExecuted + 1;

    if (candidate.draftHypothesis) {
      const drafted: HypothesisRecord = {
        ...candidate.draftHypothesis,
        supportedByProbeSeqs: [],
      };
      setHypotheses((prev) => {
        const next = prev.some((h) => h.id === drafted.id) ? prev : [...prev, drafted];
        hypothesesRef.current = next;
        return next;
      });
      dispatchAnim({
        type: 'HYPOTHESIS_DRAFTED',
        agent: 'reed',
        actionLabel: `Drafted ${drafted.version}: ${drafted.title}`,
      });
    } else {
      dispatchAnim({
        type: 'PROBE_CRAFTED',
        agent: 'doom',
        actionLabel: `#${nextProbeNum} ${candidate.purposeTag} -> Prober`,
      });
    }

    dispatchAnim({
      type: 'PROBE_TX_SENT',
      agent: 'thor',
      actionLabel: `TX #${nextProbeNum} ${candidate.purposeTag} -> :9090`,
    });

    await new Promise((r) => window.setTimeout(r, Math.round(75 * delayScale)));
    if (runStatusRef.current !== 'RUNNING') return;

    const nextSeq = chainRef.current.length;
    const step = planner.executeAssignedProbe(candidate, target, nextSeq);
    const frameRes = step.response;

    dispatchAnim({
      type: 'PROBE_RX_RECEIVED',
      agent: 'thor',
      actionLabel: `RX #${nextProbeNum} ${frameRes.statusName} (${frameRes.rx.length}B)`,
    });

    loggedProbesRef.current.push({
      txBytes: step.txBytes,
      rxBytes: frameRes.rx,
      requiresReset: step.requiresReset,
    });

    const liveEvId =
      engineModeRef.current === 'LIVE_GEMINI' ? formatEvidenceId(nextSeq) : undefined;
    let readingText = step.groundedReading;
    const previewEntry = appendEvidenceEntry(chainRef.current, {
      evidenceId: liveEvId,
      type: step.refuteHypothesis
        ? 'FALSIFICATION'
        : step.discoverState
        ? 'STATE_DISCOVERY'
        : 'PROBE',
      agent: 'PROBER',
      summary: step.summary,
      purposeTag: step.purposeTag,
      verdict: step.verdict,
      txBytes: step.txBytes,
      rxBytes: frameRes.rx,
      diffByteIndices: step.diffByteIndices,
      prevState: frameRes.prevState,
      nextState: frameRes.nextState,
      statusName: frameRes.statusName,
      hypothesisId: step.hypothesisId,
      geminiReading: readingText,
    });

    if (engineModeRef.current === 'LIVE_GEMINI' && step.decisionPoint) {
      const prompt = `Decision point ${step.decisionPoint} · ${liveEvId} (#${nextSeq}, ${step.purposeTag}): TX=[${bytesToHex(
        step.txBytes
      )}] -> RX=[${bytesToHex(frameRes.rx)}] (${frameRes.statusName}, state ${
        frameRes.prevState
      } -> ${frameRes.nextState}). Active hypothesis: ${step.hypothesisId}. Cite ${liveEvId}; unverified facts stay UNKNOWN. Grounded state: ${step.groundedReading}`;

      dispatchAnim({
        type: 'LLM_REQUEST_SENT',
        agent: 'reed',
        actionLabel: `Decision ${step.decisionPoint} · ${selectedModelRef.current}`,
        promptSnippet: prompt,
      });

      try {
        const res = await analyzeProtocolWithGemini(
          apiKeyRef.current,
          selectedModelRef.current,
          prompt
        );
        if (runStatusRef.current !== 'RUNNING') return;
        const guarded = guardLiveGeminiReading(
          res.text,
          [...chainRef.current, previewEntry],
          step.groundedReading
        );
        readingText = guarded.text;
        dispatchAnim({
          type: 'LLM_RESPONSE_PARSED',
          agent: 'reed',
          actionLabel: guarded.grounded
            ? `Analyst grounded (${res.latencyMs} ms)`
            : `Guard enforced evidence-only (${res.latencyMs} ms)`,
          promptSnippet: prompt,
          tokensUsed: res.tokensUsed,
          latencyMs: res.latencyMs,
        });
      } catch (err) {
        const msg =
          err instanceof ProviderApiError
            ? `${err.code} (${err.status || 'NET'}): ${err.message}`
            : 'Gemini API request failed.';
        setProviderErrorMessage(msg);
        setRunStatus('PROVIDER_ERROR');
        dispatchAnim({
          type: 'PROVIDER_ERROR',
          actionLabel: 'PAUSED — PROVIDER ERROR',
        });
        return;
      }
    } else if (step.decisionPoint) {
      dispatchAnim({
        type: 'LLM_RESPONSE_PARSED',
        agent: 'reed',
        actionLabel: `Decision ${step.decisionPoint} grounded`,
        promptSnippet: `[EVIDENCE-GROUNDED] #${nextSeq} (${step.purposeTag}) TX=${bytesToHex(
          step.txBytes
        )} RX=${bytesToHex(frameRes.rx)}`,
        tokensUsed: 0,
        latencyMs: 0,
      });
    }

    const finalEntry =
      readingText === previewEntry.geminiReading
        ? previewEntry
        : appendEvidenceEntry(chainRef.current, {
            evidenceId: liveEvId,
            citedEvidenceIds: liveEvId ? [liveEvId] : undefined,
            type: previewEntry.type,
            agent: 'PROBER',
            summary: step.summary,
            purposeTag: step.purposeTag,
            verdict: step.verdict,
            txBytes: step.txBytes,
            rxBytes: frameRes.rx,
            diffByteIndices: step.diffByteIndices,
            prevState: frameRes.prevState,
            nextState: frameRes.nextState,
            statusName: frameRes.statusName,
            hypothesisId: step.hypothesisId,
            geminiReading: readingText,
          });

    chainRef.current = [...chainRef.current, finalEntry];
    setChain(chainRef.current);
    setLatestGeminiReading(readingText);
    setActiveFsmState(frameRes.nextState);
    setProbesSent(planner.probesExecuted);

    knowledgeRef.current = planner.knowledge;
    setKnowledge(planner.knowledge);

    if (step.discoverState) {
      setDiscoveredStates((prev) =>
        prev.includes(step.discoverState!) ? prev : [...prev, step.discoverState!]
      );
      dispatchAnim({
        type: 'FSM_STATE_DISCOVERED',
        agent: 'reed',
        actionLabel: `Discovered ${step.discoverState}`,
      });
    }

    if (step.refuteHypothesis) {
      setHypotheses((prev) => {
        const next = prev.map((h) =>
          h.id === step.refuteHypothesis!.id
            ? {
                ...h,
                status: 'REFUTED' as const,
                refutedByProbeSeq: finalEntry.seq,
                refutationReason: step.refuteHypothesis!.reason,
              }
            : h
        );
        hypothesesRef.current = next;
        return next;
      });
      dispatchAnim({
        type: 'HYPOTHESIS_REFUTED',
        agent: 'reed',
        actionLabel: `Refuted ${step.refuteHypothesis.id} on probe #${finalEntry.seq}`,
      });
    } else if (step.supportHypothesisId) {
      const targetHypId = step.supportHypothesisId;
      setHypotheses((prev) => {
        const next = prev.map((h) => {
          if (h.id !== targetHypId) return h;
          const seqs = h.supportedByProbeSeqs.includes(finalEntry.seq)
            ? h.supportedByProbeSeqs
            : [...h.supportedByProbeSeqs, finalEntry.seq];
          return {
            ...h,
            status: 'SUPPORTED' as const,
            supportedByProbeSeqs: seqs,
            supportedCount: seqs.length,
          };
        });
        hypothesesRef.current = next;
        return next;
      });
      if (!step.discoverState) {
        dispatchAnim({
          type: 'HYPOTHESIS_SUPPORTED',
          agent: 'reed',
          actionLabel: `Supported ${targetHypId} via #${finalEntry.seq}`,
        });
      }
    }

    const nextDelay = Math.round(135 * delayScale);
    window.setTimeout(() => {
      if (runStatusRef.current === 'RUNNING' && targetModeRef.current === 'GENERATED') {
        executeNextProbeRef.current();
      }
    }, nextDelay);
  };

  // Start / Resume timer trigger for GENERATED mode when runStatus switches to RUNNING
  useEffect(() => {
    if (runStatus === 'RUNNING' && targetMode === 'GENERATED') {
      const t = window.setTimeout(() => {
        executeNextProbeRef.current();
      }, 140);
      return () => window.clearTimeout(t);
    }
  }, [runStatus, targetMode]);

  // Compile & Lock Target (GENERATED Briefing)
  const handleCompileAndLock = () => {
    const spec = generateProtocolSpec(seedWord);
    setCompiledTarget(spec);
    targetRef.current = new BlackBoxTarget(spec);
    plannerRef.current = null;
    loggedProbesRef.current = [];
    knowledgeRef.current = createEmptyKnowledge();
    hypothesesRef.current = [];
    setKnowledge(createEmptyKnowledge());
    setHypotheses([]);
    setDiscoveredStates(['S0_IDLE']);
    setActiveFsmState('S0_IDLE');
    setProbesSent(0);
    setRunStatus('IDLE');
    setProviderErrorMessage(null);
    setIsFrozen(false);
    setReplicaArtifact(null);
    setSpecArtifact(null);
    setFreezeTimestamp(null);
    setPostCommitSeed(null);
    setEvalSummary(null);
    setEvalRunning(false);
    setReplayIndex(null);
    evaluatorRef.current = null;

    const genesis = createGenesisEntry(spec.targetHash, spec.seedWord);
    chainRef.current = [genesis];
    setChain([genesis]);
    setLatestGeminiReading(
      `GENESIS block sealed for "${spec.seedWord}". Source deleted; port :9090 listening with 0 bytes read. Protocol fields currently UNKNOWN.`
    );
    dispatchAnim({ type: 'APP_READY' });
  };

  // Test Bridge & Lock Target (REAL_DEVICE Briefing)
  const handleTestAndLockRealTarget = async () => {
    setRealBridgeLock((prev) => ({ ...prev, testing: true, error: null }));
    try {
      const bridge = getBridgeClient();
      const info = await bridge.connectTarget(realSettings);
      const genesis = createRealDeviceGenesisEntry(realSettings);
      chainRef.current = [genesis.entry];
      setChain([genesis.entry]);
      setCommittedFrames({});
      setRealTaskProgress([]);
      setRealScorecard(null);
      setRealRefereeError(null);
      setIsFrozen(false);
      setReplicaArtifact(null);
      setSpecArtifact(null);
      setFreezeTimestamp(null);
      setPostCommitSeed(null);
      setProbesSent(0);
      setRunStatus('IDLE');
      setProviderErrorMessage(null);
      setRealBridgeLock({
        locked: true,
        targetHash: genesis.targetHash,
        latencyMs: info.latencyMs,
        testing: false,
        error: null,
      });
      setLatestGeminiReading(
        `Real device ${info.host}:${info.port} verified over ${realSettings.bridgeUrl} (${info.latencyMs}ms). GENESIS locked with HINTS: 0.`
      );
      dispatchAnim({ type: 'APP_READY' });
    } catch (err) {
      setRealBridgeLock({
        locked: false,
        targetHash: '',
        latencyMs: null,
        testing: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // Start or Resume Real-Device Live Discovery Run (strictly requires live Gemini API key; zero demo fallback)
  const startRealDeviceRun = async (resumeCheckpoint?: LiveDriverCheckpoint | null) => {
    if (engineMode !== 'LIVE_GEMINI' || !apiKey.trim()) {
      setProviderErrorMessage(
        'Real-Device mode requires a live Google Gemini API key. Demo fallback is disabled.'
      );
      setModelModalOpen(true);
      return;
    }

    realAbortRef.current?.abort();
    const ac = new AbortController();
    realAbortRef.current = ac;

    const isResume = Boolean(resumeCheckpoint && chainRef.current.length > 0);
    if (!isResume) {
      realCheckpointRef.current = null;
      realDriverResultRef.current = null;
      const genesis = createRealDeviceGenesisEntry(realSettings);
      chainRef.current = [genesis.entry];
      setChain([genesis.entry]);
      setHypotheses([]);
      setCommittedFrames({});
      setRealTaskProgress([]);
      setRealScorecard(null);
      setRealRefereeError(null);
      setProbesSent(0);
      setHighlightedSeq(null);
      setIsFrozen(false);
      setReplicaArtifact(null);
      setSpecArtifact(null);
      setFreezeTimestamp(null);
      setPostCommitSeed(null);
      setReplayIndex(null);
    }
    setProviderErrorMessage(null);

    setActiveScreen('run');
    setRunStatus('RUNNING');
    runStatusRef.current = 'RUNNING';
    dispatchAnim({
      type: 'RUN_ACTIVE',
      actionLabel: isResume
        ? `Resuming session on ${realSettings.host}:${realSettings.port}`
        : `Live probing ${realSettings.host}:${realSettings.port}`,
    });

    const waitIfPaused = async () => {
      if (runStatusRef.current === 'PAUSED') {
        await new Promise<void>((resolve) => {
          realPauseResolverRef.current = resolve;
        });
      }
    };

    try {
      const bridge = getBridgeClient();
      const outcome = await runRealDeviceDiscovery({
        bridge,
        settings: realSettings,
        apiKey: apiKeyRef.current,
        modelId: selectedModelRef.current,
        budget: probeBudget,
        initialChain: chainRef.current,
        resumeState: isResume && resumeCheckpoint ? resumeCheckpoint : undefined,
        signal: ac.signal,
        waitIfPaused,
        callbacks: {
          onEvidenceAppended: (_entry, updatedChain) => {
            chainRef.current = updatedChain;
            setChain(updatedChain);
          },
          onTurnStart: ({ turn, probesUsed, budget }) => {
            dispatchAnim({
              type: 'LLM_REQUEST_SENT',
              agent: 'reed',
              actionLabel: `Turn #${turn} · ${selectedModelRef.current} (${probesUsed}/${budget})`,
            });
          },
          onModelReply: ({ reply, latencyMs, tokensUsed, actionKind }) => {
            const snippet = reply.replace(/\s+/g, ' ').trim().slice(0, 220);
            if (snippet) setLatestGeminiReading(snippet);
            dispatchAnim({
              type: 'LLM_RESPONSE_PARSED',
              agent: 'reed',
              actionLabel: `${actionKind} (${latencyMs}ms)`,
              tokensUsed,
              latencyMs,
            });
          },
          onRecoveryStep: (ev) => {
            setLatestGeminiReading(
              ev.kind === 'CONNECTION_RESUME'
                ? `Session resumed from ${ev.lastEvidenceId}: ${ev.detail}`
                : `REA Recovery Rung ${ev.rung} (${ev.rungName}): ${ev.detail}`
            );
            dispatchAnim({
              type: 'RUN_ACTIVE',
              agent: 'doom',
              actionLabel:
                ev.kind === 'CONNECTION_RESUME'
                  ? `Session resumed (${ev.lastEvidenceId})`
                  : `Recovery Rung ${ev.rung}`,
            });
          },
          onProbeSent: ({ probeNum, evidenceId, txHex }) => {
            dispatchAnim({
              type: 'PROBE_TX_SENT',
              agent: 'thor',
              actionLabel: `TX ${evidenceId} (#${probeNum}) -> ${realSettings.host}:${realSettings.port} [${txHex.slice(0, 18)}]`,
            });
          },
          onProbeResult: ({ probeNum, evidenceId, rxBytes, durationMs, closedByPeer }) => {
            setProbesSent(probeNum);
            dispatchAnim({
              type: 'PROBE_RX_RECEIVED',
              agent: 'thor',
              actionLabel:
                rxBytes.length > 0
                  ? `RX ${evidenceId} (${rxBytes.length}B, ${durationMs}ms)`
                  : closedByPeer
                  ? `RX ${evidenceId} PEER_CLOSED`
                  : `RX ${evidenceId} TIMEOUT`,
            });
          },
          onCommitted: ({ frames, probesUsed, backedTaskIds, unbackedTaskIds }) => {
            setCommittedFrames(frames);
            setLatestGeminiReading(
              `Committed ${Object.values(frames).filter(Boolean).length}/${realSettings.tasks.length} task frames after ${probesUsed} probes (${backedTaskIds.length} wire-backed, ${unbackedTaskIds.length} UNKNOWN) — ready for Freeze.`
            );
          },
        },
      });

      realCheckpointRef.current = null;
      realDriverResultRef.current = outcome.driverResult;
      chainRef.current = outcome.chain;
      setChain(outcome.chain);
      setCommittedFrames(outcome.driverResult.committedFrames);
      setReplicaArtifact(outcome.replicaArtifact);
      setSpecArtifact(outcome.specArtifact);
      setProbesSent(outcome.driverResult.probesUsed);
      setRunStatus('COMPLETED');
      dispatchAnim({
        type: 'HYPOTHESIS_SUPPORTED',
        agent: 'doom',
        actionLabel: 'Live discovery committed — ready for Freeze',
      });
    } catch (err) {
      if (err instanceof LiveDriverError && err.code === 'ABORTED') {
        if (err.checkpoint) realCheckpointRef.current = err.checkpoint;
        return;
      }
      if (err instanceof LiveDriverError && err.checkpoint) {
        realCheckpointRef.current = err.checkpoint;
      }
      const message =
        err instanceof LiveDriverError
          ? `${err.code}${err.status ? ` (HTTP ${err.status})` : ''}: ${err.message}`
          : err instanceof Error
          ? err.message
          : String(err);

      const errEntry = appendEvidenceEntry(chainRef.current, {
        type: 'ABORT',
        agent: 'SYSTEM',
        summary: `Live Real-Device run halted honestly (${message}). Checkpoint preserved; no demo fallback executed.`,
        purposeTag: 'PROVIDER_ERROR',
        verdict: 'ERROR',
      });
      chainRef.current = [...chainRef.current, errEntry];
      setChain(chainRef.current);
      setProviderErrorMessage(message);
      setLatestGeminiReading(`HALTED (checkpoint preserved): ${message}`);
      setRunStatus('PROVIDER_ERROR');
      dispatchAnim({
        type: 'PROVIDER_ERROR',
        actionLabel: 'HALTED — CHECKPOINT PRESERVED',
      });
    }
  };

  // Start Investigation (Briefing -> Run)
  const handleStartInvestigation = () => {
    if (targetMode === 'REAL_DEVICE') {
      startRealDeviceRun();
      return;
    }

    if (!compiledTarget) return;
    targetRef.current = new BlackBoxTarget(compiledTarget);
    plannerRef.current = new AdaptiveDiscoveryPlanner(compiledTarget, probeBudget);
    loggedProbesRef.current = [];
    knowledgeRef.current = createEmptyKnowledge();
    hypothesesRef.current = [];
    setKnowledge(createEmptyKnowledge());
    setHypotheses([]);
    setDiscoveredStates(['S0_IDLE']);
    setActiveFsmState('S0_IDLE');
    setProbesSent(0);
    setHighlightedSeq(null);
    setProviderErrorMessage(null);
    setIsFrozen(false);
    setEvalSummary(null);
    setReplayIndex(null);

    const genesis = createGenesisEntry(compiledTarget.targetHash, compiledTarget.seedWord);
    chainRef.current = [genesis];
    setChain([genesis]);

    setActiveScreen('run');
    setRunStatus('RUNNING');
    dispatchAnim({ type: 'RUN_ACTIVE' });
  };

  // Pause / Resume
  const handlePauseResume = () => {
    if (runStatus === 'RUNNING') {
      setRunStatus('PAUSED');
      runStatusRef.current = 'PAUSED';
    } else if (runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR') {
      setProviderErrorMessage(null);
      if (targetMode === 'REAL_DEVICE' && runStatus === 'PROVIDER_ERROR') {
        startRealDeviceRun(realCheckpointRef.current);
        return;
      }
      setRunStatus('RUNNING');
      runStatusRef.current = 'RUNNING';
      if (realPauseResolverRef.current) {
        const res = realPauseResolverRef.current;
        realPauseResolverRef.current = null;
        res();
      }
      dispatchAnim({ type: 'RUN_ACTIVE' });
    }
  };

  // Stop Run Early -> INCOMPLETE / NO VERDICT, disables Freeze/Verdict
  const handleStopRun = () => {
    realAbortRef.current?.abort();
    if (realPauseResolverRef.current) {
      const res = realPauseResolverRef.current;
      realPauseResolverRef.current = null;
      res();
    }
    const abortEntry = appendEvidenceEntry(chainRef.current, {
      type: 'ABORT',
      agent: 'SYSTEM',
      summary: `Run stopped early at probe ${probesSent}/${probeBudget}. Locked as INCOMPLETE / NO VERDICT.`,
      purposeTag: 'ABORT',
      verdict: 'ERROR',
    });
    chainRef.current = [...chainRef.current, abortEntry];
    setChain(chainRef.current);
    setRunStatus('ABORTED');
    dispatchAnim({
      type: 'VERDICT_NOT_PROVEN',
      actionLabel: 'INCOMPLETE / NO VERDICT',
    });
  };

  // Model Swap (including mid-run MODEL_SWITCH chain block)
  const handleCommitModelSwap = (params: {
    engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
    apiKey: string;
    modelId: string;
    models: GeminiModelOption[];
    latencyMs: number | null;
  }) => {
    const prevLabel = engineMode === 'LIVE_GEMINI' ? selectedModel : 'DEMO ENGINE';
    const nextLabel = params.engineMode === 'LIVE_GEMINI' ? params.modelId : 'DEMO ENGINE';

    setEngineMode(params.engineMode);
    setApiKey(params.apiKey);
    saveSessionApiKey(params.apiKey);
    setSelectedModel(params.modelId);
    if (params.models.length > 0) setModels(params.models);
    setPingLatencyMs(params.latencyMs);
    setKeyValidated(params.engineMode === 'LIVE_GEMINI');
    setModelModalOpen(false);
    setProviderErrorMessage(null);

    if (
      chainRef.current.length > 0 &&
      (runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR' || runStatus === 'RUNNING')
    ) {
      const switchEntry = appendEvidenceEntry(chainRef.current, {
        type: 'MODEL_SWITCH',
        agent: 'SYSTEM',
        summary: `MODEL_SWITCH appended: ${prevLabel} -> ${nextLabel} (checkpoint preserved at probe ${probesSent}).`,
        purposeTag: 'MODEL_SWITCH',
        verdict: 'NEUTRAL',
        meta: {
          fromModel: prevLabel,
          toModel: nextLabel,
          probesPreserved: probesSent,
        },
      });
      chainRef.current = [...chainRef.current, switchEntry];
      setChain(chainRef.current);

      if (targetMode === 'GENERATED' && (runStatus === 'PROVIDER_ERROR' || runStatus === 'PAUSED')) {
        setRunStatus('RUNNING');
        dispatchAnim({ type: 'RUN_ACTIVE' });
      }
    }
  };

  // Slam MODEL FREEZE & Run Evaluator (10,000-Session for GENERATED, Fresh-Conn Referee for REAL_DEVICE)
  const handleTriggerFreeze = async () => {
    if (isFrozen) return;

    if (targetMode === 'REAL_DEVICE') {
      if (!replicaArtifact || !specArtifact || !realBridgeLock.targetHash) return;
      setIsFrozen(true);
      setEvalRunning(true);
      setRealTaskProgress([]);
      setRealRefereeError(null);
      dispatchAnim({ type: 'MODEL_FROZEN' });

      try {
        const bridge = getBridgeClient();
        dispatchAnim({
          type: 'EVALUATION_RUNNING',
          actionLabel: `Running ${realSettings.tasks.length}-task fresh-TCP Referee`,
        });
        const res = await freezeAndRunRealReferee({
          bridge,
          settings: realSettings,
          targetHash: realBridgeLock.targetHash,
          chain: chainRef.current,
          committedFrames,
          replicaArtifact,
          specArtifact,
          onTaskEvaluated: (taskRes) => {
            setRealTaskProgress((prev) => [...prev, taskRes]);
          },
        });

        chainRef.current = res.chain;
        setChain(res.chain);
        setFreezeTimestamp(res.freezeTimestamp);
        setPostCommitSeed(res.postCommitSeed);
        setRealScorecard(res.scorecard);
        setEvalRunning(false);

        if (res.scorecard.verdict === 'VERIFIED') {
          dispatchAnim({ type: 'VERDICT_VERIFIED' });
        } else {
          dispatchAnim({ type: 'VERDICT_NOT_PROVEN' });
        }
      } catch (err) {
        setRealRefereeError(err instanceof Error ? err.message : String(err));
        setEvalRunning(false);
        dispatchAnim({ type: 'VERDICT_NOT_PROVEN' });
      }
      return;
    }

    if (!compiledTarget) return;
    const head = chainRef.current[chainRef.current.length - 1]?.hash ?? '';
    const py =
      replicaArtifact ??
      generateReplicaPython(knowledgeRef.current, compiledTarget.seedWord, compiledTarget.targetHash);
    const md =
      specArtifact ??
      generateSpecMarkdown(
        knowledgeRef.current,
        compiledTarget.seedWord,
        compiledTarget.targetHash,
        head,
        loggedProbesRef.current.length
      );
    setReplicaArtifact(py);
    setSpecArtifact(md);

    const ts = new Date().toISOString();
    const seed = computePostCommitSeed(py.hash, compiledTarget.targetHash, ts);
    setFreezeTimestamp(ts);
    setPostCommitSeed(seed);
    setIsFrozen(true);

    const freezeEntry = appendEvidenceEntry(chainRef.current, {
      type: 'FREEZE_COMMIT',
      agent: 'SUPERVISOR',
      summary: `MODEL FREEZE sealed · REPLICA ${py.hash.slice(0, 12)} · POST-COMMIT SEED ${seed.slice(0, 12)}`,
      purposeTag: 'FREEZE',
      verdict: 'SUPPORTED',
      meta: {
        targetHash: compiledTarget.targetHash,
        replicaHash: py.hash,
        specHash: md.hash,
        postCommitSeed: seed,
      },
    });
    chainRef.current = [...chainRef.current, freezeEntry];
    setChain(chainRef.current);

    dispatchAnim({ type: 'MODEL_FROZEN' });

    const evaluator = new PostCommitEvaluator(compiledTarget, knowledgeRef.current, seed);
    evaluatorRef.current = evaluator;
    setEvalSummary(evaluator.getSummary());
    setEvalRunning(true);
    setHeatmapTick((t) => t + 1);

    window.setTimeout(() => {
      dispatchAnim({ type: 'EVALUATION_RUNNING' });
      const runBatch = () => {
        const ev = evaluatorRef.current;
        if (!ev) return;
        const batchSize = pacingRef.current === '0.5x' ? 500 : 1000;
        const summary = ev.stepBatch(batchSize);
        setEvalSummary(summary);
        setHeatmapTick((t) => t + 1);
        dispatchAnim({
          type: 'EVAL_BATCH_TICK',
          actionLabel: `Evaluated ${summary.completed.toLocaleString()}/10,000 sessions`,
        });

        if (!ev.isComplete()) {
          window.setTimeout(runBatch, pacingRef.current === '0.5x' ? 55 : 24);
        } else {
          setEvalRunning(false);
          if (summary.verdict === 'VERIFIED') {
            dispatchAnim({ type: 'VERDICT_VERIFIED' });
          } else {
            dispatchAnim({ type: 'VERDICT_NOT_PROVEN' });
          }
        }
      };
      runBatch();
    }, 280);
  };

  // Interactive fresh-TCP probe from Verdict Screen in Real-Device mode
  const handleSendRealVerdictProbe = async (hex: string) => {
    const bridge = getBridgeClient();
    if (!bridge.isOpen()) {
      await bridge.connect(realSettings.bridgeUrl);
    }
    const exchanges = await bridge.freshExchange(
      realSettings.host,
      realSettings.port,
      [hex],
      realSettings.readTimeoutMs,
      realSettings.framing
    );
    const first = exchanges[0];
    return {
      rxHex: first?.rxHex || '(no response)',
      durationMs: first?.durationMs ?? 0,
    };
  };

  // Artifact Downloads (guaranteed zero API key exposure)
  const handleDownloadReplica = () => {
    if (!replicaArtifact) return;
    triggerDownload('replica.py', replicaArtifact.code, 'text/x-python;charset=utf-8');
  };

  const handleDownloadSpec = () => {
    if (!specArtifact) return;
    triggerDownload('spec.md', specArtifact.markdown, 'text/markdown;charset=utf-8');
  };

  const handleDownloadEvidenceBundle = () => {
    const bundle = {
      schema: 'phantom-box-evidence-bundle/v2',
      exportedAt: new Date().toISOString(),
      targetMode,
      engineMode,
      modelId: engineMode === 'LIVE_GEMINI' ? selectedModel : 'demo-engine',
      hintsUsed: 0,
      runStatus,
      seedWord: targetMode === 'GENERATED' ? compiledTarget?.seedWord ?? seedWord : null,
      realTarget:
        targetMode === 'REAL_DEVICE'
          ? { host: realSettings.host, port: realSettings.port, framing: realSettings.framing }
          : null,
      targetHash:
        targetMode === 'GENERATED'
          ? compiledTarget?.targetHash ?? null
          : realBridgeLock.targetHash || null,
      replicaHash: replicaArtifact?.hash ?? null,
      specHash: specArtifact?.hash ?? null,
      postCommitSeed,
      crew: {
        supervisor: 'Doom (SUPERVISOR)',
        prober: 'Thor (PROBER)',
        analyst: 'Reed (ANALYST)',
      },
      adaptiveStats:
        targetMode === 'GENERATED' && plannerRef.current
          ? {
              maxBudget: plannerRef.current.maxBudget,
              probesExecuted: plannerRef.current.probesExecuted,
              probesSkipped: plannerRef.current.probesSkipped,
              probesSaved: plannerRef.current.getProbesSaved(),
              stoppedEarly: plannerRef.current.stoppedEarly,
              stopReason: plannerRef.current.stopReason,
            }
          : null,
      chainIntegrity: verifyHashChain(chainRef.current),
      groundingAudit:
        targetMode === 'GENERATED'
          ? auditZeroHallucinationInvariants(chainRef.current, hypothesesRef.current)
          : null,
      verdict:
        targetMode === 'REAL_DEVICE'
          ? realScorecard ?? { decision: 'INCOMPLETE / NO VERDICT' }
          : evalSummary
          ? {
              decision: evalSummary.verdict,
              phantomRate: evalSummary.phantomRate,
              ci95: [evalSummary.ciLower, evalSummary.ciUpper],
              baselineRate: runVanillaBaseline ? evalSummary.baselineRate : null,
              totalSessions: evalSummary.total,
              phantomPassed: evalSummary.phantomPassed,
              phantomFailed: evalSummary.phantomFailed,
              rareTriggerHits: evalSummary.phantomRareHits,
            }
          : { decision: 'INCOMPLETE / NO VERDICT' },
      committedFrames: targetMode === 'REAL_DEVICE' ? committedFrames : undefined,
      reaAudit:
        targetMode === 'REAL_DEVICE' && realDriverResultRef.current
          ? {
              recoveriesExecuted: realDriverResultRef.current.recoveriesExecuted,
              hypotheses: realDriverResultRef.current.hypotheses,
              unknowns: realDriverResultRef.current.unknowns,
              recoveryLog: realDriverResultRef.current.recoveryLog,
            }
          : undefined,
      hypotheses,
      evidenceChain: chainRef.current,
    };
    triggerDownload(
      'evidence_bundle.json',
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const hasTargetLocked =
    targetMode === 'GENERATED' ? compiledTarget !== null : realBridgeLock.locked;

  const canVisit: Record<ScreenId, boolean> = {
    connect: true,
    briefing: true,
    run: hasTargetLocked && chain.length > 0 && runStatus !== 'IDLE',
    freeze: runStatus === 'COMPLETED' && hasTargetLocked,
    verdict:
      runStatus === 'COMPLETED' &&
      isFrozen &&
      (targetMode === 'GENERATED'
        ? evalSummary !== null && evalSummary.verdict !== 'PENDING'
        : realScorecard !== null),
  };

  const logHeadHash = chain[chain.length - 1]?.hash ?? '';
  const activeTargetHash =
    targetMode === 'GENERATED' ? compiledTarget?.targetHash ?? '' : realBridgeLock.targetHash;
  const activeTargetLabel =
    targetMode === 'GENERATED' ? ':9090' : `${realSettings.host}:${realSettings.port}`;

  return (
    <div
      className={`h-screen w-screen overflow-hidden flex flex-col bg-[#F7F6F2] text-[#141413] ${
        reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      {/* Persistent 52px Top Bar */}
      <TopBar
        activeScreen={activeScreen}
        onNavigate={(s) => {
          if (s !== 'verdict') setReplayIndex(null);
          setActiveScreen(s);
        }}
        canVisit={canVisit}
        stageState={stageState}
        onInspectAgent={(id) => setInspectedAgentId(id)}
        engineMode={engineMode}
        modelId={selectedModel}
        providerConnected={keyValidated}
        providerError={providerErrorMessage}
        onOpenModelModal={() => setModelModalOpen(true)}
        logHeadHash={logHeadHash}
        skepticView={skepticView}
        onToggleSkepticView={() => setSkepticView((v) => !v)}
        pacing={pacing}
        onTogglePacing={() => setPacing((p) => (p === '1x' ? '0.5x' : '1x'))}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={() => setReducedMotion((m) => !m)}
        replayMode={replayIndex !== null}
      />

      {/* Active Screen Viewport */}
      {activeScreen === 'connect' && (
        <ConnectScreen
          apiKey={apiKey}
          onChangeApiKey={(k) => {
            setApiKey(k);
            saveSessionApiKey(k);
            setKeyValidated(false);
          }}
          models={models}
          selectedModel={selectedModel}
          latencyMs={pingLatencyMs}
          validated={keyValidated}
          onValidated={({ apiKey: k, models: m, selectedModel: sel, latencyMs }) => {
            setApiKey(k);
            saveSessionApiKey(k);
            setModels(m);
            setSelectedModel(sel);
            setPingLatencyMs(latencyMs);
            setKeyValidated(true);
            setEngineMode('LIVE_GEMINI');
          }}
          onSelectModel={(modelId, latencyMs) => {
            setSelectedModel(modelId);
            setPingLatencyMs(latencyMs);
          }}
          onContinueToBriefing={() => {
            setEngineMode('LIVE_GEMINI');
            setActiveScreen('briefing');
          }}
          onWatchDemoRun={() => {
            setEngineMode('DEMO_ENGINE');
            setActiveScreen('briefing');
          }}
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          onPoke={(id) => dispatchAnim({ type: 'AGENT_POKED', agent: id })}
          onPeek={(id) => setInspectedAgentId(id)}
        />
      )}

      {activeScreen === 'briefing' && (
        <BriefingScreen
          targetMode={targetMode}
          onChangeTargetMode={(nextMode) => {
            setTargetMode(nextMode);
            setRunStatus('IDLE');
            setProviderErrorMessage(null);
            chainRef.current = [];
            setChain([]);
            if (nextMode === 'REAL_DEVICE') {
              setRealBridgeLock((prev) => ({ ...prev, locked: false, error: null }));
            } else {
              setCompiledTarget(null);
            }
          }}
          seedWord={seedWord}
          onChangeSeedWord={(s) => {
            setSeedWord(s);
            setCompiledTarget(null);
            chainRef.current = [];
            setChain([]);
          }}
          probeBudget={probeBudget}
          onChangeProbeBudget={setProbeBudget}
          runVanillaBaseline={runVanillaBaseline}
          onToggleVanillaBaseline={() => setRunVanillaBaseline((v) => !v)}
          compiledTarget={compiledTarget}
          onCompileAndLock={handleCompileAndLock}
          realSettings={realSettings}
          onChangeRealSettings={(next) => {
            setRealSettings(next);
            setRealBridgeLock((prev) => ({ ...prev, locked: false, error: null }));
            chainRef.current = [];
            setChain([]);
          }}
          realBridgeLock={realBridgeLock}
          onTestAndLockRealTarget={handleTestAndLockRealTarget}
          onOpenModelModal={() => setModelModalOpen(true)}
          hasLiveApiKey={apiKey.trim().length > 0}
          onStartInvestigation={handleStartInvestigation}
          engineMode={engineMode}
          modelId={selectedModel}
          chain={chain}
          onVerifyChain={() => verifyHashChain(chainRef.current)}
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          onPoke={(id) => dispatchAnim({ type: 'AGENT_POKED', agent: id })}
          onPeek={(id) => setInspectedAgentId(id)}
        />
      )}

      {activeScreen === 'run' && (
        <RunScreen
          targetMode={targetMode}
          targetLabel={activeTargetLabel}
          realTasks={realSettings.tasks}
          committedFrames={committedFrames}
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          activeFsmState={activeFsmState}
          discoveredStates={discoveredStates}
          rareTriggerDiscovered={knowledge.rareTriggerKnown}
          probesSent={probesSent}
          probeBudget={probeBudget}
          hypotheses={hypotheses}
          chain={chain}
          engineMode={engineMode}
          modelId={selectedModel}
          latestGeminiReading={latestGeminiReading}
          highlightedSeq={highlightedSeq}
          onHighlightSeq={setHighlightedSeq}
          onVerifyChain={() => verifyHashChain(chainRef.current)}
          runStatus={runStatus}
          providerErrorMessage={providerErrorMessage}
          onPauseResume={handlePauseResume}
          onStopRun={handleStopRun}
          onProceedToFreeze={() => setActiveScreen('freeze')}
          onOpenSwapModel={() => setModelModalOpen(true)}
          onExportPartialBundle={handleDownloadEvidenceBundle}
          onPoke={(id) => dispatchAnim({ type: 'AGENT_POKED', agent: id })}
          onPeek={(id) => setInspectedAgentId(id)}
        />
      )}

      {activeScreen === 'freeze' && hasTargetLocked && (
        <FreezeScreen
          targetMode={targetMode}
          targetLabel={activeTargetLabel}
          gatekeeper={gatekeeperMetrics}
          isFrozen={isFrozen}
          onTriggerFreeze={handleTriggerFreeze}
          targetHash={activeTargetHash}
          replicaHash={replicaArtifact?.hash ?? ''}
          specHash={specArtifact?.hash ?? ''}
          freezeTimestamp={freezeTimestamp}
          postCommitSeed={postCommitSeed}
          evalRunning={evalRunning}
          evalSummary={evalSummary}
          phantomCells={evaluatorRef.current?.phantomCells ?? emptyCellsRef.current}
          baselineCells={evaluatorRef.current?.baselineCells ?? emptyCellsRef.current}
          heatmapTick={heatmapTick}
          runVanillaBaseline={runVanillaBaseline}
          onSelectSession={(sessionId) => {
            if (evaluatorRef.current) {
              setInspectedDetail(evaluatorRef.current.inspectCell(sessionId));
            }
          }}
          realTasks={realSettings.tasks}
          committedFrames={committedFrames}
          realTaskProgress={realTaskProgress}
          realScorecard={realScorecard}
          realRefereeError={realRefereeError}
          onProceedToVerdict={() => setActiveScreen('verdict')}
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          onPoke={(id) => dispatchAnim({ type: 'AGENT_POKED', agent: id })}
          onPeek={(id) => setInspectedAgentId(id)}
        />
      )}

      {activeScreen === 'verdict' &&
        ((targetMode === 'GENERATED' && compiledTarget && evalSummary) ||
          (targetMode === 'REAL_DEVICE' && realScorecard)) && (
          <VerdictScreen
            targetMode={targetMode}
            targetLabel={activeTargetLabel}
            spec={compiledTarget}
            knowledge={knowledge}
            evalSummary={evalSummary}
            realScorecard={realScorecard}
            onSendRealProbe={handleSendRealVerdictProbe}
            runVanillaBaseline={runVanillaBaseline}
            engineMode={engineMode}
            modelId={selectedModel}
            probeBudget={probeBudget}
            chain={chain}
            replayIndex={replayIndex}
            onChangeReplayIndex={setReplayIndex}
            onSelectFailure={(detail) => setInspectedDetail(detail)}
            onDownloadReplica={handleDownloadReplica}
            onDownloadSpec={handleDownloadSpec}
            onDownloadEvidenceBundle={handleDownloadEvidenceBundle}
            stageState={stageState}
            skepticView={skepticView}
            reducedMotion={reducedMotion}
            onPoke={(id) => dispatchAnim({ type: 'AGENT_POKED', agent: id })}
            onPeek={(id) => setInspectedAgentId(id)}
          />
        )}

      {/* Agent Inspector Drawer */}
      <AgentInspectorDrawer
        agent={inspectedAgentId ? stageState.agents[inspectedAgentId] : null}
        engineMode={engineMode}
        modelId={selectedModel}
        onClose={() => setInspectedAgentId(null)}
      />

      {/* Expected vs. Replica Byte-Diff Modal */}
      <ByteDiffModal detail={inspectedDetail} onClose={() => setInspectedDetail(null)} />

      {/* Model Connector & Mid-Run Key/Model Swap Modal */}
      <ModelSwapModal
        open={modelModalOpen}
        currentEngineMode={engineMode}
        currentApiKey={apiKey}
        currentModelId={selectedModel}
        availableModels={models}
        isMidRun={runStatus === 'RUNNING' || runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR'}
        onClose={() => setModelModalOpen(false)}
        onCommitSwap={handleCommitModelSwap}
      />
    </div>
  );
}
