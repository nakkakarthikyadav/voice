import React from "react";
import { Trash2, Volume2 } from "lucide-react";
import type { ChatTurn } from "../types/voice";

interface HistoryPanelProps {
  history: ChatTurn[];
  assistantName: string;
  onReplay: (text: string) => void;
  onClearHistory: () => void;
}

export function HistoryPanel({
  history,
  assistantName,
  onReplay,
  onClearHistory,
}: HistoryPanelProps) {
  return (
    <section
      aria-label="Conversation history"
      className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 space-y-5"
    >
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Recent Voice Turns
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            {history.length} {history.length === 1 ? "message" : "messages"} saved locally
          </p>
        </div>

        <button
          type="button"
          onClick={onClearHistory}
          className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Trash2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
          <span>Clear History</span>
        </button>
      </div>

      {history.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500">
          No voice turns yet. Tap <span className="font-medium text-slate-800">Tap to Talk</span> or type a prompt to begin.
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {history.map((turn) => {
            const timeLabel = new Date(turn.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            return (
              <li key={turn.id} className="py-4 first:pt-1 last:pb-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-900">
                      {turn.role === "user"
                        ? "You"
                        : turn.source === "ha_assist"
                          ? "Home Assistant Assist"
                          : assistantName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{timeLabel}</span>
                    {turn.wakeWordUsed ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Wake: {turn.wakeWordUsed}</span>
                      </>
                    ) : null}
                    {turn.latencyMs ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {(turn.latencyMs / 1000).toFixed(2)}s
                        </span>
                      </>
                    ) : null}
                  </div>

                  {turn.role === "model" ? (
                    <button
                      type="button"
                      onClick={() => onReplay(turn.spokenText || turn.text)}
                      aria-label={`Replay reply from ${timeLabel}`}
                      className="min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-700 hover:bg-sky-50 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                      <span>Speak</span>
                    </button>
                  ) : null}
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  {turn.text}
                </p>
                {turn.actionsTaken && turn.actionsTaken.length > 0 ? (
                  <p className="text-xs font-mono text-emerald-700">
                    Actions: {turn.actionsTaken.join(", ")}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
