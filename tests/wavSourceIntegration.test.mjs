import test from "node:test";
import assert from "node:assert/strict";
import { loadAudioHealthCheck } from "../src/analysis/audioAnalysis.js";

function makePcmWav() {
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  function writeTag(offset, value) {
    for (let i = 0; i < value.length; i += 1) {
      bytes[offset + i] = value.charCodeAt(i);
    }
  }

  writeTag(0, "RIFF");
  view.setUint32(4, 36, true);
  writeTag(8, "WAVE");
  writeTag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, 44100, true);
  view.setUint32(28, 176400, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeTag(36, "data");
  view.setUint32(40, 0, true);

  return buffer;
}

async function analyseWithMockBrowser(sourceBuffer) {
  const originalFetch = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const originalWindow = globalThis.window;
  const updates = [];

  try {
    globalThis.fetch = async () => ({
      arrayBuffer: async () => sourceBuffer,
    });

    globalThis.window = {
      AudioContext: class {
        async decodeAudioData() {
          const left = Float32Array.from([0.5, -0.5]);
          const right = Float32Array.from([0.25, -0.25]);

          return {
            sampleRate: 48000,
            numberOfChannels: 2,
            getChannelData(index) {
              return index === 0 ? left : right;
            },
          };
        }

        close() {
          return Promise.resolve();
        }
      },
    };

    await loadAudioHealthCheck("blob:wav-source-test", (value) => {
      updates.push(value);
    });

    return updates.at(-1);
  } finally {
    globalThis.fetch = originalFetch;

    if (hadWindow) {
      globalThis.window = originalWindow;
    } else {
      delete globalThis.window;
    }
  }
}

test("original WAV metadata is distinct from decoded sample rate", async () => {
  const result = await analyseWithMockBrowser(makePcmWav());

  assert.equal(result.status, "Ready");
  assert.deepEqual(result.sourceWav, {
    container: "WAV",
    encoding: "PCM",
    sampleRate: 44100,
    bitDepth: 16,
    channels: 2,
  });

  assert.equal(result.sampleRate, 48000);
  assert.equal(result.channels, 2);
  assert.equal(result.stereoBalance.status, "measured");
  assert.equal(result.stereoCorrelation.status, "measured");
});

test("unknown source format does not interrupt decoded analysis", async () => {
  const result = await analyseWithMockBrowser(new ArrayBuffer(8));

  assert.equal(result.status, "Ready");
  assert.equal(result.sourceWav, null);
  assert.equal(result.sampleRate, 48000);
  assert.ok(Number.isFinite(result.peak));
});