import dns from "node:dns/promises";
import {
  Type,
  ThinkingLevel,
  type Content,
  type FunctionDeclaration,
  type GoogleGenAI,
} from "@google/genai";
import {
  extractHaConversationReply,
  isPrivateOrReservedIp,
  summarizeHaStates,
  validatePublicHaUrl,
  validateServiceDomainAndName,
  type HaEntitySummary,
} from "../src/utils/haUtils.ts";

export interface ResolvedHaConfig {
  url: string;
  hostname: string;
  token: string;
  agentId?: string;
  source: "request" | "server_env";
}

export interface HaRawCredentials {
  haUrl?: unknown;
  haToken?: unknown;
  haAgentId?: unknown;
}

export function getServerHaStatus(): {
  haServerConfigured: boolean;
  haServerHost: string | null;
} {
  const rawUrl = process.env.HA_URL?.trim() || "";
  const rawToken = process.env.HA_TOKEN?.trim() || "";
  if (!rawUrl || !rawToken) {
    return { haServerConfigured: false, haServerHost: null };
  }
  const checked = validatePublicHaUrl(rawUrl);
  return {
    haServerConfigured: checked.ok,
    haServerHost: checked.ok ? checked.hostname : null,
  };
}

export async function resolveAndValidateHaConfig(
  raw: HaRawCredentials
): Promise<
  { ok: true; config: ResolvedHaConfig } | { ok: false; status: number; error: string }
> {
  const reqUrl = typeof raw.haUrl === "string" ? raw.haUrl.trim() : "";
  const reqToken = typeof raw.haToken === "string" ? raw.haToken.trim() : "";
  const reqAgentId = typeof raw.haAgentId === "string" ? raw.haAgentId.trim() : "";

  const envUrl = process.env.HA_URL?.trim() || "";
  const envToken = process.env.HA_TOKEN?.trim() || "";
  const envAgentId = process.env.HA_AGENT_ID?.trim() || "";

  const usingRequest = Boolean(reqUrl || reqToken);
  const candidateUrl = reqUrl || envUrl;
  const candidateToken = reqToken || envToken;
  const candidateAgentId = reqAgentId || envAgentId || undefined;

  if (!candidateUrl) {
    return {
      ok: false,
      status: 400,
      error:
        "Home Assistant URL is not configured yet. Open the HA Setup tab and add your public Home Assistant URL.",
    };
  }

  if (!candidateToken) {
    return {
      ok: false,
      status: 400,
      error:
        "Home Assistant Long-Lived Access Token is missing. Create one under Profile > Security in Home Assistant and paste it in HA Setup.",
    };
  }

  const parsed = validatePublicHaUrl(candidateUrl);
  if (!parsed.ok) {
    return { ok: false, status: 400, error: parsed.error };
  }

  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records || records.length === 0) {
      return {
        ok: false,
        status: 400,
        error: `Could not resolve hostname "${parsed.hostname}". Check your Home Assistant URL.`,
      };
    }
    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        return {
          ok: false,
          status: 400,
          error:
            "This Home Assistant hostname resolves to a private or local network IP, which cannot be reached from a cloud server.",
        };
      }
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: `Could not look up "${parsed.hostname}". Make sure your Nabu Casa, Cloudflare Tunnel, or domain is online.`,
    };
  }

  return {
    ok: true,
    config: {
      url: parsed.normalizedUrl,
      hostname: parsed.hostname,
      token: candidateToken,
      agentId: candidateAgentId,
      source: usingRequest ? "request" : "server_env",
    },
  };
}

async function haFetch(
  config: ResolvedHaConfig,
  apiPath: string,
  init: RequestInit = {}
): Promise<unknown> {
  if (!apiPath.startsWith("/api/")) {
    throw new Error("Invalid Home Assistant API path.");
  }

  const targetUrl = `${config.url}${apiPath}`;
  const res = await fetch(targetUrl, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });

  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "Home Assistant rejected the access token (401/403). Generate a fresh Long-Lived Access Token in Home Assistant."
      );
    }
    if (res.status === 404) {
      throw new Error(
        `Home Assistant returned 404 for ${apiPath}. Make sure the Conversation/API integration is enabled.`
      );
    }
    throw new Error(
      `Home Assistant returned HTTP ${res.status}${text ? `: ${text.slice(0, 180)}` : ""}`
    );
  }

  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export async function testHaConnection(config: ResolvedHaConfig): Promise<{
  ok: true;
  message: string;
  entityCount: number;
  controllableCount: number;
  sampleEntities: HaEntitySummary[];
}> {
  const apiInfo = (await haFetch(config, "/api/")) as { message?: string } | null;
  const states = (await haFetch(config, "/api/states")) as unknown;
  const totalCount = Array.isArray(states) ? states.length : 0;
  const summarized = summarizeHaStates(states, "", 30);
  const controllableDomains = new Set([
    "light",
    "switch",
    "climate",
    "fan",
    "cover",
    "lock",
    "media_player",
    "scene",
    "script",
    "automation",
    "vacuum",
    "humidifier",
    "water_heater",
    "button",
  ]);
  const controllableCount = Array.isArray(states)
    ? states.filter((item) => {
        const id =
          item && typeof item === "object"
            ? (item as { entity_id?: unknown }).entity_id
            : undefined;
        if (typeof id !== "string") return false;
        const domain = id.slice(0, id.indexOf("."));
        return controllableDomains.has(domain);
      }).length
    : 0;

  return {
    ok: true,
    message:
      typeof apiInfo?.message === "string" && apiInfo.message.trim()
        ? apiInfo.message.trim()
        : "API running.",
    entityCount: totalCount,
    controllableCount,
    sampleEntities: summarized.slice(0, 12),
  };
}

export async function callHaConversation(
  config: ResolvedHaConfig,
  text: string,
  options: { conversationId?: string; language?: string } = {}
): Promise<{
  speech: string;
  conversationId?: string;
  responseType?: string;
}> {
  const payload: Record<string, unknown> = {
    text,
    language: options.language || "en",
  };
  if (options.conversationId) {
    payload.conversation_id = options.conversationId;
  }
  if (config.agentId) {
    payload.agent_id = config.agentId;
  }

  const raw = await haFetch(config, "/api/conversation/process", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const parsed = extractHaConversationReply(raw);
  if (!parsed.speech) {
    throw new Error(
      "Home Assistant Conversation Agent did not return a spoken reply."
    );
  }
  return parsed;
}

function isValidEntityId(entityId: string): boolean {
  return /^[a-z0-9_]{1,48}\.[a-z0-9_]{1,128}$/.test(entityId);
}

const getStatesTool: FunctionDeclaration = {
  name: "get_home_assistant_states",
  description:
    "List live Home Assistant entities and their current states, optionally filtered by room, device name, or domain.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      filter_query: {
        type: Type.STRING,
        description:
          "Optional keyword to filter entity IDs, friendly names, or domains (for example, 'living room', 'light', or 'temperature').",
      },
    },
  },
};

const callServiceTool: FunctionDeclaration = {
  name: "call_home_assistant_service",
  description:
    "Control a Home Assistant device or trigger a scene/script by calling a Home Assistant service.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      domain: {
        type: Type.STRING,
        description:
          "Home Assistant service domain such as light, switch, climate, fan, cover, lock, scene, script, or media_player.",
      },
      service: {
        type: Type.STRING,
        description:
          "Service name such as turn_on, turn_off, toggle, set_temperature, open_cover, or lock.",
      },
      entity_id: {
        type: Type.STRING,
        description:
          "Target entity_id (for example, light.living_room). Omit only for domain-wide services that do not need an entity_id.",
      },
      service_data_json: {
        type: Type.STRING,
        description:
          "Optional JSON string with extra parameters like {\"brightness_pct\": 50} or {\"temperature\": 22}.",
      },
    },
    required: ["domain", "service"],
  },
};

const askHaAssistTool: FunctionDeclaration = {
  name: "ask_home_assistant_assist",
  description:
    "Forward a natural-language command directly to the user's configured Home Assistant Conversation/Assist agent when appropriate.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      command_text: {
        type: Type.STRING,
        description: "The command or question to send to Home Assistant Assist.",
      },
    },
    required: ["command_text"],
  },
};

export async function runGeminiWithHaAgent(params: {
  ai: GoogleGenAI;
  config: ResolvedHaConfig;
  message: string;
  history: Array<{ role: "user" | "model"; text: string }>;
  assistantName: string;
  wakeWord: string;
  customInstruction: string;
  localTimeLine: string;
  haConversationId?: string;
}): Promise<{
  reply: string;
  actionsTaken: string[];
  haConversationId?: string;
}> {
  const {
    ai,
    config,
    message,
    history,
    assistantName,
    wakeWord,
    customInstruction,
    localTimeLine,
  } = params;

  let currentConversationId = params.haConversationId;
  const actionsTaken: string[] = [];

  let cachedStates: unknown = [];
  let initialSummary: HaEntitySummary[] = [];
  try {
    cachedStates = await haFetch(config, "/api/states");
    initialSummary = summarizeHaStates(cachedStates, "", 75);
  } catch {
    // Allow tools to surface state errors if needed
  }

  const deviceContext =
    initialSummary.length > 0
      ? `Connected Home Assistant devices & sensors (${initialSummary.length} shown): ${initialSummary
          .map(
            (e) =>
              `${e.entityId} (${e.name})=${e.state}${e.unit ? ` ${e.unit}` : ""}`
          )
          .join("; ")}`
      : "Home Assistant is connected, use get_home_assistant_states to inspect entities.";

  const systemInstruction = [
    `You are ${assistantName}, a voice AI agent connected live to the user's Home Assistant smart home and triggered by "${wakeWord}".`,
    "Use the Home Assistant tools whenever the user asks about home devices, sensors, climate, scenes, or wants to control anything in their house.",
    "Never pretend you controlled a device unless call_home_assistant_service or ask_home_assistant_assist succeeded in this turn.",
    "Reply for spoken audio: keep answers clear, natural, and concise (1 to 3 short sentences), with no markdown, bullet lists, URLs, or code blocks.",
    localTimeLine,
    customInstruction,
    deviceContext,
  ]
    .filter(Boolean)
    .join(" ");

  const contents: Content[] = [
    ...history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    {
      role: "user",
      parts: [{ text: message }],
    },
  ];

  const tools = [
    {
      functionDeclarations: [getStatesTool, callServiceTool, askHaAssistTool],
    },
  ];

  for (let round = 0; round < 4; round++) {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents,
      config: {
        systemInstruction,
        tools,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      const finalText = (response.text ?? "").trim();
      if (!finalText) {
        throw new Error("The assistant returned an empty response.");
      }
      return {
        reply: finalText,
        actionsTaken,
        haConversationId: currentConversationId,
      };
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const functionResponseParts = [];
    for (const fc of functionCalls) {
      const fnName = fc.name ?? "";
      const args = (fc.args ?? {}) as Record<string, unknown>;
      let resultObj: Record<string, unknown>;

      try {
        if (fnName === "get_home_assistant_states") {
          const freshStates = await haFetch(config, "/api/states");
          const filter =
            typeof args.filter_query === "string" ? args.filter_query : "";
          const list = summarizeHaStates(freshStates, filter, 60);
          resultObj = { count: list.length, entities: list };
        } else if (fnName === "call_home_assistant_service") {
          const domain =
            typeof args.domain === "string" ? args.domain.trim().toLowerCase() : "";
          const service =
            typeof args.service === "string" ? args.service.trim().toLowerCase() : "";
          if (!validateServiceDomainAndName(domain, service)) {
            throw new Error("Invalid Home Assistant domain or service name.");
          }

          const serviceBody: Record<string, unknown> = {};
          if (typeof args.entity_id === "string" && args.entity_id.trim()) {
            const eid = args.entity_id.trim().toLowerCase();
            if (!isValidEntityId(eid)) {
              throw new Error(`Invalid entity_id "${eid}".`);
            }
            serviceBody.entity_id = eid;
          }

          if (
            typeof args.service_data_json === "string" &&
            args.service_data_json.trim()
          ) {
            const extra = JSON.parse(args.service_data_json) as unknown;
            if (extra && typeof extra === "object" && !Array.isArray(extra)) {
              Object.assign(serviceBody, extra);
            }
          }

          await haFetch(config, `/api/services/${domain}/${service}`, {
            method: "POST",
            body: JSON.stringify(serviceBody),
          });
          const label = serviceBody.entity_id
            ? `${domain}.${service} (${String(serviceBody.entity_id)})`
            : `${domain}.${service}`;
          actionsTaken.push(label);
          resultObj = { ok: true, executed: label };
        } else if (fnName === "ask_home_assistant_assist") {
          const cmd =
            typeof args.command_text === "string" ? args.command_text.trim() : "";
          if (!cmd) {
            throw new Error("Missing command_text for Home Assistant Assist.");
          }
          const assistRes = await callHaConversation(config, cmd, {
            conversationId: currentConversationId,
          });
          currentConversationId = assistRes.conversationId || currentConversationId;
          actionsTaken.push(`assist: ${cmd}`);
          resultObj = {
            ok: true,
            speech: assistRes.speech,
            responseType: assistRes.responseType,
          };
        } else {
          resultObj = { error: `Unknown tool: ${fnName}` };
        }
      } catch (toolErr: unknown) {
        resultObj = {
          ok: false,
          error:
            toolErr instanceof Error ? toolErr.message : "Tool execution failed.",
        };
      }

      functionResponseParts.push({
        functionResponse: {
          id: fc.id,
          name: fnName,
          response: resultObj,
        },
      });
    }

    contents.push({
      role: "user",
      parts: functionResponseParts,
    });
  }

  throw new Error("Assistant reached the maximum Home Assistant tool step limit.");
}
