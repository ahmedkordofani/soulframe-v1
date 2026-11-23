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
  decodeFails = false,
  fetchFails = false,
  closeFails = false,
} = {}) {
  const statuses = [];
  let contextsCreated = 0;
  let contextsClosed = 0;

  class FakeAudioContext {
    constructor() {
      contextsCreated += 1;
    }

    async decodeAudioData() {
      if (decodeFails) {
        throw new Error("Audio decoding failed");
      }

      return {
        sampleRate: 44100,
        numberOfChannels: 2,
      };
    }

    async close() {
      contextsClosed += 1;

      if (closeFails) {
        throw new Error("Context close failed");
      }
    }
  }

  const sandbox = {
    window: { AudioContext: FakeAudioContext },

    fetch: async () => {
      if (fetchFails) {
        throw new Error("Audio fetch failed");
      }

      return {
        arrayBuffer: async () => new ArrayBuffer(16),
      };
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

  const loadAudioHealthCheck = runInNewContext(
    `${functionSource}\nloadAudioHealthCheck`,
    sandbox
  );

  return {
    async run() {
      await loadAudioHealthCheck(
        "blob:mock-audio",
        (value) => statuses.push(value.status)
      );
    },

    statuses,
    get created() {
      return contextsCreated;
    },
    get closed() {
      return contextsClosed;
    },
  };
}

test("closes AudioContext after successful analysis", async () => {
  const scenario = createScenario();

  await scenario.run();

  assert.equal(scenario.created, 1);
  assert.equal(scenario.closed, 1);
  assert.equal(scenario.statuses.at(-1), "Ready");
});

test("closes AudioContext when decoding fails", async () => {
  const scenario = createScenario({
    decodeFails: true,
  });

  await scenario.run();

  assert.equal(scenario.created, 1);
  assert.equal(scenario.closed, 1);
  assert.equal(scenario.statuses.at(-1), "Unavailable");
});

test("does not close a context that was never created", async () => {
  const scenario = createScenario({
    fetchFails: true,
  });

  await scenario.run();

  assert.equal(scenario.created, 0);
  assert.equal(scenario.closed, 0);
  assert.equal(scenario.statuses.at(-1), "Unavailable");
});

test("cleanup failure does not discard successful analysis", async () => {
  const scenario = createScenario({
    closeFails: true,
  });

  await scenario.run();

  assert.equal(scenario.created, 1);
  assert.equal(scenario.closed, 1);
  assert.equal(scenario.statuses.at(-1), "Ready");
});