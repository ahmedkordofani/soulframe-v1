/**
 * SoulFrame V7.0 - Browser-local audio file integrity.
 *
 * SHA-256 fingerprints the exact file bytes, not decoded audio.
 * No networking or audio upload is performed here.
 *
 * Web Crypto digest() buffers the complete input, so files are
 * limited to protect the browser from excessive memory usage.
 */

export const MAX_AUDIO_FINGERPRINT_BYTES =
  256 * 1024 * 1024;

export async function computeAudioSha256(
  file,
  {
    subtle = globalThis.crypto?.subtle,
    maxBytes = MAX_AUDIO_FINGERPRINT_BYTES,
  } = {}
) {
  if (
    !file ||
    typeof file.arrayBuffer !== "function" ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 0
  ) {
    throw new TypeError("A non-empty audio file is required.");
  }

  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError("Invalid fingerprint size limit.");
  }

  if (file.size > maxBytes) {
    throw new RangeError(
      "Audio file exceeds the fingerprint size limit."
    );
  }

  if (!subtle || typeof subtle.digest !== "function") {
    throw new Error(
      "Secure SHA-256 fingerprinting is unavailable."
    );
  }

  const buffer = await file.arrayBuffer();

  if (
    !(buffer instanceof ArrayBuffer) ||
    buffer.byteLength !== file.size
  ) {
    throw new TypeError(
      "Audio file contents do not match the declared size."
    );
  }

  const digest = await subtle.digest("SHA-256", buffer);

  if (
    !(digest instanceof ArrayBuffer) ||
    digest.byteLength !== 32
  ) {
    throw new Error("Invalid SHA-256 digest.");
  }

  return Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
}