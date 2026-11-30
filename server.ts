import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { cleanForVoice } from "./src/utils/voiceUtils.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

interface HistoryTurn {
  role: "user" | "model";
  text: string;
}

interface VoiceTurnBody {
  message?: string;
  history?: HistoryTurn[];
  assistantName?: string;
  wakeWord?: string;
  voiceInstruction?: string;
  localDateTime?: string;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== "MY_GEMINI_API_KEY"
    );
    res.json({ ok: true, geminiConfigured: hasKey });
  });

  app.post("/api/voice/turn", async (req, res) => {
    const body = (req.body ?? {}) as VoiceTurnBody;
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!message) {
      res.status(400).json({ error: "Please speak or type a message first." });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "GEMINI_API_KEY is not configured. Open Settings > Secrets in AI Studio to attach your Gemini API key.",
      });
      return;
    }

    const assistantName =
      typeof body.assistantName === "string" && body.assistantName.trim()
        ? body.assistantName.trim()
        : "Nova";
    const wakeWord =
      typeof body.wakeWord === "string" && body.wakeWord.trim()
        ? body.wakeWord.trim()
        : "Hey Nova";
    const customInstruction =
      typeof body.voiceInstruction === "string" ? body.voiceInstruction.trim() : "";
    const localTimeLine =
      typeof body.localDateTime === "string" && body.localDateTime.trim()
        ? `Current user local date and time: ${body.localDateTime.trim()}.`
        : "";

    const systemInstruction = [
      `You are ${assistantName}, a responsive, friendly voice assistant triggered by the wake phrase "${wakeWord}".`,
      "Reply for spoken audio: keep answers clear, concise (1 to 3 short sentences unless asked for more detail), and natural to read aloud.",
      "Do not use markdown, bullet lists, URLs, emojis, or code blocks unless explicitly requested.",
      localTimeLine,
      customInstruction,
    ]
      .filter(Boolean)
      .join(" ");

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const contents = [
      ...rawHistory
        .filter(
          (turn) =>
            turn &&
            (turn.role === "user" || turn.role === "model") &&
            typeof turn.text === "string" &&
            turn.text.trim().length > 0
        )
        .map((turn) => ({
          role: turn.role,
          parts: [{ text: turn.text.trim() }],
        })),
      {
        role: "user" as const,
        parts: [{ text: message }],
      },
    ];

function extractReadableError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  let parsedMessage = raw;
  let code = 502;

  try {
    const jsonStart = raw.indexOf("{");
    if (jsonStart !== -1) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed.error?.message) {
        parsedMessage = parsed.error.message;
      }
      if (typeof parsed.error?.code === "number") {
        code = parsed.error.code;
      }
    }
  } catch {
    // Keep raw message if not JSON
  }

  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) code = 429;
  else if (raw.includes("403") || raw.includes("PERMISSION_DENIED")) code = 403;
  else if (raw.includes("503") || raw.includes("UNAVAILABLE")) code = 503;

  return {
    status: code,
    message: parsedMessage || "Failed to generate voice response.",
  };
}

async function generateVoiceWithRetry(
  ai: GoogleGenAI,
  contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>,
  systemInstruction: string
) {
  const delays = [450, 1000];
  let lastErr: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });
    } catch (err: unknown) {
      lastErr = err;
      const { status } = extractReadableError(err);
      const isTransient = status === 503 || status === 429;
      if (!isTransient || attempt === delays.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }

  throw lastErr;
}

    const startedAt = Date.now();
    try {
      const response = await generateVoiceWithRetry(ai, contents, systemInstruction);

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({
          error: "The model returned an empty response. Please try again.",
        });
        return;
      }

      const spokenReply = cleanForVoice(rawText) || rawText;
      res.json({
        reply: rawText,
        spokenReply,
        latencyMs: Date.now() - startedAt,
        model: "gemini-4-hydrogen",
      });
    } catch (err: unknown) {
      const { status, message: readable } = extractReadableError(err);
      res.status(status).json({ error: readable });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*all", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Hermes Voice server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
