import React, { useState } from 'react';
import { GitBranch } from 'lucide-react';
import type { FsmState } from '../engine/protocol';

interface FsmGraphCardProps {
  discoveredStates: FsmState[];
  activeState: FsmState;
  rareTriggerDiscovered: boolean;
}

interface NodePos {
  id: FsmState;
  short: string;
  x: number;
  y: number;
  detail: string;
}

const NODES: NodePos[] = [
  {
    id: 'S0_IDLE',
    short: 'S0 IDLE',
    x: 68,
    y: 78,
    detail: 'Entry state. Awaits OP_HELLO (0x01) with valid magic preamble and rotl8 checksum.',
  },
  {
    id: 'S1_CHALLENGE',
    short: 'S1 CHAL',
    x: 198,
    y: 44,
    detail: 'Issued 2-byte session nonce. Awaits OP_AUTH (0x02) carrying nonce XOR authMask.',
  },
  {
    id: 'S2_AUTHENTICATED',
    short: 'S2 AUTH',
    x: 344,
    y: 78,
    detail: 'Accepts variable-length OP_TELEMETRY (1..8B), OP_CLOSE (0x05), or OP_MODE_SWITCH (0x04).',
  },
  {
    id: 'S3_ELEVATED',
    short: 'S3 ELEV',
    x: 486,
    y: 44,
    detail: 'Privileged mode unlocked by 1-byte elevateKey. Gates OP_EXEC (0x06) and elevated telemetry.',
  },
  {
    id: 'S4_VAULT_TRIGGER',
    short: 'S4 TRIG',
    x: 616,
    y: 78,
    detail: 'Hidden rare trigger state reached via OP_EXEC [0xDE, 0xAD, triggerKey]. Exits via OP_RESET (0x07).',
  },
];

export const FsmGraphCard: React.FC<FsmGraphCardProps> = ({
  discoveredStates,
  activeState,
  rareTriggerDiscovered,
}) => {
  const [selectedState, setSelectedState] = useState<FsmState | null>(null);
  const discoveredSet = new Set(discoveredStates);

  const inspectedNode = selectedState ? NODES.find((n) => n.id === selectedState) : null;

  return (
    <section className="pb-card rounded-lg p-4 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#1D4ED8]" />
          <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-[#141413]">
            Live Protocol Finite State Machine
          </h2>
        </div>
        <div className="font-mono-tabular text-[11px] text-[#6E6E68]">
          {discoveredStates.length}/5 states mapped · active{' '}
          <span className="font-semibold text-[#1D4ED8]">{activeState}</span>
        </div>
      </div>

      {/* Interactive SVG Graph */}
      <div className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-2 py-2 overflow-hidden">
        <svg viewBox="0 0 684 148" className="w-full h-[138px]" role="img" aria-label="Discovered protocol finite state machine graph">
          <defs>
            <marker id="arrow-solid" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#141413" />
            </marker>
            <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#C4C4BC" />
            </marker>
            <marker id="arrow-rare" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284C7" />
            </marker>
          </defs>

          {/* Edge: S0 -> S1 (0x01 HELLO) */}
          <path
            d="M 106 66 Q 134 44 158 44"
            fill="none"
            stroke={discoveredSet.has('S1_CHALLENGE') ? '#141413' : '#D4D4CC'}
            strokeWidth="1.5"
            strokeDasharray={discoveredSet.has('S1_CHALLENGE') ? undefined : '4 3'}
            markerEnd={discoveredSet.has('S1_CHALLENGE') ? 'url(#arrow-solid)' : 'url(#arrow-muted)'}
          />
          <text x="128" y="38" textAnchor="middle" className="fill-[#3F3F3B] font-mono text-[9px] font-semibold">
            0x01 HELLO
          </text>

          {/* Edge: S1 -> S2 (0x02 AUTH) */}
          <path
            d="M 238 44 Q 272 46 306 66"
            fill="none"
            stroke={discoveredSet.has('S2_AUTHENTICATED') ? '#141413' : '#D4D4CC'}
            strokeWidth="1.5"
            strokeDasharray={discoveredSet.has('S2_AUTHENTICATED') ? undefined : '4 3'}
            markerEnd={discoveredSet.has('S2_AUTHENTICATED') ? 'url(#arrow-solid)' : 'url(#arrow-muted)'}
          />
          <text x="275" y="38" textAnchor="middle" className="fill-[#3F3F3B] font-mono text-[9px] font-semibold">
            0x02 AUTH
          </text>

          {/* Self-loop: S2 -> S2 (0x03 TELEMETRY) */}
          <path
            d="M 326 56 C 316 14, 372 14, 362 56"
            fill="none"
            stroke={discoveredSet.has('S2_AUTHENTICATED') ? '#047857' : '#D4D4CC'}
            strokeWidth="1.5"
            strokeDasharray={discoveredSet.has('S2_AUTHENTICATED') ? undefined : '4 3'}
            markerEnd={discoveredSet.has('S2_AUTHENTICATED') ? 'url(#arrow-solid)' : 'url(#arrow-muted)'}
          />
          <text x="344" y="16" textAnchor="middle" className="fill-[#047857] font-mono text-[9px] font-semibold">
            0x03 DATA
          </text>

          {/* Return Edge: S2 -> S0 (0x05 CLOSE) */}
          <path
            d="M 314 96 Q 190 132 96 96"
            fill="none"
            stroke={discoveredSet.has('S2_AUTHENTICATED') ? '#6E6E68' : '#D4D4CC'}
            strokeWidth="1.25"
            strokeDasharray="3 3"
            markerEnd={discoveredSet.has('S2_AUTHENTICATED') ? 'url(#arrow-solid)' : 'url(#arrow-muted)'}
          />
          <text x="206" y="124" textAnchor="middle" className="fill-[#6E6E68] font-mono text-[9px]">
            0x05 CLOSE
          </text>

          {/* Edge: S2 -> S3 (0x04 MODE_SWITCH) */}
          <path
            d="M 384 66 Q 414 44 446 44"
            fill="none"
            stroke={discoveredSet.has('S3_ELEVATED') ? '#141413' : '#D4D4CC'}
            strokeWidth="1.5"
            strokeDasharray={discoveredSet.has('S3_ELEVATED') ? undefined : '4 3'}
            markerEnd={discoveredSet.has('S3_ELEVATED') ? 'url(#arrow-solid)' : 'url(#arrow-muted)'}
          />
          <text x="415" y="38" textAnchor="middle" className="fill-[#3F3F3B] font-mono text-[9px] font-semibold">
            0x04 ELEV
          </text>

          {/* Edge: S3 -> S4 (0x06 EXEC 0xDEAD Rare Trigger) */}
          <path
            d="M 526 44 Q 558 46 580 66"
            fill="none"
            stroke={rareTriggerDiscovered ? '#0284C7' : '#D4D4CC'}
            strokeWidth={rareTriggerDiscovered ? '2' : '1.5'}
            strokeDasharray={rareTriggerDiscovered ? undefined : '4 3'}
            markerEnd={rareTriggerDiscovered ? 'url(#arrow-rare)' : 'url(#arrow-muted)'}
          />
          <text
            x="558"
            y="36"
            textAnchor="middle"
            className={`font-mono text-[9px] font-semibold ${
              rareTriggerDiscovered ? 'fill-[#0284C7]' : 'fill-[#A8A8A0]'
            }`}
          >
            0x06 DEAD
          </text>

          {/* Return Edge: S4 -> S0 (0x07 RESET) */}
          <path
            d="M 596 98 Q 344 146 84 98"
            fill="none"
            stroke={rareTriggerDiscovered ? '#0284C7' : '#D4D4CC'}
            strokeWidth="1.25"
            strokeDasharray="3 3"
            markerEnd={rareTriggerDiscovered ? 'url(#arrow-rare)' : 'url(#arrow-muted)'}
          />
          <text x="466" y="136" textAnchor="middle" className="fill-[#6E6E68] font-mono text-[9px]">
            0x07 RESET
          </text>

          {/* State Nodes */}
          {NODES.map((node) => {
            const known = discoveredSet.has(node.id);
            const isActive = activeState === node.id;
            const isSelected = selectedState === node.id;
            const isRare = node.id === 'S4_VAULT_TRIGGER';

            const fill = !known
              ? '#F7F6F2'
              : isActive
              ? '#1D4ED8'
              : isRare
              ? '#E0F2FE'
              : '#FFFFFF';
            const stroke = !known
              ? '#C4C4BC'
              : isActive
              ? '#141413'
              : isRare
              ? '#0284C7'
              : '#141413';
            const textColor = !known ? '#9C9C94' : isActive ? '#FFFFFF' : '#141413';

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                onClick={() => setSelectedState(isSelected ? null : node.id)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`FSM state ${known ? node.id : 'undiscovered'}${isActive ? ' (active)' : ''}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedState(isSelected ? null : node.id);
                  }
                }}
              >
                {isActive && (
                  <rect
                    x="-44"
                    y="-22"
                    width="88"
                    height="44"
                    rx="9"
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="2"
                  />
                )}
                <rect
                  x="-40"
                  y="-18"
                  width="80"
                  height="36"
                  rx="6"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? '2.2' : '1.5'}
                  strokeDasharray={known ? undefined : '4 3'}
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  className="font-mono text-[10px] font-bold select-none"
                  fill={textColor}
                >
                  {known ? node.short : '? UNKNOWN'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Node Inspection Strip */}
      {inspectedNode && (
        <div className="mt-2.5 rounded border border-[#DFDFD8] bg-[#F7F6F2] px-3 py-2 text-[12px] flex items-start justify-between gap-3">
          <div>
            <span className="font-mono-tabular font-semibold text-[#141413]">
              {discoveredSet.has(inspectedNode.id) ? inspectedNode.id : 'UNDISCOVERED STATE'}
            </span>
            <span className="mx-1.5 text-[#6E6E68]">·</span>
            <span className="text-[#3F3F3B]">
              {discoveredSet.has(inspectedNode.id)
                ? inspectedNode.detail
                : 'Not yet observed in live socket probes.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedState(null)}
            className="text-[11px] font-semibold text-[#6E6E68] hover:text-[#141413] shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
};
