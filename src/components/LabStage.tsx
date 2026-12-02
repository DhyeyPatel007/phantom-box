import React from 'react';
import { Lock, ShieldCheck, Radio } from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import type { FsmState } from '../engine/protocol';
import { CharacterSprite } from './CharacterSprite';

interface LabStageProps {
  stageState: StageAnimState;
  skepticView: boolean;
  reducedMotion: boolean;
  activeFsmState: FsmState;
  probesSent: number;
  probeBudget: number;
  targetPort?: number;
  targetLabel?: string;
  targetMode?: 'GENERATED' | 'REAL_DEVICE';
  frozen: boolean;
  onPoke: (id: AgentId) => void;
  onPeek: (id: AgentId) => void;
}

export const LabStage: React.FC<LabStageProps> = ({
  stageState,
  skepticView,
  reducedMotion,
  activeFsmState,
  probesSent,
  probeBudget,
  targetPort = 9090,
  targetLabel,
  targetMode = 'GENERATED',
  frozen,
  onPoke,
  onPeek,
}) => {
  const endpointText = targetLabel ?? `:${targetPort}`;
  if (skepticView) {
    return (
      <div
        data-testid="lab-stage-skeptic"
        className="rounded-lg border border-[#DFDFD8] bg-[#FFFFFF] px-4 py-3 flex items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3 min-w-0">
          <ShieldCheck className="h-4 w-4 text-[#047857] shrink-0" />
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-[#141413]">
              Skeptic View Active — Character Stage Hidden
            </div>
            <div className="text-[11px] text-[#6E6E68] truncate">
              100% of SHA-256 hash-chained TX/RX probes, FSM transitions, and falsification logs preserved.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 font-mono-tabular text-[11px] text-[#3F3F3B]">
          <span>{targetMode === 'REAL_DEVICE' ? `REAL ${endpointText}` : `PORT ${endpointText}`}</span>
          <span>·</span>
          <span>STATE {activeFsmState}</span>
          <span>·</span>
          <span>
            PROBES {probesSent}/{probeBudget}
          </span>
        </div>
      </div>
    );
  }

  const cableActive = stageState.cableDirection !== 'idle' && !reducedMotion;
  const isTx = stageState.cableDirection === 'tx';
  const isRx = stageState.cableDirection === 'rx';

  return (
    <section
      aria-label="Autonomous Lab Stage"
      data-testid="lab-stage"
      className="relative rounded-lg border-[1.5px] border-[#141413] pb-lab-grid overflow-hidden shadow-[0_1px_2px_rgba(20,20,19,0.04),0_8px_24px_rgba(20,20,19,0.05)]"
    >
      {/* Top Stage Header Strip */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#DFDFD8] bg-[#FAFAF8]/90 backdrop-blur-[2px]">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
            Precision Lab Stage
          </span>
          <span className="text-[#DFDFD8]">·</span>
          <span className="font-mono-tabular text-[11px] font-semibold text-[#141413]">
            {targetMode === 'REAL_DEVICE' ? `REAL DEVICE ${endpointText}` : `TARGET ${endpointText}`}
          </span>
          <span className="text-[#DFDFD8]">·</span>
          <span className="font-mono-tabular text-[11px] text-[#3F3F3B]">
            STATE: {activeFsmState}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#3F3F3B]">
          <span>
            PROBES {probesSent}/{probeBudget}
          </span>
          {frozen && (
            <span className="rounded border border-[#F59E0B] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">
              FROZEN
            </span>
          )}
        </div>
      </div>

      {/* Main Spatial Floor + Elevated Mezzanine Dais */}
      <div className="relative h-[260px] px-5 pt-3 pb-2 flex items-end justify-between">
        {/* Subtle Architectural Mezzanine Dais on Upper Right for Doom */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-2.5 w-[212px] h-[112px] rounded-md border border-[#DFDFD8] bg-[#E7E6E0]/80"
        >
          <div className="absolute inset-x-0 bottom-0 h-2.5 bg-[#D8D7D0] border-t border-[#C8C7BF]" />
          <div className="px-2.5 py-1 flex items-center gap-1.5 text-[9px] font-mono-tabular font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
            <span>MEZZANINE DAIS</span>
            <span>·</span>
            <span className="text-[#166534]">AUDIT</span>
          </div>
        </div>

        {/* Doom presiding cleanly on the elevated mezzanine dais */}
        <div className="absolute right-[52px] top-[24px] z-20">
          <CharacterSprite
            agent={stageState.agents.doom}
            heightPx={84}
            reducedMotion={reducedMotion}
            onPoke={onPoke}
            onPeek={onPeek}
            compact
          />
        </div>

        {/* Floor Employees: Reed (Analyst) & Thor (Prober) */}
        <div className="relative z-10 flex items-end gap-8 pl-2 pb-1">
          <CharacterSprite
            agent={stageState.agents.reed}
            heightPx={120}
            staggerDelayMs={120}
            reducedMotion={reducedMotion}
            onPoke={onPoke}
            onPeek={onPeek}
          />
          <CharacterSprite
            agent={stageState.agents.thor}
            heightPx={124}
            staggerDelayMs={0}
            reducedMotion={reducedMotion}
            onPoke={onPoke}
            onPeek={onPeek}
          />
        </div>

        {/* Precision SVG Conduit Cable between Thor & Black Box Prop */}
        <div
          className="relative flex-1 h-[96px] mb-9 mx-1 min-w-[76px]"
          aria-hidden="true"
          data-testid="conduit-cable"
          data-direction={stageState.cableDirection}
        >
          <svg
            viewBox="0 0 200 72"
            preserveAspectRatio="none"
            className="w-full h-full overflow-visible"
          >
            {/* Conduit casing shadow */}
            <path
              id="conduit-path"
              d="M 4 50 C 56 50, 74 26, 196 36"
              fill="none"
              stroke="#D0CFC7"
              strokeWidth="6"
              strokeLinecap="round"
            />
            {/* Core dark wire */}
            <path
              d="M 4 50 C 56 50, 74 26, 196 36"
              fill="none"
              stroke="#141413"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={cableActive ? '6 4' : undefined}
            />
            {/* Endpoint terminal sockets */}
            <circle cx="4" cy="50" r="4" fill="#3B5978" stroke="#141413" strokeWidth="1.5" />
            <circle cx="196" cy="36" r="4" fill="#141413" stroke="#141413" strokeWidth="1.5" />

            {/* Glowing Ice-Cyan (#38BDF8) & Cobalt (#1D4ED8) Packet Dots on TX / RX */}
            {cableActive && isTx && (
              <g key={`tx-${stageState.cablePulseKey}`}>
                <circle r="5" fill="#38BDF8" stroke="#1D4ED8" strokeWidth="1.5">
                  <animateMotion
                    dur="0.34s"
                    repeatCount="1"
                    fill="freeze"
                    path="M 4 50 C 56 50, 74 26, 196 36"
                  />
                </circle>
                <circle r="3.5" fill="#1D4ED8">
                  <animateMotion
                    dur="0.34s"
                    begin="0.07s"
                    repeatCount="1"
                    fill="freeze"
                    path="M 4 50 C 56 50, 74 26, 196 36"
                  />
                </circle>
              </g>
            )}

            {cableActive && isRx && (
              <g key={`rx-${stageState.cablePulseKey}`}>
                <circle r="5" fill="#1D4ED8" stroke="#38BDF8" strokeWidth="1.5">
                  <animateMotion
                    dur="0.34s"
                    repeatCount="1"
                    fill="freeze"
                    path="M 196 36 C 74 26, 56 50, 4 50"
                  />
                </circle>
                <circle r="3.5" fill="#38BDF8">
                  <animateMotion
                    dur="0.34s"
                    begin="0.06s"
                    repeatCount="1"
                    fill="freeze"
                    path="M 196 36 C 74 26, 56 50, 4 50"
                  />
                </circle>
              </g>
            )}
          </svg>

          {/* Cable direction tag */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-0 font-mono-tabular text-[10px] font-semibold tracking-wider text-[#6E6E68]">
            {isTx ? 'TX ->' : isRx ? '<- RX' : 'TCP :9090'}
          </div>
        </div>

        {/* Machined Black-Box Target Prop on Right Floor */}
        <div className="relative z-10 flex flex-col items-center pb-2 pr-2 shrink-0">
          <div className="relative w-[124px] h-[94px] rounded-md border-[1.5px] border-[#141413] bg-[#1D1D1B] text-[#FFFFFF] p-2.5 flex flex-col justify-between shadow-[0_6px_16px_rgba(20,20,19,0.22)]">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-[9px] font-bold tracking-[0.08em] text-[#A8A8A0]">
                BLACK-BOX
              </span>
              <Lock className="h-3 w-3 text-[#F59E0B]" />
            </div>

            {/* Machined central vault dial graphic */}
            <div className="flex items-center justify-center my-0.5">
              <div className="h-9 w-9 rounded-full border-2 border-[#52524E] bg-[#2B2B28] flex items-center justify-center">
                <div className="h-4 w-4 rounded-full border border-[#8A8A82] flex items-center justify-center">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: isTx ? '#38BDF8' : isRx ? '#059669' : '#6E6E68',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between font-mono-tabular text-[9px] text-[#D4D4CC]">
              <span className="flex items-center gap-1">
                <Radio className="h-2.5 w-2.5 text-[#38BDF8]" /> :{targetPort}
              </span>
              <span className="text-[#A8A8A0]">0B SRC</span>
            </div>
          </div>

          {/* Ground shadow under Black-Box prop */}
          <div
            aria-hidden="true"
            className="mt-1 w-[112px] h-[8px] rounded-full"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(20,20,19,0.28) 0%, rgba(20,20,19,0) 75%)',
            }}
          />
        </div>
      </div>

      {/* Compact 3-Agent 1-Line Status Bar */}
      <div className="border-t border-[#DFDFD8] bg-[#FFFFFF] px-3 py-1.5 grid grid-cols-3 gap-2 text-[11px]">
        {(['doom', 'thor', 'reed'] as AgentId[]).map((id) => {
          const a = stageState.agents[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPeek(id)}
              className="flex items-center gap-1.5 min-w-0 text-left rounded px-1.5 py-0.5 hover:bg-[#F3F2EC] transition-colors cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: a.accentColor }}
              />
              <span className="font-semibold text-[#141413] shrink-0">{a.name}</span>
              <span className="text-[#6E6E68] truncate">{a.liveAction}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
