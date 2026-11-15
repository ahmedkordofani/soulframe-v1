/**
 * SoulFrame V6.3 - Original WAV header metadata.
 *
 * Reads standard RIFF/WAVE PCM or IEEE-float format headers.
 * Does not decode audio, resample it, or measure sample peaks.
 * Unsupported or incomplete headers return null.
 */

export function parseWavSourceMetadata(buffer) {
  if (!(buffer instanceof ArrayBuffer)) {
    throw new TypeError("An ArrayBuffer is required.");
  }

  const view = new DataView(buffer);

  function tag(offset) {
    return String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
  }

  if (
    view.byteLength < 12 ||
    tag(0) !== "RIFF" ||
    tag(8) !== "WAVE"
  ) {
    return null;
  }

  let offset = 12;

  while (offset + 8 <= view.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;

    if (size > view.byteLength - start) {
      return null;
    }

    if (id === "fmt ") {
      if (size < 16) return null;

      const formatCode = view.getUint16(start, true);
      const channels = view.getUint16(start + 2, true);
      const sampleRate = view.getUint32(start + 4, true);
      const byteRate = view.getUint32(start + 8, true);
      const blockAlign = view.getUint16(start + 12, true);
      const bitDepth = view.getUint16(start + 14, true);

      const supportedDepths = formatCode === 1
        ? [8, 16, 24, 32]
        : formatCode === 3
          ? [32, 64]
          : [];

      if (
        !supportedDepths.includes(bitDepth) ||
        channels < 1 ||
        sampleRate < 1 ||
        blockAlign !== channels * bitDepth / 8 ||
        byteRate !== sampleRate * blockAlign
      ) {
        return null;
      }

      return {
        container: "WAV",
        encoding: formatCode === 1 ? "PCM" : "IEEE float",
        sampleRate,
        bitDepth,
        channels,
      };
    }

    offset = start + size + (size % 2);
  }

  return null;
}