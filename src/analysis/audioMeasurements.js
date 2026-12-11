/**
 * Pure browser-audio measurement calculations.
 * Supports mono and multichannel audio without changing report thresholds.
 *
 * Brightness and texture scores remain experimental signal proxies,
 * not measurements of AI origin or subjective musical quality.
 */
export function measureAudioBuffer(audioBuffer) {
  if (
    !audioBuffer ||
    !Number.isInteger(audioBuffer.numberOfChannels) ||
    audioBuffer.numberOfChannels < 1 ||
    typeof audioBuffer.getChannelData !== "function"
  ) {
    throw new TypeError("A decoded audio buffer with channels is required.");
  }

  const channels = Array.from(
    { length: audioBuffer.numberOfChannels },
    (_, index) => audioBuffer.getChannelData(index)
  );

  if (channels.some((channel) =>
    !channel ||
    !Number.isSafeInteger(channel.length) ||
    channel.length < 0
  )) {
    throw new TypeError("Valid audio channel data is required.");
  }

  const frameCount = channels[0].length;

  if (frameCount === 0) {
    throw new RangeError("Audio buffer cannot be empty.");
  }

  if (channels.some((channel) => channel.length !== frameCount)) {
    throw new RangeError("Audio channels must have equal frame counts.");
  }

  let peak = 0;
  let sumSquares = 0;
  let sumAbsolute = 0;
  let sumDelta = 0;
  let zeroCrossings = 0;

  for (const channel of channels) {
    for (let i = 0; i < frameCount; i += 1) {
      const sample = channel[i];

      if (!Number.isFinite(sample)) {
        throw new RangeError("Audio samples must be finite.");
      }

      const previous = i > 0 ? channel[i - 1] : sample;
      const absolute = Math.abs(sample);

      peak = Math.max(peak, absolute);
      sumSquares += sample * sample;
      sumAbsolute += absolute;
      sumDelta += Math.abs(sample - previous);

      if (i > 0 && Math.sign(sample) !== Math.sign(previous)) {
        zeroCrossings += 1;
      }
    }
  }

  const blockSize = Math.max(1, Math.floor(frameCount / 120));
  const blockRmsValues = [];

  for (let start = 0; start < frameCount; start += blockSize) {
    let blockSum = 0;
    let count = 0;
    const end = Math.min(start + blockSize, frameCount);

    for (const channel of channels) {
      for (let i = start; i < end; i += 1) {
        blockSum += channel[i] * channel[i];
        count += 1;
      }
    }

    blockRmsValues.push(Math.sqrt(blockSum / Math.max(1, count)));
  }

  const totalSamples = frameCount * channels.length;
  const rms = Math.sqrt(sumSquares / Math.max(1, totalSamples));
  const loudestBlock = Math.max(0, ...blockRmsValues);
  const nonSilentBlocks = blockRmsValues.filter((value) => value > 0.0001);
  const quietestBlock = nonSilentBlocks.length
    ? Math.min(...nonSilentBlocks)
    : 0;

  const dynamicRange = loudestBlock - quietestBlock;
  const averageAbs = sumAbsolute / Math.max(1, totalSamples);
  const averageDelta = sumDelta / Math.max(1, totalSamples);

  const brightnessScore = averageAbs > 0
    ? Math.min(1, averageDelta / Math.max(averageAbs * 4, 0.0001))
    : 0;

  const zeroCrossingRate = zeroCrossings / Math.max(1, totalSamples);
  const textureMovement = Math.min(
    1,
    zeroCrossingRate * 20 + dynamicRange
  );

  return {
    peak,
    rms,
    dynamicRange,
    brightnessScore,
    zeroCrossingRate,
    textureMovement,
  };
}