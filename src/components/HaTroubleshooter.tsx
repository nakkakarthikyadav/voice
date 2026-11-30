import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Home,
  Loader2,
  Smartphone,
  Trash2,
  Wifi,
} from "lucide-react";
import type { AgentMode, VoiceSettings } from "../types/voice";
import { validatePublicHaUrl, type HaEntitySummary } from "../utils/haUtils";
import { buildWakeWordTrainCommand } from "../utils/voiceUtils";

export interface HaConnectionTestResult {
  ok: boolean;
  message?: string;
  entityCount?: number;
  controllableCount?: number;
  sampleEntities?: HaEntitySummary[];
  hostname?: string;
  error?: string;
}

interface HaTroubleshooterProps {
  settings: VoiceSettings;
  haServerConfigured: boolean;
  haServerHost: string | null;
  geminiConfigured: boolean;
  onSaveSettings: (next: VoiceSettings) => void;
  onSwitchToAssistant: () => void;
}

const AGENT_MODES: Array<{
  id: AgentMode;
  label: string;
  description: string;
}> = [
  {
    id: "ha_assist",
    label: "HA Conversation Agent",
    description:
      "Routes voice commands straight to your Home Assistant Assist / AI pipeline.",
  },
  {
    id: "gemini_ha",
    label: "Gemini + Home Assistant",
    description:
      "Uses Gemini with live Home Assistant states to query sensors and control devices.",
  },
  {
    id: "gemini_only",
    label: "Voice Only (No HA)",
    description:
      "Cloud voice assistant without connecting to a Home Assistant server.",
  },
];

export function HaTroubleshooter({
  settings,
  haServerConfigured,
  haServerHost,
  geminiConfigured,
  onSaveSettings,
  onSwitchToAssistant,
}: HaTroubleshooterProps) {
  const [agentMode, setAgentMode] = useState<AgentMode>(settings.agentMode);
  const [haUrl, setHaUrl] = useState(settings.haUrl);
  const [haToken, setHaToken] = useState(settings.haToken);
  const [haAgentId, setHaAgentId] = useState(settings.haAgentId);
  const [rememberToken, setRememberToken] = useState(settings.rememberHaOnDevice);
  const [showToken, setShowToken] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<HaConnectionTestResult | null>(
    null
  );
  const [savedNotice, setSavedNotice] = useState(false);

  const [phoneType, setPhoneType] = useState<"android" | "ios">("android");
  const [copied, setCopied] = useState(false);

  const urlCheck = useMemo(() => {
    if (!haUrl.trim()) return null;
    return validatePublicHaUrl(haUrl);
  }, [haUrl]);

  const trainCommand = buildWakeWordTrainCommand(settings.wakeWord);

  async function handleCopyCommand() {
    try {
      await navigator.clipboard.writeText(trainCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  }

  function persistForm(nextMode: AgentMode = agentMode) {
    const cleanedUrl =
      urlCheck && urlCheck.ok ? urlCheck.normalizedUrl : haUrl.trim();
    onSaveSettings({
      ...settings,
      agentMode: nextMode,
      haUrl: cleanedUrl,
      haToken: haToken.trim(),
      haAgentId: haAgentId.trim(),
      rememberHaOnDevice: rememberToken,
    });
  }

  async function handleSaveAndTest(e: React.FormEvent) {
    e.preventDefault();
    setTestResult(null);

    const nextMode: AgentMode =
      agentMode === "gemini_only" && (haUrl.trim() || haServerConfigured)
        ? geminiConfigured
          ? "gemini_ha"
          : "ha_assist"
        : agentMode;

    setAgentMode(nextMode);
    persistForm(nextMode);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);

    if (nextMode === "gemini_only") {
      return;
    }

    if (haUrl.trim() && urlCheck && !urlCheck.ok) {
      setTestResult({ ok: false, error: urlCheck.error });
      return;
    }

    setTesting(true);
    try {
      const res = await fetch("/api/ha/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          haUrl: haUrl.trim(),
          haToken: haToken.trim(),
          haAgentId: haAgentId.trim(),
        }),
      });
      const data = (await res.json()) as HaConnectionTestResult;
      if (!res.ok || !data.ok) {
        setTestResult({
          ok: false,
          error: data.error || "Could not connect to Home Assistant.",
        });
      } else {
        setTestResult(data);
      }
    } catch {
      setTestResult({
        ok: false,
        error: "Network error while testing your Home Assistant connection.",
      });
    } finally {
      setTesting(false);
    }
  }

  function handleClearCredentials() {
    setHaUrl("");
    setHaToken("");
    setHaAgentId("");
    setAgentMode(haServerConfigured ? (geminiConfigured ? "gemini_ha" : "ha_assist") : "gemini_only");
    setTestResult(null);
    onSaveSettings({
      ...settings,
      agentMode: haServerConfigured ? (geminiConfigured ? "gemini_ha" : "ha_assist") : "gemini_only",
      haUrl: "",
      haToken: "",
      haAgentId: "",
      rememberHaOnDevice: rememberToken,
    });
  }

  return (
    <div className="space-y-6">
      {/* Primary Section: Live Home Assistant AI Agent Connection */}
      <section
        aria-label="Home Assistant AI Agent connection"
        className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Home className="w-5 h-5 text-sky-600" aria-hidden="true" />
              <h2 className="font-display text-xl font-semibold text-slate-900">
                Connect Home Assistant AI Agent
              </h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Connect your Home Assistant instance via a public HTTPS URL so your phone controls lights, sensors, and your HA Conversation agent over 5G+ or Wi-Fi.
            </p>
          </div>
        </div>

        {haServerConfigured && haServerHost ? (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 px-4 py-3 text-xs sm:text-sm text-emerald-900">
            Server-side Home Assistant is configured for{" "}
            <span className="font-mono font-medium">{haServerHost}</span>. You can leave the URL and token blank below to use server credentials, or override them on this phone.
          </div>
        ) : null}

        <form onSubmit={handleSaveAndTest} className="space-y-4">
          {/* Agent Mode Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              AI Agent Mode
            </span>
            <div
              role="radiogroup"
              aria-label="Home Assistant agent mode"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              {AGENT_MODES.map((mode) => {
                const selected = agentMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setAgentMode(mode.id);
                      persistForm(mode.id);
                    }}
                    className={`min-h-[44px] text-left p-3.5 rounded-2xl border transition-colors ${
                      selected
                        ? "border-sky-600 bg-sky-50/70 text-slate-900"
                        : "border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-900">
                      {mode.label}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 leading-snug">
                      {mode.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {agentMode !== "gemini_only" ? (
            <div className="space-y-4 pt-1">
              <div className="space-y-1.5">
                <label
                  htmlFor="ha-url-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Public Home Assistant URL (Nabu Casa, Cloudflare Tunnel, or DuckDNS HTTPS)
                </label>
                <input
                  id="ha-url-input"
                  type="url"
                  inputMode="url"
                  value={haUrl}
                  onChange={(e) => setHaUrl(e.target.value)}
                  placeholder="https://your-instance.ui.nabu.casa"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
                />
                {urlCheck && !urlCheck.ok ? (
                  <p className="text-xs text-rose-700" role="alert">
                    {urlCheck.error}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Do not use <span className="font-mono">homeassistant.local</span> or <span className="font-mono">192.168.x.x</span> — cloud servers can only reach a public HTTPS URL.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ha-token-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Long-Lived Access Token
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="ha-token-input"
                      type={showToken ? "text" : "password"}
                      value={haToken}
                      onChange={(e) => setHaToken(e.target.value)}
                      autoComplete="off"
                      placeholder={
                        haServerConfigured
                          ? "Using server token (optional override)"
                          : "Paste HA Profile > Security token"
                      }
                      className="flex-1 min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((prev) => !prev)}
                      aria-label={showToken ? "Hide access token" : "Show access token"}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    >
                      {showToken ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ha-agent-id-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    HA Conversation Agent ID (optional)
                  </label>
                  <input
                    id="ha-agent-id-input"
                    type="text"
                    value={haAgentId}
                    onChange={(e) => setHaAgentId(e.target.value)}
                    placeholder="Default Assist agent (leave blank)"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
                  />
                </div>
              </div>

              <label
                htmlFor="remember-ha-checkbox"
                className="inline-flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none min-h-[40px]"
              >
                <input
                  id="remember-ha-checkbox"
                  type="checkbox"
                  checked={rememberToken}
                  onChange={(e) => setRememberToken(e.target.checked)}
                  className="w-4 h-4 rounded accent-sky-600"
                />
                <span>Remember token on this phone</span>
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={testing}
              className="min-h-[48px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white rounded-xl text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              {testing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Testing Connection...</span>
                </>
              ) : (
                <span>
                  {agentMode === "gemini_only"
                    ? "Save Mode"
                    : "Save & Test Home Assistant"}
                </span>
              )}
            </button>

            {(haUrl || haToken || haAgentId) ? (
              <button
                type="button"
                onClick={handleClearCredentials}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>Clear</span>
              </button>
            ) : null}

            {savedNotice ? (
              <span className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                <Check className="w-4 h-4" aria-hidden="true" />
                Saved
              </span>
            ) : null}
          </div>
        </form>

        {testResult ? (
          <div
            role={testResult.ok ? "status" : "alert"}
            className={`rounded-2xl p-4 space-y-3 ${
              testResult.ok
                ? "bg-emerald-50 border border-emerald-200/80 text-emerald-950"
                : "bg-rose-50 border border-rose-200/80 text-rose-900"
            }`}
          >
            {testResult.ok ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    Connected to {testResult.hostname} · {testResult.entityCount ?? 0} entities ({testResult.controllableCount ?? 0} controllable)
                  </p>
                  <button
                    type="button"
                    onClick={onSwitchToAssistant}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium transition-colors"
                  >
                    Open Voice Assistant
                  </button>
                </div>
                {testResult.sampleEntities && testResult.sampleEntities.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-emerald-900/80">
                      Sample detected devices:
                    </p>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {testResult.sampleEntities.slice(0, 8).map((entity) => (
                        <li
                          key={entity.entityId}
                          className="flex items-center justify-between gap-2 bg-white/80 rounded-lg px-2.5 py-1.5"
                        >
                          <span className="truncate font-medium text-slate-800">
                            {entity.name}
                          </span>
                          <span className="font-mono text-slate-600 shrink-0">
                            {entity.state}
                            {entity.unit ? ` ${entity.unit}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm">{testResult.error}</p>
            )}
          </div>
        ) : null}
      </section>

      {/* Secondary Section: Network Troubleshooting & Native Companion Guide */}
      <section
        aria-label="Home Assistant connection and custom wake word guide"
        className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 space-y-6"
      >
        <div className="space-y-1.5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            How to Connect From 5G+ &amp; Get Your Token
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            If the Home Assistant Companion app stalls on &ldquo;Searching on home network&rdquo;, your phone needs a public tunnel instead of local discovery:
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-slate-50 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Wifi className="w-4 h-4 text-sky-600" aria-hidden="true" />
              <span>1. Expose HA With a Public HTTPS URL</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Enable <strong className="font-medium text-slate-900">Home Assistant Cloud (Nabu Casa)</strong> or a free <strong className="font-medium text-slate-900">Cloudflare Tunnel</strong> on your HA box to get an <span className="font-mono">https://...</span> address reachable over 5G+.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Smartphone className="w-4 h-4 text-sky-600" aria-hidden="true" />
              <span>2. Create a Long-Lived Access Token</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              In Home Assistant, tap your <strong className="font-medium text-slate-900">Profile</strong> (bottom-left) → <strong className="font-medium text-slate-900">Security</strong> → <strong className="font-medium text-slate-900">Create token</strong>, then paste it above.
            </p>
          </div>
        </div>

        <div className="space-y-4 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Wake Word &ldquo;{settings.wakeWord}&rdquo; on Your Phone
            </h3>

            <div
              role="tablist"
              aria-label="Phone platform"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={phoneType === "android"}
                onClick={() => setPhoneType("android")}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  phoneType === "android"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Android
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={phoneType === "ios"}
                onClick={() => setPhoneType("ios")}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  phoneType === "ios"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                iPhone (iOS)
              </button>
            </div>
          </div>

          {phoneType === "android" ? (
            <div className="space-y-3 text-sm text-slate-700">
              <ol className="space-y-2 list-decimal list-inside text-xs sm:text-sm leading-relaxed">
                <li>
                  <strong className="font-medium text-slate-900">Hands-free in Chrome:</strong>{" "}
                  Connect Home Assistant above, open the <strong className="font-medium text-slate-900">Assistant</strong> tab, tap <strong className="font-medium text-slate-900">Start Wake Listener</strong>, and say <span className="font-mono text-sky-700">{settings.wakeWord}</span>.
                </li>
                <li>
                  <strong className="font-medium text-slate-900">microWakeWord training (optional):</strong>{" "}
                  Train a custom <span className="font-mono">.tflite</span> file for local ESPHome/satellite hardware:
                </li>
              </ol>

              <div className="bg-slate-900 text-slate-100 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <code className="font-mono text-xs break-all select-all">
                  {trainCommand}
                </code>
                <button
                  type="button"
                  onClick={handleCopyCommand}
                  aria-label="Copy wake word training command"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <ol className="space-y-2 list-decimal list-inside text-xs sm:text-sm leading-relaxed text-slate-700">
              <li>
                Open iPhone <strong className="font-medium text-slate-900">Settings → Accessibility → Vocal Shortcuts → Add Action</strong>.
              </li>
              <li>
                Pick <strong className="font-medium text-slate-900">Assist in App</strong> under Home Assistant or add this web app to your Home Screen.
              </li>
              <li>
                Record <span className="font-mono text-sky-700">{settings.wakeWord}</span> as your phrase to launch it hands-free.
              </li>
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
