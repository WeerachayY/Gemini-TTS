'use strict';
// Split long text into overlapping chunks. Sizes are in characters (rough proxy
// for tokens); ~4 chars/token, so 4000 chars ≈ 1000 tokens.

function chunkText(text, { size = 4000, overlap = 400 } = {}) {
  const clean = (text || '').replace(/\s+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  if (!clean) return [];

  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);

    // Prefer to break on a paragraph/sentence boundary near the end.
    if (end < clean.length) {
      const window = clean.slice(start, end);
      const lastBreak = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('. '));
      if (lastBreak > size * 0.5) end = start + lastBreak + 1;
    }

    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = end - overlap;
  }
  return chunks.filter(Boolean);
}

module.exports = { chunkText };
