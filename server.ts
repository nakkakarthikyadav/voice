import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { cleanForVoice } from "./src/utils/voiceUtils.ts";
import {
  callHaConversation,
  getServerHaStatus,
  resolveAndValidateHaConfig,
  runGeminiWithHaAgent,
  testHaConnection,
} from "./server/haBridge.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

interface HistoryTurn {
  role: "user" | "model";
  text: string;
}

type AgentMode = "ha_assist" | "gemini_ha" | "gemini_only";

interface VoiceTurnBody {
  message?: string;
  history?: HistoryTurn[];
  assistantName?: string;
  wakeWord?: string;
  voiceInstruction?: string;
  localDateTime?: string;
  agentMode?: AgentMode;
  haUrl?: string;
  haToken?: string;
  haAgentId?: string;
  haConversationId?: string;
  language?: string;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== "MY_GEMINI_API_KEY"
    );
    const haStatus = getServerHaStatus();
    res.json({
      ok: true,
      geminiConfigured: hasKey,
      haServerConfigured: haStatus.haServerConfigured,
      haServerHost: haStatus.haServerHost,
    });
  });

  app.post("/api/ha/test", async (req, res) => {
    const body = (req.body ?? {}) as {
      haUrl?: unknown;
      haToken?: unknown;
      haAgentId?: unknown;
    };

    const resolved = await resolveAndValidateHaConfig(body);
    if (resolved.ok === false) {
      res.status(resolved.status).json({ ok: false, error: resolved.error });
      return;
    }

    try {
      const result = await testHaConnection(resolved.config);
      res.json({
        ...result,
        source: resolved.config.source,
        hostname: resolved.config.hostname,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not reach your Home Assistant instance.";
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post("/api/voice/turn", async (req, res) => {
    const body = (req.body ?? {}) as VoiceTurnBody;
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!message) {
      res.status(400).json({ error: "Please speak or type a message first." });
      return;
    }

    const agentMode: AgentMode =
      body.agentMode === "ha_assist" ||
      body.agentMode === "gemini_ha" ||
      body.agentMode === "gemini_only"
        ? body.agentMode
        : "gemini_only";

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

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const normalizedHistory = rawHistory
      .filter(
        (turn) =>
          turn &&
          (turn.role === "user" || turn.role === "model") &&
          typeof turn.text === "string" &&
          turn.text.trim().length > 0
      )
      .map((turn) => ({
        role: turn.role,
        text: turn.text.trim(),
      }));

    const startedAt = Date.now();

    if (agentMode === "ha_assist") {
      const resolvedHa = await resolveAndValidateHaConfig({
        haUrl: body.haUrl,
        haToken: body.haToken,
        haAgentId: body.haAgentId,
      });
      if (resolvedHa.ok === false) {
        res.status(resolvedHa.status).json({ error: resolvedHa.error });
        return;
      }

      try {
        const haReply = await callHaConversation(resolvedHa.config, message, {
          conversationId:
            typeof body.haConversationId === "string"
              ? body.haConversationId
              : undefined,
          language:
            typeof body.language === "string" && body.language.trim()
              ? body.language.trim().split("-")[0]
              : "en",
        });

        const spokenReply = cleanForVoice(haReply.speech) || haReply.speech;
        res.json({
          reply: haReply.speech,
          spokenReply,
          latencyMs: Date.now() - startedAt,
          source: "ha_assist",
          haConversationId: haReply.conversationId,
          actionsTaken:
            haReply.responseType === "action_done"
              ? ["Home Assistant Assist action"]
              : [],
        });
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Home Assistant Conversation Agent request failed.";
        res.status(502).json({ error: msg });
      }
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "GEMINI_API_KEY is not configured. Add it on Render under Environment, or switch Agent Mode to HA Conversation Agent in HA Setup.",
      });
      return;
    }

    if (agentMode === "gemini_ha") {
      const resolvedHa = await resolveAndValidateHaConfig({
        haUrl: body.haUrl,
        haToken: body.haToken,
        haAgentId: body.haAgentId,
      });
      if (resolvedHa.ok === false) {
        res.status(resolvedHa.status).json({ error: resolvedHa.error });
        return;
      }

      try {
        const haResult = await runGeminiWithHaAgent({
          ai,
          config: resolvedHa.config,
          message,
          history: normalizedHistory,
          assistantName,
          wakeWord,
          customInstruction,
          localTimeLine,
          haConversationId:
            typeof body.haConversationId === "string"
              ? body.haConversationId
              : undefined,
        });

        const spokenReply = cleanForVoice(haResult.reply) || haResult.reply;
        res.json({
          reply: haResult.reply,
          spokenReply,
          latencyMs: Date.now() - startedAt,
          model: "gemini-4-hydrogen",
          source: "gemini_ha",
          actionsTaken: haResult.actionsTaken,
          haConversationId: haResult.haConversationId,
        });
      } catch (err: unknown) {
        const { status, message: readable } = extractReadableError(err);
        res.status(status).json({ error: readable });
      }
      return;
    }

    const systemInstruction = [
      `You are ${assistantName}, a responsive, friendly voice assistant triggered by the wake phrase "${wakeWord}".`,
      "Reply for spoken audio: keep answers clear, concise (1 to 3 short sentences unless asked for more detail), and natural to read aloud.",
      "Do not use markdown, bullet lists, URLs, emojis, or code blocks unless explicitly requested.",
      localTimeLine,
      customInstruction,
    ]
      .filter(Boolean)
      .join(" ");

    const contents = [
      ...normalizedHistory.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      {
        role: "user" as const,
        parts: [{ text: message }],
      },
    ];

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
        source: "gemini_only",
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
