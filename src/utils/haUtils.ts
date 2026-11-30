export interface HaStateItem {
  entity_id: string;
  state: string;
  attributes?: {
    friendly_name?: string;
    unit_of_measurement?: string;
    device_class?: string;
    [key: string]: unknown;
  };
}

export interface HaEntitySummary {
  entityId: string;
  domain: string;
  name: string;
  state: string;
  unit?: string;
}

const CONTROLLABLE_DOMAINS = new Set([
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

const SENSOR_DOMAINS = new Set([
  "sensor",
  "binary_sensor",
  "person",
  "weather",
  "alarm_control_panel",
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = (value << 8) + num;
  }
  return value >>> 0;
}

function isPrivateIpv4Int(num: number): boolean {
  const b1 = (num >>> 24) & 0xff;
  const b2 = (num >>> 16) & 0xff;
  if (b1 === 0) return true; // 0.0.0.0/8
  if (b1 === 10) return true; // 10.0.0.0/8
  if (b1 === 127) return true; // 127.0.0.0/8 loopback
  if (b1 === 169 && b2 === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (b1 === 172 && b2 >= 16 && b2 <= 31) return true; // 172.16.0.0/12
  if (b1 === 192 && b2 === 168) return true; // 192.168.0.0/16
  if (b1 === 100 && b2 >= 64 && b2 <= 127) return true; // 100.64.0.0/10 CGNAT
  if (b1 >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (!ip) return true;

  const ipv4Num = ipv4ToInt(ip);
  if (ipv4Num !== null) {
    return isPrivateIpv4Int(ipv4Num);
  }

  // IPv4-mapped IPv6 like ::ffff:127.0.0.1 or ::ffff:192.168.1.1
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    const mappedV4 = ipv4ToInt(mapped);
    if (mappedV4 !== null) {
      return isPrivateIpv4Int(mappedV4);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        return isPrivateIpv4Int(((hi << 16) | lo) >>> 0);
      }
    }
  }

  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA fc00::/7
  if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
    return true; // link-local fe80::/10
  }

  return false;
}

export function validatePublicHaUrl(
  rawUrl: string
): { ok: true; normalizedUrl: string; hostname: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter your public Home Assistant URL." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "Invalid URL format. Include https:// (for example, https://example.ui.nabu.casa).",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Home Assistant URL must start with https:// or http://." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Do not put a username or password inside the URL." };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    return { ok: false, error: "Home Assistant URL is missing a hostname." };
  }

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".lan") ||
    hostname.endsWith(".home") ||
    !hostname.includes(".")
  ) {
    return {
      ok: false,
      error:
        "Local names like homeassistant.local cannot be reached from the cloud. Use your Nabu Casa, Cloudflare Tunnel, or public HTTPS URL.",
    };
  }

  if (/^[\d.]+$/.test(hostname) || hostname.includes(":")) {
    if (isPrivateOrReservedIp(hostname)) {
      return {
        ok: false,
        error:
          "Private LAN IP addresses (like 192.168.x.x or 10.x.x.x) cannot be reached from the cloud. Use a public HTTPS tunnel or Nabu Casa URL.",
      };
    }
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  const normalizedUrl = `${parsed.origin}${cleanPath}`;
  return { ok: true, normalizedUrl, hostname };
}

export function validateServiceDomainAndName(
  domain: string,
  service: string
): boolean {
  const safeToken = /^[a-z0-9_]{1,48}$/;
  return safeToken.test(domain) && safeToken.test(service);
}

export function summarizeHaStates(
  states: unknown,
  filterQuery = "",
  limit = 80
): HaEntitySummary[] {
  if (!Array.isArray(states)) return [];
  const needle = filterQuery.trim().toLowerCase();

  const items: HaEntitySummary[] = [];
  for (const raw of states) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as HaStateItem;
    if (typeof item.entity_id !== "string" || typeof item.state !== "string") {
      continue;
    }

    const dotIndex = item.entity_id.indexOf(".");
    if (dotIndex <= 0) continue;
    const domain = item.entity_id.slice(0, dotIndex);
    if (!CONTROLLABLE_DOMAINS.has(domain) && !SENSOR_DOMAINS.has(domain)) {
      continue;
    }

    const name =
      typeof item.attributes?.friendly_name === "string" &&
      item.attributes.friendly_name.trim()
        ? item.attributes.friendly_name.trim()
        : item.entity_id;

    if (needle) {
      const matchesId = item.entity_id.toLowerCase().includes(needle);
      const matchesName = name.toLowerCase().includes(needle);
      const matchesDomain = domain.toLowerCase().includes(needle);
      if (!matchesId && !matchesName && !matchesDomain) {
        continue;
      }
    }

    const unit =
      typeof item.attributes?.unit_of_measurement === "string"
        ? item.attributes.unit_of_measurement
        : undefined;

    items.push({
      entityId: item.entity_id,
      domain,
      name,
      state: item.state,
      unit,
    });
  }

  // Prioritize controllable devices first, then sensors
  items.sort((a, b) => {
    const aCtrl = CONTROLLABLE_DOMAINS.has(a.domain) ? 0 : 1;
    const bCtrl = CONTROLLABLE_DOMAINS.has(b.domain) ? 0 : 1;
    if (aCtrl !== bCtrl) return aCtrl - bCtrl;
    return a.name.localeCompare(b.name);
  });

  return items.slice(0, limit);
}

export function extractHaConversationReply(payload: unknown): {
  speech: string;
  conversationId?: string;
  responseType?: string;
} {
  if (!payload || typeof payload !== "object") {
    return { speech: "" };
  }
  const obj = payload as {
    conversation_id?: unknown;
    response?: {
      response_type?: unknown;
      speech?: {
        plain?: { speech?: unknown };
        ssml?: { speech?: unknown };
      };
    };
  };

  const plainSpeech = obj.response?.speech?.plain?.speech;
  const ssmlSpeech = obj.response?.speech?.ssml?.speech;
  const speech =
    typeof plainSpeech === "string" && plainSpeech.trim()
      ? plainSpeech.trim()
      : typeof ssmlSpeech === "string" && ssmlSpeech.trim()
        ? ssmlSpeech.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
        : "";

  return {
    speech,
    conversationId:
      typeof obj.conversation_id === "string" ? obj.conversation_id : undefined,
    responseType:
      typeof obj.response?.response_type === "string"
        ? obj.response.response_type
        : undefined,
  };
}
