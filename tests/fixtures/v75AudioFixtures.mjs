/**
 * SoulFrame V7.5 - Deterministic audio validation fixtures.
 *
 * Test-only utilities. No browser, production analysis,
 * external audio files or random input is required.
 */

export function makeAudioFixture(
  channels,
  sampleRate = 44100
) {
  if (
    !Number.isInteger(sampleRate) ||
    sampleRate <= 0 ||
    !Array.isArray(channels) ||
    channels.length === 0
  ) {
    throw new TypeError("Valid channels and sample rate required.");
  }

  const data = channels.map((channel) =>
    Float32Array.from(channel)
  );

  const length = data[0].length;

  if (
    length === 0 ||
    data.some((channel) => channel.length !== length)
  ) {
    throw new RangeError("Equal, non-empty channels required.");
  }

  if (data.some((channel) =>
    channel.some((sample) => !Number.isFinite(sample))
  )) {
    throw new RangeError("Finite samples required.");
  }

  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: data.length,

    getChannelData(index) {
      if (!Number.isInteger(index) ||
          index < 0 ||
          index >= data.length) {
        throw new RangeError("Invalid channel index.");
      }

      return data[index];
    },
  };
}

export function sineSamples({
  frequency = 441,
  amplitude = 0.5,
  sampleRate = 44100,
  frames = 44100,
  phase = 0,
} = {}) {
  if (
    !Number.isInteger(sampleRate) ||
    sampleRate <= 0 ||
    !Number.isInteger(frames) ||
    frames <= 0 ||
    !Number.isFinite(frequency) ||
    frequency <= 0 ||
    frequency >= sampleRate / 2 ||
    !Number.isFinite(amplitude) ||
    amplitude < 0 ||
    !Number.isFinite(phase)
  ) {
    throw new RangeError("Invalid sine fixture parameters.");
  }

  return Float32Array.from(
    { length: frames },
    (_, index) =>
      amplitude * Math.sin(
        2 * Math.PI * frequency * index / sampleRate + phase
      )
  );
}

export function makePcm16WavFixture(
  channels,
  sampleRate = 44100
) {
  if (
    !Array.isArray(channels) ||
    channels.length === 0 ||
    channels.length > 32767 ||
    !Number.isInteger(sampleRate) ||
    sampleRate <= 0
  ) {
    throw new TypeError("Invalid PCM16 fixture format.");
  }

  const data = channels.map((channel) =>
    Array.from(channel)
  );

  const frames = data[0].length;
  const channelCount = data.length;
  const blockAlign = channelCount * 2;
  const byteRate = sampleRate * blockAlign;
  const dataSize = frames * blockAlign;

  if (
    frames === 0 ||
    data.some((channel) => channel.length !== frames) ||
    byteRate > 0xffffffff ||
    dataSize > 0xffffffff - 36
  ) {
    throw new RangeError("Invalid PCM16 fixture dimensions.");
  }

  for (const channel of data) {
    for (const sample of channel) {
      if (
        !Number.isInteger(sample) ||
        sample < -32768 ||
        sample > 32767
      ) {
        throw new RangeError("Invalid PCM16 sample.");
      }
    }
  }

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  function writeTag(offset, value) {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(
        offset + index,
        value.charCodeAt(index)
      );
    }
  }

  writeTag(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeTag(8, "WAVE");

  writeTag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);

  writeTag(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;

  for (let frame = 0; frame < frames; frame += 1) {
    for (const channel of data) {
      view.setInt16(offset, channel[frame], true);
      offset += 2;
    }
  }

  return buffer;
}
