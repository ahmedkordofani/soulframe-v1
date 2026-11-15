/**
 * SoulFrame V6.4 - Original PCM16 WAV sample peak.
 *
 * Measures stored 16-bit PCM sample values without resampling.
 * This is not a true-peak or intersample-peak measurement.
 * Unsupported or malformed WAV files return null.
 */

export function measurePcm16SourcePeak(buffer) {
  if (!(buffer instanceof ArrayBuffer)) {
    throw new TypeError("An ArrayBuffer is required.");
  }

  const view = new DataView(buffer);

  if (view.byteLength < 12) return null;

  function tag(offset) {
    return String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
  }

  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    return null;
  }

  const riffEnd = view.getUint32(4, true) + 8;

  if (riffEnd < 12 || riffEnd > view.byteLength) {
    return null;
  }

  let offset = 12;
  let format = null;
  let audioData = null;

  while (offset + 8 <= riffEnd) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;

    if (size > riffEnd - start) return null;

    if (id === "fmt ") {
      if (format !== null || size < 16) return null;

      const code = view.getUint16(start, true);
      const channels = view.getUint16(start + 2, true);
      const sampleRate = view.getUint32(start + 4, true);
      const byteRate = view.getUint32(start + 8, true);
      const blockAlign = view.getUint16(start + 12, true);
      const bitDepth = view.getUint16(start + 14, true);

      if (
        code !== 1 ||
        bitDepth !== 16 ||
        channels < 1 ||
        sampleRate < 1 ||
        blockAlign !== channels * 2 ||
        byteRate !== sampleRate * blockAlign
      ) {
        return null;
      }

      format = { channels, sampleRate, blockAlign };
    }

    if (id === "data" && audioData === null) {
      audioData = { start, size };
    }

    const next = start + size + (size % 2);

    if (next > riffEnd) return null;

    offset = next;
  }

  if (
    offset !== riffEnd ||
    !format ||
    !audioData ||
    audioData.size === 0 ||
    audioData.size % format.blockAlign !== 0
  ) {
    return null;
  }

  let maximum = 0;
  const end = audioData.start + audioData.size;

  for (let position = audioData.start; position < end; position += 2) {
    maximum = Math.max(
      maximum,
      Math.abs(view.getInt16(position, true))
    );
  }

  const peak = maximum / 32768;

  return {
    peak,
    peakDb: peak > 0 ? 20 * Math.log10(peak) : null,
    sampleRate: format.sampleRate,
    channels: format.channels,
    frames: audioData.size / format.blockAlign,
  };
}