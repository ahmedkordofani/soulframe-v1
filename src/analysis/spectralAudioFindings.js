// Conservative screening of localized, persistent narrowband tonal energy.
// This is an exploratory signal rule, not a trained artifact classifier.
import { createSpectralTextureScreen } from "./spectralTextureFindings.js";

const textureFindingsBySpectralResult = new WeakMap();

export function getSpectralTextureFindings(result) {
  return textureFindingsBySpectralResult.get(result) ?? null;
}

const MIN_HZ = 1500;
const MAX_HZ = 8000;
const MIN_PERSISTENCE_SECONDS = 0.35;
const MIN_BAND_SHARE = 0.12;
const MAX_BAND_SHARE = 0.70;
const MIN_LOW_SHARE = 0.12;
const MIN_BAND_RMS = 0.008;
const MIN_PROMINENCE_DB = 15;
const MAX_FINDINGS = 3;
const WINDOWS_PER_YIELD = 16;
const VALIDATION_CHUNK = 131072;

function assertNotAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("Spectral audio scan aborted");
    error.name = "AbortError";
    throw error;
  }
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function readChannels(buffer) {
  const rate = buffer?.sampleRate;
  const count = buffer?.numberOfChannels;
  if (!Number.isSafeInteger(rate) || rate < 8000 || rate > 192000 ||
      !Number.isSafeInteger(count) || count < 1 || count > 2 ||
      typeof buffer.getChannelData !== "function") {
    throw new TypeError("Spectral screening requires decoded mono or stereo PCM at 8–192 kHz");
  }
  const channels = Array.from({ length: count }, (_, i) => buffer.getChannelData(i));
  const length = channels[0]?.length;
  if (!Number.isSafeInteger(length) || length < 1 ||
      channels.some((channel) => !(channel instanceof Float32Array) || channel.length !== length) ||
      (buffer.length !== undefined && buffer.length !== length)) {
    throw new TypeError("Invalid decoded spectral input");
  }
  return { rate, count, channels, length };
}

function makeSpectrum(size) {
  const half = size / 2;
  const bits = Math.log2(size);
  const reversed = new Uint32Array(size);
  const window = new Float64Array(size);
  const cos = new Float64Array(half);
  const sin = new Float64Array(half);
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  const power = new Float64Array(half + 1);
  let windowEnergy = 0;
  for (let i = 0; i < size; i++) {
    reversed[i] = i === 0 ? 0 : ((reversed[i >> 1] >> 1) | ((i & 1) << (bits - 1)));
    window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
    windowEnergy += window[i] ** 2;
  }
  for (let i = 0; i < half; i++) {
    cos[i] = Math.cos(-2 * Math.PI * i / size);
    sin[i] = Math.sin(-2 * Math.PI * i / size);
  }
  return {
    windowEnergy,
    measure(samples, start) {
      for (let i = 0; i < size; i++) {
        real[reversed[i]] = samples[start + i] * window[i];
        imag[reversed[i]] = 0;
      }
      for (let span = 2; span <= size; span *= 2) {
        const step = size / span;
        const mid = span / 2;
        for (let startBin = 0; startBin < size; startBin += span) {
          for (let j = 0; j < mid; j++) {
            const a = startBin + j;
            const b = a + mid;
            const index = j * step;
            const re = real[b] * cos[index] - imag[b] * sin[index];
            const im = real[b] * sin[index] + imag[b] * cos[index];
            real[b] = real[a] - re;
            imag[b] = imag[a] - im;
            real[a] += re;
            imag[a] += im;
          }
        }
      }
      for (let k = 0; k <= half; k++) {
        power[k] = real[k] ** 2 + imag[k] ** 2;
      }
      // Positive-frequency energy uses half-weight at the unpaired Nyquist bin.
      power[half] *= 0.5;
      return power;
    },
  };
}

function bandPower(power, center, radius) {
  let sum = 0;
  for (let k = Math.max(1, center - radius); k <= Math.min(power.length - 1, center + radius); k++) {
    sum += power[k];
  }
  return sum;
}

function frequencyBin(power, k) {
  const left = Math.log(Math.max(power[k - 1], Number.MIN_VALUE));
  const center = Math.log(Math.max(power[k], Number.MIN_VALUE));
  const right = Math.log(Math.max(power[k + 1], Number.MIN_VALUE));
  const divisor = left - 2 * center + right;
  const offset = divisor < 0 ? 0.5 * (left - right) / divisor : 0;
  return k + Math.max(-0.5, Math.min(0.5, offset));
}

// Suppress peaks with strong supporting lower fundamental and an additional
// harmonic. This intentionally sacrifices sensitivity to avoid some false
// positives from harmonically related instruments; it cannot classify timbre.
function hasHarmonicSupport(power, peak, total) {
  for (let n = 2; n <= 6; n++) {
    const fundamental = peak / n;
    if (fundamental < 4) continue;
    const other = n === 2 ? 3 * fundamental : 2 * fundamental;
    if (other + 2 >= power.length || Math.abs(other - peak) <= 4) continue;
    if (bandPower(power, Math.round(fundamental), 2) / total >= 0.05 &&
        bandPower(power, Math.round(other), 2) / total >= 0.015) {
      return true;
    }
  }
  return false;
}

function strongestPeak(power, size, windowEnergy, rate) {
  const binHz = rate / size;
  const last = power.length - 1;
  const lowEnd = Math.min(last, Math.floor(1000 / binHz));
  let total = 0;
  let low = 0;
  for (let k = 1; k <= last; k++) {
    total += power[k];
    if (k <= lowEnd) low += power[k];
  }
  if (total <= 0 || low / total < MIN_LOW_SHARE) return null;
  const firstCandidate = Math.max(13, Math.ceil(MIN_HZ / binHz));
  const lastCandidate = Math.min(last - 13, Math.floor(MAX_HZ / binHz));
  let best = null;
  for (let k = firstCandidate; k <= lastCandidate; k++) {
    if (power[k] <= power[k - 1] || power[k] < power[k + 1]) continue;
    // Include the central three bins to account for a Hann-windowed tone's main lobe.
    const narrowPower = bandPower(power, k, 1);
    const share = narrowPower / total;
    if (share < MIN_BAND_SHARE || share > MAX_BAND_SHARE) continue;
    const rms = Math.sqrt(2 * narrowPower / (size * windowEnergy));
    if (rms < MIN_BAND_RMS) continue;
    let nearby = 0;
    for (let offset = 4; offset <= 12; offset++) {
      nearby += power[k - offset] + power[k + offset];
    }
    const prominenceDb = 10 * Math.log10(narrowPower / Math.max(nearby / 6, narrowPower * 1e-12));
    if (prominenceDb < MIN_PROMINENCE_DB) continue;
    const peak = frequencyBin(power, k);
    const hz = peak * binHz;
    if (hz < MIN_HZ || hz > Math.min(MAX_HZ, (last - 13) * binHz) || hasHarmonicSupport(power, peak, total)) continue;
    if (!best || share > best.share) best = { peak, hz, share, rms, prominenceDb };
  }
  return best;
}

function rank(a, b) {
  return b.evidence.meanBandEnergyShare - a.evidence.meanBandEnergyShare ||
    b.evidence.supportedCenterSpanSeconds - a.evidence.supportedCenterSpanSeconds ||
    a.startFrame - b.startFrame ||
    a.evidence.estimatedFrequencyHz - b.evidence.estimatedFrequencyHz;
}

function makeFinding(region, rate, size, hop) {
  const frequency = region.hzSum / region.windows;
  const binHz = rate / size;
  const displayHz = Math.round(frequency / 10) * 10;
  return {
    kind: "persistent-narrowband-tone",
    startFrame: region.start,
    endFrameExclusive: region.last + size,
    startSeconds: region.start / rate,
    endSeconds: (region.last + size) / rate,
    evidence: {
      estimatedFrequencyHz: frequency,
      frequencyLowHz: Math.max(0, region.minHz - binHz),
      frequencyHighHz: Math.min(rate / 2, region.maxHz + binHz),
      binWidthHz: binHz,
      windowFrames: size,
      hopFrames: hop,
      supportingWindows: region.windows,
      supportedCenterSpanSeconds: (region.last - region.start) / rate,
      meanBandEnergyShare: region.shareSum / region.windows,
      meanBandRms: region.rmsSum / region.windows,
      meanLocalProminenceDb: region.prominenceSum / region.windows,
      affectedChannels: Array.from(region.channels).sort((a, b) => a - b),
    },
    title: "Listen for a persistent narrow ringing tone",
    rationale: "A concentrated high-mid or high-frequency tone persists in the decoded spectrum against lower-frequency content. This may be intentional musical tone; the rule does not identify metallic artifacts or establish AI origin.",
    nextAction: `Listen around ${displayHz} Hz in the marked passage. If you hear unwanted ringing, isolate the affected stem if available and audition a small narrow EQ reduction around that frequency. Compare with bypass at similar loudness and preserve intentional tonal character.`,
    listeningCheck: "Does bypass comparison reveal less unwanted ringing without dulling the intended instrument or vocal?",
  };
}

/**
 * Inspect complete overlapping Hann windows of the already-decoded PCM.
 * At most one dominant candidate per window (across channels) is tracked.
 * Intervals are window-supported estimates, not exact artifact boundaries.
 * Thresholds are conservative engineering choices, not perceptual validation.
 * Input arrays are neither mutated nor retained in the result.
 */
export async function scanSpectralAudioFindings(
  audioBuffer,
  {
    signal,
    yieldControl = yieldToEventLoop,
    textureScreenFactory = createSpectralTextureScreen,
  } = {},
) {
  assertNotAborted(signal);
  const { rate, channels, length } = readChannels(audioBuffer);
  let hasSignal = false;
  for (let start = 0; start < length; start += VALIDATION_CHUNK) {
    assertNotAborted(signal);
    const end = Math.min(length, start + VALIDATION_CHUNK);
    for (const channel of channels) {
      for (let i = start; i < end; i++) {
        if (!Number.isFinite(channel[i])) throw new TypeError("Non-finite decoded sample");
        if (channel[i] !== 0) hasSignal = true;
      }
    }
    if (end < length) await yieldControl();
  }
  assertNotAborted(signal);
  const size = 2 ** Math.round(Math.log2(rate * 0.085));
  const hop = size / 2;
  const minimumWindows = Math.ceil(MIN_PERSISTENCE_SECONDS * rate / hop) + 1;
  const windows = length < size ? 0 : Math.floor((length - size) / hop) + 1;
  const coverageEnd = windows ? (windows - 1) * hop + size : 0;
  const config = {
    minFrequencyHz: MIN_HZ,
    maxFrequencyHz: Math.min(MAX_HZ, (size / 2 - 13) * rate / size),
    minCenterSpanSeconds: MIN_PERSISTENCE_SECONDS,
    minBandEnergyShare: MIN_BAND_SHARE,
    maxBandEnergyShare: MAX_BAND_SHARE,
    minLowFrequencyEnergyShare: MIN_LOW_SHARE,
    minBandRms: MIN_BAND_RMS,
    minLocalProminenceDb: MIN_PROMINENCE_DB,
    maxRetained: MAX_FINDINGS,
    windowFrames: size,
    hopFrames: hop,
  };
  const findings = [];
  const result = {
    status: !hasSignal ? "not-applicable" : windows < minimumWindows ? "insufficient-duration" : "ready",
    rule: "persistent-narrowband-tone-v1",
    sampleRate: rate,
    durationSeconds: length / rate,
    analyzedWindows: 0,
    analyzedEndFrame: 0,
    unscannedTailFrames: length,
    totalFindings: 0,
    omittedFindings: 0,
    findings,
    config,
  };
  if (result.status !== "ready") {
    textureFindingsBySpectralResult.set(result, { status: result.status });
    return result;
  }
  const spectrum = makeSpectrum(size);
  // Reuse each channel's existing Hann spectrum before its storage is reused.
  // Keep reducer failures independent of the established narrow-tone rule.
  let textureScreen;
  let observeTexture = false;
  let textureResult = { status: "unavailable" };
  try {
    textureScreen = textureScreenFactory({
      sampleRate: rate, windowFrames: size, hopFrames: hop, frameCount: length,
      numberOfChannels: channels.length, windowEnergy: spectrum.windowEnergy,
    });
    observeTexture = textureScreen.shouldObserve;
  } catch {
    textureScreen = null;
  }
  let region = null;

  function finishRegion() {
    if (region && region.windows >= minimumWindows) {
      result.totalFindings++;
      findings.push(makeFinding(region, rate, size, hop));
      findings.sort(rank);
      if (findings.length > MAX_FINDINGS) findings.pop();
    }
    region = null;
  }

  for (let index = 0; index < windows; index++) {
    assertNotAborted(signal);
    const start = index * hop;
    const candidates = [];
    for (let channel = 0; channel < channels.length; channel++) {
      const power = spectrum.measure(channels[channel], start);
      const candidate = strongestPeak(power, size, spectrum.windowEnergy, rate);
      if (candidate) candidates.push({ ...candidate, channel: channel + 1 });
      if (textureScreen && observeTexture) {
        try {
          textureScreen.observe(start, channel, power);
        } catch {
          textureScreen = null;
        }
      }
    }
    candidates.sort((a, b) => b.share - a.share || a.channel - b.channel);
    const best = candidates[0];
    // Anchor relative to the region's first bin: sustained drifts cannot
    // indefinitely accumulate into a supposedly stationary resonance.
    if (!best || (region && Math.abs(best.peak - region.firstBin) > 1)) finishRegion();
    if (best) {
      if (!region) {
        region = {
          start, last: start, firstBin: best.peak, windows: 0,
          minHz: best.hz, maxHz: best.hz, hzSum: 0,
          shareSum: 0, rmsSum: 0, prominenceSum: 0, channels: new Set(),
        };
      }
      region.last = start;
      region.windows++;
      region.minHz = Math.min(region.minHz, best.hz);
      region.maxHz = Math.max(region.maxHz, best.hz);
      region.hzSum += best.hz;
      region.shareSum += best.share;
      region.rmsSum += best.rms;
      region.prominenceSum += best.prominenceDb;
      for (const candidate of candidates) {
        if (Math.abs(candidate.peak - best.peak) <= 1) region.channels.add(candidate.channel);
      }
    }
    if ((index + 1) % WINDOWS_PER_YIELD === 0 && index + 1 < windows) await yieldControl();
  }
  assertNotAborted(signal);
  finishRegion();
  result.analyzedWindows = windows;
  result.analyzedEndFrame = coverageEnd;
  result.unscannedTailFrames = length - coverageEnd;
  result.omittedFindings = result.totalFindings - findings.length;
  if (textureScreen) {
    try {
      textureResult = textureScreen.finish();
    } catch {
      // No partial texture result is published.
    }
  }
  assertNotAborted(signal);
  textureFindingsBySpectralResult.set(result, textureResult);
  return result;
}
