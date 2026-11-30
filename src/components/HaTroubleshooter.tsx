import React, { useState } from "react";
import { Check, Copy, Smartphone, Wifi } from "lucide-react";
import { buildWakeWordTrainCommand } from "../utils/voiceUtils";

interface HaTroubleshooterProps {
  wakeWord: string;
}

export function HaTroubleshooter({ wakeWord }: HaTroubleshooterProps) {
  const [phoneType, setPhoneType] = useState<"android" | "ios">("android");
  const [copied, setCopied] = useState(false);

  const trainCommand = buildWakeWordTrainCommand(wakeWord);

  async function handleCopyCommand() {
    try {
      await navigator.clipboard.writeText(trainCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard is blocked
    }
  }

  return (
    <section
      aria-label="Home Assistant connection and custom wake word guide"
      className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 space-y-6"
    >
      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Why Home Assistant Shows &ldquo;Searching on home network&rdquo;
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          If your phone shows the Home Assistant discovery spinner, two things are blocking it:
        </p>
      </div>

      {/* Root cause breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-slate-50 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Wifi className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>1. Switch from 5G+ to Home Wi-Fi</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Home Assistant auto-discovery only works when your phone is on the same Wi-Fi network as your Home Assistant server. Over 5G+ cellular, tap{" "}
            <strong className="font-medium text-slate-900">Enter address manually</strong> and enter a remote tunnel URL instead.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Smartphone className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>2. A Server Must Run Elsewhere</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            The Home Assistant phone app cannot host a server on its own. You need Home Assistant +{" "}
            <span className="font-mono">hermes_voice</span> running on a PC, Mac, or Raspberry Pi—or simply use the{" "}
            <strong className="font-medium text-slate-900">Assistant</strong> tab right here on your phone over 5G+ or Wi-Fi.
          </p>
        </div>
      </div>

      {/* Platform-specific custom wake word steps */}
      <div className="space-y-4 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Change &ldquo;Hey Hermes&rdquo; to &ldquo;{wakeWord}&rdquo; on Your Phone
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
                <strong className="font-medium text-slate-900">Fastest option (this web app):</strong>{" "}
                Open the <strong className="font-medium text-slate-900">Assistant</strong> tab in Android Chrome, tap{" "}
                <strong className="font-medium text-slate-900">Start Wake Listener</strong>, and say{" "}
                <span className="font-mono text-sky-700">{wakeWord}</span>. Works over 5G+ or Wi-Fi without Home Assistant.
              </li>
              <li>
                <strong className="font-medium text-slate-900">Home Assistant Android App (preset wake words only):</strong>{" "}
                Go to <span className="font-medium">Settings → Companion app → Assist for Android</span>, set Home Assistant as your default assistant, and choose <span className="font-medium">Okay Nabu</span> or <span className="font-medium">Hey Jarvis</span> (custom <span className="font-mono">.tflite</span> files cannot be imported into the official HA Android app yet).
              </li>
              <li>
                <strong className="font-medium text-slate-900">Custom microWakeWord satellite (advanced):</strong>{" "}
                Train your custom <span className="font-mono">.tflite</span> model with the command below, then load it into a satellite app that accepts custom models (such as Kiosk Satellite or Ava):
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
              Install the <strong className="font-medium text-slate-900">Home Assistant</strong> iOS app and connect it to your server on Wi-Fi (or via remote URL).
            </li>
            <li>
              Open iPhone <strong className="font-medium text-slate-900">Settings → Accessibility → Vocal Shortcuts → Add Action</strong>.
            </li>
            <li>
              Pick <strong className="font-medium text-slate-900">Assist in App</strong> under Home Assistant.
            </li>
            <li>
              Type <span className="font-mono text-sky-700">{wakeWord}</span> as your phrase and speak it 3 times so iOS triggers Hermes Assist hands-free.
            </li>
          </ol>
        )}
      </div>
    </section>
  );
}
