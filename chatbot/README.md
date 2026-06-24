# SharePoint → Teams RAG Chatbot (starter scaffold)

A code-first chatbot that answers questions from a SharePoint site inside Microsoft Teams,
**without Copilot Studio / Agent Builder**. See the full design in
[`../SHAREPOINT_TEAMS_CHATBOT.md`](../SHAREPOINT_TEAMS_CHATBOT.md).

This scaffold is a **proof of concept**: it uses a local JSON vector store and Google
Gemini by default. Swap in Azure AI Search + Azure OpenAI for production (see comments in
`src/rag/`).

## Prerequisites

- Node.js 18+
- An Entra ID app registration with `Sites.Read.All` (admin-consented) → for ingestion
- An Azure Bot resource with the Teams channel enabled → for the bot
- A Gemini API key (or Azure OpenAI deployment)

## Setup

```bash
cd chatbot
npm install
# pick your LLM SDK:
npm install @google/generative-ai      # default (Gemini)
# or: npm install @azure/openai        # then edit src/rag/*.js

cp .env.example .env
# fill in TENANT_ID, GRAPH_CLIENT_ID/SECRET, SP_HOSTNAME, SP_SITE_PATH,
# GEMINI_API_KEY, and the Microsoft App* bot values
```

## 1. Ingest SharePoint knowledge

```bash
npm run ingest
```

Lists every document library on the site, downloads each file, extracts text, chunks,
embeds, and writes vectors to `data/vectors.json`. Re-run anytime to refresh; schedule it
(Azure Function timer / cron) or trigger from Graph change notifications for live updates.

## 2. Test RAG without Teams

```bash
npm run ask "How do I request lab access?"
```

Confirms retrieval + grounded answering work before you touch Teams.

## 3. Run the bot and connect it to Teams

```bash
npm run bot              # listens on http://localhost:3978
```

Then:

1. Expose it publicly: `devtunnel host -p 3978 --allow-anonymous` (or `ngrok http 3978`).
2. In the Azure Bot resource, set **Messaging endpoint** = `https://<tunnel>/api/messages`.
3. Edit `manifest/manifest.json` → replace `REPLACE-WITH-YOUR-BOT-APP-ID` with your bot's
   Microsoft App ID (both places). Add `color.png` (192×192) and `outline.png` (32×32).
4. Zip `manifest.json` + the two icons → upload in Teams (Apps → Manage your apps →
   Upload a custom app). Requires tenant admin to allow custom app uploads.
5. Chat with the bot in Teams.

## Files

| Path | Purpose |
|------|---------|
| `src/graph/sharepointClient.js` | App-only Graph client: resolve site, list/download files |
| `src/ingest/extractText.js` | PDF/DOCX/HTML/text → plain text |
| `src/ingest/chunk.js` | Overlapping text chunking |
| `src/ingest/index.js` | Full ingestion pipeline (`npm run ingest`) |
| `src/rag/embeddings.js` | Pluggable embeddings (Gemini / Azure OpenAI) |
| `src/rag/vectorStore.js` | Local JSON vector store (swap for Azure AI Search) |
| `src/rag/retriever.js` | Embed question → top-k chunks |
| `src/rag/answer.js` | Grounded LLM answer + citations |
| `src/bot/teamsBot.js` | Bot Framework message handler |
| `src/bot/index.js` | Restify endpoint at `/api/messages` |
| `manifest/manifest.json` | Teams app manifest |

## Production hardening

- Replace local vector store with **Azure AI Search** (vector + hybrid keyword, in-tenant).
- Use **delta queries + Graph change notifications** for incremental ingestion.
- Implement **permission trimming** if users should only see content they can access.
- Store secrets in **Key Vault / managed identity**; deploy the bot to **Azure App Service**.
