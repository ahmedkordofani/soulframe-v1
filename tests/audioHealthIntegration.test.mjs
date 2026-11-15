import test from "node:test";
import assert from "node:assert/strict";
import { loadAudioHealthCheck } from "../src/analysis/audioAnalysis.js";

test("browser audio workflow analyses both stereo channels", async () => {
  const originalFetch = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const originalWindow = globalThis.window;

  const updates = [];
  let closeCalls = 0;
  let requestedUrl = null;

  const channels = [
    Float32Array.from([0, 0, 0, 0]),
    Float32Array.from([0, 1, 0, -1]),
  ];

  try {
    globalThis.fetch = async (url) => {
      requestedUrl = url;
      return {
        arrayBuffer: async () => new ArrayBuffer(8),
      };
    };

    globalThis.window = {
      AudioContext: class {
        async decodeAudioData(data) {
          assert.ok(data instanceof ArrayBuffer);

          return {
            sampleRate: 48000,
            numberOfChannels: channels.length,
            getChannelData(index) {
              return channels[index];
            },
          };
        }

        close() {
          closeCalls += 1;
          return Promise.resolve();
        }
      },
    };

    await loadAudioHealthCheck("blob:stereo-test", (value) => {
      updates.push(value);
    });

    assert.equal(requestedUrl, "blob:stereo-test");
    assert.equal(updates[0].status, "Analyzing audio...");

    const result = updates.at(-1);

    assert.equal(result.status, "Ready");
    assert.equal(result.channels, 2);
    assert.equal(result.sampleRate, 48000);
    assert.equal(result.peak, 1);
    assert.equal(result.peakDb, "0.0 dB");
    assert.equal(result.rms, 0.5);
assert.equal(result.stereoBalance.status, "one-channel-silent");
assert.equal(result.stereoCorrelation.status, "one-channel-silent");
assert.equal(result.stereoCorrelation.correlation, null);
    assert.equal(result.stereoBalance.balanceDb, null);
    assert.equal(result.stereoBalance.leftRms, 0);
    assert.ok(
      Math.abs(result.stereoBalance.rightRms - Math.sqrt(0.5)) < 1e-6
    );
    assert.equal(result.clippingRisk, "High");
    assert.ok(Number.isFinite(result.brightnessScore));
    assert.ok(Number.isFinite(result.textureMovement));
    assert.equal(closeCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;

    if (hadWindow) {
      globalThis.window = originalWindow;
    } else {
      delete globalThis.window;
    }
  }
});

test("browser audio workflow reports measured stereo imbalance", async () => {
  const originalFetch = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const originalWindow = globalThis.window;
  const updates = [];

  const channels = [
    Float32Array.from([0.5, -0.5]),
    Float32Array.from([0.25, -0.25]),
  ];

  try {
    globalThis.fetch = async () => ({
      arrayBuffer: async () => new ArrayBuffer(8),
    });

    globalThis.window = {
      AudioContext: class {
        async decodeAudioData() {
          return {
            sampleRate: 48000,
            numberOfChannels: 2,
            getChannelData(index) {
              return channels[index];
            },
          };
        }

        close() {
          return Promise.resolve();
        }
      },
    };

    await loadAudioHealthCheck("blob:stereo-balance", (value) => {
      updates.push(value);
    });

    const result = updates.at(-1);

    assert.equal(result.status, "Ready");
    assert.equal(result.stereoBalance.status, "measured");
    assert.equal(result.stereoCorrelation.status, "measured");
    assert.ok(Math.abs(result.stereoCorrelation.correlation - 1) < 1e-12);
    assert.deepEqual(result.stereoBalance.channelRms, [0.5, 0.25]);
    assert.ok(
      Math.abs(result.stereoBalance.balanceDb - 6.0206) < 0.001
    );
  } finally {
    globalThis.fetch = originalFetch;

    if (hadWindow) {
      globalThis.window = originalWindow;
    } else {
      delete globalThis.window;
    }
  }
});

test("failed audio loading remains unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const updates = [];

  try {
    globalThis.fetch = async () => {
      throw new Error("Test audio loading failure");
    };

    await loadAudioHealthCheck("blob:invalid", (value) => {
      updates.push(value);
    });

    assert.equal(updates[0].status, "Analyzing audio...");
    assert.equal(updates.at(-1).status, "Unavailable");
  } finally {
    globalThis.fetch = originalFetch;
  }
});