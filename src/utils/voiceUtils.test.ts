import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWakeWordTrainCommand,
  cleanForVoice,
  extractWakeCommand,
  normalizePhrase,
  parseAliases,
} from "./voiceUtils";

test("normalizePhrase lowercases, strips punctuation, and collapses whitespace", () => {
  assert.equal(normalizePhrase("  Hey,  Nova!!  What's up? "), "hey nova what's up");
});

test("extractWakeCommand extracts inline command after primary wake word", () => {
  const res = extractWakeCommand("Hey Nova, set a timer for five minutes", "Hey Nova");
  assert.deepEqual(res, {
    matched: true,
    wakePhraseUsed: "Hey Nova",
    command: "set a timer for five minutes",
  });
});

test("extractWakeCommand detects wake-word-only trigger", () => {
  const res = extractWakeCommand("Hey Nova!", "Hey Nova");
  assert.deepEqual(res, {
    matched: true,
    wakePhraseUsed: "Hey Nova",
    command: "",
  });
});

test("extractWakeCommand matches phonetic aliases without partial word false positives", () => {
  const aliasMatch = extractWakeCommand("um a nova turn off the fan", "Hey Nova", ["a nova"]);
  assert.deepEqual(aliasMatch, {
    matched: true,
    wakePhraseUsed: "a nova",
    command: "turn off the fan",
  });

  const partialNoMatch = extractWakeCommand("supercomputer check status", "computer");
  assert.equal(partialNoMatch.matched, false);
});

test("parseAliases trims and removes empty items", () => {
  assert.deepEqual(parseAliases(" a nova , , hey noah "), ["a nova", "hey noah"]);
});

test("cleanForVoice strips markdown, code fences, and URLs", () => {
  const raw = `## Quick Answer
**Sure!** Check [Home Assistant](https://home-assistant.io) or visit https://example.com/docs.
- First item
\`\`\`ts
const x = 1;
\`\`\`
`;
  assert.equal(cleanForVoice(raw), "Quick Answer Sure! Check Home Assistant or visit First item");
});

test("buildWakeWordTrainCommand formats safe shell command with run slug", () => {
  const cmd = buildWakeWordTrainCommand("Hey Orion");
  assert.match(cmd, /--phrase "Hey Orion"/);
  assert.match(cmd, /--run hey_orion$/);
});
