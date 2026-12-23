import test from "node:test";
import assert from "node:assert/strict";
import { scanSpectralAudioFindings } from "../src/analysis/spectralAudioFindings.js";

const defaultRate = 8000;
const noYield = async () => {};
const tone = (hz, t, amplitude) => amplitude * Math.sin(2 * Math.PI * hz * t);
const bed = (t) => tone(213, t, 0.20) + tone(371, t, 0.12);
const render = (seconds, signal, rate = defaultRate) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => signal(i / rate, i));
const buffer = (channels, rate = defaultRate) => ({
  sampleRate: rate,
  numberOfChannels: channels.length,
  length: channels[0].length,
  getChannelData: (channel) => channels[channel],
});
const scan = (channels, rate = defaultRate, options = {}) =>
  scanSpectralAudioFindings(buffer(channels, rate), { yieldControl: noYield, ...options });
const ringing = (seconds = 2, frequency = 2670, amplitude = 0.12, rate = defaultRate, start = 0.5, end = 1.5) =>
  render(seconds, (t) => bed(t) + (t >= start && t < end ? tone(frequency, t, amplitude) : 0), rate);
function close(value, target, tolerance) {
  assert.ok(Math.abs(value - target) <= tolerance, `${value} not within ${tolerance} of ${target}`);
}

test("a mixed signal with a sustained isolated high tone produces a localized listening candidate", async () => {
  const result = await scan([ringing()]);
  assert.equal(result.status, "ready");
  assert.equal(result.rule, "persistent-narrowband-tone-v1");
  assert.equal(result.totalFindings, 1);
  const [finding] = result.findings;
  assert.equal(finding.kind, "persistent-narrowband-tone");
  close(finding.startSeconds, 0.5, 0.10);
  close(finding.endSeconds, 1.5, 0.10);
  close(finding.evidence.estimatedFrequencyHz, 2670, 8);
  assert.ok(finding.evidence.frequencyLowHz <= 2670);
  assert.ok(finding.evidence.frequencyHighHz >= 2670);
  assert.ok(finding.evidence.supportedCenterSpanSeconds >= 0.35);
  close(finding.startFrame / defaultRate, finding.startSeconds, 1e-12);
  close(finding.endFrameExclusive / defaultRate, finding.endSeconds, 1e-12);
});

test("frequency interpolation and measured band RMS remain accurate for a non-bin-centered tone at 44100 Hz", async () => {
  const rate = 44100;
  const result = await scan([ringing(1.4, 3164.7, 0.12, rate, 0.3, 1.2)], rate);
  assert.equal(result.totalFindings, 1);
  const evidence = result.findings[0].evidence;
  close(evidence.estimatedFrequencyHz, 3164.7, 2);
  close(evidence.meanBandRms, 0.12 / Math.SQRT2, 0.012);
  close(evidence.meanBandEnergyShare, 0.12 ** 2 / (0.20 ** 2 + 0.12 ** 2 + 0.12 ** 2), 0.05);
  assert.equal(evidence.binWidthHz, rate / evidence.windowFrames);
});

test("the correction names the frequency and remains conditional on listening", async () => {
  const [finding] = (await scan([ringing()])).findings;
  assert.match(finding.rationale, /may be intentional musical tone/);
  assert.match(finding.rationale, /does not identify metallic artifacts or establish AI origin/);
  assert.match(finding.nextAction, /2670 Hz/);
  assert.match(finding.nextAction, /If you hear unwanted ringing/);
  assert.match(finding.nextAction, /bypass at similar loudness/);
  assert.match(finding.listeningCheck, /without dulling the intended instrument or vocal/);
});

test("ordinary low musical content does not trigger localized ringing", async () => {
  const result = await scan([render(2, bed)]);
  assert.equal(result.status, "ready");
  assert.equal(result.totalFindings, 0);
});

test("an isolated intentional sine lacks the required lower-band context", async () => {
  const result = await scan([render(2, (t) => tone(2500, t, 0.4))]);
  assert.equal(result.totalFindings, 0);
});

test("a bright harmonic instrument with supporting lower harmonics is suppressed", async () => {
  const result = await scan([render(2, (t) =>
    tone(600, t, 0.23) + tone(1200, t, 0.18) + tone(1800, t, 0.10) + tone(2400, t, 0.25))]);
  assert.equal(result.totalFindings, 0);
});

test("broad high-frequency noise over lower musical content does not produce a narrow tone", async () => {
  let state = 1234567;
  const audio = render(2, (t) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return bed(t) + ((state / 4294967296) * 2 - 1) * 0.25;
  });
  assert.equal((await scan([audio])).totalFindings, 0);
});

test("a short bright burst cannot meet the persistence threshold", async () => {
  assert.equal((await scan([ringing(2, 2670, 0.20, defaultRate, 0.7, 0.84)])).totalFindings, 0);
});

test("a rapidly moving spectral tone is not one stationary resonance", async () => {
  const moving = render(2, (t) => bed(t) + 0.15 * Math.sin(2 * Math.PI * (1700 * t + 420 * t * t)));
  assert.equal((await scan([moving])).totalFindings, 0);
});

test("narrow energy below the relative threshold is not flagged", async () => {
  assert.equal((await scan([ringing(2, 2670, 0.02)])).totalFindings, 0);
});

test("a quiet mix meeting relative criteria still needs sufficient absolute narrow-band RMS", async () => {
  const quiet = Float32Array.from(ringing(), (value) => value * 0.03);
  assert.equal((await scan([quiet])).totalFindings, 0);
});

test("frequency above the configured 8 kHz band is excluded at 48 kHz", async () => {
  assert.equal((await scan([ringing(1.6, 9000, 0.12, 48000, 0.2, 1.4)], 48000)).totalFindings, 0);
});

test("anti-phase stereo still produces one localized candidate, not cancellation or duplicate findings", async () => {
  const left = ringing();
  const right = Float32Array.from(left, (value) => -value);
  const result = await scan([left, right]);
  assert.equal(result.totalFindings, 1);
  assert.deepEqual(result.findings[0].evidence.affectedChannels, [1, 2]);
});

test("a candidate present only in the right channel is attributed to that channel", async () => {
  const result = await scan([render(2, bed), ringing()]);
  assert.equal(result.totalFindings, 1);
  assert.deepEqual(result.findings[0].evidence.affectedChannels, [2]);
});

test("separated passages remain distinct and the retained list is bounded and ranked by measured share", async () => {
  const starts = [0.3, 1.6, 2.9, 4.2, 5.5];
  const amplitudes = [0.11, 0.16, 0.13, 0.19, 0.14];
  const audio = render(6.7, (t) => {
    const index = starts.findIndex((start) => t >= start && t < start + 0.85);
    return bed(t) + (index < 0 ? 0 : tone(2670, t, amplitudes[index]));
  });
  const result = await scan([audio]);
  assert.equal(result.totalFindings, 5);
  assert.equal(result.findings.length, 3);
  assert.equal(result.omittedFindings, 2);
  const shares = result.findings.map((finding) => finding.evidence.meanBandEnergyShare);
  assert.deepEqual(shares, shares.slice().sort((a, b) => b - a));
  close(result.findings[0].startSeconds, 4.2, 0.10);
});

test("two distinct persistent frequencies in consecutive passages are not merged", async () => {
  const audio = render(2.6, (t) => bed(t) + (t >= 0.3 && t < 1.3 ? tone(2670, t, 0.14) :
    t >= 1.3 && t < 2.3 ? tone(3120, t, 0.14) : 0));
  const result = await scan([audio]);
  assert.equal(result.totalFindings, 2);
  const frequencies = result.findings.map((finding) => finding.evidence.estimatedFrequencyHz).sort((a, b) => a - b);
  close(frequencies[0], 2670, 8);
  close(frequencies[1], 3120, 8);
});

test("silence and too-short recordings are explicitly not completed spectral screens", async () => {
  assert.equal((await scan([new Float32Array(defaultRate)])).status, "not-applicable");
  const short = await scan([render(0.12, bed)]);
  assert.equal(short.status, "insufficient-duration");
  assert.equal(short.analyzedWindows, 0);
  assert.equal(short.findings.length, 0);
});

test("coverage identifies the exact unanalyzed tail instead of claiming a whole-file clean scan", async () => {
  const audio = render(2.013, bed);
  const result = await scan([audio]);
  assert.equal(result.status, "ready");
  assert.equal(result.analyzedEndFrame + result.unscannedTailFrames, audio.length);
  assert.ok(result.unscannedTailFrames < result.config.hopFrames);
  assert.equal(result.analyzedEndFrame, (result.analyzedWindows - 1) * result.config.hopFrames + result.config.windowFrames);
});

test("invalid decoded shapes and unsupported channel/rate configurations fail closed", async () => {
  const good = render(1, bed);
  await assert.rejects(scan([good, new Float32Array(5)]), /Invalid decoded spectral input/);
  await assert.rejects(scanSpectralAudioFindings({ sampleRate: 48000, numberOfChannels: 3, getChannelData: () => good }), /requires decoded mono or stereo/);
  await assert.rejects(scan([good], 1000), /requires decoded mono or stereo/);
  await assert.rejects(scanSpectralAudioFindings({ ...buffer([good]), length: 1 }), /Invalid decoded spectral input/);
});

test("nonfinite samples in the unanalyzed tail reject the entire result", async () => {
  const audio = render(2.013, bed);
  audio[audio.length - 1] = NaN;
  await assert.rejects(scan([audio]), /Non-finite decoded sample/);
});

test("already aborted scans never read channels", async () => {
  const controller = new AbortController();
  controller.abort();
  let reads = 0;
  await assert.rejects(scanSpectralAudioFindings({
    sampleRate: 8000, numberOfChannels: 1, getChannelData: () => { reads++; return render(1, bed); },
  }, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(reads, 0);
});

test("abort during spectral window processing yields no partial findings", async () => {
  const controller = new AbortController();
  let yields = 0;
  await assert.rejects(scan([ringing(3, 2670, 0.14, defaultRate, 0.1, 2.9)], defaultRate, {
    signal: controller.signal,
    yieldControl: async () => { yields++; controller.abort(); },
  }), { name: "AbortError" });
  assert.equal(yields, 1);
});

test("longer scans yield repeatedly without mutating or retaining PCM", async () => {
  const audio = ringing(5, 2670, 0.12, defaultRate, 0.3, 4.5);
  const original = audio.slice();
  let yields = 0;
  const result = await scan([audio], defaultRate, { yieldControl: async () => { yields++; } });
  assert.ok(yields > 1);
  assert.deepEqual(audio, original);
  assert.equal(result.totalFindings, 1);
  assert.ok(!JSON.stringify(result).includes("getChannelData"));
  assert.ok(!Object.values(result).includes(audio));
});

test("abort during long-input validation prevents any spectral result", async () => {
  const controller = new AbortController();
  const audio = new Float32Array(131073).fill(0.1);
  let yields = 0;
  await assert.rejects(scan([audio], defaultRate, {
    signal: controller.signal,
    yieldControl: async () => { yields++; controller.abort(); },
  }), { name: "AbortError" });
  assert.equal(yields, 1);
});

test("the actual frequency coverage is bounded below Nyquist at lower decoded rates", async () => {
  const audio = ringing(2, 3900, 0.12);
  const result = await scan([audio]);
  assert.equal(result.totalFindings, 0);
  assert.ok(result.config.maxFrequencyHz < defaultRate / 2);
  close(result.config.maxFrequencyHz, 3796.875, 1e-10);
});

test("results are deterministic across repeated scans and exact stereo channel ordering", async () => {
  const channels = [ringing(), ringing()];
  const first = await scan(channels);
  const second = await scan(channels);
  assert.deepEqual(second, first);
  assert.equal(first.totalFindings, 1);
  assert.deepEqual(first.findings[0].evidence.affectedChannels, [1, 2]);
});
