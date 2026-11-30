export type VoiceState =
  | "idle"
  | "wake_listening"
  | "command_listening"
  | "thinking"
  | "speaking"
  | "error";

export type AppTab = "assistant" | "wakeword" | "ha-setup" | "history";

export interface VoiceSettings {
  assistantName: string;
  wakeWord: string;
  aliases: string;
  voiceInstruction: string;
  autoSpeak: boolean;
  speechRate: number;
  selectedVoiceUri: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "model";
  text: string;
  spokenText?: string;
  wakeWordUsed?: string;
  latencyMs?: number;
  timestamp: number;
}
