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
import { bytesToHex } from './engine/crypto';
import {
  buildDiscoveryPlan,
  DiscoveryStepSpec,
  HypothesisRecord,
  verifyLoggedProbesReplay,
} from './engine/discoveryPlan';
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
  verifyHashChain,
} from './engine/hashChain';
import {
  BlackBoxTarget,
  FsmState,
  generateProtocolSpec,
  ProtocolSpec,
} from './engine/protocol';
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
import { BriefingScreen } from './screens/BriefingScreen';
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

  // Briefing Configuration & Compiled Target
  const [seedWord, setSeedWord] = useState('KRONOS-7');
  const [probeBudget, setProbeBudget] = useState(60);
  const [runVanillaBaseline, setRunVanillaBaseline] = useState(true);
  const [compiledTarget, setCompiledTarget] = useState<ProtocolSpec | null>(null);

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

  // Freeze & 10,000-Session Evaluator State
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

  // Mutable Refs for Run Engine & Evaluator Loop
  const targetRef = useRef<BlackBoxTarget | null>(null);
  const planRef = useRef<DiscoveryStepSpec[]>([]);
  const stepCursorRef = useRef<number>(0);
  const loggedProbesRef = useRef<Array<{ txBytes: number[]; rxBytes: number[]; requiresReset?: boolean }>>([]);
  const knowledgeRef = useRef<DiscoveredKnowledge>(createEmptyKnowledge());
  const chainRef = useRef<EvidenceEntry[]>([]);
  const runStatusRef = useRef<RunStatus>('IDLE');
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
    return {
      unexplainedProbes: unexplained,
      hypothesesConsistent: hasSupported && unexplained === 0,
      replayMatched: replay.matched,
      replayTotal: replay.total,
      replayRate: replay.rate,
    };
  }, [compiledTarget, knowledge, hypotheses, probesSent]);

  // Step-by-step discovery runner loop
  const executeNextProbeRef = useRef<() => Promise<void>>(async () => {});

  executeNextProbeRef.current = async () => {
    if (runStatusRef.current !== 'RUNNING') return;
    const spec = compiledTarget;
    const target = targetRef.current;
    if (!spec || !target) return;

    const idx = stepCursorRef.current;
    if (idx >= planRef.current.length) {
      // Discovery budget complete — generate frozen candidate preview artifacts
      const py = generateReplicaPython(knowledgeRef.current, spec.seedWord, spec.targetHash);
      const head = chainRef.current[chainRef.current.length - 1]?.hash ?? '';
      const md = generateSpecMarkdown(
        knowledgeRef.current,
        spec.seedWord,
        spec.targetHash,
        head,
        loggedProbesRef.current.length
      );
      setReplicaArtifact(py);
      setSpecArtifact(md);
      setRunStatus('COMPLETED');
      dispatchAnim({
        type: 'HYPOTHESIS_SUPPORTED',
        agent: 'reed',
        actionLabel: 'Discovery budget complete — ready for Freeze',
      });
      return;
    }

    const step = planRef.current[idx];
    const delayScale = pacingRef.current === '0.5x' ? 2.1 : 1.0;

    // 1. Hypothesis drafted or probe crafted
    if (step.draftHypothesis) {
      setHypotheses((prev) =>
        prev.some((h) => h.id === step.draftHypothesis!.id) ? prev : [...prev, step.draftHypothesis!]
      );
      dispatchAnim({
        type: 'HYPOTHESIS_DRAFTED',
        agent: 'reed',
        actionLabel: `Drafted ${step.draftHypothesis.version}: ${step.draftHypothesis.title}`,
      });
    } else {
      dispatchAnim({
        type: 'PROBE_CRAFTED',
        agent: 'tony',
        actionLabel: `Crafted ${step.purposeTag} frame (${step.txBytes.length}B)`,
      });
    }

    // 2. Thor executes socket probe -> TX packet travels down conduit cable
    if (step.requiresReset) {
      target.reset();
    }
    dispatchAnim({
      type: 'PROBE_TX_SENT',
      agent: 'thor',
      actionLabel: `TX #${step.stepNumber} ${step.purposeTag} -> :9090`,
    });

    await new Promise((r) => window.setTimeout(r, Math.round(90 * delayScale)));
    if (runStatusRef.current !== 'RUNNING') return;

    const frameRes = target.send(step.txBytes);

    dispatchAnim({
      type: 'PROBE_RX_RECEIVED',
      agent: 'thor',
      actionLabel: `RX #${step.stepNumber} ${frameRes.statusName} (${frameRes.rx.length}B)`,
    });

    // 3. Optional real Gemini API reading on milestone probes when LIVE_GEMINI is active
    let readingText = step.demoReading;
    if (engineModeRef.current === 'LIVE_GEMINI' && step.shouldQueryLiveGemini) {
      const prompt = `Probe #${step.stepNumber} (${step.purposeTag}): TX=[${bytesToHex(
        step.txBytes
      )}] -> RX=[${bytesToHex(frameRes.rx)}] (${frameRes.statusName}, state ${
        frameRes.prevState
      } -> ${frameRes.nextState}). Active hypothesis: ${step.hypothesisId}. Summarize what this byte exchange proves or refutes.`;

      dispatchAnim({
        type: 'LLM_REQUEST_SENT',
        agent: 'reed',
        actionLabel: `Querying ${selectedModelRef.current}`,
        promptSnippet: prompt,
      });

      try {
        const res = await analyzeProtocolWithGemini(
          apiKeyRef.current,
          selectedModelRef.current,
          prompt
        );
        if (runStatusRef.current !== 'RUNNING') return;
        readingText = res.text;
        dispatchAnim({
          type: 'LLM_RESPONSE_PARSED',
          agent: 'reed',
          actionLabel: `Parsed Gemini reading (${res.latencyMs} ms)`,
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
    } else if (step.shouldQueryLiveGemini) {
      // Demo engine updates telemetry honestly as local deterministic analysis
      dispatchAnim({
        type: 'LLM_RESPONSE_PARSED',
        agent: 'reed',
        actionLabel: `Demo Engine analyzed #${step.stepNumber}`,
        promptSnippet: `[DEMO ENGINE] Probe #${step.stepNumber} (${step.purposeTag}) TX=${bytesToHex(
          step.txBytes
        )} RX=${bytesToHex(frameRes.rx)}`,
        tokensUsed: 0,
        latencyMs: 0,
      });
    }

    // Commit probe to logged history & SHA-256 hash chain
    loggedProbesRef.current.push({
      txBytes: step.txBytes,
      rxBytes: frameRes.rx,
      requiresReset: step.requiresReset,
    });

    const entry = appendEvidenceEntry(chainRef.current, {
      type: step.refuteHypothesis
        ? 'FALSIFICATION'
        : step.discoverState
        ? 'STATE_DISCOVERY'
        : 'PROBE',
      agent: step.agentFocus === 'reed' ? 'REED' : step.agentFocus === 'tony' ? 'TONY' : 'THOR',
      summary: step.summary,
      purposeTag: step.purposeTag,
      verdict: step.expectedVerdict,
      txBytes: step.txBytes,
      rxBytes: frameRes.rx,
      diffByteIndices: step.diffByteIndices,
      prevState: frameRes.prevState,
      nextState: frameRes.nextState,
      statusName: frameRes.statusName,
      hypothesisId: step.hypothesisId,
      geminiReading: readingText,
    });

    chainRef.current = [...chainRef.current, entry];
    setChain(chainRef.current);
    setLatestGeminiReading(readingText);
    setActiveFsmState(frameRes.nextState);
    setProbesSent(step.stepNumber);

    // Update discovered knowledge
    if (step.knowledgePatch) {
      knowledgeRef.current = {
        ...knowledgeRef.current,
        ...step.knowledgePatch,
      };
      setKnowledge(knowledgeRef.current);
    }

    // Update discovered FSM states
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

    // Update hypothesis support / falsification
    if (step.refuteHypothesis) {
      setHypotheses((prev) =>
        prev.map((h) =>
          h.id === step.refuteHypothesis!.id
            ? {
                ...h,
                status: 'REFUTED',
                refutedByProbeSeq: entry.seq,
                refutationReason: step.refuteHypothesis!.reason,
              }
            : h
        )
      );
      dispatchAnim({
        type: 'HYPOTHESIS_REFUTED',
        agent: 'reed',
        actionLabel: `Refuted ${step.refuteHypothesis.id} on probe #${entry.seq}`,
      });
    } else if (step.supportHypothesis) {
      setHypotheses((prev) =>
        prev.map((h) =>
          h.id === step.supportHypothesis!.id
            ? {
                ...h,
                status: 'SUPPORTED',
                supportedCount: h.supportedCount + 1,
              }
            : h
        )
      );
      if (!step.discoverState && step.stepNumber <= 28) {
        dispatchAnim({
          type: 'HYPOTHESIS_SUPPORTED',
          agent: step.agentFocus,
          actionLabel: `Confirmed ${step.purposeTag}`,
        });
      }
    }

    stepCursorRef.current = idx + 1;

    // Schedule next probe
    const nextDelay = step.stepNumber <= 28 ? Math.round(180 * delayScale) : Math.round(95 * delayScale);
    window.setTimeout(() => {
      if (runStatusRef.current === 'RUNNING') {
        executeNextProbeRef.current();
      }
    }, nextDelay);
  };

  // Start / Resume timer trigger when runStatus switches to RUNNING
  useEffect(() => {
    if (runStatus === 'RUNNING') {
      const t = window.setTimeout(() => {
        executeNextProbeRef.current();
      }, 140);
      return () => window.clearTimeout(t);
    }
  }, [runStatus]);

  // Compile & Lock Target (Briefing)
  const handleCompileAndLock = () => {
    const spec = generateProtocolSpec(seedWord);
    setCompiledTarget(spec);
    targetRef.current = new BlackBoxTarget(spec);
    planRef.current = [];
    stepCursorRef.current = 0;
    loggedProbesRef.current = [];
    knowledgeRef.current = createEmptyKnowledge();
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
      `GENESIS block sealed for "${spec.seedWord}". Source deleted; port :9090 listening with 0 bytes read.`
    );
    dispatchAnim({ type: 'APP_READY' });
  };

  // Start Investigation (Briefing -> Run)
  const handleStartInvestigation = () => {
    if (!compiledTarget) return;
    targetRef.current = new BlackBoxTarget(compiledTarget);
    planRef.current = buildDiscoveryPlan(compiledTarget, probeBudget);
    stepCursorRef.current = 0;
    loggedProbesRef.current = [];
    knowledgeRef.current = createEmptyKnowledge();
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
    } else if (runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR') {
      setProviderErrorMessage(null);
      setRunStatus('RUNNING');
      dispatchAnim({ type: 'RUN_ACTIVE' });
    }
  };

  // Stop Run Early -> INCOMPLETE / NO VERDICT, disables Freeze/Verdict
  const handleStopRun = () => {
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

    if (chainRef.current.length > 0 && (runStatus === 'PAUSED' || runStatus === 'PROVIDER_ERROR' || runStatus === 'RUNNING')) {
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

      if (runStatus === 'PROVIDER_ERROR' || runStatus === 'PAUSED') {
        setRunStatus('RUNNING');
        dispatchAnim({ type: 'RUN_ACTIVE' });
      }
    }
  };

  // Slam MODEL FREEZE & Run 10,000-Session Post-Commit Evaluator
  const handleTriggerFreeze = () => {
    if (!compiledTarget || isFrozen) return;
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
      agent: 'DOOM',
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

    // Begin progressive 10,000-session batch evaluation after slam settles
    window.setTimeout(() => {
      dispatchAnim({ type: 'EVALUATION_RUNNING' });
      const runBatch = () => {
        const ev = evaluatorRef.current;
        if (!ev) return;
        const batchSize = pacingRef.current === '0.5x' ? 250 : 500;
        const summary = ev.stepBatch(batchSize);
        setEvalSummary(summary);
        setHeatmapTick((t) => t + 1);
        dispatchAnim({
          type: 'EVAL_BATCH_TICK',
          actionLabel: `Evaluated ${summary.completed.toLocaleString()}/10,000 sessions`,
        });

        if (!ev.isComplete()) {
          window.setTimeout(runBatch, pacingRef.current === '0.5x' ? 75 : 38);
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
    }, 320);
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
      schema: 'phantom-box-evidence-bundle/v1',
      exportedAt: new Date().toISOString(),
      engineMode,
      modelId: engineMode === 'LIVE_GEMINI' ? selectedModel : 'demo-engine',
      hintsUsed: 0,
      runStatus,
      seedWord: compiledTarget?.seedWord ?? seedWord,
      targetHash: compiledTarget?.targetHash ?? null,
      replicaHash: replicaArtifact?.hash ?? null,
      specHash: specArtifact?.hash ?? null,
      postCommitSeed,
      chainIntegrity: verifyHashChain(chainRef.current),
      verdict: evalSummary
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
      hypotheses,
      evidenceChain: chainRef.current,
    };
    triggerDownload(
      'evidence_bundle.json',
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const canVisit: Record<ScreenId, boolean> = {
    connect: true,
    briefing: true,
    run: compiledTarget !== null && chain.length > 0 && runStatus !== 'IDLE',
    freeze: runStatus === 'COMPLETED' && compiledTarget !== null,
    verdict:
      runStatus === 'COMPLETED' &&
      isFrozen &&
      evalSummary !== null &&
      evalSummary.verdict !== 'PENDING',
  };

  const logHeadHash = chain[chain.length - 1]?.hash ?? '';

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

      {activeScreen === 'freeze' && compiledTarget && (
        <FreezeScreen
          gatekeeper={gatekeeperMetrics}
          isFrozen={isFrozen}
          onTriggerFreeze={handleTriggerFreeze}
          targetHash={compiledTarget.targetHash}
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
          onProceedToVerdict={() => setActiveScreen('verdict')}
          stageState={stageState}
          skepticView={skepticView}
          reducedMotion={reducedMotion}
          onPoke={(id) => dispatchAnim({ type: 'AGENT_POKED', agent: id })}
          onPeek={(id) => setInspectedAgentId(id)}
        />
      )}

      {activeScreen === 'verdict' && compiledTarget && evalSummary && (
        <VerdictScreen
          spec={compiledTarget}
          knowledge={knowledge}
          evalSummary={evalSummary}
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
