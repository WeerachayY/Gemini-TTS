'use strict';
// Test RAG from the terminal before wiring up Teams.
// Run: npm run ask "How do I request access to the lab?"
const { answerQuestion } = require('./rag/answer');

async function main() {
  const question = process.argv.slice(2).join(' ').trim();
  if (!question) {
    console.error('Usage: npm run ask "your question"');
    process.exit(1);
  }
  const { answer, sources } = await answerQuestion(question);
  console.log('\n' + answer + '\n');
  if (sources.length) {
    console.log('Sources:');
    for (const s of sources) console.log(`  - ${s.title}: ${s.url}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
