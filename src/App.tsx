import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Clock,
  Mic,
  SlidersHorizontal,
  Wifi,
} from "lucide-react";
import { HaTroubleshooter } from "./components/HaTroubleshooter";
import { HistoryPanel } from "./components/HistoryPanel";
import { VoiceStage } from "./components/VoiceStage";
import { WakeWordStudio } from "./components/WakeWordStudio";
import type {
  AgentMode,
  AppTab,
  ChatTurn,
  VoiceSettings,
  VoiceState,
} from "./types/voice";
import {
  getSpeechRecognitionCtor,
  isSpeechSynthesisSupported,
  playWakeChime,
  unlockSpeechSynthesis,
  type SpeechRecognitionInstance,
} from "./utils/speech";
import {
  loadHistory,
  loadSettings,
  saveHistory,
  saveSettings,
} from "./utils/storage";
import { extractWakeCommand, parseAliases } from "./utils/voiceUtils";

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: "assistant", label: "Assistant" },
  { id: "wakeword", label: "Wake Word" },
  { id: "ha-setup", label: "HA Setup" },
  { id: "history", label: "History" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("assistant");
  const [settings, setSettings] = useState<VoiceSettings>(() => loadSettings());
  const [history, setHistory] = useState<ChatTurn[]>(() => loadHistory());
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [serverHealth, setServerHealth] = useState<{
    geminiConfigured: boolean;
    haServerConfigured: boolean;
    haServerHost: string | null;
  }>({
    geminiConfigured: true,
    haServerConfigured: false,
    haServerHost: null,
  });

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const keepListeningRef = useRef<boolean>(false);
  const voiceStateRef = useRef<VoiceState>(voiceState);
  const settingsRef = useRef<VoiceSettings>(settings);
  const historyRef = useRef<ChatTurn[]>(history);
  const abortControllerRef = useRef<AbortController | null>(null);
  const haConversationIdRef = useRef<string | undefined>(undefined);

  voiceStateRef.current = voiceState;
  settingsRef.current = settings;
  historyRef.current = history;

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => res.json())
      .then(
        (data: {
          geminiConfigured?: boolean;
          haServerConfigured?: boolean;
          haServerHost?: string | null;
        }) => {
          if (!active) return;
          const geminiOk = Boolean(data.geminiConfigured);
          const haOk = Boolean(data.haServerConfigured);
          setServerHealth({
            geminiConfigured: geminiOk,
            haServerConfigured: haOk,
            haServerHost: data.haServerHost ?? null,
          });
          if (haOk) {
            setSettings((prev) => {
              if (prev.agentMode === "gemini_only" && !prev.haUrl) {
                return {
                  ...prev,
                  agentMode: geminiOk ? "gemini_ha" : "ha_assist",
                };
              }
              return prev;
            });
          }
        }
      )
      .catch(() => {
        // Ignore transient startup health check failure
      });
    return () => {
      active = false;
    };
  }, []);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  useEffect(() => {
    if (!isSpeechSynthesisSupported()) return;
    const syncVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        setAvailableVoices(voices);
      }
    };
    syncVoices();
    window.speechSynthesis.addEventListener("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", syncVoices);
    };
  }, []);

  const stopSpeechOutput = useCallback(() => {
    if (isSpeechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakText = useCallback(
    (text: string, onDone?: () => void) => {
      if (!isSpeechSynthesisSupported() || !text.trim()) {
        onDone?.();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const current = settingsRef.current;
      utterance.rate = current.speechRate;
      if (current.selectedVoiceUri) {
        const chosen = availableVoices.find(
          (v) => v.voiceURI === current.selectedVoiceUri
        );
        if (chosen) utterance.voice = chosen;
      }
      setVoiceState("speaking");
      utterance.onend = () => {
        onDone?.();
      };
      utterance.onerror = () => {
        onDone?.();
      };
      window.speechSynthesis.speak(utterance);
    },
    [availableVoices]
  );

  const pauseRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    keepListeningRef.current = false;
    pauseRecognition();
  }, [pauseRecognition]);

  const startWakeRef = useRef<() => void>(() => {});

  const sendTurn = useCallback(
    async (commandText: string, wakeWordUsed?: string) => {
      const trimmed = commandText.trim();
      if (!trimmed) return;

      setErrorMessage(null);
      setLiveTranscript("");
      setVoiceState("thinking");

      const userTurn: ChatTurn = {
        id: `u-${Date.now()}`,
        role: "user",
        text: trimmed,
        wakeWordUsed,
        timestamp: Date.now(),
      };
      const nextHistory = [...historyRef.current, userTurn];
      setHistory(nextHistory);

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const currentSettings = settingsRef.current;

      try {
        const res = await fetch("/api/voice/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            history: nextHistory.slice(-10).map((t) => ({
              role: t.role,
              text: t.text,
            })),
            assistantName: currentSettings.assistantName,
            wakeWord: currentSettings.wakeWord,
            voiceInstruction: currentSettings.voiceInstruction,
            localDateTime: new Date().toLocaleString(),
            agentMode: currentSettings.agentMode,
            haUrl: currentSettings.haUrl,
            haToken: currentSettings.haToken,
            haAgentId: currentSettings.haAgentId,
            haConversationId: haConversationIdRef.current,
            language: navigator.language || "en",
          }),
        });

        const payload = (await res.json()) as {
          reply?: string;
          spokenReply?: string;
          latencyMs?: number;
          source?: AgentMode;
          actionsTaken?: string[];
          haConversationId?: string;
          error?: string;
        };

        if (!res.ok || !payload.reply) {
          throw new Error(
            payload.error || "Unable to get a response from the voice backend."
          );
        }

        if (payload.haConversationId) {
          haConversationIdRef.current = payload.haConversationId;
        }

        const modelTurn: ChatTurn = {
          id: `m-${Date.now()}`,
          role: "model",
          text: payload.reply,
          spokenText: payload.spokenReply || payload.reply,
          latencyMs: payload.latencyMs,
          source: payload.source,
          actionsTaken: payload.actionsTaken,
          timestamp: Date.now(),
        };
        setHistory((prev) => [...prev, modelTurn]);

        const resumeAfterSpeech = () => {
          if (keepListeningRef.current) {
            startWakeRef.current();
          } else {
            setVoiceState("idle");
          }
        };

        if (currentSettings.autoSpeak) {
          speakText(modelTurn.spokenText || modelTurn.text, resumeAfterSpeech);
        } else {
          resumeAfterSpeech();
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          setVoiceState(keepListeningRef.current ? "wake_listening" : "idle");
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Something went wrong while contacting the voice service."
        );
        setVoiceState("error");
      }
    },
    [speakText]
  );

  const startRecognitionSession = useCallback(
    (mode: "wake_listening" | "command_listening") => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setErrorMessage(
          "Your browser does not support Web Speech recognition. Use Android Chrome or type your prompt below."
        );
        setVoiceState("error");
        return;
      }

      stopSpeechOutput();
      stopRecognition();
      setErrorMessage(null);
      setLiveTranscript("");

      keepListeningRef.current = mode === "wake_listening";
      setVoiceState(mode);

      const recognition = new Ctor();
      recognition.continuous = mode === "wake_listening";
      recognition.interimResults = true;
      recognition.lang = navigator.language || "en-US";

      recognition.onresult = (event) => {
        let interim = "";
        let finalized = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript ?? "";
          if (event.results[i].isFinal) {
            finalized += ` ${chunk}`;
          } else {
            interim += ` ${chunk}`;
          }
        }

        const combined = (finalized || interim).trim();
        if (combined) {
          setLiveTranscript(combined);
        }

        if (!finalized.trim()) return;

        const currentMode = voiceStateRef.current;
        const activeSettings = settingsRef.current;

        if (currentMode === "command_listening") {
          stopRecognition();
          void sendTurn(finalized.trim());
          return;
        }

        if (currentMode === "wake_listening") {
          const match = extractWakeCommand(
            finalized,
            activeSettings.wakeWord,
            parseAliases(activeSettings.aliases)
          );
          if (match.matched) {
            if (match.command) {
              pauseRecognition();
              void sendTurn(match.command, match.wakePhraseUsed);
            } else {
              playWakeChime();
              setLiveTranscript("");
              setVoiceState("command_listening");
            }
          }
        }
      };

      recognition.onerror = (event) => {
        if (event.error === "no-speech" || event.error === "aborted") {
          return;
        }
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          keepListeningRef.current = false;
          setErrorMessage(
            "Microphone permission was denied. Allow microphone access in your browser settings and try again."
          );
          setVoiceState("error");
        }
      };

      recognition.onend = () => {
        if (keepListeningRef.current) {
          try {
            recognition.start();
          } catch {
            keepListeningRef.current = false;
            setVoiceState("idle");
          }
        } else if (
          voiceStateRef.current === "wake_listening" ||
          voiceStateRef.current === "command_listening"
        ) {
          setVoiceState("idle");
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        keepListeningRef.current = false;
        setErrorMessage("Could not start microphone capture.");
        setVoiceState("error");
      }
    },
    [pauseRecognition, sendTurn, stopRecognition, stopSpeechOutput]
  );

  useEffect(() => {
    startWakeRef.current = () => {
      startRecognitionSession("wake_listening");
    };
  }, [startRecognitionSession]);

  useEffect(() => {
    return () => {
      stopRecognition();
      stopSpeechOutput();
      abortControllerRef.current?.abort();
    };
  }, [stopRecognition, stopSpeechOutput]);

  function handleToggleWakeListener() {
    unlockSpeechSynthesis();
    if (voiceState === "wake_listening" || voiceState === "command_listening") {
      stopRecognition();
      setLiveTranscript("");
      setVoiceState("idle");
    } else {
      startRecognitionSession("wake_listening");
    }
  }

  function handlePushToTalk() {
    unlockSpeechSynthesis();
    if (voiceState === "command_listening") {
      stopRecognition();
      setLiveTranscript("");
      setVoiceState("idle");
    } else {
      startRecognitionSession("command_listening");
    }
  }

  function handleInterrupt() {
    abortControllerRef.current?.abort();
    stopSpeechOutput();
    if (keepListeningRef.current) {
      startRecognitionSession("wake_listening");
    } else {
      setVoiceState("idle");
    }
  }

  function handleSubmitText(rawText: string) {
    unlockSpeechSynthesis();
    const match = extractWakeCommand(
      rawText,
      settings.wakeWord,
      parseAliases(settings.aliases)
    );
    if (match.matched && match.command) {
      void sendTurn(match.command, match.wakePhraseUsed);
    } else if (match.matched && !match.command) {
      playWakeChime();
      startRecognitionSession("command_listening");
    } else {
      void sendTurn(rawText);
    }
  }

  const latestModelTurn = useMemo(() => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].role === "model") return history[i];
    }
    return null;
  }, [history]);

  const isListening =
    voiceState === "wake_listening" || voiceState === "command_listening";

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Top Bar Contract: 3 zones on desktop, compact 52px header on mobile */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 bg-white/90 backdrop-blur-md border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("assistant");
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Hermes Voice
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? "text-slate-900 border-sky-600"
                    : "border-transparent hover:text-slate-900"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={
              isListening
                ? handleToggleWakeListener
                : speechSupported
                  ? handleToggleWakeListener
                  : () => setActiveTab("wakeword")
            }
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isListening
                ? "bg-rose-600 text-white hover:bg-rose-700"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            {isListening
              ? "Stop Listening"
              : speechSupported
                ? "Start Listening"
                : "Wake Settings"}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 pt-5 pb-24 md:py-8">
        {activeTab === "assistant" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <VoiceStage
                voiceState={voiceState}
                settings={settings}
                haReady={
                  serverHealth.haServerConfigured ||
                  Boolean(settings.haUrl.trim() && settings.haToken.trim())
                }
                liveTranscript={liveTranscript}
                latestTurn={latestModelTurn}
                errorMessage={errorMessage}
                speechSupported={speechSupported}
                onToggleWakeListener={handleToggleWakeListener}
                onPushToTalk={handlePushToTalk}
                onInterrupt={handleInterrupt}
                onSubmitText={handleSubmitText}
                onReplayReply={(text) =>
                  speakText(text, () =>
                    setVoiceState(
                      keepListeningRef.current ? "wake_listening" : "idle"
                    )
                  )
                }
                onToggleAutoSpeak={() =>
                  setSettings((prev) => ({
                    ...prev,
                    autoSpeak: !prev.autoSpeak,
                  }))
                }
                onOpenWakeSettings={() => setActiveTab("wakeword")}
                onOpenHaSetup={() => setActiveTab("ha-setup")}
              />
            </div>

            <div className="hidden lg:block lg:col-span-5 space-y-6">
              <WakeWordStudio
                settings={settings}
                availableVoices={availableVoices}
                onSaveSettings={setSettings}
                onTestWakeSubmit={(cmd) => {
                  void sendTurn(cmd, settings.wakeWord);
                }}
              />
            </div>
          </div>
        ) : null}

        {activeTab === "wakeword" ? (
          <div className="max-w-3xl mx-auto">
            <WakeWordStudio
              settings={settings}
              availableVoices={availableVoices}
              onSaveSettings={setSettings}
              onTestWakeSubmit={(cmd) => {
                setActiveTab("assistant");
                void sendTurn(cmd, settings.wakeWord);
              }}
            />
          </div>
        ) : null}

        {activeTab === "ha-setup" ? (
          <div className="max-w-4xl mx-auto">
            <HaTroubleshooter
              settings={settings}
              haServerConfigured={serverHealth.haServerConfigured}
              haServerHost={serverHealth.haServerHost}
              geminiConfigured={serverHealth.geminiConfigured}
              onSaveSettings={setSettings}
              onSwitchToAssistant={() => setActiveTab("assistant")}
            />
          </div>
        ) : null}

        {activeTab === "history" ? (
          <div className="max-w-4xl mx-auto">
            <HistoryPanel
              history={history}
              assistantName={settings.assistantName}
              onReplay={(text) =>
                speakText(text, () =>
                  setVoiceState(
                    keepListeningRef.current ? "wake_listening" : "idle"
                  )
                )
              }
              onClearHistory={() => setHistory([])}
            />
          </div>
        ) : null}
      </main>

      {/* Mobile Bottom Tab Bar (64px height; combined with 52px header = 116px <= 15% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => setActiveTab("assistant")}
          className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            activeTab === "assistant" ? "text-sky-600" : "text-slate-500"
          }`}
        >
          <Mic className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-medium tracking-tight">Assistant</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("wakeword")}
          className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            activeTab === "wakeword" ? "text-sky-600" : "text-slate-500"
          }`}
        >
          <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-medium tracking-tight">Wake Word</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("ha-setup")}
          className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            activeTab === "ha-setup" ? "text-sky-600" : "text-slate-500"
          }`}
        >
          <Wifi className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-medium tracking-tight">HA Setup</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 ${
            activeTab === "history" ? "text-sky-600" : "text-slate-500"
          }`}
        >
          <Clock className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-medium tracking-tight">History</span>
        </button>
      </nav>
    </div>
  );
}
