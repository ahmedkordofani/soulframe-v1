import test from "node:test";
import assert from "node:assert/strict";

import {
  ANALYSIS_SAMPLE_RATE,
  decodeAudioForAnalysis,
} from "../src/analysis/analysisAudioDecoder.js";

test("analysis sample rate is explicitly standardized", () => {
  assert.equal(ANALYSIS_SAMPLE_RATE, 44100);
});

test("offline decoding requests the fixed analysis rate", async () => {
  const bytes = new ArrayBuffer(16);
  const calls = [];

  const expected = {
    sampleRate: 44100,
    numberOfChannels: 2,
    length: 88200,
    duration: 2,
  };

  class FakeOfflineContext {
    constructor(...args) {
      calls.push(args);
    }

    async decodeAudioData(input) {
      assert.equal(input, bytes);
      return expected;
    }
  }

  const result = await decodeAudioForAnalysis(bytes, {
    OfflineAudioContext: FakeOfflineContext,
  });

  assert.deepEqual(calls, [[1, 1, 44100]]);
  assert.equal(result, expected);
  assert.equal(result.numberOfChannels, 2);
  assert.equal(result.duration, 2);
});

test("playback device settings do not select the analysis rate", async () => {
  const requests = [];

  for (const deviceRate of [44100, 48000, 96000]) {
    class FakePlaybackContext {
      constructor() {
        throw new Error("Playback context must not be created.");
      }
    }

    class FakeOfflineContext {
      constructor(channels, length, sampleRate) {
        requests.push({
          deviceRate,
          channels,
          length,
          sampleRate,
        });

        this.sampleRate = sampleRate;
      }

      async decodeAudioData() {
        return {
          sampleRate: this.sampleRate,
          numberOfChannels: 2,
        };
      }
    }

    const result = await decodeAudioForAnalysis(
      new ArrayBuffer(16),
      {
        AudioContext: FakePlaybackContext,
        OfflineAudioContext: FakeOfflineContext,
      }
    );

    assert.equal(result.sampleRate, 44100);
  }

  assert.deepEqual(
    requests.map((request) => request.sampleRate),
    [44100, 44100, 44100]
  );
});

test("prefixed offline context remains supported", async () => {
  class FakeOfflineContext {
    constructor(channels, length, sampleRate) {
      assert.equal(channels, 1);
      assert.equal(length, 1);
      assert.equal(sampleRate, 44100);
    }

    async decodeAudioData() {
      return { sampleRate: 44100 };
    }
  }

  const result = await decodeAudioForAnalysis(
    new ArrayBuffer(16),
    { webkitOfflineAudioContext: FakeOfflineContext }
  );

  assert.equal(result.sampleRate, 44100);
});

test("missing offline decoding does not fall back to playback", async () => {
  let playbackCreated = false;

  class FakePlaybackContext {
    constructor() {
      playbackCreated = true;
    }
  }

  await assert.rejects(
    decodeAudioForAnalysis(new ArrayBuffer(16), {
      AudioContext: FakePlaybackContext,
    }),
    /Standardized offline audio decoding is unavailable/
  );

  assert.equal(playbackCreated, false);
});

test("unexpected decoded sample rate is rejected", async () => {
  class FakeOfflineContext {
    async decodeAudioData() {
      return { sampleRate: 48000 };
    }
  }

  await assert.rejects(
    decodeAudioForAnalysis(new ArrayBuffer(16), {
      OfflineAudioContext: FakeOfflineContext,
    }),
    /does not match the analysis sample rate/
  );
});

test("decoding failures propagate without invented measurements", async () => {
  class FakeOfflineContext {
    async decodeAudioData() {
      throw new Error("Unsupported audio encoding");
    }
  }

  await assert.rejects(
    decodeAudioForAnalysis(new ArrayBuffer(16), {
      OfflineAudioContext: FakeOfflineContext,
    }),
    /Unsupported audio encoding/
  );
});

test("offline context construction failures propagate", async () => {
  class FakeOfflineContext {
    constructor() {
      throw new Error("Offline context unavailable");
    }
  }

  await assert.rejects(
    decodeAudioForAnalysis(new ArrayBuffer(16), {
      OfflineAudioContext: FakeOfflineContext,
    }),
    /Offline context unavailable/
  );
});

test("invalid audio input is rejected before creating a context", async () => {
  let created = false;

  class FakeOfflineContext {
    constructor() {
      created = true;
    }
  }

  await assert.rejects(
    decodeAudioForAnalysis(null, {
      OfflineAudioContext: FakeOfflineContext,
    }),
    /An ArrayBuffer is required/
  );

  assert.equal(created, false);
});
