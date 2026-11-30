import test from 'node:test';
import assert from 'node:assert/strict';

import { bytesToHex, parseHexString, sha256 } from './crypto';
import { BlackBoxTarget, buildFrame, generateProtocolSpec, OPCODES, RESP_CODES } from './protocol';
import { appendEvidenceEntry, createGenesisEntry, verifyHashChain } from './hashChain';
import {
  createEmptyKnowledge,
  generateReplicaPython,
  generateSpecMarkdown,
  ReconstructedReplica,
} from './replica';
import {
  computePostCommitSeed,
  PostCommitEvaluator,
  TOTAL_EVAL_SESSIONS,
  wilsonConfidence95,
} from './evaluator';
import { buildDiscoveryPlan, verifyLoggedProbesReplay } from './discoveryPlan';
import { createInitialStageState, reduceStageAnim } from './animationMachine';

test('SHA-256 matches standard FIPS 180-4 test vectors', () => {
  assert.equal(
    sha256(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    sha256('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

test('parseHexString parses spaced and compact hex and rejects invalid tokens', () => {
  const ok1 = parseHexString('A7 3C 02 01 00 FF');
  assert.equal(ok1.ok, true);
  if (ok1.ok) {
    assert.deepEqual(ok1.bytes, [0xa7, 0x3c, 0x02, 0x01, 0x00, 0xff]);
    assert.equal(bytesToHex(ok1.bytes), 'A7 3C 02 01 00 FF');
  }
  const bad = parseHexString('ZZ 12');
  assert.equal(bad.ok, false);
});

test('BlackBoxTarget deterministic protocol executes full 5-state FSM + 0xDEAD rare trigger', () => {
  const specA = generateProtocolSpec('KRONOS-7');
  const specB = generateProtocolSpec('KRONOS-7');
  const specC = generateProtocolSpec('HELIOS-4');

  assert.equal(specA.targetHash, specB.targetHash);
  assert.notEqual(specA.targetHash, specC.targetHash);

  const target = new BlackBoxTarget(specA);
  assert.equal(target.getState(), 'S0_IDLE');

  // Bad magic rejected
  const badMagic = target.send([0x00, 0x00, 0x01, OPCODES.HELLO, 0x00, 0x00]);
  assert.equal(badMagic.statusCode, RESP_CODES.ERR_BAD_MAGIC);

  // Valid HELLO -> S1_CHALLENGE
  const helloRes = target.send(buildFrame(specA, OPCODES.HELLO, [0x2a]));
  assert.equal(helloRes.statusCode, RESP_CODES.ACK_CHALLENGE);
  assert.equal(target.getState(), 'S1_CHALLENGE');

  // Extract 2-byte nonce from rx payload (bytes 5, 6)
  const n0 = helloRes.rx[5];
  const n1 = helloRes.rx[6];

  // Valid AUTH -> S2_AUTHENTICATED
  const authRes = target.send(
    buildFrame(specA, OPCODES.AUTH, [n0 ^ specA.authMaskHi, n1 ^ specA.authMaskLo])
  );
  assert.equal(authRes.statusCode, RESP_CODES.ACK_AUTH);
  assert.equal(target.getState(), 'S2_AUTHENTICATED');

  // Mode switch -> S3_ELEVATED
  const elevRes = target.send(buildFrame(specA, OPCODES.MODE_SWITCH, [specA.elevateKey]));
  assert.equal(elevRes.statusCode, RESP_CODES.ACK_ELEVATED);
  assert.equal(target.getState(), 'S3_ELEVATED');

  // Rare trigger -> S4_VAULT_TRIGGER
  const trigRes = target.send(buildFrame(specA, OPCODES.EXEC, [0xde, 0xad, specA.triggerKey]));
  assert.equal(trigRes.statusCode, RESP_CODES.ACK_TRIGGER);
  assert.equal(trigRes.rareTriggerHit, true);
  assert.equal(target.getState(), 'S4_VAULT_TRIGGER');

  // Reset -> S0_IDLE
  const rstRes = target.send(buildFrame(specA, OPCODES.RESET, []));
  assert.equal(rstRes.statusCode, RESP_CODES.ACK_RESET);
  assert.equal(target.getState(), 'S0_IDLE');
});

test('SHA-256 hash chain verifies cleanly and catches tampering', () => {
  const genesis = createGenesisEntry('abcd1234', 'ALPHA-1', '2026-01-01T00:00:00.000Z');
  const e1 = appendEvidenceEntry([genesis], {
    type: 'PROBE',
    agent: 'THOR',
    summary: 'Probe 1',
    txBytes: [1, 2, 3],
    rxBytes: [4, 5, 6],
    timestamp: '2026-01-01T00:00:01.000Z',
  });
  const e2 = appendEvidenceEntry([genesis, e1], {
    type: 'MODEL_SWITCH',
    agent: 'SYSTEM',
    summary: 'Switched model to gemini-2.5-pro',
    timestamp: '2026-01-01T00:00:02.000Z',
  });

  const valid = verifyHashChain([genesis, e1, e2]);
  assert.equal(valid.valid, true);
  assert.equal(valid.verifiedCount, 3);
  assert.equal(valid.headHash, e2.hash);

  // Tamper with e1 summary
  const tampered = [genesis, { ...e1, summary: 'TAMPERED' }, e2];
  const broken = verifyHashChain(tampered);
  assert.equal(broken.valid, false);
  assert.equal(broken.brokenAtSeq, 1);
});

test('Full 60-probe discovery achieves 100% replay and VERIFIED across 10,000 post-commit sessions', () => {
  const spec = generateProtocolSpec('VECTOR-42');
  const plan = buildDiscoveryPlan(spec, 60);
  assert.equal(plan.length, 60);

  const target = new BlackBoxTarget(spec);
  let knowledge = createEmptyKnowledge();
  const logged: Array<{ txBytes: number[]; rxBytes: number[]; requiresReset?: boolean }> = [];

  for (const step of plan) {
    if (step.requiresReset) target.reset();
    const res = target.send(step.txBytes);
    logged.push({ txBytes: step.txBytes, rxBytes: res.rx, requiresReset: step.requiresReset });
    if (step.knowledgePatch) {
      knowledge = { ...knowledge, ...step.knowledgePatch };
    }
  }

  const replica = new ReconstructedReplica(knowledge);
  const replay = verifyLoggedProbesReplay(spec, replica, logged);
  assert.equal(replay.matched, 60);
  assert.equal(replay.rate, 100);

  const py = generateReplicaPython(knowledge, spec.seedWord, spec.targetHash);
  const md = generateSpecMarkdown(knowledge, spec.seedWord, spec.targetHash, 'deadbeef', 60);
  assert.ok(py.code.includes('class PhantomReplica'));
  assert.ok(md.markdown.includes('PHANTOM-BOX Reconstructed Protocol Specification'));

  const postSeed = computePostCommitSeed(py.hash, spec.targetHash, '2026-01-01T00:00:00.000Z');
  const evaluator = new PostCommitEvaluator(spec, knowledge, postSeed);
  while (!evaluator.isComplete()) {
    evaluator.stepBatch(2000);
  }

  const summary = evaluator.getSummary();
  assert.equal(summary.completed, TOTAL_EVAL_SESSIONS);
  assert.equal(summary.phantomPassed, TOTAL_EVAL_SESSIONS);
  assert.equal(summary.phantomRate, 100);
  assert.equal(summary.verdict, 'VERIFIED');
  assert.ok(summary.baselineRate < 75, `Expected baseline < 75%, got ${summary.baselineRate}`);
  assert.ok(summary.phantomRareHits > 500, `Expected >500 rare trigger hits, got ${summary.phantomRareHits}`);

  const ci = wilsonConfidence95(10000, 10000);
  assert.ok(ci.lower > 99.9);
});

test('Low 20-probe budget honestly misses rare trigger and yields NOT PROVEN', () => {
  const spec = generateProtocolSpec('VECTOR-42');
  const plan = buildDiscoveryPlan(spec, 20);
  assert.equal(plan.length, 20);

  let knowledge = createEmptyKnowledge();
  for (const step of plan) {
    if (step.knowledgePatch) {
      knowledge = { ...knowledge, ...step.knowledgePatch };
    }
  }
  assert.equal(knowledge.rareTriggerKnown, false);

  const postSeed = computePostCommitSeed('rep20', spec.targetHash, '2026-01-01T00:00:00.000Z');
  const evaluator = new PostCommitEvaluator(spec, knowledge, postSeed);
  while (!evaluator.isComplete()) {
    evaluator.stepBatch(2500);
  }
  const summary = evaluator.getSummary();
  assert.equal(summary.verdict, 'NOT PROVEN');
  assert.ok(summary.phantomFailures.length > 0);
});

test('Animation state machine respects 1.2s non-critical cooldown and vault_wheel_release gate', () => {
  let state = createInitialStageState();
  assert.equal(state.agents.thor.animation, 'agent_idle');
  assert.equal(state.vaultWheelReleased, false);

  // Critical event: PROBE_TX_SENT triggers thor_probe_strike + cable tx
  state = reduceStageAnim(state, { type: 'PROBE_TX_SENT', timestampMs: 1000 });
  assert.equal(state.agents.thor.animation, 'thor_probe_strike');
  assert.equal(state.cableDirection, 'tx');

  // Non-critical event: HYPOTHESIS_DRAFTED triggers reed working hop
  state = reduceStageAnim(state, { type: 'HYPOTHESIS_DRAFTED', timestampMs: 2000 });
  assert.equal(state.agents.reed.animation, 'agent_working_hop');
  const keyBefore = state.agents.reed.animationKey;

  // Within 1.2s cooldown -> non-critical LLM_REQUEST_SENT should not restart reed animation
  state = reduceStageAnim(state, { type: 'LLM_REQUEST_SENT', agent: 'reed', timestampMs: 2500 });
  assert.equal(state.agents.reed.animationKey, keyBefore);

  // After 1.2s cooldown -> LLM_REQUEST_SENT triggers agent_thinking
  state = reduceStageAnim(state, { type: 'LLM_REQUEST_SENT', agent: 'reed', timestampMs: 3300 });
  assert.equal(state.agents.reed.animation, 'agent_thinking');

  // MODEL_FROZEN locks all four agents
  state = reduceStageAnim(state, { type: 'MODEL_FROZEN', timestampMs: 4000 });
  assert.equal(state.freezeStampActive, true);
  assert.equal(state.agents.doom.animation, 'frozen_locked');
  assert.equal(state.agents.thor.animation, 'frozen_locked');

  // VERDICT_VERIFIED releases vault wheel and triggers victory jumps + doom nod
  state = reduceStageAnim(state, { type: 'VERDICT_VERIFIED', timestampMs: 5000 });
  assert.equal(state.vaultWheelReleased, true);
  assert.equal(state.agents.thor.animation, 'victory_jump');
  assert.equal(state.agents.doom.animation, 'doom_approving_nod');
});
