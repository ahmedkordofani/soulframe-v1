import test from "node:test";
import assert from "node:assert/strict";
import { scanLocalizedAudioFindings } from "../src/analysis/localizedAudioFindings.js";

const rate = 8000;
const samples = (length, value = 0.2) => new Float32Array(length).fill(value);
const buffer = (...channels) => ({
  sampleRate: rate,
  numberOfChannels: channels.length,
  length: channels[0]?.length,
  getChannelData: (index) => channels[index],
});
const scan = (...channels) => scanLocalizedAudioFindings(buffer(...channels));

test("clean sine and ordinary isolated zero crossings do not produce findings", async () => {
  const sine = Float32Array.from({ length: rate * 2 }, (_, i) => 0.6 * Math.sin(2 * Math.PI * 440 * i / rate));
  const result = await scan(sine);
  assert.equal(result.status, "ready");
  assert.equal(result.scannedFrames, rate * 2);
  assert.equal(result.durationSeconds, 2);
  assert.deepEqual(result.findings, []);
  assert.equal(result.totalFindings, 0);
});

test("near-ceiling positive and negative samples produce accurate half-open decoded timestamps", async () => {
  const data = samples(rate);
  data[800] = 1; data[801] = -1; data[805] = 1.05;
  const result = await scan(data);
  const [finding] = result.findings;
  assert.equal(result.totalFindings, 1);
  assert.equal(finding.kind, "near-ceiling");
  assert.equal(finding.startFrame, 800);
  assert.equal(finding.endFrameExclusive, 806);
  assert.equal(finding.startSeconds, 0.1);
  assert.equal(finding.endSeconds, 806 / rate);
  assert.deepEqual(finding.evidence, {
    peak: data[805], nearCeilingFrames: 3, nearCeilingSamples: 3, affectedChannels: [1],
  });
});

test("stereo peak evidence counts frames once and samples separately", async () => {
  const left = samples(rate), right = samples(rate);
  left[100] = -1; right[100] = 1; right[101] = 1;
  const [finding] = (await scan(left, right)).findings;
  assert.deepEqual(finding.evidence, {
    peak: 1, nearCeilingFrames: 2, nearCeilingSamples: 3, affectedChannels: [1, 2],
  });
});

test("near-ceiling rule does not flag samples below its explicit threshold", async () => {
  assert.equal((await scan(samples(200, 0.9989))).totalFindings, 0);
  assert.equal((await scan(samples(200, 0.9991))).totalFindings, 1);
});

test("separate peak bursts stay separate and sustained regions are bounded to two seconds", async () => {
  const data = samples(rate * 5);
  data[100] = 1; data[600] = 1;
  data.fill(1, rate, rate * 5);
  const result = await scan(data);
  assert.equal(result.counts["near-ceiling"], 4);
  assert.equal(result.omittedFindings, 1);
  assert.ok(result.findings.every((f) => f.endSeconds - f.startSeconds <= 2));
  assert.deepEqual(result.findings.map((f) => f.startFrame), [rate, rate * 3, 100]);
});

test("brief exact silence bracketed by signal gives the precise possible dropout interval", async () => {
  const data = samples(rate);
  data.fill(0, 1600, 2800);
  const result = await scan(data);
  const [finding] = result.findings;
  assert.equal(finding.kind, "internal-silence");
  assert.equal(finding.startSeconds, 0.2);
  assert.equal(finding.endSeconds, 0.35);
  assert.deepEqual(finding.evidence, { zeroFrames: 1200, channels: 1 });
  assert.equal(result.totalFindings, 1);
});

test("initial silence, trailing silence and entirely silent input do not suggest dropouts", async () => {
  const data = samples(rate);
  data.fill(0, 0, 1000);
  data.fill(0, 6000);
  assert.equal((await scan(data)).totalFindings, 0);
  const silent = await scan(samples(rate, 0), samples(rate, 0));
  assert.equal(silent.status, "silent");
  assert.deepEqual(silent.findings, []);
});

test("zero in only one channel is not all-channel digital silence", async () => {
  const left = samples(rate), right = samples(rate);
  left.fill(0, 1000, 2200);
  assert.equal((await scan(left, right)).totalFindings, 0);
  right.fill(0, 1000, 2200);
  assert.equal((await scan(left, right)).findings[0].evidence.channels, 2);
});

test("very short zero runs, long rests and low nonzero samples do not meet the gap rule", async () => {
  const data = samples(rate * 3);
  data.fill(0, 100, 899);
  data.fill(0, 1600, 9601);
  data.fill(0.00001, 12000, 14000);
  assert.equal((await scan(data)).totalFindings, 0);
});

test("gap requires nearby meaningful signal on both sides", async () => {
  const data = samples(rate, 0.00001);
  data[200] = 0.5;
  data.fill(0, 1000, 2200);
  data[2800] = 0.5;
  assert.equal((await scan(data)).totalFindings, 0);
  data[990] = 0.5; data[2210] = 0.5;
  assert.equal((await scan(data)).totalFindings, 1);
});

test("both gap duration boundaries are included and independently localized", async () => {
  const data = samples(rate * 3);
  data.fill(0, 1000, 1800);
  data.fill(0, 4000, 12000);
  const result = await scan(data);
  assert.equal(result.counts["internal-silence"], 2);
  assert.deepEqual(result.findings.map((f) => f.evidence.zeroFrames), [8000, 800]);
});

test("results are bounded per kind, count omitted regions, and rank ties by time", async () => {
  const data = samples(rate * 6);
  for (let i = 0; i < 5; i++) {
    const start = i * rate;
    data.fill(1, start + 100, start + 100 + i + 1);
    data.fill(0, start + 1000, start + 1900);
  }
  const result = await scan(data);
  assert.deepEqual(result.counts, { "near-ceiling": 5, "internal-silence": 5 });
  assert.equal(result.totalFindings, 10);
  assert.equal(result.omittedFindings, 4);
  assert.equal(result.findings.length, 6);
  assert.deepEqual(result.findings.slice(0, 3).map((f) => f.evidence.nearCeilingFrames), [5, 4, 3]);
  assert.deepEqual(result.findings.slice(3).map((f) => f.startFrame), [1000, 9000, 17000]);
});

test("invalid shapes and non-finite samples reject the entire scan", async () => {
  await assert.rejects(scanLocalizedAudioFindings(null), TypeError);
  await assert.rejects(scan(samples(6), samples(5)), TypeError);
  await assert.rejects(scan(samples(0)), TypeError);
  await assert.rejects(scanLocalizedAudioFindings({ ...buffer(samples(5)), sampleRate: 0 }), TypeError);
  await assert.rejects(scanLocalizedAudioFindings({ ...buffer(samples(5)), length: 4 }), TypeError);
  const data = samples(150000);
  data[2] = 1; data[data.length - 1] = NaN;
  await assert.rejects(scan(data), TypeError);
});

test("already-aborted scans do not access decoded channels", async () => {
  const controller = new AbortController();
  controller.abort();
  const unread = { sampleRate: rate, numberOfChannels: 1, getChannelData() { assert.fail("read after abort"); } };
  await assert.rejects(scanLocalizedAudioFindings(unread, { signal: controller.signal }), { name: "AbortError" });
});

test("long scans yield and abort without returning partial findings", async () => {
  const data = samples(300000);
  data[100] = 1;
  const controller = new AbortController();
  let yields = 0;
  await assert.rejects(scanLocalizedAudioFindings(buffer(data), {
    signal: controller.signal,
    yieldControl: async () => { yields++; controller.abort(); },
  }), { name: "AbortError" });
  assert.equal(yields, 1);
});

test("regions crossing a chunk boundary stay coherent and input is not modified", async () => {
  const data = samples(140000);
  data.fill(1, 131070, 131075);
  data.fill(0, 135000, 136000);
  const before = data.slice();
  const first = await scan(data);
  const second = await scan(data);
  assert.deepEqual(first, second);
  assert.deepEqual(data, before);
  assert.equal(first.findings[0].startFrame, 131070);
  assert.equal(first.findings[0].evidence.nearCeilingFrames, 5);
  assert.equal(first.findings[1].startFrame, 135000);
});

test("each measured candidate carries a conditional correction and a listening check, not a verdict", async () => {
  const data = samples(rate);
  data[100] = 1;
  data.fill(0, 1000, 2200);
  const { findings } = await scan(data);
  assert.equal(findings.length, 2);
  assert.match(findings[0].rationale, /not proof of clipping/);
  assert.match(findings[0].nextAction, /If it sounds distorted/);
  assert.match(findings[0].nextAction, /cannot restore clipped samples/);
  assert.match(findings[1].rationale, /intentional pause/);
  assert.match(findings[1].nextAction, /Preserve intentional silence/);
  assert.ok(findings.every((f) => f.listeningCheck.endsWith("?")));
  assert.ok(findings.every((f) => !("approved" in f) && !("confidence" in f)));
});

test("standard 44100 Hz decoded audio produces timestamps without native-rate assumptions", async () => {
  const sampleRate = 44100;
  const data = samples(sampleRate);
  data[11025] = 1;
  data.fill(0, 22050, 26460);
  const result = await scanLocalizedAudioFindings({ ...buffer(data), sampleRate });
  assert.equal(result.sampleRate, sampleRate);
  assert.equal(result.findings[0].startSeconds, 0.25);
  assert.equal(result.findings[1].startSeconds, 0.5);
  assert.equal(result.findings[1].endSeconds, 0.6);
});

test("all-channel silence can cross a scan chunk boundary without losing either edge", async () => {
  const left = samples(70000), right = samples(70000);
  left.fill(0, 65000, 66000);
  right.fill(0, 65000, 66000);
  const result = await scan(left, right);
  assert.equal(result.totalFindings, 1);
  assert.equal(result.findings[0].startFrame, 65000);
  assert.equal(result.findings[0].endFrameExclusive, 66000);
});
