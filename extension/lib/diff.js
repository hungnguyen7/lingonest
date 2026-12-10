// Word-level diff. Loaded as a classic content script (and imported by tests),
// so it attaches to globalThis instead of using exports.
(() => {
  const tokenize = (s) => s.match(/\s+|\S+/g) || [];

  function diffWords(a, b) {
    const x = tokenize(a), y = tokenize(b);
    const n = x.length, m = y.length;
    // lcs[i][j] = LCS length of x[i:] and y[j:]
    const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    const out = [];
    const push = (op, text) => {
      const last = out[out.length - 1];
      if (last && last.op === op) last.text += text;
      else out.push({ op, text });
    };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (x[i] === y[j]) { push("eq", x[i]); i++; j++; }
      else if (lcs[i + 1][j] >= lcs[i][j + 1]) push("del", x[i++]);
      else push("ins", y[j++]);
    }
    while (i < n) push("del", x[i++]);
    while (j < m) push("ins", y[j++]);
    return out;
  }

  // Number of edits: each run of non-equal segments counts once.
  function countChanges(segments) {
    let count = 0, inChange = false;
    for (const s of segments) {
      if (s.op !== "eq" && !inChange) count++;
      inChange = s.op !== "eq";
    }
    return count;
  }

  globalThis.LingoDiff = { diffWords, countChanges };
})();
