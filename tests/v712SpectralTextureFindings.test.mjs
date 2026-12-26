import test from "node:test";
import assert from "node:assert/strict";
import { createSpectralTextureScreen } from "../src/analysis/spectralTextureFindings.js";

const base = {
  sampleRate: 44100, windowFrames: 4096, hopFrames: 2048,
  numberOfChannels: 1, windowEnergy: 1536,
};
const fluctuation = (t, hz = 3, depth = 12) => 3000 * (1 + (depth - 1) * (1 + Math.sin(2 * Math.PI * hz * t)) / 2);
const rawPower = (opts = {}, config = base) => {
  const { lower = 150000, upper = 12000, single = false, singleBand = false, scale = 1 } = opts;
  const power = new Float64Array(config.windowFrames / 2 + 1);
  const bin = (hz) => Math.round(hz * config.windowFrames / config.sampleRate);
  for (const hz of [200, 410, 750, 1100]) power[bin(hz)] += lower * scale / 4;
  const high = single ? [3160] : singleBand
    ? [2610, 2760, 2900, 3050, 3200, 3370, 3500, 3650, 3800]
    : [2800, 3200, 3700, 4250, 4750, 5200, 5700, 6250, 6800, 7300, 7800];
  for (const hz of high) power[bin(hz)] += upper * scale / high.length;
  return power;
};
function scan(duration, fixture, settings = {}) {
  const config = { ...base, ...settings, frameCount: Math.round(duration * (settings.sampleRate || base.sampleRate)) };
  const screen = createSpectralTextureScreen(config);
  if (screen.shouldObserve) {
    const count = Math.floor((config.frameCount - config.windowFrames) / config.hopFrames) + 1;
    for (let i = 0; i < count; i++) {
      const start = i * config.hopFrames;
      const t = (start + config.windowFrames / 2) / config.sampleRate;
      for (let ch = 0; ch < config.numberOfChannels; ch++) {
        const spec = fixture(t, ch, i, config);
        screen.observe(start, ch, spec instanceof Float64Array ? spec : rawPower(spec, config));
      }
    }
  }
  return screen.finish();
}

test("a mixed spectral bed with recurring distributed upper-band changes yields one bounded listening candidate", () => {
  const result = scan(4, (t) => ({ upper: fluctuation(t) }));
  assert.equal(result.status, "ready");
  assert.equal(result.totalFindings, 1);
  assert.equal(result.findings.length, 1);
  const f = result.findings[0];
  assert.equal(f.kind, "fluctuating-upper-band-energy");
  assert.ok(f.endSeconds - f.startSeconds >= 1.5 && f.endSeconds - f.startSeconds < 1.8);
  assert.equal(f.startSeconds, f.startFrame / base.sampleRate);
  assert.equal(f.endSeconds, f.endFrameExclusive / base.sampleRate);
  assert.ok(f.evidence.relativeRangeDb >= 6);
  assert.ok(f.evidence.upperRangeDb >= 5);
  assert.ok(f.evidence.lowerRangeDb <= 3);
  assert.ok(f.evidence.transitions >= 4);
  assert.deepEqual(f.evidence.upperBandHz, [2500, 8000]);
});

test("localized recurring variation selects a block within the affected part of the recording", () => {
  const result = scan(8, (t) => ({ upper: t >= 3 && t < 6 ? fluctuation(t) : 12000 }));
  assert.equal(result.totalFindings, 1);
  const [f] = result.findings;
  assert.ok(f.startSeconds >= 2.5 && f.endSeconds <= 6.6);
});

test("steady bright upper energy is not a recurring texture candidate", () => {
  assert.equal(scan(4, () => ({ upper: 90000 })).totalFindings, 0);
});

test("a lone modulated narrow tone is excluded even when its energy varies strongly", () => {
  assert.equal(scan(4, (t) => ({ upper: fluctuation(t), single: true })).totalFindings, 0);
});

test("a concentrated high region in just one of the configured bands is excluded", () => {
  assert.equal(scan(4, (t) => ({ upper: fluctuation(t), singleBand: true })).totalFindings, 0);
});

test("low musical content without appreciable upper energy is not marked", () => {
  assert.equal(scan(4, () => ({ upper: 0 })).totalFindings, 0);
});

test("a globally changing gain level is excluded without a change in spectral balance", () => {
  assert.equal(scan(4, (t) => ({ scale: 1 + 8 * (1 + Math.sin(2 * Math.PI * 3 * t)) })).totalFindings, 0);
});

test("strong fluctuations in the lower-band reference suppress the candidate", () => {
  assert.equal(scan(4, (t) => ({
    lower: 30000 + 150000 * (1 + Math.sin(2 * Math.PI * 2 * t)),
    upper: fluctuation(t),
  })).totalFindings, 0);
});

test("a single bright burst or level step is insufficient", () => {
  for (const fixture of [
    (t) => ({ upper: t > 1.4 && t < 1.75 ? 60000 : 5000 }),
    (t) => ({ upper: t > 1.4 ? 60000 : 5000 }),
  ]) assert.equal(scan(4, fixture).totalFindings, 0);
});

test("recurring isolated high accents separated by ineligible windows are not a continuous candidate", () => {
  assert.equal(scan(4, (t) => ({ upper: Math.sin(2 * Math.PI * 3 * t) > 0.7 ? 70000 : 0 })).totalFindings, 0);
});

test("quiet upper energy and quiet recordings fail the absolute energy floors", () => {
  assert.equal(scan(4, (t) => ({ upper: fluctuation(t), scale: 1e-5 })).totalFindings, 0);
  assert.equal(scan(4, (t) => ({ upper: fluctuation(t) * 0.001 })).totalFindings, 0);
});

test("high-only spectral changes without a meaningful lower-frequency reference are excluded", () => {
  assert.equal(scan(4, (t) => ({ upper: fluctuation(t), lower: 0 })).totalFindings, 0);
});

test("one affected stereo channel is reported without averaging channels", () => {
  const result = scan(4, (t, ch) => ({ upper: ch === 1 ? fluctuation(t) : 12000 }), { numberOfChannels: 2 });
  assert.equal(result.totalFindings, 1);
  assert.deepEqual(result.findings[0].evidence.affectedChannels, [2]);
  assert.equal(result.findings[0].evidence.measuredChannel, 2);
});

test("both qualifying stereo channels give one candidate and list both channel identities", () => {
  const result = scan(4, (t) => ({ upper: fluctuation(t) }), { numberOfChannels: 2 });
  assert.equal(result.totalFindings, 1);
  assert.deepEqual(result.findings[0].evidence.affectedChannels, [1, 2]);
});

test("the measured evidence identifies the strongest qualifying channel, not simply the first", () => {
  const stereo = scan(4, (t, ch) => ({ upper: fluctuation(t, 3, ch === 1 ? 20 : 10) }), { numberOfChannels: 2 });
  assert.equal(stereo.totalFindings, 1);
  assert.deepEqual(stereo.findings[0].evidence.affectedChannels, [1, 2]);
  assert.equal(stereo.findings[0].evidence.measuredChannel, 2);
});

test("well-separated supported passages remain distinct; only the best three are retained", () => {
  const result = scan(35, (t) => {
    const group = Math.floor(t / 7);
    return { upper: t % 7 >= 1.5 && t % 7 < 5.2 ? fluctuation(t, 3, 12 + group * 4) : 12000 };
  });
  assert.equal(result.totalFindings, 5);
  assert.equal(result.findings.length, 3);
  assert.equal(result.omittedFindings, 2);
  for (let i = 1; i < result.findings.length; i++) {
    assert.ok(result.findings[i - 1].evidence.relativeRangeDb >= result.findings[i].evidence.relativeRangeDb);
  }
});

test("deterministic evidence including estimated coverage and no inferred clean outcome", () => {
  const result = scan(4.013, (t) => ({ upper: fluctuation(t) }));
  assert.deepEqual(result, scan(4.013, (t) => ({ upper: fluctuation(t) })));
  const frames = Math.round(4.013 * base.sampleRate);
  const windows = Math.floor((frames - base.windowFrames) / base.hopFrames) + 1;
  assert.equal(result.analyzedWindows, windows);
  assert.equal(result.analyzedEndFrame, (windows - 1) * base.hopFrames + base.windowFrames);
  assert.equal(result.unscannedTailFrames, frames - result.analyzedEndFrame);
});

test("silent, insufficient-duration and unsupported-resolution inputs are distinguished", () => {
  const silent = scan(4, () => ({ lower: 0, upper: 0 }));
  assert.equal(silent.status, "not-applicable");
  assert.equal(silent.totalFindings, 0);
  const short = scan(0.5, () => ({ upper: 10000 }));
  assert.equal(short.status, "insufficient-duration");
  assert.equal(short.analyzedWindows, 0);
  const lowRate = scan(4, () => ({ upper: 10000 }), { sampleRate: 16000, windowFrames: 2048, hopFrames: 1024, windowEnergy: 768 });
  assert.equal(lowRate.status, "unsupported-resolution");
  assert.equal(lowRate.analyzedWindows, 0);
  assert.equal(lowRate.unscannedTailFrames, 64000);
});

test("configuration rejects invalid frame size hop count rate channel count and energy", () => {
  for (const invalid of [
    { sampleRate: NaN }, { windowFrames: 2000 }, { hopFrames: 1 },
    { frameCount: 0 }, { numberOfChannels: 3 }, { windowEnergy: Infinity },
  ]) assert.throws(() => createSpectralTextureScreen({ ...base, frameCount: 176400, ...invalid }), TypeError);
});

test("malformed powers fail closed and cannot publish a partial result", () => {
  for (const invalid of [
    new Float64Array(7), new Float32Array(2049),
    Float64Array.from({ length: 2049 }, (_, i) => i === 2048 ? NaN : 1),
    Float64Array.from({ length: 2049 }, (_, i) => i === 700 ? -1 : 1),
  ]) {
    const screen = createSpectralTextureScreen({ ...base, frameCount: 176400 });
    assert.throws(() => screen.observe(0, 0, invalid), TypeError);
    assert.throws(() => screen.finish(), /partial/);
  }
});

test("out-of-order channels, skipped windows and premature completion fail closed", () => {
  const config = { ...base, frameCount: 176400, numberOfChannels: 2 };
  for (const action of [
    (s) => s.observe(0, 1, rawPower()),
    (s) => s.observe(base.hopFrames, 0, rawPower()),
    (s) => { s.observe(0, 0, rawPower()); s.finish(); },
    (s) => s.finish(),
  ]) {
    const screen = createSpectralTextureScreen(config);
    assert.throws(() => action(screen));
    assert.throws(() => screen.finish(), /partial/);
  }
});

test("reused FFT storage is not mutated or retained by the reducer", () => {
  const result = scan(4, (t) => rawPower({ upper: fluctuation(t) }));
  const cfg = { ...base, frameCount: 176400 };
  const screen = createSpectralTextureScreen(cfg);
  const reusable = new Float64Array(2049);
  const windows = Math.floor((cfg.frameCount - cfg.windowFrames) / cfg.hopFrames) + 1;
  for (let i = 0; i < windows; i++) {
    const t = (i * cfg.hopFrames + cfg.windowFrames / 2) / cfg.sampleRate;
    const source = rawPower({ upper: fluctuation(t) });
    reusable.set(source);
    screen.observe(i * cfg.hopFrames, 0, reusable);
    assert.deepEqual(reusable, source);
    reusable.fill(0);
  }
  assert.deepEqual(screen.finish(), result);
  assert.throws(() => screen.finish(), /repeated/);
  assert.throws(() => screen.observe(0, 0, reusable), /not accepting/);
});

test("a deliberately modulated broad texture also triggers the rule; wording stays conditional", () => {
  const f = scan(4, (t) => ({ upper: fluctuation(t) })).findings[0];
  assert.match(f.rationale, /intentional instruments/);
  assert.match(f.rationale, /does not identify an AI artifact/);
  assert.match(f.nextAction, /^If the brightness feels distracting/);
  assert.match(f.nextAction, /rather than cutting the entire mix/);
  assert.match(f.listeningCheck, /without dulling/);
  assert.equal("confidence" in f, false);
  assert.equal("severity" in f, false);
});

test("common higher decoded rates retain band definitions and bounded timing", () => {
  const result = scan(4, (t) => ({ upper: fluctuation(t) }), {
    sampleRate: 48000, windowFrames: 4096, hopFrames: 2048,
  });
  assert.equal(result.totalFindings, 1);
  assert.deepEqual(result.findings[0].evidence.upperBandHz, [2500, 8000]);
  assert.ok(result.findings[0].endSeconds - result.findings[0].startSeconds < 1.8);
});
