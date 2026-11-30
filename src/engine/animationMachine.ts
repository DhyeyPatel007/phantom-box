/**
 * Deterministic Event-Driven Animation State Machine for PHANTOM-BOX.
 *
 * CRITICAL RULE: Motion communicates state (backend/simulator events only, never decoration).
 * - Enforces 1.2s non-critical cooldown per agent
 * - Applies deterministic ±15% duration jitter per dispatch
 * - Supports Reduced Motion mode (disables spatial movement, keeps static status badges)
 * - Supports character poke squish (240ms) + character-specific quip (never alters HINTS: 0)
 * - Tracks per-agent inspector telemetry (current task, last 3 actions, raw prompt/token telemetry)
 */

export type AgentId = 'thor' | 'tony' | 'reed' | 'doom';

export type AnimationName =
  | 'agent_idle'
  | 'agent_thinking'
  | 'agent_working_hop'
  | 'thor_probe_strike'
  | 'agent_refuted_shake'
  | 'agent_supported_hop'
  | 'doom_preside_and_scan'
  | 'frozen_locked'
  | 'victory_jump'
  | 'doom_approving_nod'
  | 'verdict_fail_slump'
  | 'provider_error_tilt';

export type BackendAnimEventType =
  | 'APP_READY'
  | 'LLM_REQUEST_SENT'
  | 'LLM_RESPONSE_PARSED'
  | 'HYPOTHESIS_DRAFTED'
  | 'PROBE_CRAFTED'
  | 'PROBE_TX_SENT'
  | 'PROBE_RX_RECEIVED'
  | 'HYPOTHESIS_REFUTED'
  | 'HYPOTHESIS_SUPPORTED'
  | 'FSM_STATE_DISCOVERED'
  | 'RUN_ACTIVE'
  | 'EVALUATION_RUNNING'
  | 'MODEL_FROZEN'
  | 'EVAL_BATCH_TICK'
  | 'VERDICT_VERIFIED'
  | 'VERDICT_NOT_PROVEN'
  | 'PROVIDER_ERROR'
  | 'AGENT_POKED';

export interface BackendAnimEvent {
  type: BackendAnimEventType;
  timestampMs: number;
  agent?: AgentId;
  actionLabel?: string;
  promptSnippet?: string;
  tokensUsed?: number;
  latencyMs?: number;
}

export interface AgentTelemetry {
  id: AgentId;
  name: string;
  role: string;
  shortRole: string;
  accentColor: string;
  imagePath: string;
  animation: AnimationName;
  animationKey: number;
  durationMs: number;
  lastNonCriticalAtMs: number;
  liveAction: string;
  currentTask: string;
  lastActions: string[];
  promptTelemetry: {
    lastPrompt: string;
    totalTokens: number;
    lastLatencyMs: number;
    calls: number;
  };
  quip: string | null;
  pokeKey: number;
}

export interface StageAnimState {
  agents: Record<AgentId, AgentTelemetry>;
  cablePulseKey: number;
  cableDirection: 'idle' | 'tx' | 'rx';
  freezeStampActive: boolean;
  freezeStampKey: number;
  vaultWheelReleased: boolean;
  vaultWheelKey: number;
  lastEventType: BackendAnimEventType;
}

const NON_CRITICAL_COOLDOWN_MS = 1200;

const BASE_DURATIONS: Record<AnimationName, number> = {
  agent_idle: 2600,
  agent_thinking: 1100,
  agent_working_hop: 480,
  thor_probe_strike: 320,
  agent_refuted_shake: 380,
  agent_supported_hop: 420,
  doom_preside_and_scan: 1400,
  frozen_locked: 220,
  victory_jump: 620,
  doom_approving_nod: 520,
  verdict_fail_slump: 240,
  provider_error_tilt: 240,
};

const CRITICAL_EVENTS = new Set<BackendAnimEventType>([
  'APP_READY',
  'PROBE_TX_SENT',
  'PROBE_RX_RECEIVED',
  'HYPOTHESIS_REFUTED',
  'HYPOTHESIS_SUPPORTED',
  'FSM_STATE_DISCOVERED',
  'MODEL_FROZEN',
  'VERDICT_VERIFIED',
  'VERDICT_NOT_PROVEN',
  'PROVIDER_ERROR',
  'AGENT_POKED',
]);

export const AGENT_QUIPS: Record<AgentId, string[]> = {
  thor: [
    'Mjolnir sends clean hex frames, not hints. HINTS stays 0.',
    'Port :9090 felt that probe. Still zero source bytes read.',
    'Another socket strike logged into the SHA-256 chain.',
  ],
  tony: [
    'Bit-rotation checksum? Cute. Give me two more bit-flips.',
    'My arc reactor runs cleaner than this undocumented header.',
    'Zero hints needed—differential byte analysis never lies.',
  ],
  reed: [
    'We falsify H1 before trusting H2. Strict Popperian protocol science.',
    'Every state transition must survive 10,000 unseen held-out sessions.',
    'Check the falsification log—every hypothesis earns its place.',
  ],
  doom: [
    'Doom does not issue verdicts. Only the Evaluator seals fate.',
    'Three gatekeeper checks. Zero unexplained probes. Acceptable.',
    'Do not poke Doom while auditing the replica hash.',
  ],
};

function deterministicJitterMs(baseMs: number, seed: number): number {
  // Deterministic ±15% duration jitter based on monotonic counter
  const hash = ((seed * 2654435761) >>> 0) / 0xffffffff; // 0..1
  const factor = 0.85 + hash * 0.30; // 0.85 .. 1.15
  return Math.round(baseMs * factor);
}

function pushAction(prev: string[], action: string): string[] {
  const next = [action, ...prev.filter((a) => a !== action)];
  return next.slice(0, 3);
}

export function createInitialStageState(): StageAnimState {
  return {
    agents: {
      thor: {
        id: 'thor',
        name: 'Thor',
        role: 'Senior Socket Developer',
        shortRole: 'Socket Prober',
        accentColor: '#3B5978',
        imagePath: '/assets/aistudio/thor_070c0eca.png',
        animation: 'agent_idle',
        animationKey: 1,
        durationMs: 2600,
        lastNonCriticalAtMs: -9999,
        liveAction: 'Standing by at port :9090',
        currentTask: 'Awaiting compiled binary target socket.',
        lastActions: ['Socket conduit calibrated', 'TX/RX packet capture ready', 'HINTS: 0 lock verified'],
        promptTelemetry: { lastPrompt: '—', totalTokens: 0, lastLatencyMs: 0, calls: 0 },
        quip: null,
        pokeKey: 0,
      },
      tony: {
        id: 'tony',
        name: 'Tony',
        role: 'Checksum & Bit-Flip Specialist',
        shortRole: 'Checksum Lab',
        accentColor: '#B91C1C',
        imagePath: '/assets/aistudio/tony_81703c83.png',
        animation: 'agent_idle',
        animationKey: 1,
        durationMs: 2780,
        lastNonCriticalAtMs: -9999,
        liveAction: 'Calibrating differential probes',
        currentTask: 'Ready to craft bit-flip & checksum falsification frames.',
        lastActions: ['XOR/rotl8 analyzer primed', 'Frame diff highlighter active', 'Payload fuzzer staged'],
        promptTelemetry: { lastPrompt: '—', totalTokens: 0, lastLatencyMs: 0, calls: 0 },
        quip: null,
        pokeKey: 0,
      },
      reed: {
        id: 'reed',
        name: 'Reed',
        role: 'Lead Protocol Strategist',
        shortRole: 'Lead Strategist',
        accentColor: '#1D4ED8',
        imagePath: '/assets/aistudio/reed_fea94275.png',
        animation: 'agent_idle',
        animationKey: 1,
        durationMs: 2450,
        lastNonCriticalAtMs: -9999,
        liveAction: 'Awaiting hypothesis briefing',
        currentTask: 'Prepared to design competing hypotheses H1 vs. H2.',
        lastActions: ['FSM graph workspace initialized', 'Falsification ledger cleared', 'Zero-hint protocol bound'],
        promptTelemetry: { lastPrompt: '—', totalTokens: 0, lastLatencyMs: 0, calls: 0 },
        quip: null,
        pokeKey: 0,
      },
      doom: {
        id: 'doom',
        name: 'Doom',
        role: 'Freeze Gatekeeper Supervisor',
        shortRole: 'Gatekeeper',
        accentColor: '#166534',
        imagePath: '/assets/aistudio/doom_1fff8ad7.png',
        animation: 'agent_idle',
        animationKey: 1,
        durationMs: 2900,
        lastNonCriticalAtMs: -9999,
        liveAction: 'Surveying the lab floor',
        currentTask: 'Enforcing deterministic 3-point Freeze gatekeeper checklist.',
        lastActions: ['Mezzanine audit dais active', 'MODEL FREEZE seal armed', 'Independent evaluator isolated'],
        promptTelemetry: { lastPrompt: '—', totalTokens: 0, lastLatencyMs: 0, calls: 0 },
        quip: null,
        pokeKey: 0,
      },
    },
    cablePulseKey: 0,
    cableDirection: 'idle',
    freezeStampActive: false,
    freezeStampKey: 0,
    vaultWheelReleased: false,
    vaultWheelKey: 0,
    lastEventType: 'APP_READY',
  };
}

export function reduceStageAnim(state: StageAnimState, event: BackendAnimEvent): StageAnimState {
  const isCritical = CRITICAL_EVENTS.has(event.type);
  const nextAgents: Record<AgentId, AgentTelemetry> = {
    thor: { ...state.agents.thor },
    tony: { ...state.agents.tony },
    reed: { ...state.agents.reed },
    doom: { ...state.agents.doom },
  };

  const applyAnim = (
    id: AgentId,
    anim: AnimationName,
    liveAction?: string,
    task?: string,
    force = false
  ) => {
    const a = nextAgents[id];
    const cooledDown = event.timestampMs - a.lastNonCriticalAtMs >= NON_CRITICAL_COOLDOWN_MS;
    if (!isCritical && !force && !cooledDown && a.animation !== 'agent_idle') {
      // Respect 1.2s non-critical cooldown, still update label/telemetry cleanly
      if (liveAction) a.liveAction = liveAction;
      if (task) a.currentTask = task;
      return;
    }
    a.animation = anim;
    a.animationKey = a.animationKey + 1;
    a.durationMs = deterministicJitterMs(BASE_DURATIONS[anim], a.animationKey + event.timestampMs);
    if (!isCritical) {
      a.lastNonCriticalAtMs = event.timestampMs;
    }
    if (liveAction) {
      a.liveAction = liveAction;
      a.lastActions = pushAction(a.lastActions, liveAction);
    }
    if (task) {
      a.currentTask = task;
    }
    if (event.promptSnippet || event.tokensUsed) {
      a.promptTelemetry = {
        lastPrompt: event.promptSnippet ?? a.promptTelemetry.lastPrompt,
        totalTokens: a.promptTelemetry.totalTokens + (event.tokensUsed ?? 0),
        lastLatencyMs: event.latencyMs ?? a.promptTelemetry.lastLatencyMs,
        calls: a.promptTelemetry.calls + (event.promptSnippet ? 1 : 0),
      };
    }
  };

  let cablePulseKey = state.cablePulseKey;
  let cableDirection = state.cableDirection;
  let freezeStampActive = state.freezeStampActive;
  let freezeStampKey = state.freezeStampKey;
  let vaultWheelReleased = state.vaultWheelReleased;
  let vaultWheelKey = state.vaultWheelKey;

  switch (event.type) {
    case 'APP_READY': {
      (['thor', 'tony', 'reed', 'doom'] as AgentId[]).forEach((id) => {
        applyAnim(id, 'agent_idle', undefined, undefined, true);
      });
      cableDirection = 'idle';
      freezeStampActive = false;
      vaultWheelReleased = false;
      break;
    }

    case 'AGENT_POKED': {
      const target = event.agent ?? 'thor';
      const a = nextAgents[target];
      const quips = AGENT_QUIPS[target];
      a.pokeKey = a.pokeKey + 1;
      a.quip = quips[(a.pokeKey - 1) % quips.length];
      break;
    }

    case 'RUN_ACTIVE': {
      applyAnim('doom', 'doom_preside_and_scan', 'Auditing live discovery run', 'Presiding from mezzanine dais; verifying zero-hint discipline.', true);
      break;
    }

    case 'LLM_REQUEST_SENT': {
      const thinker = event.agent ?? 'reed';
      applyAnim(
        thinker,
        'agent_thinking',
        event.actionLabel ?? 'Querying Gemini for protocol analysis',
        'Synthesizing competing hypotheses from observed TX/RX hex frames.'
      );
      break;
    }

    case 'LLM_RESPONSE_PARSED': {
      const thinker = event.agent ?? 'reed';
      applyAnim(
        thinker,
        'agent_idle',
        event.actionLabel ?? 'Parsed structured protocol reading',
        'Ready to validate next hypothesis against live black-box socket.'
      );
      break;
    }

    case 'HYPOTHESIS_DRAFTED': {
      applyAnim(
        'reed',
        'agent_working_hop',
        event.actionLabel ?? 'Drafted competing hypothesis',
        'Formulating falsifiable checksum & state-transition predictions.'
      );
      break;
    }

    case 'PROBE_CRAFTED': {
      applyAnim(
        'tony',
        'agent_working_hop',
        event.actionLabel ?? 'Crafted bit-flip & checksum probe',
        'Engineering minimal hex frame to discriminate between active hypotheses.'
      );
      break;
    }

    case 'PROBE_TX_SENT': {
      applyAnim(
        'thor',
        'thor_probe_strike',
        event.actionLabel ?? 'Dispatched hex frame to :9090',
        'Executing live socket probe against compiled black-box binary.',
        true
      );
      cablePulseKey = state.cablePulseKey + 1;
      cableDirection = 'tx';
      break;
    }

    case 'PROBE_RX_RECEIVED': {
      cablePulseKey = state.cablePulseKey + 1;
      cableDirection = 'rx';
      nextAgents.thor.liveAction = event.actionLabel ?? 'Captured RX hex response';
      nextAgents.thor.lastActions = pushAction(nextAgents.thor.lastActions, nextAgents.thor.liveAction);
      break;
    }

    case 'HYPOTHESIS_REFUTED': {
      const affected = event.agent ?? 'reed';
      applyAnim(
        affected,
        'agent_refuted_shake',
        event.actionLabel ?? 'Hypothesis refuted by socket RX',
        'Logging falsification evidence and revising protocol model.',
        true
      );
      applyAnim('tony', 'agent_refuted_shake', 'Checksum mismatch detected', undefined, true);
      break;
    }

    case 'HYPOTHESIS_SUPPORTED':
    case 'FSM_STATE_DISCOVERED': {
      const target = event.agent ?? 'reed';
      applyAnim(
        target,
        'agent_supported_hop',
        event.actionLabel ?? 'Locked verified protocol transition',
        'Integrating confirmed state/checksum invariant into replica model.',
        true
      );
      applyAnim(
        'tony',
        'agent_supported_hop',
        event.type === 'FSM_STATE_DISCOVERED' ? 'New FSM state confirmed' : 'Formula match confirmed',
        undefined,
        true
      );
      break;
    }

    case 'MODEL_FROZEN': {
      freezeStampActive = true;
      freezeStampKey = state.freezeStampKey + 1;
      (['thor', 'tony', 'reed', 'doom'] as AgentId[]).forEach((id) => {
        applyAnim(
          id,
          'frozen_locked',
          id === 'doom' ? 'MODEL FREEZE seal slammed' : 'Frozen — zero edits permitted',
          'Artifact cryptographically locked for post-commit evaluation.',
          true
        );
      });
      cableDirection = 'idle';
      break;
    }

    case 'EVALUATION_RUNNING': {
      applyAnim(
        'doom',
        'doom_preside_and_scan',
        'Monitoring 10,000-case evaluation grid',
        'Auditing independent evaluator stream across uniform + boundary sessions.',
        true
      );
      break;
    }

    case 'EVAL_BATCH_TICK': {
      nextAgents.doom.liveAction = event.actionLabel ?? 'Scanning held-out heatmap batch';
      break;
    }

    case 'VERDICT_VERIFIED': {
      // Fires ONLY when the independent evaluator confirms pass
      vaultWheelReleased = true;
      vaultWheelKey = state.vaultWheelKey + 1;
      applyAnim('thor', 'victory_jump', 'Verdict VERIFIED — Vault unlocked', '10,000-session equivalence confirmed.', true);
      applyAnim('tony', 'victory_jump', 'Checksum replica proven byte-exact', 'Zero unexplained divergence.', true);
      applyAnim('reed', 'victory_jump', 'Protocol model verified', 'Behavioral equivalence proven.', true);
      applyAnim('doom', 'doom_approving_nod', 'Evaluator verdict acknowledged', 'Acceptable outcome.', true);
      break;
    }

    case 'VERDICT_NOT_PROVEN': {
      vaultWheelReleased = false;
      (['thor', 'tony', 'reed', 'doom'] as AgentId[]).forEach((id) => {
        applyAnim(
          id,
          'verdict_fail_slump',
          'Verdict NOT PROVEN — failures exposed',
          'Held-out sessions revealed unresolved behavioral discrepancies.',
          true
        );
      });
      break;
    }

    case 'PROVIDER_ERROR': {
      (['thor', 'tony', 'reed', 'doom'] as AgentId[]).forEach((id) => {
        applyAnim(
          id,
          'provider_error_tilt',
          'PAUSED — PROVIDER ERROR',
          'Checkpoint preserved in hash chain. Swap key or model to resume.',
          true
        );
      });
      cableDirection = 'idle';
      break;
    }
  }

  return {
    agents: nextAgents,
    cablePulseKey,
    cableDirection,
    freezeStampActive,
    freezeStampKey,
    vaultWheelReleased,
    vaultWheelKey,
    lastEventType: event.type,
  };
}
