export type VoiceState =
  | "idle"
  | "wake_listening"
  | "command_listening"
  | "thinking"
  | "speaking"
  | "error";

export type AppTab = "assistant" | "wakeword" | "ha-setup" | "history";

export type AgentMode = "ha_assist" | "gemini_ha" | "gemini_only";

export interface VoiceSettings {
  assistantName: string;
  wakeWord: string;
  aliases: string;
  voiceInstruction: string;
  autoSpeak: boolean;
  speechRate: number;
  selectedVoiceUri: string;
  agentMode: AgentMode;
  haUrl: string;
  haToken: string;
  haAgentId: string;
  rememberHaOnDevice: boolean;
}

export interface ChatTurn {
  id: string;
  role: "user" | "model";
  text: string;
  spokenText?: string;
  wakeWordUsed?: string;
  latencyMs?: number;
  source?: AgentMode;
  actionsTaken?: string[];
  timestamp: number;
}
