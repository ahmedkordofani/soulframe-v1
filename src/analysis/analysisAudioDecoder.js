/**
 * SoulFrame V7.4 - Standardized analysis decoding.
 *
 * Decodes audio at a fixed analysis sample rate independently
 * of the playback device. Source-file measurements must be
 * collected separately before decoding.
 *
 * This is not native-source or true-peak analysis.
 */

export const ANALYSIS_SAMPLE_RATE = 44100;

export async function decodeAudioForAnalysis(
  arrayBuffer,
  browser = globalThis.window
) {
  if (!(arrayBuffer instanceof ArrayBuffer)) {
    throw new TypeError("An ArrayBuffer is required.");
  }

  const OfflineContext =
    browser?.OfflineAudioContext ||
    browser?.webkitOfflineAudioContext;

  if (typeof OfflineContext !== "function") {
    throw new Error(
      "Standardized offline audio decoding is unavailable."
    );
  }

  // No rendering or playback is started.
  // The decoded buffer retains its own duration and channels.
  const context = new OfflineContext(
    1,
    1,
    ANALYSIS_SAMPLE_RATE
  );

  const decoded = await context.decodeAudioData(arrayBuffer);

  if (decoded?.sampleRate !== ANALYSIS_SAMPLE_RATE) {
    throw new Error(
      "Decoded audio does not match the analysis sample rate."
    );
  }

  return decoded;
}
