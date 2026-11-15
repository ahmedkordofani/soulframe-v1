import test from "node:test";
import assert from "node:assert/strict";
import { loadAudioHealthCheck } from "../src/analysis/audioAnalysis.js";

function makeSourceWav() {
  const samples = [0, 16384, 0, -16384];
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  function tag(offset, value) {
    for (let i = 0; i < value.length; i += 1) {
      bytes[offset + i] = value.charCodeAt(i);
    }
  }

  tag(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, 44100, true);
  view.setUint32(28, 176400, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples.length * 2, true);

  samples.forEach((sample, index) => {
    view.setInt16(44 + index * 2, sample, true);
  });

  return buffer;
}

async function analyse(sourceBuffer) {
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
          const left = Float32Array.from([1.25, -1.25, 0, 0]);
          const right = Float32Array.from([0.25, -0.25, 0, 0]);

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

    await loadAudioHealthCheck("blob:pcm16-test", (value) => {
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

test("original PCM16 peak remains separate from decoded peak", async () => {
  const result = await analyse(makeSourceWav());

  assert.equal(result.status, "Ready");

  assert.equal(result.sourceWav.sampleRate, 44100);
  assert.equal(result.sampleRate, 48000);

  assert.equal(result.sourcePcm16Peak.peak, 0.5);
  assert.equal(result.sourcePcm16Peak.frames, 2);
  assert.ok(
    Math.abs(result.sourcePcm16Peak.peakDb + 6.0206) < 0.001
  );

  assert.equal(result.peak, 1.25);
  assert.equal(result.peakDb, "1.9 dB");
  assert.equal(result.clippingRisk, "High");
});

test("unsupported source does not interrupt decoded analysis", async () => {
  const result = await analyse(new ArrayBuffer(8));

  assert.equal(result.status, "Ready");
  assert.equal(result.sourceWav, null);
  assert.equal(result.sourcePcm16Peak, null);

  assert.equal(result.sampleRate, 48000);
  assert.equal(result.peak, 1.25);
});