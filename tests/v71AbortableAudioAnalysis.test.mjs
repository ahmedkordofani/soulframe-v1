import test from "node:test";
import assert from "node:assert/strict";

import {
  loadAudioHealthCheck,
} from "../src/analysis/audioAnalysis.js";

function decodedBuffer() {
  const samples = Float32Array.from([0.5, -0.5, 0, 0]);

  return {
    sampleRate: 44100,
    numberOfChannels: 2,
    getChannelData: () => samples,
  };
}

async function withScenario(options, run) {
  const originalFetch = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const originalWindow = globalThis.window;

  const scenario = {
    statuses: [],
    created: 0,
    decoded: 0,
    fetched: 0,
    playbackCreated: 0,
  };

  class FakeOfflineContext {
    constructor(channels, length, rate) {
      assert.deepEqual(
        [channels, length, rate],
        [1, 1, 44100]
      );

      scenario.created += 1;
    }

    async decodeAudioData() {
      scenario.decoded += 1;

      return options.decode
        ? options.decode()
        : decodedBuffer();
    }
  }

  class ForbiddenPlaybackContext {
    constructor() {
      scenario.playbackCreated += 1;
      throw new Error("Real-time context must not be created");
    }
  }

  try {
    globalThis.window = {
      AudioContext: ForbiddenPlaybackContext,
      OfflineAudioContext: FakeOfflineContext,
    };

    globalThis.fetch = async (url, config) => {
      scenario.fetched += 1;

      return options.fetch
        ? options.fetch(url, config)
        : {
            arrayBuffer: async () => new ArrayBuffer(16),
          };
    };

    scenario.run = (signal) =>
      loadAudioHealthCheck(
        "blob:test-audio",
        (value) => scenario.statuses.push(value.status),
        signal
      );

    await run(scenario);

    assert.equal(scenario.playbackCreated, 0);
  } finally {
    globalThis.fetch = originalFetch;

    if (hadWindow) globalThis.window = originalWindow;
    else delete globalThis.window;
  }
}

test("normal offline analysis completes without a playback context", async () => {
  const controller = new AbortController();

  await withScenario({}, async (scenario) => {
    await scenario.run(controller.signal);

    assert.equal(scenario.statuses.at(-1), "Ready");
    assert.equal(scenario.created, 1);
    assert.equal(scenario.decoded, 1);
  });
});

test("already-aborted requests do not start processing", async () => {
  const controller = new AbortController();
  controller.abort();

  await withScenario({}, async (scenario) => {
    await scenario.run(controller.signal);

    assert.deepEqual(scenario.statuses, []);
    assert.equal(scenario.fetched, 0);
    assert.equal(scenario.created, 0);
  });
});

test("abort after fetch prevents offline decoding", async () => {
  const controller = new AbortController();

  await withScenario({
    fetch: async () => {
      controller.abort();

      return {
        arrayBuffer: async () => new ArrayBuffer(16),
      };
    },
  }, async (scenario) => {
    await scenario.run(controller.signal);

    assert.equal(scenario.created, 0);
    assert.deepEqual(scenario.statuses, [
      "Analyzing audio...",
    ]);
  });
});

test("abort during offline decoding suppresses stale results", async () => {
  const controller = new AbortController();

  let releaseDecode;
  let notifyStarted;

  const entered = new Promise((resolve) => {
    notifyStarted = resolve;
  });

  const gate = new Promise((resolve) => {
    releaseDecode = resolve;
  });

  await withScenario({
    decode: async () => {
      notifyStarted();
      await gate;
      return decodedBuffer();
    },
  }, async (scenario) => {
    const pending = scenario.run(controller.signal);

    await entered;

    controller.abort();
    releaseDecode();

    await pending;

    assert.deepEqual(scenario.statuses, [
      "Analyzing audio...",
    ]);

    assert.equal(scenario.created, 1);
    assert.equal(scenario.decoded, 1);
  });
});
