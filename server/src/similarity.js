// Compares answers by overlapping 3-word phrases (Jaccard index). Runs locally, no API needed.
function shingles(input) {
  const words = input.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const set = new Set();
  for (let i = 0; i + 2 < words.length; i++) set.add(words.slice(i, i + 3).join(" "));
  return set;
}

function similarity(a, b) {
  const x = shingles(a);
  const y = shingles(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const s of x) if (y.has(s)) shared++;
  return Math.round((shared / (x.size + y.size - shared)) * 100);
}

module.exports = { similarity };
