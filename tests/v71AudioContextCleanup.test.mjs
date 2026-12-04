import test from "node:test";
import assert from "node:assert/strict";

import {
  loadAudioHealthCheck,
} from "../src/analysis/audioAnalysis.js";

async function runScenario({
  decodeFails = false,
  fetchFails = false,
  offlineMissing = false,
  wrongRate = false,
  constructionFails = false,
} = {}) {
  const originalFetch = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const originalWindow = globalThis.window;

  const result = {
    statuses: [],
    created: 0,
    decoded: 0,
    playbackCreated: 0,
  };

  class FakeOfflineContext {
    constructor(channels, length, sampleRate) {
      result.created += 1;

      assert.deepEqual(
        [channels, length, sampleRate],
        [1, 1, 44100]
      );

      if (constructionFails) {
        throw new Error("Offline context unavailable");
      }
    }

    async decodeAudioData() {
      result.decoded += 1;

      if (decodeFails) {
        throw new Error("Audio decoding failed");
      }

      return {
        sampleRate: wrongRate ? 48000 : 44100,
        numberOfChannels: 2,
        getChannelData: () =>
          Float32Array.from([0.5, -0.5, 0, 0]),
      };
    }

    // Intentionally no close() method.
    // OfflineAudioContext does not expose close().
  }

  class ForbiddenPlaybackContext {
    constructor() {
      result.playbackCreated += 1;
      throw new Error("Unexpected real-time context");
    }
  }

  try {
    globalThis.window = {
      AudioContext: ForbiddenPlaybackContext,
      ...(offlineMissing ? {} : {
        OfflineAudioContext: FakeOfflineContext,
      }),
    };

    globalThis.fetch = async () => {
      if (fetchFails) throw new Error("Fetch failed");

      return {
        arrayBuffer: async () => new ArrayBuffer(16),
      };
    };

    await loadAudioHealthCheck(
      "blob:offline-test",
      (value) => result.statuses.push(value.status)
    );

    assert.equal(result.playbackCreated, 0);

    return result;
  } finally {
    globalThis.fetch = originalFetch;

    if (hadWindow) globalThis.window = originalWindow;
    else delete globalThis.window;
  }
}

test("offline analysis completes without requiring close()", async () => {
  const result = await runScenario();

  assert.equal(result.created, 1);
  assert.equal(result.decoded, 1);
  assert.equal(result.statuses.at(-1), "Ready");
});

test("offline decoding failure remains unavailable", async () => {
  const result = await runScenario({
    decodeFails: true,
  });

  assert.equal(result.created, 1);
  assert.equal(result.decoded, 1);
  assert.equal(result.statuses.at(-1), "Unavailable");
});

test("fetch failure does not create a decoding context", async () => {
  const result = await runScenario({
    fetchFails: true,
  });

  assert.equal(result.created, 0);
  assert.equal(result.decoded, 0);
  assert.equal(result.statuses.at(-1), "Unavailable");
});

test("missing offline support never falls back to playback decoding", async () => {
  const result = await runScenario({
    offlineMissing: true,
  });

  assert.equal(result.created, 0);
  assert.equal(result.decoded, 0);
  assert.equal(result.statuses.at(-1), "Unavailable");
});

test("live analysis rejects a nonstandard decoded sample rate", async () => {
  const result = await runScenario({
    wrongRate: true,
  });

  assert.equal(result.created, 1);
  assert.equal(result.decoded, 1);
  assert.equal(result.statuses.at(-1), "Unavailable");
});

test("offline context construction failure remains unavailable", async () => {
  const result = await runScenario({
    constructionFails: true,
  });

  assert.equal(result.created, 1);
  assert.equal(result.decoded, 0);
  assert.equal(result.statuses.at(-1), "Unavailable");
});
