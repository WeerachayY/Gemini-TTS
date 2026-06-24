'use strict';
// Pluggable embeddings. Default: Google Gemini. Azure OpenAI shown in comments.
//
// Install ONE of:
//   npm i @google/generative-ai            (Gemini, default)
//   npm i @azure/openai                     (Azure OpenAI)
const config = require('../config');

let _geminiClient = null;
function gemini() {
  if (!_geminiClient) {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    _geminiClient = new GoogleGenerativeAI(config.llm.gemini.apiKey);
  }
  return _geminiClient;
}

// Returns Promise<number[]> for one text.
async function embedOne(text) {
  if (config.llm.provider === 'gemini') {
    const model = gemini().getGenerativeModel({ model: config.llm.gemini.embedModel });
    const res = await model.embedContent(text);
    return res.embedding.values;
  }

  if (config.llm.provider === 'azure-openai') {
    // const { OpenAIClient, AzureKeyCredential } = require('@azure/openai');
    // const client = new OpenAIClient(config.llm.azureOpenAI.endpoint,
    //   new AzureKeyCredential(config.llm.azureOpenAI.key));
    // const r = await client.getEmbeddings(config.llm.azureOpenAI.embedDeployment, [text]);
    // return r.data[0].embedding;
    throw new Error('Azure OpenAI embeddings: uncomment the block and install @azure/openai');
  }

  throw new Error(`Unknown LLM_PROVIDER: ${config.llm.provider}`);
}

// Embed many texts (sequential to stay under rate limits; batch for throughput).
async function embedMany(texts) {
  const out = [];
  for (const t of texts) out.push(await embedOne(t));
  return out;
}

module.exports = { embedOne, embedMany };
