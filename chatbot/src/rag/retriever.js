'use strict';
const { embedOne } = require('./embeddings');
const vectorStore = require('./vectorStore');

// Embed the question and return the top-k most relevant chunks.
async function retrieve(question, k = 5) {
  const qVec = await embedOne(question);
  return vectorStore.query(qVec, k);
}

module.exports = { retrieve };
