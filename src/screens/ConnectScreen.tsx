import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  PlayCircle,
  RefreshCw,
  Search,
  Shield,
  AlertCircle,
} from 'lucide-react';
import type { AgentId, StageAnimState } from '../engine/animationMachine';
import {
  fetchAvailableGeminiModels,
  GeminiModelOption,
  pingGeminiModel,
  ProviderApiError,
} from '../engine/geminiConnector';
import { CharacterSprite } from '../components/CharacterSprite';

interface ConnectScreenProps {
  apiKey: string;
  onChangeApiKey: (key: string) => void;
  models: GeminiModelOption[];
  selectedModel: string;
  latencyMs: number | null;
  validated: boolean;
  onValidated: (params: {
    apiKey: string;
    models: GeminiModelOption[];
    selectedModel: string;
    latencyMs: number;
  }) => void;
  onSelectModel: (modelId: string, latencyMs: number) => void;
  onContinueToBriefing: () => void;
  onWatchDemoRun: () => void;
  stageState: StageAnimState;
  skepticView: boolean;
  reducedMotion: boolean;
  onPoke: (id: AgentId) => void;
  onPeek: (id: AgentId) => void;
}

export const ConnectScreen: React.FC<ConnectScreenProps> = ({
  apiKey,
  onChangeApiKey,
  models,
  selectedModel,
  latencyMs,
  validated,
  onValidated,
  onSelectModel,
  onContinueToBriefing,
  onWatchDemoRun,
  stageState,
  skepticView,
  reducedMotion,
  onPoke,
  onPeek,
}) => {
  const [provider, setProvider] = useState<'google-gemini'>('google-gemini');
  const [showKey, setShowKey] = useState(false);
  const [validating, setValidating] = useState(false);
  const [pingingModel, setPingingModel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comboOpen, setComboOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) => m.id.toLowerCase().includes(q) || m.displayName.toLowerCase().includes(q)
    );
  }, [models, searchQuery]);

  const suggestedModels = useMemo(() => filteredModels.filter((m) => m.suggested), [filteredModels]);
  const otherModels = useMemo(() => filteredModels.filter((m) => !m.suggested), [filteredModels]);

  const selectedModelMeta = useMemo(
    () => models.find((m) => m.id === selectedModel) ?? null,
    [models, selectedModel]
  );

  const handleValidateKey = async () => {
    setError(null);
    setValidating(true);
    try {
      const fetched = await fetchAvailableGeminiModels(apiKey);
      const preferred =
        fetched.find((m) => m.id === 'gemini-2.5-flash')?.id ?? fetched[0].id;
      const ping = await pingGeminiModel(apiKey, preferred);
      onValidated({
        apiKey: apiKey.trim(),
        models: fetched,
        selectedModel: preferred,
        latencyMs: ping.latencyMs,
      });
    } catch (err) {
      setError(
        err instanceof ProviderApiError
          ? `${err.code} (${err.status || 'NET'}): ${err.message}`
          : 'Unable to validate API key against Gemini endpoint.'
      );
    } finally {
      setValidating(false);
    }
  };

  const handlePickModel = async (modelId: string) => {
    setComboOpen(false);
    setError(null);
    setPingingModel(true);
    try {
      const ping = await pingGeminiModel(apiKey, modelId);
      onSelectModel(modelId, ping.latencyMs);
    } catch (err) {
      setError(
        err instanceof ProviderApiError
          ? `Ping failed for ${modelId}: ${err.message}`
          : `Unable to ping ${modelId}.`
      );
    } finally {
      setPingingModel(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto pb-scroll px-6 py-6">
      <div className="mx-auto max-w-[1060px] flex flex-col gap-6">
        {/* Top Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DFDFD8] pb-5">
          <div className="max-w-[64ch]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
              Step 01 · Autonomous Protocol Discovery Workbench
            </div>
            <h1 className="mt-1 font-display text-[22px] font-bold tracking-[-0.02em] text-[#141413]">
              Connect Live Gemini Model or Launch Deterministic Lab Run
            </h1>
            <p className="mt-1.5 text-[14px] text-[#3F3F3B] leading-relaxed">
              Four autonomous agents reverse-engineer an undocumented stateful binary protocol over live hex sockets, freeze <code className="font-mono-tabular text-[12px] bg-[#EFEFEA] px-1.5 py-0.5 rounded">replica.py</code>, and prove equivalence across 10,000 post-commit held-out sessions.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#6E6E68] shrink-0">
            <span>ZERO HINTS</span>
            <span>·</span>
            <span>SHA-256 LOGGED</span>
            <span>·</span>
            <span>10,000 HELD-OUT</span>
          </div>
        </div>

        {/* Main Connect Card */}
        <section className="pb-card-structural rounded-lg p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Form Column */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {/* Provider Dropdown */}
              <div className="sm:col-span-5">
                <label
                  htmlFor="provider-select"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1.5"
                >
                  Model Provider
                </label>
                <select
                  id="provider-select"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as 'google-gemini')}
                  className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2.5 text-[13px] font-semibold text-[#141413] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                >
                  <option value="google-gemini">Google Gemini</option>
                </select>
              </div>

              {/* Masked API Key Input + Show/Hide */}
              <div className="sm:col-span-7">
                <label
                  htmlFor="gemini-api-key"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1.5"
                >
                  Google Gemini API Key
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-[#6E6E68] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="gemini-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => onChangeApiKey(e.target.value)}
                    placeholder="Paste AIza... API key"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-md border border-[#DFDFD8] bg-[#FAFAF8] pl-9 pr-10 py-2.5 font-mono-tabular text-[12px] text-[#141413] placeholder:text-[#9C9C94] focus:border-[#1D4ED8] focus:bg-[#FFFFFF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6E6E68] hover:text-[#141413] cursor-pointer"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Validate Key + Searchable Model Combobox */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <button
                  type="button"
                  disabled={validating}
                  onClick={handleValidateKey}
                  className="pb-tactile-btn w-full inline-flex items-center justify-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-semibold tracking-[0.01em] text-[#141413] hover:bg-[#F3F2EC] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${validating ? 'animate-spin' : ''}`} />
                  <span>{validating ? 'Validating…' : 'Validate Key'}</span>
                </button>
              </div>

              {/* Searchable Model Combobox */}
              <div className="sm:col-span-8 relative">
                <label
                  htmlFor="model-combobox-trigger"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68] mb-1.5"
                >
                  Discovery Model
                </label>
                <button
                  id="model-combobox-trigger"
                  type="button"
                  disabled={models.length === 0 || pingingModel}
                  onClick={() => setComboOpen((o) => !o)}
                  aria-expanded={comboOpen}
                  aria-haspopup="listbox"
                  className="w-full flex items-center justify-between gap-2 rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3 py-2.5 text-left text-[12px] disabled:opacity-60 hover:border-[#141413] cursor-pointer disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {validated && (
                      <span className="h-2 w-2 rounded-full bg-[#059669] shrink-0" />
                    )}
                    <span className="font-mono-tabular font-semibold text-[#141413] truncate">
                      {models.length > 0 ? selectedModel : 'Validate key to fetch live models'}
                    </span>
                    {selectedModelMeta && (
                      <span className="font-mono-tabular text-[10px] text-[#6E6E68] bg-[#EFEFEA] px-1.5 py-0.5 rounded shrink-0">
                        {selectedModelMeta.contextLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pingingModel ? (
                      <span className="font-mono-tabular text-[11px] text-[#6E6E68]">Pinging…</span>
                    ) : validated && latencyMs !== null ? (
                      <span className="font-mono-tabular text-[11px] font-semibold text-[#047857]">
                        Ready · {latencyMs} ms
                      </span>
                    ) : null}
                    <ChevronDown className="h-4 w-4 text-[#6E6E68]" />
                  </div>
                </button>

                {/* Combobox Popover */}
                {comboOpen && models.length > 0 && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-md border-[1.5px] border-[#141413] bg-[#FFFFFF] shadow-xl overflow-hidden"
                  >
                    <div className="p-2 border-b border-[#DFDFD8] bg-[#FAFAF8] flex items-center gap-2">
                      <Search className="h-3.5 w-3.5 text-[#6E6E68] shrink-0" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search available Gemini models..."
                        autoFocus
                        className="w-full bg-transparent text-[12px] text-[#141413] placeholder:text-[#9C9C94] focus:outline-none"
                      />
                    </div>
                    <div className="max-h-[240px] overflow-y-auto pb-scroll py-1">
                      {suggestedModels.length > 0 && (
                        <>
                          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                            Suggested
                          </div>
                          {suggestedModels.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              role="option"
                              aria-selected={m.id === selectedModel}
                              onClick={() => handlePickModel(m.id)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[12px] hover:bg-[#F3F2EC] cursor-pointer ${
                                m.id === selectedModel ? 'bg-[#EFEFEA] font-semibold' : ''
                              }`}
                            >
                              <span className="font-mono-tabular text-[#141413] truncate">{m.id}</span>
                              <span className="font-mono-tabular text-[10px] text-[#6E6E68] shrink-0">
                                {m.contextLabel}
                              </span>
                            </button>
                          ))}
                        </>
                      )}
                      {otherModels.length > 0 && (
                        <>
                          <div className="px-3 py-1 mt-1 border-t border-[#DFDFD8] text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                            All Available Models
                          </div>
                          {otherModels.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              role="option"
                              aria-selected={m.id === selectedModel}
                              onClick={() => handlePickModel(m.id)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[12px] hover:bg-[#F3F2EC] cursor-pointer ${
                                m.id === selectedModel ? 'bg-[#EFEFEA] font-semibold' : ''
                              }`}
                            >
                              <span className="font-mono-tabular text-[#141413] truncate">{m.id}</span>
                              <span className="font-mono-tabular text-[10px] text-[#6E6E68] shrink-0">
                                {m.contextLabel}
                              </span>
                            </button>
                          ))}
                        </>
                      )}
                      {filteredModels.length === 0 && (
                        <div className="px-3 py-4 text-center text-[12px] text-[#6E6E68]">
                          No models match &ldquo;{searchQuery}&rdquo;
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Validation Status / Error Feedback */}
            {error && (
              <div
                role="alert"
                className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] text-[#DC2626] flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {validated && latencyMs !== null && !error && (
              <div
                role="status"
                className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-[12px] text-[#047857] flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Live Gemini API authenticated · {models.length} models discovered
                </span>
                <span className="font-mono-tabular font-semibold">Ready · {latencyMs} ms</span>
              </div>
            )}

            {/* Memory-Only Security Notice */}
            <div className="rounded-md border border-[#DFDFD8] bg-[#FAFAF8] px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] text-[#3F3F3B]">
              <Shield className="h-4 w-4 text-[#047857] shrink-0" />
              <span>
                Key stays in browser <code className="font-mono-tabular text-[11px]">sessionStorage</code> / RAM only — never written to disk or exports.
              </span>
            </div>

            {/* Primary & Ghost CTAs */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!validated}
                onClick={onContinueToBriefing}
                className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border-[1.5px] border-[#141413] bg-[#141413] px-5 py-2.5 text-[13px] font-semibold tracking-[0.01em] text-[#FFFFFF] hover:bg-[#2B2B29] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Continue to Briefing</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onWatchDemoRun}
                className="pb-tactile-btn inline-flex items-center gap-2 rounded-md border border-[#DFDFD8] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-semibold tracking-[0.01em] text-[#141413] hover:border-[#141413] hover:bg-[#F3F2EC] cursor-pointer"
              >
                <PlayCircle className="h-4 w-4 text-[#1D4ED8]" />
                <span>Watch Demo Run</span>
              </button>
            </div>
          </div>

          {/* Right Experimental Protocol Overview Column */}
          <div className="lg:col-span-5 lg:border-l lg:border-[#DFDFD8] lg:pl-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Scientific Integrity Contract
              </div>
              <dl className="space-y-3 text-[13px]">
                <div>
                  <dt className="font-semibold text-[#141413]">1. Zero-Hint Isolation</dt>
                  <dd className="text-[#3F3F3B] mt-0.5 leading-snug">
                    Target source is compiled from your seed word and immediately discarded. Port :9090 exposes only live binary TX/RX frames.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#141413]">2. Falsification-First Discovery</dt>
                  <dd className="text-[#3F3F3B] mt-0.5 leading-snug">
                    Every TX/RX frame hash-chains from GENESIS via SHA-256. Refuted hypotheses stay logged permanently with exact disproving byte indices.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#141413]">3. Post-Commit 10,000-Session Proof</dt>
                  <dd className="text-[#3F3F3B] mt-0.5 leading-snug">
                    Test suites derive strictly from <code className="font-mono-tabular text-[11px]">SHA256(replica || target || ts)</code> after MODEL FREEZE and compare byte-for-byte against a Vanilla Gemini baseline.
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-md border border-[#DFDFD8] bg-[#F7F6F2] px-3.5 py-2.5 flex items-center justify-between font-mono-tabular text-[11px] text-[#3F3F3B]">
              <span>MODE</span>
              <span className="font-semibold text-[#141413]">
                {validated ? `LIVE GEMINI API (${selectedModel})` : 'AWAITING KEY OR DEMO ENGINE'}
              </span>
            </div>
          </div>
        </section>

        {/* Recessed Lab Floor with the 4 Idle Characters Standing Physically on the Floor */}
        {!skepticView && (
          <section
            aria-label="Autonomous four-agent team standing by"
            className="rounded-lg border border-[#DFDFD8] pb-lab-grid px-6 pt-5 pb-4"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E68]">
                Autonomous Discovery Crew · Standing By (Click to Poke · Click i to Inspect)
              </span>
              <span className="font-mono-tabular text-[11px] text-[#6E6E68]">
                4 AGENTS · HINTS: 0
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end justify-items-center pt-2">
              <CharacterSprite
                agent={stageState.agents.reed}
                heightPx={136}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
              />
              <CharacterSprite
                agent={stageState.agents.tony}
                heightPx={136}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
              />
              <CharacterSprite
                agent={stageState.agents.thor}
                heightPx={142}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
              />
              <CharacterSprite
                agent={stageState.agents.doom}
                heightPx={140}
                reducedMotion={reducedMotion}
                onPoke={onPoke}
                onPeek={onPeek}
              />
            </div>
          </section>
        )}
      </div>
    </main>
  );
};
