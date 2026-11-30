import type { ChatTurn, VoiceSettings } from "../types/voice";

const SETTINGS_KEY = "hermes_voice_settings_v1";
const HISTORY_KEY = "hermes_voice_history_v1";

export const DEFAULT_SETTINGS: VoiceSettings = {
  assistantName: "Nova",
  wakeWord: "Hey Nova",
  aliases: "a nova, hey noah",
  voiceInstruction:
    "Keep answers practical, concise, and easy to follow out loud.",
  autoSpeak: true,
  speechRate: 1.0,
  selectedVoiceUri: "",
  agentMode: "gemini_only",
  haUrl: "",
  haToken: "",
  haAgentId: "",
  rememberHaOnDevice: true,
};

export const INITIAL_HISTORY: ChatTurn[] = [
  {
    id: "seed-1",
    role: "user",
    text: "What can I say after my custom wake word?",
    wakeWordUsed: "Hey Nova",
    timestamp: Date.now() - 120000,
  },
  {
    id: "seed-2",
    role: "model",
    text: "Say your wake word followed by any question or smart home command, or connect your Home Assistant AI agent in the HA Setup tab.",
    spokenText:
      "Say your wake word followed by any question or smart home command, or connect your Home Assistant AI agent in the HA Setup tab.",
    latencyMs: 640,
    timestamp: Date.now() - 118000,
  },
];

export function loadSettings(): VoiceSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: VoiceSettings): void {
  try {
    const toPersist: VoiceSettings = settings.rememberHaOnDevice
      ? settings
      : { ...settings, haToken: "" };
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(toPersist));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): ChatTurn[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return INITIAL_HISTORY;
    const parsed = JSON.parse(raw) as ChatTurn[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_HISTORY;
  } catch {
    return INITIAL_HISTORY;
  }
}

export function saveHistory(history: ChatTurn[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-40)));
  } catch {
    // Ignore storage quota errors
  }
}
