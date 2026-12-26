// Exploratory, bounded screening for repeated upper-band energy variation.
// The rule is not a shimmer, vocal-artifact, or AI-source classifier.
// Consume one channel spectrum at a time from the existing Hann FFT.
const UPPER_BANDS = [[2500, 4000], [4000, 6000], [6000, 8000]];
const LOW_BAND = [100, 1500];
const MIN_CENTER_SPAN_SECONDS = 1.5;
const MIN_UPPER_RMS = 0.004;
const MIN_LOWER_RMS = 0.015;
const MIN_UPPER_SHARE = 0.015;
const MIN_LOWER_SHARE = 0.08;
const MIN_DISTRIBUTED_BAND_SHARE = 0.12;
const MAX_THREE_BIN_SHARE = 0.35;
const MIN_RELATIVE_RANGE_DB = 6;
const MIN_UPPER_RANGE_DB = 5;
const MAX_LOWER_RANGE_DB = 3;
const MIN_TRANSITIONS = 4;
const MAX_FINDINGS = 3;

function rangeDb(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const low = sorted[Math.floor(0.1 * (sorted.length - 1))];
  const high = sorted[Math.floor(0.9 * (sorted.length - 1))];
  return { low, high, span: high - low };
}

function transitionCount(values, low, high) {
  const lowEdge = low + (high - low) * 0.25;
  const highEdge = high - (high - low) * 0.25;
  let previous = null;
  let count = 0;
  for (const value of values) {
    const next = value <= lowEdge ? "low" : value >= highEdge ? "high" : null;
    if (!next) continue;
    if (previous && next !== previous) count++;
    previous = next;
  }
  return count;
}

// power uses one-sided unnormalised FFT magnitude-squared values. As in
// spectralAudioFindings, the Nyquist bin is already half-weighted; DC is
// excluded. The caller may reuse the input array immediately after this call.
function measure(power, rate, size, windowEnergy) {
  if (!(power instanceof Float64Array) || power.length !== size / 2 + 1) {
    throw new TypeError("Invalid texture spectrum");
  }
  const binHz = rate / size;
  let total = 0, lower = 0, upper = 0, largestThree = 0;
  const bands = [0, 0, 0];
  const minBin = Math.ceil(UPPER_BANDS[0][0] / binHz);
  const maxBin = Math.ceil(UPPER_BANDS[2][1] / binHz) - 1;
  for (let k = 0; k < power.length; k++) {
    const value = power[k];
    if (!Number.isFinite(value) || value < 0) throw new TypeError("Invalid texture spectral energy");
    if (k === 0) continue;
    total += value;
    const hz = k * binHz;
    if (hz >= LOW_BAND[0] && hz < LOW_BAND[1]) lower += value;
    if (k >= minBin && k <= maxBin) {
      upper += value;
      const band = hz < UPPER_BANDS[0][1] ? 0 : hz < UPPER_BANDS[1][1] ? 1 : 2;
      bands[band] += value;
      const three = value + (k > minBin ? power[k - 1] : 0) +
        (k < maxBin ? power[k + 1] : 0);
      largestThree = Math.max(largestThree, three);
    }
  }
  if (!Number.isFinite(total)) throw new TypeError("Invalid accumulated spectral energy");
  if (total <= 0 || lower <= 0 || upper <= 0) return { hasSignal: total > 0, eligible: false };
  const factor = 2 / (size * windowEnergy);
  const upperRms = Math.sqrt(upper * factor);
  const lowerRms = Math.sqrt(lower * factor);
  const spread = bands.filter((value) => value / upper >= MIN_DISTRIBUTED_BAND_SHARE).length;
  const eligible = upperRms >= MIN_UPPER_RMS && lowerRms >= MIN_LOWER_RMS &&
    upper / total >= MIN_UPPER_SHARE && lower / total >= MIN_LOWER_SHARE &&
    spread >= 2 && largestThree / upper <= MAX_THREE_BIN_SHARE;
  if (!eligible) return { hasSignal: true, eligible: false };
  return {
    hasSignal: true, eligible: true,
    relativeDb: 10 * (Math.log10(upper) - Math.log10(lower)),
    upperDb: 20 * Math.log10(upperRms),
    lowerDb: 20 * Math.log10(lowerRms),
    upperShare: upper / total,
    threeBinShare: largestThree / upper,
  };
}

function evaluateChannel(rows) {
  // Require continuous evidence. An isolated bright burst or dropout cannot
  // qualify merely because it causes a large change in one window.
  if (rows.some((row) => !row.eligible)) return null;
  const relative = rows.map((row) => row.relativeDb);
  const relativeRange = rangeDb(relative);
  const upperRange = rangeDb(rows.map((row) => row.upperDb));
  const lowerRange = rangeDb(rows.map((row) => row.lowerDb));
  if (relativeRange.span < MIN_RELATIVE_RANGE_DB ||
      upperRange.span < MIN_UPPER_RANGE_DB || lowerRange.span > MAX_LOWER_RANGE_DB) return null;
  const transitions = transitionCount(relative, relativeRange.low, relativeRange.high);
  if (transitions < MIN_TRANSITIONS) return null;
  return {
    relativeRangeDb: relativeRange.span,
    upperRangeDb: upperRange.span,
    lowerRangeDb: lowerRange.span,
    transitions,
    meanUpperEnergyShare: rows.reduce((sum, row) => sum + row.upperShare, 0) / rows.length,
    meanThreeBinShare: rows.reduce((sum, row) => sum + row.threeBinShare, 0) / rows.length,
  };
}

function stronger(a, b) {
  return b.evidence.relativeRangeDb - a.evidence.relativeRangeDb ||
    b.evidence.transitions - a.evidence.transitions ||
    a.startFrame - b.startFrame || a.evidence.measuredChannel - b.evidence.measuredChannel;
}

function makeFinding(start, end, rate, blockWindows, metrics, measuredChannel, channels) {
  return {
    kind: "fluctuating-upper-band-energy",
    startFrame: start,
    endFrameExclusive: end,
    startSeconds: start / rate,
    endSeconds: end / rate,
    evidence: {
      ...metrics,
      lowerBandHz: [...LOW_BAND],
      upperBandHz: [UPPER_BANDS[0][0], UPPER_BANDS[2][1]],
      supportingWindows: blockWindows,
      measuredChannel,
      affectedChannels: channels,
    },
    title: "Listen for uneven shimmer or brightness",
    rationale: "Upper-frequency energy repeatedly changes against a steadier lower-frequency bed. This can come from intentional instruments, percussion, vocal articulation or effects; it does not identify an AI artifact or locate a particular stem.",
    nextAction: "If the brightness feels distracting, isolate contributing layers if available. Try a gentle dynamic EQ or de-esser on the affected sound, targeting the audible area rather than cutting the entire mix. Compare at similar loudness and preserve intentional brightness.",
    listeningCheck: "Does the change reduce distracting shimmer without dulling the performance or softening intended transients?",
  };
}

/**
 * Streaming reducer for existing Hann FFT powers. No PCM, FFT arrays, or
 * per-window measurements are returned. At most a short rolling block of
 * scalar metrics is retained. This cannot establish perceptual accuracy.
 * The existing scanner must finish or abort before publishing any result.
 */
export function createSpectralTextureScreen({
  sampleRate: rate, windowFrames: size, hopFrames: hop, frameCount: length,
  numberOfChannels: channels, windowEnergy,
}) {
  if (!Number.isSafeInteger(rate) || rate < 8000 || rate > 192000 ||
      !Number.isSafeInteger(size) || size < 128 || size > 32768 ||
      !Number.isInteger(Math.log2(size)) ||
      !Number.isSafeInteger(hop) || hop !== size / 2 ||
      !Number.isSafeInteger(length) || length < 1 ||
      !Number.isSafeInteger(channels) || channels < 1 || channels > 2 ||
      !Number.isFinite(windowEnergy) || windowEnergy <= 0 || windowEnergy > size) {
    throw new TypeError("Invalid texture screening configuration");
  }

  const expectedWindows = length < size ? 0 : Math.floor((length - size) / hop) + 1;
  const blockWindows = Math.ceil(MIN_CENTER_SPAN_SECONDS * rate / hop) + 1;
  const stride = Math.max(1, Math.floor(blockWindows / 2));
  const initialStatus = rate / 2 < 8500 || rate / size > 100 ? "unsupported-resolution" :
    expectedWindows < blockWindows ? "insufficient-duration" : "ready";
  const findings = [];
  const rows = [];
  let pending = [];
  let observedWindows = 0, evaluatedBlocks = 0, evaluatedEnd = 0;
  let lastEvaluated = -1, totalFindings = 0, hasSignal = false;
  let region = null, failed = false, finished = false;

  function finishRegion() {
    if (!region) return;
    totalFindings++;
    findings.push(region.best);
    findings.sort(stronger);
    if (findings.length > MAX_FINDINGS) findings.pop();
    region = null;
  }

  function evaluateBlock() {
    const start = (observedWindows - blockWindows) * hop;
    const end = (observedWindows - 1) * hop + size;
    evaluatedBlocks++;
    evaluatedEnd = end;
    lastEvaluated = observedWindows;
    const candidates = [];
    for (let channel = 0; channel < channels; channel++) {
      const metrics = evaluateChannel(rows.map((row) => row[channel]));
      if (metrics) candidates.push({ channel: channel + 1, metrics });
    }
    if (!candidates.length) {
      finishRegion();
      return;
    }
    candidates.sort((a, b) => b.metrics.relativeRangeDb - a.metrics.relativeRangeDb ||
      b.metrics.transitions - a.metrics.transitions || a.channel - b.channel);
    const best = makeFinding(start, end, rate, blockWindows, candidates[0].metrics, candidates[0].channel,
      candidates.map((candidate) => candidate.channel).sort((a, b) => a - b));
    // Consecutive overlapping supported blocks belong to one review region.
    // Keep the strongest single block, not an unbounded multi-minute interval.
    if (region && start >= region.end) finishRegion();
    if (!region) region = { end, best };
    else {
      region.end = end;
      if (stronger(best, region.best) < 0) region.best = best;
    }
  }

  return {
    shouldObserve: initialStatus === "ready",
    observe(startFrame, channel, power) {
      if (failed || finished || initialStatus !== "ready") throw new Error("Texture screen is not accepting windows");
      try {
        if (observedWindows >= expectedWindows || startFrame !== observedWindows * hop ||
            channel !== pending.length) throw new Error("Texture windows must be contiguous and channel-ordered");
        const metrics = measure(power, rate, size, windowEnergy);
        hasSignal ||= metrics.hasSignal;
        pending.push(metrics);
        if (pending.length === channels) {
          rows.push(pending);
          pending = [];
          observedWindows++;
          if (rows.length > blockWindows) rows.shift();
          if (rows.length === blockWindows &&
              (lastEvaluated === -1 || observedWindows - lastEvaluated >= stride)) evaluateBlock();
        }
      } catch (error) {
        failed = true;
        throw error;
      }
    },
    finish() {
      if (failed || finished) throw new Error("Texture screen cannot publish a partial or repeated result");
      if (initialStatus === "ready" && (observedWindows !== expectedWindows || pending.length)) {
        failed = true;
        throw new Error("Texture screen has incomplete spectral coverage");
      }
      if (initialStatus === "ready" && lastEvaluated !== observedWindows) evaluateBlock();
      finishRegion();
      finished = true;
      return {
        status: initialStatus !== "ready" ? initialStatus : hasSignal ? "ready" : "not-applicable",
        rule: "fluctuating-upper-band-energy-v1",
        sampleRate: rate,
        durationSeconds: length / rate,
        analyzedWindows: observedWindows,
        evaluatedBlocks,
        analyzedEndFrame: evaluatedEnd,
        unscannedTailFrames: length - evaluatedEnd,
        totalFindings,
        omittedFindings: totalFindings - findings.length,
        findings,
        config: {
          lowerBandHz: [...LOW_BAND],
          upperBandsHz: UPPER_BANDS.map((band) => [...band]),
          minCenterSpanSeconds: MIN_CENTER_SPAN_SECONDS,
          minRelativeRangeDb: MIN_RELATIVE_RANGE_DB,
          minUpperRangeDb: MIN_UPPER_RANGE_DB,
          maxLowerRangeDb: MAX_LOWER_RANGE_DB,
          minUpperRms: MIN_UPPER_RMS,
          minLowerRms: MIN_LOWER_RMS,
          minUpperShare: MIN_UPPER_SHARE,
          minLowerShare: MIN_LOWER_SHARE,
          minDistributedBandShare: MIN_DISTRIBUTED_BAND_SHARE,
          maxThreeBinShare: MAX_THREE_BIN_SHARE,
          minTransitions: MIN_TRANSITIONS,
          maxRetained: MAX_FINDINGS,
          windowFrames: size, hopFrames: hop, blockWindows,
        },
      };
    },
  };
}
