/**
 * SoulFrame V6.3 - Stereo channel balance measurements.
 *
 * Measures per-channel RMS energy and stereo level difference.
 * Does not assess AI origin, musical quality or creative intent.
 */

export function measureStereoBalance(audioBuffer) {
  if (
    !audioBuffer ||
    !Number.isInteger(audioBuffer.numberOfChannels) ||
    audioBuffer.numberOfChannels < 1 ||
    typeof audioBuffer.getChannelData !== "function"
  ) {
    throw new TypeError("A decoded audio buffer is required.");
  }

  const channels = Array.from(
    { length: audioBuffer.numberOfChannels },
    (_, index) => audioBuffer.getChannelData(index)
  );

  const frameCount = channels[0].length;

  if (frameCount === 0) {
    throw new RangeError("Audio buffer cannot be empty.");
  }

  if (channels.some((channel) => channel.length !== frameCount)) {
    throw new RangeError("Audio channels must have equal lengths.");
  }

  const channelRms = channels.map((channel) => {
    let sumSquares = 0;

    for (const sample of channel) {
      if (!Number.isFinite(sample)) {
        throw new RangeError("Audio samples must be finite.");
      }

      sumSquares += sample * sample;
    }

    return Math.sqrt(sumSquares / frameCount);
  });

  const isStereo = channels.length === 2;
  const leftRms = channelRms[0];
  const rightRms = isStereo ? channelRms[1] : null;

  let balanceDb = null;
  let status = "not-applicable";

  if (isStereo) {
    if (leftRms === 0 && rightRms === 0) {
      status = "silent";
    } else if (leftRms === 0 || rightRms === 0) {
      status = "one-channel-silent";
    } else {
      balanceDb = 20 * Math.log10(leftRms / rightRms);
      status = "measured";
    }
  }

  return {
    channelCount: channels.length,
    channelRms,
    leftRms,
    rightRms,
    balanceDb,
    status,
  };
}