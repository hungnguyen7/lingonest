export const HISTORY_KEY = "history";
export const HISTORY_MAX = 50;

const sameRequest = (a, b) =>
  a.mode === b.mode && a.text === b.text && a.target === b.target && a.tone === b.tone
  && a.style === b.style;

// Returns a new list with `entry` first, without older copies of the same request.
export function addEntry(list, entry, max = HISTORY_MAX) {
  return [entry, ...list.filter((e) => !sameRequest(e, entry))].slice(0, max);
}
