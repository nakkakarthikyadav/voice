import test from "node:test";
import assert from "node:assert/strict";
import {
  extractHaConversationReply,
  isPrivateOrReservedIp,
  summarizeHaStates,
  validatePublicHaUrl,
  validateServiceDomainAndName,
} from "./haUtils";

test("validatePublicHaUrl accepts public HTTPS URLs and strips trailing slashes", () => {
  const res = validatePublicHaUrl("https://abc123.ui.nabu.casa///");
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.normalizedUrl, "https://abc123.ui.nabu.casa");
    assert.equal(res.hostname, "abc123.ui.nabu.casa");
  }
});

test("validatePublicHaUrl rejects local hostnames and private IP ranges", () => {
  assert.equal(validatePublicHaUrl("http://homeassistant.local:8123").ok, false);
  assert.equal(validatePublicHaUrl("http://192.168.1.50:8123").ok, false);
  assert.equal(validatePublicHaUrl("http://10.0.0.5:8123").ok, false);
  assert.equal(validatePublicHaUrl("http://127.0.0.1:8123").ok, false);
  assert.equal(validatePublicHaUrl("http://169.254.169.254/latest").ok, false);
  assert.equal(validatePublicHaUrl("ftp://home.example.com").ok, false);
});

test("isPrivateOrReservedIp detects private IPv4 and IPv6 addresses", () => {
  assert.equal(isPrivateOrReservedIp("172.20.10.2"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:192.168.0.10"), true);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
});

test("validateServiceDomainAndName prevents path traversal in service calls", () => {
  assert.equal(validateServiceDomainAndName("light", "turn_on"), true);
  assert.equal(validateServiceDomainAndName("climate", "set_temperature"), true);
  assert.equal(validateServiceDomainAndName("../states", "turn_on"), false);
  assert.equal(validateServiceDomainAndName("light", "turn_on?x=1"), false);
});

test("summarizeHaStates prioritizes controllable devices and filters cleanly", () => {
  const states = [
    {
      entity_id: "sensor.kitchen_temp",
      state: "22.5",
      attributes: { friendly_name: "Kitchen Temperature", unit_of_measurement: "°C" },
    },
    {
      entity_id: "light.living_room",
      state: "off",
      attributes: { friendly_name: "Living Room Light" },
    },
    {
      entity_id: "zone.home",
      state: "0",
      attributes: { friendly_name: "Home" },
    },
  ];
  const all = summarizeHaStates(states);
  assert.equal(all.length, 2);
  assert.equal(all[0].entityId, "light.living_room");
  assert.equal(all[1].unit, "°C");

  const filtered = summarizeHaStates(states, "kitchen");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].entityId, "sensor.kitchen_temp");
});

test("extractHaConversationReply reads speech and conversation_id safely", () => {
  const res = extractHaConversationReply({
    conversation_id: "conv-99",
    response: {
      response_type: "action_done",
      speech: {
        plain: { speech: "Turned on the living room light." },
      },
    },
  });
  assert.deepEqual(res, {
    speech: "Turned on the living room light.",
    conversationId: "conv-99",
    responseType: "action_done",
  });
});
