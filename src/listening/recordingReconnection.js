export function isAudioFingerprintReady(metadata) {
  return Boolean(
    metadata &&
    metadata.sha256Status === "ready" &&
    typeof metadata.sha256 === "string" &&
    /^[a-f0-9]{64}$/.test(metadata.sha256)
  );
}
function validReference(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    Number.isSafeInteger(value.size) &&
    value.size > 0
  );
}

export function getRecordingReconnectionStatus(
  savedReference,
  loadedReference,
  audioUrl
) {
  if (!validReference(savedReference)) {
    return "no-saved-reference";
  }

  if (!audioUrl || !loadedReference) {
    return "not-loaded";
  }

  if (!validReference(loadedReference)) {
    return "metadata-mismatch";
  }

  const sameName =
    savedReference.name.trim() === loadedReference.name.trim();

  const sameSize =
    savedReference.size === loadedReference.size;

  if (!sameName || !sameSize) {
    return "metadata-mismatch";
  }

  if (savedReference.sha256 === undefined) {
    return "metadata-match";
  }

  if (
    typeof savedReference.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(savedReference.sha256)
  ) {
    return "fingerprint-invalid-reference";
  }

  if (loadedReference.sha256Status === "pending") {
    return "fingerprint-pending";
  }

  if (!isAudioFingerprintReady(loadedReference)) {
    return "fingerprint-unavailable";
  }

  return loadedReference.sha256 === savedReference.sha256
    ? "fingerprint-match"
    : "fingerprint-mismatch";
}