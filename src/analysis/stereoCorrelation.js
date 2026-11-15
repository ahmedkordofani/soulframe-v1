/**
 * SoulFrame V6.3 - Stereo correlation measurement.
 *
 * Zero-lag normalized waveform correlation.
 * This is not a musical-quality, AI-origin, or definitive
 * mono-compatibility assessment.
 */

export function measureStereoCorrelation(audioBuffer) {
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

  if (channels.some(
    (channel) => !channel || !Number.isInteger(channel.length)
  )) {
    throw new TypeError("Valid audio channel data is required.");
  }

  const frameCount = channels[0].length;

  if (frameCount === 0) {
    throw new RangeError("Audio buffer cannot be empty.");
  }

  if (channels.some((channel) => channel.length !== frameCount)) {
    throw new RangeError("Audio channels must have equal lengths.");
  }

  for (const channel of channels) {
    for (const sample of channel) {
      if (!Number.isFinite(sample)) {
        throw new RangeError("Audio samples must be finite.");
      }
    }
  }

  if (channels.length !== 2) {
    return {
      channelCount: channels.length,
      correlation: null,
      status: "not-applicable",
    };
  }

  const [left, right] = channels;
  let leftEnergy = 0;
  let rightEnergy = 0;
  let crossEnergy = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const l = left[i];
    const r = right[i];

    leftEnergy += l * l;
    rightEnergy += r * r;
    crossEnergy += l * r;
  }

  if (leftEnergy === 0 && rightEnergy === 0) {
    return {
      channelCount: 2,
      correlation: null,
      status: "silent",
    };
  }

  if (leftEnergy === 0 || rightEnergy === 0) {
    return {
      channelCount: 2,
      correlation: null,
      status: "one-channel-silent",
    };
  }

  const normalized = crossEnergy /
    Math.sqrt(leftEnergy * rightEnergy);

  return {
    channelCount: 2,
    correlation: Math.max(-1, Math.min(1, normalized)),
    status: "measured",
  };
}