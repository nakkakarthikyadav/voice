import React, { useState } from "react";
import {
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AgentMode, ChatTurn, VoiceSettings, VoiceState } from "../types/voice";

interface VoiceStageProps {
  voiceState: VoiceState;
  settings: VoiceSettings;
  haReady: boolean;
  liveTranscript: string;
  latestTurn: ChatTurn | null;
  errorMessage: string | null;
  speechSupported: boolean;
  onToggleWakeListener: () => void;
  onPushToTalk: () => void;
  onInterrupt: () => void;
  onSubmitText: (rawText: string) => void;
  onReplayReply: (text: string) => void;
  onToggleAutoSpeak: () => void;
  onOpenWakeSettings: () => void;
  onOpenHaSetup: () => void;
}

const GENERAL_PROMPTS = [
  "Give me a 1-sentence morning briefing.",
  "Set a reminder note for tomorrow morning.",
  "Tell me a quick trivia fact about space.",
];

const HA_PROMPTS = [
  "Turn on the living room light",
  "What is the indoor temperature right now?",
  "Check which lights or switches are currently on",
];

const MODE_LABELS: Record<AgentMode, string> = {
  ha_assist: "HA Agent",
  gemini_ha: "Gemini + HA",
  gemini_only: "Voice Only",
};

const STATE_LABELS: Record<VoiceState, { title: string; subtitle: string }> = {
  idle: {
    title: "Ready",
    subtitle: "Tap Start Wake Listener or ask directly below.",
  },
  wake_listening: {
    title: "Listening for wake word",
    subtitle: "Speak your wake phrase followed by a question.",
  },
  command_listening: {
    title: "Listening for command",
    subtitle: "Go ahead, I am capturing your request.",
  },
  thinking: {
    title: "Thinking",
    subtitle: "Contacting your AI agent for a spoken reply.",
  },
  speaking: {
    title: "Speaking",
    subtitle: "Tap Stop to interrupt and ask something else.",
  },
  error: {
    title: "Attention needed",
    subtitle: "Check the message below and try again.",
  },
};

export function VoiceStage({
  voiceState,
  settings,
  haReady,
  liveTranscript,
  latestTurn,
  errorMessage,
  speechSupported,
  onToggleWakeListener,
  onPushToTalk,
  onInterrupt,
  onSubmitText,
  onReplayReply,
  onToggleAutoSpeak,
  onOpenWakeSettings,
  onOpenHaSetup,
}: VoiceStageProps) {
  const [draft, setDraft] = useState("");
  const meta = STATE_LABELS[voiceState];
  const isWakeActive = voiceState === "wake_listening";
  const isCapturingCommand = voiceState === "command_listening";
  const isBusy = voiceState === "thinking" || voiceState === "speaking";
  const usingHa = settings.agentMode !== "gemini_only";
  const quickPrompts = usingHa ? HA_PROMPTS : GENERAL_PROMPTS;

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft("");
    onSubmitText(trimmed);
  }

  return (
    <section
      aria-label="Voice assistant stage"
      data-state={voiceState}
      className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
    >
      {/* Top quiet metadata strip */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 min-w-0">
          <span className="font-medium text-slate-900 whitespace-nowrap">
            {settings.assistantName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            Wake:{" "}
            <button
              type="button"
              onClick={onOpenWakeSettings}
              className="font-medium text-sky-700 hover:text-sky-900 underline decoration-sky-300 underline-offset-2"
            >
              {settings.wakeWord}
            </button>
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenHaSetup}
            className="font-medium text-slate-700 hover:text-sky-700 underline decoration-slate-300 underline-offset-2 whitespace-nowrap"
          >
            {MODE_LABELS[settings.agentMode]}
          </button>
          {latestTurn?.latencyMs ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {(latestTurn.latencyMs / 1000).toFixed(2)}s
              </span>
            </>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onToggleAutoSpeak}
          aria-pressed={settings.autoSpeak}
          className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {settings.autoSpeak ? (
            <Volume2 className="w-4 h-4 text-sky-600" aria-hidden="true" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
          )}
          <span>{settings.autoSpeak ? "Audio On" : "Muted"}</span>
        </button>
      </div>

      {/* Inline Home Assistant prompt when HA isn't connected yet */}
      {!haReady ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
          <span>
            Connect Home Assistant to control devices or use your HA AI agent.
          </span>
          <button
            type="button"
            onClick={onOpenHaSetup}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium whitespace-nowrap"
          >
            Connect HA Agent
          </button>
        </div>
      ) : null}

      {/* Center acoustic ring & active state */}
      <div className="flex flex-col items-center text-center py-2 sm:py-3 gap-4">
        <div className="relative flex items-center justify-center w-32 h-32 sm:w-36 sm:h-36">
          {(isWakeActive || isCapturingCommand || voiceState === "speaking") && (
            <span
              aria-hidden="true"
              className={`absolute inset-0 rounded-full animate-voice-breathe ${
                isCapturingCommand
                  ? "bg-emerald-400/25"
                  : voiceState === "speaking"
                    ? "bg-sky-400/25"
                    : "bg-sky-300/20"
              }`}
            />
          )}
          <button
            type="button"
            onClick={isBusy ? onInterrupt : onPushToTalk}
            aria-label={
              isBusy
                ? "Interrupt assistant"
                : isCapturingCommand
                  ? "Stop command capture"
                  : "Tap to speak a command"
            }
            className={`relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center gap-1 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600 ${
              isCapturingCommand
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-600/20"
                : isBusy
                  ? "bg-slate-900 text-white shadow-lg shadow-slate-900/15"
                  : isWakeActive
                    ? "bg-sky-600 text-white shadow-lg shadow-sky-600/20"
                    : "bg-slate-900 hover:bg-slate-800 text-white shadow-md shadow-slate-900/10"
            }`}
          >
            {isBusy ? (
              <Square className="w-6 h-6 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="w-7 h-7" aria-hidden="true" />
            )}
            <span className="text-xs font-medium tracking-tight">
              {isBusy ? "Stop" : isCapturingCommand ? "Listening" : "Tap to Talk"}
            </span>
          </button>
        </div>

        <div className="max-w-lg space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 text-balance">
            {meta.title}
          </h1>
          <p className="text-sm text-slate-600">
            {isWakeActive
              ? `Say "${settings.wakeWord}" followed by your question.`
              : meta.subtitle}
          </p>
        </div>

        {liveTranscript ? (
          <div className="w-full max-w-xl bg-slate-50 rounded-2xl px-4 py-3 text-left">
            <p className="text-xs font-medium text-slate-500 mb-1">
              Heard live
            </p>
            <p className="text-sm sm:text-base text-slate-900">{liveTranscript}</p>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="w-full max-w-xl bg-rose-50 rounded-2xl px-4 py-3 text-left text-sm text-rose-900"
          >
            {errorMessage}
          </div>
        ) : null}

        {latestTurn && latestTurn.role === "model" ? (
          <div className="w-full max-w-xl bg-[#F6F7F9] rounded-2xl p-4 text-left space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500">
                {latestTurn.source === "ha_assist"
                  ? "Home Assistant Assist replied"
                  : latestTurn.source === "gemini_ha"
                    ? `${settings.assistantName} (Home Assistant) replied`
                    : `${settings.assistantName} replied`}
              </span>
              <button
                type="button"
                onClick={() => onReplayReply(latestTurn.spokenText || latestTurn.text)}
                className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-medium text-sky-700 hover:bg-sky-100/60 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                <span>Replay</span>
              </button>
            </div>
            <p className="text-sm sm:text-base leading-relaxed text-slate-900">
              {latestTurn.text}
            </p>
            {latestTurn.actionsTaken && latestTurn.actionsTaken.length > 0 ? (
              <p className="text-xs font-mono text-emerald-700">
                Actions: {latestTurn.actionsTaken.join(", ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Bottom voice controls + text fallback input */}
      <div className="space-y-3 pt-3 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleWakeListener}
            disabled={!speechSupported}
            className={`min-h-[48px] px-5 py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 ${
              !speechSupported
                ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                : isWakeActive || isCapturingCommand
                  ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                  : "bg-sky-600 text-white hover:bg-sky-700"
            }`}
          >
            {isWakeActive || isCapturingCommand ? (
              <>
                <MicOff className="w-4 h-4" aria-hidden="true" />
                <span>Stop Wake Listener</span>
              </>
            ) : (
              <>
                <Radio className="w-4 h-4" aria-hidden="true" />
                <span>Start Wake Listener</span>
              </>
            )}
          </button>

          {!speechSupported ? (
            <p className="text-xs text-slate-600">
              Live microphone recognition is unavailable in this browser. Use Android Chrome or type below.
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              Tip: Saying <span className="font-mono text-slate-700">{settings.wakeWord}</span> alone opens command mode.
            </p>
          )}
        </div>

        <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
          <label htmlFor="voice-text-input" className="sr-only">
            Type a command or test your wake word
          </label>
          <input
            id="voice-text-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Type a message or "${settings.wakeWord} turn on the lights"`}
            className="flex-1 min-h-[48px] px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 focus:bg-white transition-colors"
          />
          <button
            type="submit"
            disabled={!draft.trim() || voiceState === "thinking"}
            aria-label="Send message"
            className="min-h-[48px] min-w-[48px] px-4 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSubmitText(prompt)}
              disabled={voiceState === "thinking"}
              className="min-h-[44px] px-3 py-2 text-xs text-left text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-xl transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
