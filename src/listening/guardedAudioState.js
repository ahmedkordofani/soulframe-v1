/**
 * SoulFrame V7.0 - Guard asynchronous audio state updates.
 *
 * Reject results belonging to outdated uploads or projects.
 * The second check protects against queued React state updates
 * that are processed after the request becomes outdated.
 */
export function createGuardedStateSetter(setState, isCurrent) {
  if (
    typeof setState !== "function" ||
    typeof isCurrent !== "function"
  ) {
    throw new TypeError("State setter and guard must be functions.");
  }

  return (update) => {
    if (!isCurrent()) return;

    setState((current) => {
      if (!isCurrent()) return current;

      return typeof update === "function"
        ? update(current)
        : update;
    });
  };
}