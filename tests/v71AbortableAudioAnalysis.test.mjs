import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/analysis/audioAnalysis.js", import.meta.url),
  "utf8"
);

const start = source.indexOf(
  "async function loadAudioHealthCheck("
);
const end = source.indexOf(
  "function getAudioHealthRecommendation(",
  start
);

assert.ok(start >= 0 && end > start);

const functionSource = source.slice(start, end);

function createScenario({
  fetchOverride,
  decodeOverride,
} = {}) {
  const statuses = [];
  let contextsCreated = 0;
  let contextsClosed = 0;
  let fetchCalls = 0;

  class FakeAudioContext {
    constructor() {
      contextsCreated += 1;
    }

    async decodeAudioData() {
      if (decodeOverride) {
        return decodeOverride();
      }

      return {
        sampleRate: 44100,
        numberOfChannels: 2,
      };
    }

    async close() {
      contextsClosed += 1;
    }
  }

  const sandbox = {
    window: { AudioContext: FakeAudioContext },

    fetch: (...args) => {
      fetchCalls += 1;

      if (fetchOverride) {
        return fetchOverride(...args);
      }

      return Promise.resolve({
        arrayBuffer: async () => new ArrayBuffer(16),
      });
    },

    parseWavSourceMetadata: () => null,
    measurePcm16SourcePeak: () => null,

    measureAudioBuffer: () => ({
      peak: 0.5,
      rms: 0.1,
      dynamicRange: 0.2,
      brightnessScore: 0.3,
      zeroCrossingRate: 0.1,
      textureMovement: 0.1,
    }),

    measureStereoBalance: () => 0,
    measureStereoCorrelation: () => 1,

    amplitudeToDb: () => "-6 dB",
    getClippingRisk: () => "Low",
    getDynamicsLabel: () => "Wide",
    getBrightnessLabel: () => "Balanced",
    getTextureStabilityLabel: () => "Stable",
  };

  const runAnalysis = runInNewContext(
    `${functionSource}\nloadAudioHealthCheck`,
    sandbox
  );

  return {
    run(signal) {
      return runAnalysis(
        "blob:test-audio",
        (value) => statuses.push(value.status),
        signal
      );
    },

    statuses,

    get created() {
      return contextsCreated;
    },

    get closed() {
      return contextsClosed;
    },

    get fetched() {
      return fetchCalls;
    },
  };
}

test("normal analysis still completes and closes context", async () => {
  const controller = new AbortController();
  const scenario = createScenario();

  await scenario.run(controller.signal);

  assert.equal(scenario.statuses.at(-1), "Ready");
  assert.equal(scenario.created, 1);
  assert.equal(scenario.closed, 1);
});

test("already-aborted requests do not start processing", async () => {
  const controller = new AbortController();
  controller.abort();

  const scenario = createScenario();
  await scenario.run(controller.signal);

  assert.deepEqual(scenario.statuses, []);
  assert.equal(scenario.fetched, 0);
  assert.equal(scenario.created, 0);
});

test("abort after fetch prevents decoding", async () => {
  const controller = new AbortController();

  const scenario = createScenario({
    fetchOverride: async () => {
      controller.abort();

      return {
        arrayBuffer: async () => new ArrayBuffer(16),
      };
    },
  });

  await scenario.run(controller.signal);

  assert.equal(scenario.created, 0);
  assert.deepEqual(scenario.statuses, [
    "Analyzing audio...",
  ]);
});

test("abort during decoding suppresses results and closes context", async () => {
  const controller = new AbortController();

  let releaseDecode;
  let notifyStarted;

  const entered = new Promise((resolve) => {
    notifyStarted = resolve;
  });

  const gate = new Promise((resolve) => {
    releaseDecode = resolve;
  });

  const scenario = createScenario({
    decodeOverride: async () => {
      notifyStarted();
      await gate;

      return {
        sampleRate: 44100,
        numberOfChannels: 2,
      };
    },
  });

  const pending = scenario.run(controller.signal);

  await entered;

  controller.abort();
  releaseDecode();

  await pending;

  assert.deepEqual(scenario.statuses, [
    "Analyzing audio...",
  ]);

  assert.equal(scenario.created, 1);
  assert.equal(scenario.closed, 1);
});