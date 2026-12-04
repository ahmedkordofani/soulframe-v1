import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const start = source.indexOf(
  "async function drawWaveform() {"
);

const end = source.indexOf(
  "    drawWaveform();",
  start
);

assert.ok(start >= 0 && end > start);

const waveformSource = source.slice(start, end);

function createScenario(options = {}) {
  const controller = new AbortController();
  const calls = {
    fetch: 0,
    read: 0,
    decode: 0,
    clear: 0,
    stroke: 0,
    lines: 0,
  };

  const statuses = [];

  const decoded = {
    getChannelData: () =>
      Float32Array.from([0.5, -0.5, 0, 0]),
  };

  const sandbox = {
    cancelled: false,
    src: "blob:waveform-test",
    waveformController: controller,
    width: 900,
    height: 100,

    setStatus: (status) => statuses.push(status),

    fetch: async (url, config) => {
      calls.fetch += 1;

      assert.equal(url, "blob:waveform-test");
      assert.equal(config.signal, controller.signal);

      if (options.fetch) await options.fetch();

      return {
        arrayBuffer: async () => {
          calls.read += 1;
          return new ArrayBuffer(16);
        },
      };
    },

    decodeAudioForAnalysis: async (bytes) => {
      calls.decode += 1;

      assert.equal(bytes.byteLength, 16);

      if (options.decode) await options.decode();

      return decoded;
    },

    context: {
      clearRect() {
        calls.clear += 1;
      },
      beginPath() {},
      moveTo() {},
      lineTo() {
        calls.lines += 1;
      },
      stroke() {
        calls.stroke += 1;
      },
    },
  };

  const run = runInNewContext(
    `${waveformSource}\ndrawWaveform`,
    sandbox
  );

  return {
    calls,
    statuses,
    controller,
    run,

    cancel() {
      sandbox.cancelled = true;
      controller.abort();
    },
  };
}

test("waveform preview uses the standardized decoder", () => {
  assert.match(
    source,
    /import \{ decodeAudioForAnalysis \} from "\.\/analysis\/analysisAudioDecoder\.js"/
  );

  assert.match(
    waveformSource,
    /await decodeAudioForAnalysis\(arrayBuffer\)/
  );

  assert.doesNotMatch(
    waveformSource,
    /new AudioContext|audioContext\.close/
  );
});

test("successful waveform decoding retains the drawing behavior", async () => {
  const scenario = createScenario();

  await scenario.run();

  assert.equal(scenario.calls.fetch, 1);
  assert.equal(scenario.calls.read, 1);
  assert.equal(scenario.calls.decode, 1);
  assert.equal(scenario.calls.stroke, 1);
  assert.equal(scenario.calls.lines, 900);

  assert.deepEqual(scenario.statuses, [
    "Waveform ready",
  ]);
});

test("cancelled waveform requests do not start fetching", async () => {
  const scenario = createScenario();

  scenario.cancel();
  await scenario.run();

  assert.equal(scenario.calls.fetch, 0);
  assert.equal(scenario.calls.decode, 0);
  assert.deepEqual(scenario.statuses, []);
});

test("cancellation during fetch prevents reading and decoding", async () => {
  let releaseFetch;

  const gate = new Promise((resolve) => {
    releaseFetch = resolve;
  });

  const scenario = createScenario({
    fetch: () => gate,
  });

  const pending = scenario.run();

  scenario.cancel();
  releaseFetch();

  await pending;

  assert.equal(scenario.controller.signal.aborted, true);
  assert.equal(scenario.calls.read, 0);
  assert.equal(scenario.calls.decode, 0);
  assert.equal(scenario.calls.stroke, 0);
  assert.deepEqual(scenario.statuses, []);
});

test("cancellation during decoding suppresses stale waveform rendering", async () => {
  let releaseDecode;
  let notifyStarted;

  const entered = new Promise((resolve) => {
    notifyStarted = resolve;
  });

  const gate = new Promise((resolve) => {
    releaseDecode = resolve;
  });

  const scenario = createScenario({
    decode: async () => {
      notifyStarted();
      await gate;
    },
  });

  const pending = scenario.run();

  await entered;

  scenario.cancel();
  releaseDecode();

  await pending;

  assert.equal(scenario.calls.decode, 1);
  assert.equal(scenario.calls.stroke, 0);
  assert.deepEqual(scenario.statuses, []);
});

test("failed waveform decoding remains explicitly unavailable", async () => {
  const scenario = createScenario({
    decode: async () => {
      throw new Error("Unsupported audio format");
    },
  });

  await scenario.run();

  assert.equal(scenario.calls.stroke, 0);

  assert.deepEqual(scenario.statuses, [
    "Waveform unavailable for this file",
  ]);
});

test("waveform effect cleanup aborts outstanding fetches", () => {
  assert.match(
    source,
    /const waveformController = new AbortController\(\)/
  );

  assert.match(
    waveformSource,
    /signal:\s*waveformController\.signal/
  );

  assert.match(
    source.slice(end, end + 350),
    /return \(\) => \{\s*cancelled = true;\s*waveformController\.abort\(\);/
  );
});
