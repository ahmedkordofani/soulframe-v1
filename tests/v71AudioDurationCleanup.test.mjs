import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/analysis/audioAnalysis.js", import.meta.url),
  "utf8"
);

const start = source.indexOf("function loadAudioDuration(");
const end = source.indexOf("function amplitudeToDb(", start);

assert.ok(start >= 0 && end > start);

const functionSource = source.slice(start, end);

function createScenario(initial = {
  name: "Recording.wav",
  duration: null,
}) {
  let state = initial;
  let updates = 0;
  let audio;

  const document = {
    createElement(type) {
      assert.equal(type, "audio");

      audio = {
        src: "",
        preload: "",
        duration: 237,
        onloadedmetadata: null,
        onerror: null,
        removed: 0,
        loads: 0,

        removeAttribute(name) {
          assert.equal(name, "src");
          this.src = "";
          this.removed += 1;
        },

        load() {
          this.loads += 1;
        },
      };

      return audio;
    },
  };

  const loadAudioDuration = runInNewContext(
    `${functionSource}\nloadAudioDuration`,
    { document }
  );

  const cancel = loadAudioDuration(
    "blob:test-recording",
    (update) => {
      state = typeof update === "function"
        ? update(state)
        : update;

      updates += 1;
    }
  );

  return {
    audio,
    cancel,

    get state() {
      return state;
    },

    get updates() {
      return updates;
    },
  };
}

test("loads duration and releases temporary audio", () => {
  const scenario = createScenario();

  scenario.audio.onloadedmetadata();

  assert.equal(scenario.state.duration, 237);
  assert.equal(scenario.audio.removed, 1);
  assert.equal(scenario.audio.loads, 1);
  assert.equal(scenario.audio.src, "");
  assert.equal(scenario.audio.onloadedmetadata, null);
  assert.equal(scenario.audio.onerror, null);
});

test("releases audio when metadata loading fails", () => {
  const scenario = createScenario();

  scenario.audio.onerror();

  assert.ok(Number.isNaN(scenario.state.duration));
  assert.equal(scenario.audio.removed, 1);
  assert.equal(scenario.audio.loads, 1);
});

test("manual cancellation releases audio", () => {
  const scenario = createScenario();

  scenario.cancel();

  assert.equal(scenario.audio.src, "");
  assert.equal(scenario.audio.removed, 1);
  assert.equal(scenario.audio.onloadedmetadata, null);
  assert.equal(scenario.audio.onerror, null);
});

test("cancelled callbacks cannot update metadata", () => {
  const scenario = createScenario();
  const oldCallback = scenario.audio.onloadedmetadata;

  scenario.cancel();
  oldCallback();

  assert.equal(scenario.state.duration, null);
  assert.equal(scenario.updates, 0);
});

test("cleanup is idempotent", () => {
  const scenario = createScenario();

  scenario.cancel();
  scenario.cancel();

  assert.equal(scenario.audio.removed, 1);
  assert.equal(scenario.audio.loads, 1);
});

test("completed loading ignores subsequent errors", () => {
  const scenario = createScenario();
  const oldError = scenario.audio.onerror;

  scenario.audio.onloadedmetadata();
  oldError();

  assert.equal(scenario.state.duration, 237);
  assert.equal(scenario.updates, 1);
  assert.equal(scenario.audio.removed, 1);
});