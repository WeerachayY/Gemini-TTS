'use strict';
require('dotenv').config();

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

module.exports = {
  graph: {
    tenantId: process.env.TENANT_ID,
    clientId: process.env.GRAPH_CLIENT_ID,
    clientSecret: process.env.GRAPH_CLIENT_SECRET,
  },
  sharepoint: {
    hostname: process.env.SP_HOSTNAME,
    sitePath: process.env.SP_SITE_PATH, // e.g. "sites/Knowledge"
  },
  llm: {
    provider: process.env.LLM_PROVIDER || 'gemini',
    gemini: {
      apiKey: process.env.GEMINI_API_KEY,
      embedModel: process.env.GEMINI_EMBED_MODEL || 'text-embedding-004',
      chatModel: process.env.GEMINI_CHAT_MODEL || 'gemini-1.5-pro',
    },
    azureOpenAI: {
      endpoint: process.env.AZURE_OPENAI_ENDPOINT,
      key: process.env.AZURE_OPENAI_KEY,
      embedDeployment: process.env.AZURE_OPENAI_EMBED_DEPLOYMENT,
      chatDeployment: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT,
    },
  },
  vectorStorePath: process.env.VECTOR_STORE_PATH || './data/vectors.json',
  bot: {
    appType: process.env.MicrosoftAppType || 'MultiTenant',
    appId: process.env.MicrosoftAppId,
    appPassword: process.env.MicrosoftAppPassword,
    appTenantId: process.env.MicrosoftAppTenantId,
    port: process.env.PORT || 3978,
  },
  required,
};
