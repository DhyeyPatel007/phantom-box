import React, { useState } from 'react';
import { X, Eye, EyeOff, RefreshCw, CheckCircle2, AlertCircle, Shield } from 'lucide-react';
import {
  fetchAvailableGeminiModels,
  GeminiModelOption,
  pingGeminiModel,
  ProviderApiError,
} from '../engine/geminiConnector';

interface ModelSwapModalProps {
  open: boolean;
  currentEngineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
  currentApiKey: string;
  currentModelId: string;
  availableModels: GeminiModelOption[];
  isMidRun: boolean;
  onClose: () => void;
  onCommitSwap: (params: {
    engineMode: 'LIVE_GEMINI' | 'DEMO_ENGINE';
    apiKey: string;
    modelId: string;
    models: GeminiModelOption[];
    latencyMs: number | null;
  }) => void;
}

export const ModelSwapModal: React.FC<ModelSwapModalProps> = ({
  open,
  currentEngineMode,
  currentApiKey,
  currentModelId,
  availableModels,
  isMidRun,
  onClose,
  onCommitSwap,
}) => {
  const [apiKey, setApiKey] = useState(currentApiKey);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<GeminiModelOption[]>(availableModels);
  const [selectedModel, setSelectedModel] = useState(currentModelId);
  const [validating, setValidating] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validated, setValidated] = useState(currentEngineMode === 'LIVE_GEMINI' && availableModels.length > 0);

  if (!open) return null;

  const handleValidate = async () => {
    setError(null);
    setValidating(true);
    try {
      const fetched = await fetchAvailableGeminiModels(apiKey);
      setModels(fetched);
      const chosen = fetched.some((m) => m.id === selectedModel) ? selectedModel : fetched[0].id;
      setSelectedModel(chosen);
      const ping = await pingGeminiModel(apiKey, chosen);
      setLatencyMs(ping.latencyMs);
      setValidated(true);
    } catch (err) {
      setValidated(false);
      setLatencyMs(null);
      setError(err instanceof ProviderApiError ? `${err.code}: ${err.message}` : 'Validation failed.');
    } finally {
      setValidating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/35 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Model Connector and Key Swap"
    >
      <div
        className="w-full max-w-[520px] rounded-lg border-[1.5px] border-[#141413] bg-[#FFFFFF] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DFDFD8] bg-[#FAFAF8]">
          <div>
            <h2 className="font-display text-[16px] font-bold text-[#141413]">
              Model Connector &amp; Mid-Run Swap
            </h2>
            <p className="text-[12px] text-[#6E6E68]">
              {isMidRun
                ? 'Swapping appends an immutable MODEL_SWITCH event to the SHA-256 chain without losing probes.'
                : 'Configure your Live Gemini API connector or switch to the deterministic Demo Engine.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close model connector modal"
            className="pb-tactile-btn p-1.5 rounded border border-[#DFDFD8] bg-[#FFFFFF] text-[#3F3F3B] hover:border-[#141413] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* API Key Input */}
          <div>
            <label htmlFor="swap-api-key" className="block text-[12px] font-semibold text-[#141413] mb-1.5">
              Google Gemini API Key
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  id="swap-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setValidated(false);
                  }}
                  placeholder="AIza..."
                  className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] pl-3 pr-9 py-2 font-mono-tabular text-[12px] text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6E6E68] hover:text-[#141413] cursor-pointer"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                disabled={validating}
                onClick={handleValidate}
                className="pb-tactile-btn inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] px-3 py-2 text-[12px] font-semibold text-[#141413] hover:bg-[#F3F2EC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${validating ? 'animate-spin' : ''}`} />
                {validating ? 'Validating…' : 'Validate Key'}
              </button>
            </div>
          </div>

          {/* Model Selection */}
          {models.length > 0 && (
            <div>
              <label htmlFor="swap-model-select" className="block text-[12px] font-semibold text-[#141413] mb-1.5">
                Available Models ({models.length})
              </label>
              <select
                id="swap-model-select"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 font-mono-tabular text-[12px] text-[#141413]"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} ({m.contextLabel})
                  </option>
                ))}
              </select>
            </div>
          )}

          {validated && latencyMs !== null && (
            <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[12px] font-mono-tabular text-[#047857] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Ready · {latencyMs} ms live 1-token ping</span>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-[#6E6E68]">
            <Shield className="h-3.5 w-3.5 shrink-0" />
            <span>Key stays in browser sessionStorage / RAM only — never written to disk or exports.</span>
          </div>

          <div className="pt-2 border-t border-[#DFDFD8] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                onCommitSwap({
                  engineMode: 'DEMO_ENGINE',
                  apiKey: '',
                  modelId: 'demo-engine',
                  models: [],
                  latencyMs: null,
                })
              }
              className="pb-tactile-btn rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2 text-[12px] font-semibold text-[#3F3F3B] hover:border-[#141413] hover:text-[#141413] cursor-pointer"
            >
              Switch to Demo Engine
            </button>

            <button
              type="button"
              disabled={!validated}
              onClick={() =>
                onCommitSwap({
                  engineMode: 'LIVE_GEMINI',
                  apiKey,
                  modelId: selectedModel,
                  models,
                  latencyMs,
                })
              }
              className="pb-tactile-btn rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-4 py-2 text-[12px] font-semibold text-[#FFFFFF] hover:bg-[#2A2A28] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {isMidRun ? 'Append MODEL_SWITCH & Resume' : 'Apply Live Model'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
