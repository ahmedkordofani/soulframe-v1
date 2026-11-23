import { computeAudioSha256 } from "./audioFingerprint.js";

/**
 * Calculate a fingerprint without allowing an outdated upload
 * to modify metadata belonging to a newer recording.
 *
 * The caller supplies isCurrent(), backed by an upload token.
 * No audio is transmitted or persisted by this helper.
 */
export async function applyAudioFingerprint(
  file,
  updateMetadata,
  isCurrent,
  fingerprint = computeAudioSha256
) {
  if (!file) return "no-file";

  const belongsToFile = (current) =>
    current &&
    current.name === file.name &&
    current.size === file.size;

  try {
    const sha256 = await fingerprint(file);

    if (!isCurrent()) return "stale";

    if (
      typeof sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(sha256)
    ) {
      throw new TypeError("Invalid SHA-256 result.");
    }

    updateMetadata((current) => {
      if (!isCurrent() || !belongsToFile(current)) {
        return current;
      }

      return {
        ...current,
        sha256,
        sha256Status: "ready",
      };
    });

    return "ready";
  } catch {
    if (!isCurrent()) return "stale";

    updateMetadata((current) => {
      if (!isCurrent() || !belongsToFile(current)) {
        return current;
      }

      return {
        ...current,
        sha256Status: "unavailable",
      };
    });

    return "unavailable";
  }
}