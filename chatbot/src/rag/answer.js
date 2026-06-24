'use strict';
// Grounded answering: feed retrieved chunks to the LLM and require citations.
const config = require('../config');
const { retrieve } = require('./retriever');

let _geminiClient = null;
function gemini() {
  if (!_geminiClient) {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    _geminiClient = new GoogleGenerativeAI(config.llm.gemini.apiKey);
  }
  return _geminiClient;
}

function buildPrompt(question, chunks) {
  const context = chunks
    .map((c, i) => `[${i + 1}] (source: ${c.metadata.title} — ${c.metadata.webUrl})\n${c.text}`)
    .join('\n\n---\n\n');

  return `You are a helpful assistant answering questions strictly from the SharePoint
knowledge base excerpts below. Rules:
- Answer ONLY using the provided context.
- If the context does not contain the answer, say you don't have that information.
- Cite the sources you used with their [number].

Context:
${context}

Question: ${question}

Answer (with citations):`;
}

async function callLLM(prompt) {
  if (config.llm.provider === 'gemini') {
    const model = gemini().getGenerativeModel({ model: config.llm.gemini.chatModel });
    const res = await model.generateContent(prompt);
    return res.response.text();
  }
  if (config.llm.provider === 'azure-openai') {
    // const { OpenAIClient, AzureKeyCredential } = require('@azure/openai');
    // const client = new OpenAIClient(config.llm.azureOpenAI.endpoint,
    //   new AzureKeyCredential(config.llm.azureOpenAI.key));
    // const r = await client.getChatCompletions(config.llm.azureOpenAI.chatDeployment, [
    //   { role: 'system', content: 'Answer only from the provided context.' },
    //   { role: 'user', content: prompt },
    // ]);
    // return r.choices[0].message.content;
    throw new Error('Azure OpenAI chat: uncomment the block and install @azure/openai');
  }
  throw new Error(`Unknown LLM_PROVIDER: ${config.llm.provider}`);
}

// Full RAG: retrieve → ground → answer. Returns { answer, sources }.
async function answerQuestion(question, k = 5) {
  const chunks = await retrieve(question, k);
  if (chunks.length === 0) {
    return { answer: "I don't have any indexed knowledge yet. Run ingestion first.", sources: [] };
  }
  const answer = await callLLM(buildPrompt(question, chunks));
  const sources = [];
  const seen = new Set();
  for (const c of chunks) {
    const key = c.metadata.webUrl;
    if (!seen.has(key)) {
      seen.add(key);
      sources.push({ title: c.metadata.title, url: c.metadata.webUrl });
    }
  }
  return { answer, sources };
}

module.exports = { answerQuestion };
