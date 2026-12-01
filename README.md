# PHANTOM-BOX — Engine & AI Studio Build

**Live product: https://phantom-box-ui.vercel.app** · UI repo: [phantom-box-ui](https://github.com/DhyeyPatel007/phantom-box-ui)

This repository holds the Google AI Studio build of PHANTOM-BOX and the discovery engine that powers it. The engine in `src/engine/` is byte-identical to the one shipped in the UI repository; the polished product with the full five-screen flow (Connect → Briefing → Run → Freeze → Verdict) lives in phantom-box-ui.

## What PHANTOM-BOX is

An AI system that reverse-engineers a completely unknown, randomly generated binary protocol using nothing but probing — no documentation, no source, no hints — then writes a working client for it and proves the reconstruction on 10,000 held-out sessions generated only after its answer was frozen under SHA-256 commitment.

- **Three agents, strict duties.** Supervisor Doom plans, audits and freezes (never probes). Prober Thor executes every probe and logs raw wire bytes. Analyst Reed maintains the hypothesis ledger and builds the replica from discovered knowledge only.
- **Zero-hallucination grounding.** Every claim cites observed wire bytes by probe number; undiscovered parameters are emitted as `UNKNOWN`, never guessed.
- **Evidence chain.** All probes, falsifications and the freeze commit are appended to a SHA-256 hash-chained log.
- **Post-commit evaluation.** Test seed = `SHA256(replica ‖ target ‖ timestamp)`; 10,000 unseen sessions (8,000 uniform + 2,000 boundary/trigger) against target vs frozen replica, with a budget-matched vanilla baseline as control.

## Verified results (2026-12-02, shipped engine, 10,000 sessions each)

| Target (seed) | Probes (budget 60) | Replica agreement | Verdict |
|---|---|---|---|
| paper-crane | 29 (early stop) | 100.00% | VERIFIED |
| copper-wolf | 29 (early stop) | 100.00% | VERIFIED |
| obsidian-owl | 29 (early stop) | 100.00% | VERIFIED |
| iron-lotus | 29 (early stop) | 100.00% | VERIFIED |
| AETHER-9 | 29 (early stop) | 100.00% | VERIFIED |

(Vanilla-baseline control: 39.37%–50.67% across recorded passes; its exact rate varies slightly per run because the held-out stream derives from the freeze timestamp.)

At budget 20 the same system honestly reports NOT PROVEN (83.90% on paper-crane) — the budget runs out before the elevated/trigger stages are discovered, and the missing parameters stay UNKNOWN.

## Engine map (`src/engine/`)

| File | Contents |
|---|---|
| `protocol.ts` | Seeded protocol generator + stateful `BlackBoxTarget` simulator |
| `discoveryPlan.ts` | `AdaptiveDiscoveryPlanner`, probe candidates, logged-probe replay verifier |
| `hashChain.ts` | SHA-256 evidence chain (append / verify) |
| `replica.ts` | `DiscoveredKnowledge`, `ReconstructedReplica`, `replica.py` / `spec.md` generators |
| `evaluator.ts` | `PostCommitEvaluator` — 10,000 held-out sessions, Wilson CI, baseline |
| `grounding.ts` | Grounded readings + zero-hallucination audit |
| `geminiConnector.ts` | Live Gemini API connector (models, ping, analyst readings) |
| `crypto.ts` | SHA-256, seeded RNG, hex helpers |
| `engine.test.ts` | `node:test` suite — 8/8 passing (early stop, NOT PROVEN honesty, grounding guard, animation FSM) |

## Run

```bash
npm install
npm run dev     # AI Studio app (Vite, port 3000)
npm run build
npm run lint    # tsc --noEmit
```

Built for **Build with Google Gemini — Shape What's Next** (PS4 Open Innovation), December 2026.
