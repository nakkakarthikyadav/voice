import React, { useMemo, useState } from "react";
import { Check, Volume2 } from "lucide-react";
import type { VoiceSettings } from "../types/voice";
import { extractWakeCommand, parseAliases } from "../utils/voiceUtils";

interface WakeWordStudioProps {
  settings: VoiceSettings;
  availableVoices: SpeechSynthesisVoice[];
  onSaveSettings: (next: VoiceSettings) => void;
  onTestWakeSubmit: (command: string) => void;
}

const WAKE_PRESETS = [
  "Hey Nova",
  "Hey Aria",
  "Hey Jarvis",
  "Computer",
  "Hey Atlas",
];

export function WakeWordStudio({
  settings,
  availableVoices,
  onSaveSettings,
  onTestWakeSubmit,
}: WakeWordStudioProps) {
  const [assistantName, setAssistantName] = useState(settings.assistantName);
  const [wakeWord, setWakeWord] = useState(settings.wakeWord);
  const [aliases, setAliases] = useState(settings.aliases);
  const [voiceInstruction, setVoiceInstruction] = useState(
    settings.voiceInstruction
  );
  const [speechRate, setSpeechRate] = useState(settings.speechRate);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState(
    settings.selectedVoiceUri
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [sampleSentence, setSampleSentence] = useState(
    `${settings.wakeWord} what is the weather like today`
  );

  const previewMatch = useMemo(() => {
    return extractWakeCommand(
      sampleSentence,
      wakeWord,
      parseAliases(aliases)
    );
  }, [sampleSentence, wakeWord, aliases]);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const cleanedWake = wakeWord.trim() || "Hey Nova";
    const cleanedName = assistantName.trim() || "Nova";
    onSaveSettings({
      ...settings,
      assistantName: cleanedName,
      wakeWord: cleanedWake,
      aliases: aliases.trim(),
      voiceInstruction: voiceInstruction.trim(),
      speechRate,
      selectedVoiceUri,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  }

  function applyPreset(preset: string) {
    setWakeWord(preset);
    setSampleSentence(`${preset} set a reminder for 5 PM`);
    onSaveSettings({
      ...settings,
      wakeWord: preset,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  }

  return (
    <section
      aria-label="Custom wake word and voice settings"
      className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-4"
    >
      <div className="space-y-1">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Custom Wake Word
        </h2>
        <p className="text-xs sm:text-sm text-slate-600">
          Replace &ldquo;Hey Hermes&rdquo; with any phrase you want to say on your phone.
        </p>
      </div>

      {/* Quick presets */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-500">Quick presets</p>
        <div className="flex flex-wrap gap-1.5">
          {WAKE_PRESETS.map((preset) => {
            const active =
              wakeWord.trim().toLowerCase() === preset.toLowerCase();
            return (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-sky-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="wake-word-input"
              className="block text-xs font-medium text-slate-700"
            >
              Wake phrase
            </label>
            <input
              id="wake-word-input"
              type="text"
              value={wakeWord}
              onChange={(e) => setWakeWord(e.target.value)}
              placeholder="Hey Nova"
              required
              className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="assistant-name-input"
              className="block text-xs font-medium text-slate-700"
            >
              Assistant name
            </label>
            <input
              id="assistant-name-input"
              type="text"
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              placeholder="Nova"
              required
              className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="wake-aliases-input"
            className="block text-xs font-medium text-slate-700"
          >
            Phonetic aliases (comma-separated, helps if speech recognition mishears)
          </label>
          <input
            id="wake-aliases-input"
            type="text"
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            placeholder="a nova, hey noah"
            className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="voice-instruction-input"
            className="block text-xs font-medium text-slate-700"
          >
            Voice persona instruction
          </label>
          <textarea
            id="voice-instruction-input"
            rows={2}
            value={voiceInstruction}
            onChange={(e) => setVoiceInstruction(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <label
              htmlFor="tts-voice-select"
              className="block text-xs font-medium text-slate-700"
            >
              Spoken voice
            </label>
            <select
              id="tts-voice-select"
              value={selectedVoiceUri}
              onChange={(e) => setSelectedVoiceUri(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
            >
              <option value="">System Default Voice</option>
              {availableVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {voice.name} ({voice.lang})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <label htmlFor="speech-rate-range">Speech speed</label>
              <span className="font-mono tabular-nums text-slate-600">
                {speechRate.toFixed(1)}x
              </span>
            </div>
            <input
              id="speech-rate-range"
              type="range"
              min="0.7"
              max="1.5"
              step="0.1"
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="w-full min-h-[44px] accent-sky-600 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            className="min-h-[48px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-medium transition-colors whitespace-nowrap"
          >
            Save Wake Settings
          </button>
          {savedNotice ? (
            <span className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
              <Check className="w-4 h-4" aria-hidden="true" />
              Saved to device
            </span>
          ) : null}
        </div>
      </form>

      {/* Live wake-word test */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="wake-test-input"
            className="text-xs font-medium text-slate-700"
          >
            Test wake phrase detection
          </label>
          <span
            className={`text-xs font-medium ${
              previewMatch.matched ? "text-emerald-700" : "text-slate-500"
            }`}
          >
            {previewMatch.matched
              ? `Matched "${previewMatch.wakePhraseUsed}"`
              : "No wake phrase detected"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            id="wake-test-input"
            type="text"
            value={sampleSentence}
            onChange={(e) => setSampleSentence(e.target.value)}
            className="flex-1 min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
          />
          <button
            type="button"
            disabled={!previewMatch.matched || !previewMatch.command}
            onClick={() => {
              if (previewMatch.command) {
                onTestWakeSubmit(previewMatch.command);
              }
            }}
            className="min-h-[44px] px-4 py-2 bg-sky-600 text-white rounded-xl text-xs font-medium hover:bg-sky-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
            <span>Run Test</span>
          </button>
        </div>

        {previewMatch.matched ? (
          <p className="text-xs text-slate-600">
            Extracted command:{" "}
            <span className="font-mono text-slate-900">
              {previewMatch.command || "(Wake word only — opens command listening)"}
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
