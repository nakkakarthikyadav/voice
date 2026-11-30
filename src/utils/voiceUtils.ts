export interface WakeMatchResult {
  matched: boolean;
  wakePhraseUsed: string;
  command: string;
}

export function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseAliases(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractWakeCommand(
  transcript: string,
  wakeWord: string,
  aliases: string[] = []
): WakeMatchResult {
  const cleanTranscript = normalizePhrase(transcript);
  if (!cleanTranscript) {
    return { matched: false, wakePhraseUsed: "", command: "" };
  }

  const candidates = [wakeWord, ...aliases]
    .map((phrase) => ({ raw: phrase.trim(), normalized: normalizePhrase(phrase) }))
    .filter((item) => item.normalized.length > 0)
    .sort((a, b) => b.normalized.length - a.normalized.length);

  for (const candidate of candidates) {
    const pattern = new RegExp(`(?:^|\\s)${escapeRegex(candidate.normalized)}(?:\\s|$)`, "u");
    const match = pattern.exec(cleanTranscript);
    if (match) {
      const afterIndex = match.index + match[0].length;
      const trailing = cleanTranscript.slice(afterIndex).trim();
      return {
        matched: true,
        wakePhraseUsed: candidate.raw,
        command: trailing,
      };
    }
  }

  return { matched: false, wakePhraseUsed: "", command: "" };
}

export function cleanForVoice(text: string): string {
  if (!text) return "";

  let cleaned = text;
  // Remove fenced code blocks
  cleaned = cleaned.replace(/```[\s\S]*?```/g, " ");
  // Convert markdown links [label](url) to label
  cleaned = cleaned.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1");
  // Remove bare URLs
  cleaned = cleaned.replace(/https?:\/\/\S+/g, "");
  // Remove inline code backticks and markdown emphasis/headings/bullets
  cleaned = cleaned.replace(/`([^`]*)`/g, "$1");
  cleaned = cleaned.replace(/^#{1,6}\s+/gm, "");
  cleaned = cleaned.replace(/(\*\*|__|\*|_|~~)/g, "");
  cleaned = cleaned.replace(/^\s*[-*+•]\s+/gm, "");
  cleaned = cleaned.replace(/^\s*\d+\.\s+/gm, "");
  // Collapse whitespace
  cleaned = cleaned.replace(/\s+/g, " ").trim();

  return cleaned;
}

export function sanitizeRunSlug(phrase: string): string {
  const slug = normalizePhrase(phrase)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || "custom_wake";
}

export function buildWakeWordTrainCommand(phrase: string): string {
  const safePhrase = (phrase.trim() || "hey nova").replace(/"/g, '\\"');
  const runSlug = sanitizeRunSlug(safePhrase);
  return `PYTHON=$(uv python find --python-preference only-managed 3.11) wakeword/train.sh --phrase "${safePhrase}" --run ${runSlug}`;
}
