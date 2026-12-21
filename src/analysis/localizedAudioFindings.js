// Decoded-signal screening, not AI-origin detection or a musical verdict.
// Thresholds are explicit review rules, not empirically calibrated probabilities.
const NEAR_CEILING = 0.999;
const MERGE_SECONDS = 0.05;
const MAX_PEAK_REGION_SECONDS = 2;
const MIN_GAP_SECONDS = 0.1;
const MAX_GAP_SECONDS = 1;
const CONTEXT_SECONDS = 0.02;
const CONTEXT_PEAK = 0.01;
const MAX_PER_KIND = 3;
const CHUNK_SAMPLES = 131072;

const corrections = Object.freeze({
  "near-ceiling": Object.freeze({
    title: "Check for harsh or distorted peaks",
    rationale: "Decoded samples in this passage approach or exceed full scale. This indicates potential peak problems, not proof of clipping or audible distortion.",
    nextAction: "Listen to the marked passage. If it sounds distorted, inspect the source or mix stage, reduce level before overload and re-export. If only the printed mix is available, audition a de-clip repair; lowering the finished file alone cannot restore clipped samples.",
    listeningCheck: "Does the repair remove unwanted crunch without weakening intentional impact?",
  }),
  "internal-silence": Object.freeze({
    title: "Check for a possible audio dropout",
    rationale: "All decoded channels are exactly silent for a brief interval with nearby signal on both sides. This can be an intentional pause, not necessarily an artifact.",
    nextAction: "Listen across both edges. If a wanted note or phrase is interrupted, repair or replace that passage in your DAW and audition short crossfades at the boundaries. Preserve intentional silence.",
    listeningCheck: "Does the repaired phrase flow naturally without removing the intended pause?",
  }),
});

function assertNotAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("Localized audio scan aborted");
    error.name = "AbortError";
    throw error;
  }
}

function readChannels(buffer) {
  const count = buffer?.numberOfChannels;
  const rate = buffer?.sampleRate;
  if (!Number.isSafeInteger(count) || count < 1 || count > 32 ||
      !Number.isSafeInteger(rate) || rate < 1 || rate > 384000 ||
      typeof buffer.getChannelData !== "function") {
    throw new TypeError("Invalid decoded audio buffer");
  }
  const channels = Array.from({ length: count }, (_, index) => buffer.getChannelData(index));
  const length = channels[0]?.length;
  if (!Number.isSafeInteger(length) || length < 1 ||
      channels.some((data) => !(data instanceof Float32Array) || data.length !== length) ||
      (buffer.length !== undefined && buffer.length !== length)) {
    throw new TypeError("Invalid decoded channel data");
  }
  return { channels, rate, length };
}

function rank(kind, a, b) {
  if (kind === "near-ceiling") {
    return b.evidence.nearCeilingFrames - a.evidence.nearCeilingFrames ||
      b.evidence.peak - a.evidence.peak || a.startFrame - b.startFrame;
  }
  return (b.endFrameExclusive - b.startFrame) - (a.endFrameExclusive - a.startFrame) ||
    a.startFrame - b.startFrame;
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Scan the existing decoded PCM without decoding again, editing audio or retaining samples.
 * Locations use half-open decoded frame ranges; peak regions may contain intervening
 * lower-level frames. Each kind retains its three strongest regions and counts all regions.
 * Invalid input and cancellation reject the entire result rather than exposing partial evidence.
 */
export async function scanLocalizedAudioFindings(
  audioBuffer,
  { signal, yieldControl = yieldToEventLoop } = {},
) {
  assertNotAborted(signal);
  const { channels, rate, length } = readChannels(audioBuffer);
  const mergeGap = Math.max(1, Math.round(rate * MERGE_SECONDS));
  const maxRegion = Math.max(1, Math.round(rate * MAX_PEAK_REGION_SECONDS));
  const minGap = Math.max(1, Math.ceil(rate * MIN_GAP_SECONDS));
  const maxGap = Math.floor(rate * MAX_GAP_SECONDS);
  const context = Math.max(1, Math.ceil(rate * CONTEXT_SECONDS));
  const chunkFrames = Math.max(1, Math.floor(CHUNK_SAMPLES / channels.length));
  const groups = { "near-ceiling": [], "internal-silence": [] };
  const counts = { "near-ceiling": 0, "internal-silence": 0 };
  let region = null;
  let zeroStart = -1;
  let zeroHasLeft = false;
  let lastActive = -Infinity;
  let pendingGap = null;
  let hasSignal = false;

  function retain(kind, start, end, evidence) {
    counts[kind]++;
    const list = groups[kind];
    list.push({
      kind,
      startFrame: start,
      endFrameExclusive: end,
      startSeconds: start / rate,
      endSeconds: end / rate,
      evidence,
      ...corrections[kind],
    });
    list.sort((a, b) => rank(kind, a, b));
    if (list.length > MAX_PER_KIND) list.pop();
  }

  function finishRegion() {
    if (!region) return;
    retain("near-ceiling", region.start, region.last + 1, {
      peak: region.peak,
      nearCeilingFrames: region.frames,
      nearCeilingSamples: region.samples,
      affectedChannels: Array.from(region.channels).sort((a, b) => a - b),
    });
    region = null;
  }

  for (let start = 0; start < length; start += chunkFrames) {
    assertNotAborted(signal);
    const end = Math.min(length, start + chunkFrames);
    for (let frame = start; frame < end; frame++) {
      let peak = 0;
      let hits = 0;
      let channelMask = 0;
      for (let channel = 0; channel < channels.length; channel++) {
        const sample = channels[channel][frame];
        if (!Number.isFinite(sample)) throw new TypeError("Non-finite decoded sample");
        const magnitude = Math.abs(sample);
        if (magnitude > peak) peak = magnitude;
        if (magnitude >= NEAR_CEILING) {
          hits++;
          channelMask |= (1 << channel);
        }
      }
      if (peak > 0) hasSignal = true;

      if (region && (frame - region.last > mergeGap || frame - region.start >= maxRegion)) {
        finishRegion();
      }
      if (hits) {
        if (!region) {
          region = { start: frame, last: frame, peak: 0, frames: 0, samples: 0, channels: new Set() };
        }
        region.last = frame;
        region.peak = Math.max(region.peak, peak);
        region.frames++;
        region.samples += hits;
        for (let channel = 0; channel < channels.length; channel++) {
          if (channelMask & (1 << channel)) region.channels.add(channel + 1);
        }
      }

      if (peak === 0) {
        if (zeroStart < 0) {
          zeroStart = frame;
          zeroHasLeft = frame - lastActive <= context;
        }
      } else if (zeroStart >= 0) {
        const duration = frame - zeroStart;
        if (zeroHasLeft && duration >= minGap && duration <= maxGap) {
          pendingGap = { start: zeroStart, end: frame };
        }
        zeroStart = -1;
      }
      if (pendingGap) {
        if (frame - pendingGap.end >= context) {
          pendingGap = null;
        } else if (peak >= CONTEXT_PEAK) {
          retain("internal-silence", pendingGap.start, pendingGap.end, {
            zeroFrames: pendingGap.end - pendingGap.start,
            channels: channels.length,
          });
          pendingGap = null;
        }
      }
      if (peak >= CONTEXT_PEAK) lastActive = frame;
    }
    if (end < length) await yieldControl();
  }

  assertNotAborted(signal);
  finishRegion();
  const findings = [...groups["near-ceiling"], ...groups["internal-silence"]];
  const totalFindings = counts["near-ceiling"] + counts["internal-silence"];
  return {
    status: hasSignal ? "ready" : "silent",
    sampleRate: rate,
    scannedFrames: length,
    durationSeconds: length / rate,
    counts,
    totalFindings,
    omittedFindings: totalFindings - findings.length,
    findings,
  };
}
