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

  return sameName && sameSize
    ? "metadata-match"
    : "metadata-mismatch";
}