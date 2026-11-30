import React from 'react';
import { X, Cpu, Clock, Activity, Terminal } from 'lucide-react';
import type { AgentTelemetry } from '../engine/animationMachine';

interface AgentInspectorDrawerProps {
  agent: AgentTelemetry | null;
  engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  modelId: string;
  onClose: () => void;
}

export const AgentInspectorDrawer: React.FC<AgentInspectorDrawerProps> = ({
  agent,
  engineMode,
  modelId,
  onClose,
}) => {
  if (!agent) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141413]/20 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${agent.name} Inspector Drawer`}
    >
      <div
        className="w-full max-w-[400px] h-full bg-[#FAFAF8] border-l-[1.5px] border-[#141413] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DFDFD8] bg-[#FFFFFF]">
          <div className="flex items-center gap-3">
            <span
              className="h-3 w-3 rounded-full shrink-0"
              style={{ backgroundColor: agent.accentColor }}
            />
            <div>
              <h2 className="font-display text-[16px] font-semibold text-[#141413] leading-tight">
                {agent.name}
              </h2>
              <p className="text-[12px] text-[#6E6E68]">{agent.role}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close agent inspector"
            className="pb-tactile-btn p-1.5 rounded border border-[#DFDFD8] bg-[#FFFFFF] text-[#3F3F3B] hover:border-[#141413] hover:text-[#141413] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Telemetry Body */}
        <div className="flex-1 overflow-y-auto pb-scroll p-5 space-y-5">
          {/* Live State */}
          <section className="rounded-lg border border-[#DFDFD8] bg-[#FFFFFF] p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Current Task
              </span>
              <span className="font-mono-tabular text-[11px] font-medium px-2 py-0.5 rounded bg-[#EFEFEA] text-[#141413]">
                {agent.animation}
              </span>
            </div>
            <p className="text-[14px] font-semibold text-[#141413]">{agent.liveAction}</p>
            <p className="mt-1.5 text-[13px] text-[#3F3F3B] leading-relaxed">{agent.currentTask}</p>
          </section>

          {/* Last 3 Actions */}
          <section className="rounded-lg border border-[#DFDFD8] bg-[#FFFFFF] p-4">
            <div className="flex items-center gap-1.5 mb-3">
              <Activity className="h-3.5 w-3.5 text-[#6E6E68]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Last 3 Actions
              </span>
            </div>
            <ol className="space-y-2">
              {agent.lastActions.slice(0, 3).map((act, idx) => (
                <li
                  key={`${act}-${idx}`}
                  className="flex items-start gap-2.5 text-[13px] text-[#141413]"
                >
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#6E6E68] mt-0.5">
                    0{idx + 1}
                  </span>
                  <span className="leading-snug">{act}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Raw Prompt & Token Telemetry */}
          <section className="rounded-lg border border-[#DFDFD8] bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[#6E6E68]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                  Raw Prompt & Token Telemetry
                </span>
              </div>
              <span className="font-mono-tabular text-[10px] font-semibold text-[#1D4ED8]">
                {engineMode === 'LIVE_GEMINI' ? modelId : 'DEMO ENGINE'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] flex items-center gap-1">
                  <Cpu className="h-3 w-3" /> Tokens
                </div>
                <div className="mt-1 font-mono-tabular text-[15px] font-semibold text-[#141413]">
                  {agent.promptTelemetry.totalTokens.toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] flex items-center gap-1">
                  <Clock className="h-3 w-3" /> Latency
                </div>
                <div className="mt-1 font-mono-tabular text-[15px] font-semibold text-[#141413]">
                  {agent.promptTelemetry.lastLatencyMs > 0
                    ? `${agent.promptTelemetry.lastLatencyMs} ms`
                    : '—'}
                </div>
              </div>
              <div className="rounded border border-[#DFDFD8] bg-[#FAFAF8] p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                  Calls
                </div>
                <div className="mt-1 font-mono-tabular text-[15px] font-semibold text-[#141413]">
                  {agent.promptTelemetry.calls}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1">
                Last Prompt Payload
              </div>
              <pre className="rounded border border-[#DFDFD8] bg-[#F7F6F2] p-3 font-mono-tabular text-[11px] text-[#3F3F3B] whitespace-pre-wrap break-words leading-relaxed max-h-[180px] overflow-y-auto pb-scroll">
                {agent.promptTelemetry.lastPrompt}
              </pre>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
