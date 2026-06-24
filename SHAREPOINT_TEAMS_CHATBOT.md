# SharePoint → Teams Knowledge Chatbot (no Copilot Studio / Agent Builder)

A practical, code-first guide to building a chatbot that:

1. **Ingests knowledge** from a SharePoint site (documents, pages, list items),
2. **Answers questions** about that knowledge using Retrieval-Augmented Generation (RAG),
3. **Talks to users inside Microsoft Teams chat**,

…all **without Copilot Studio, Power Virtual Agents, or the Teams "Agent Builder"**. Everything here is plain code + Microsoft Graph + the Bot Framework SDK.

A runnable starter scaffold lives in [`chatbot/`](./chatbot).

---

## 1. Architecture at a glance

```
                          ┌──────────────────────────────────────────┐
                          │              INGESTION (batch)            │
 SharePoint site  ─────►  │  Microsoft Graph (app-only auth)          │
 (doc libraries,          │   → list & download files                 │
  pages, lists)           │   → extract text (pdf/docx/html)          │
                          │   → chunk + embed                         │
                          │   → upsert into vector store              │
                          └───────────────────┬──────────────────────┘
                                              │  vectors + metadata
                                              ▼
                                    ┌────────────────────┐
                                    │    Vector store    │
                                    │ (Azure AI Search / │
                                    │  pgvector / local) │
                                    └─────────┬──────────┘
                                              │  top-k chunks
                          ┌───────────────────▼──────────────────────┐
 Teams user ──message──►  │              QUERY (real time)            │
                          │  Bot Framework SDK endpoint               │
                          │   → embed question                        │
                          │   → retrieve top-k relevant chunks        │
                          │   → LLM answers using only those chunks   │
                          │   → reply with citations                  │
 Teams user ◄──answer───  │                                           │
                          └───────────────────────────────────────────┘
```

The three subsystems are decoupled on purpose:

| Subsystem | Runs when | Hosting options |
|-----------|-----------|-----------------|
| Ingestion | On a schedule or on SharePoint change events | Azure Function (timer/webhook), cron job, GitHub Action |
| Vector store | Always (data at rest) | Azure AI Search, PostgreSQL + pgvector, Qdrant, or a local JSON file for POC |
| Bot endpoint | Always (HTTPS webhook Teams calls) | Azure App Service, Azure Functions, any public HTTPS host |

---

## 2. What you need to provision (Azure / Microsoft 365)

You do **not** need Copilot Studio. You need:

1. **An Entra ID (Azure AD) app registration for ingestion** — app-only (client-credentials) access to Graph.
   - API permissions (Application, admin-consented):
     - `Sites.Read.All` (read SharePoint sites/files) — or the more scoped `Sites.Selected` if you want per-site grants.
     - `Files.Read.All` (read drive items) if reading across drives.
   - Credential: a client secret or (better) a certificate.
   - For least privilege, prefer **`Sites.Selected`** and grant the app access to only the specific site via Graph.

2. **An Azure Bot resource (Azure Bot Service)** — this is the supported way to expose a custom-coded bot to the Teams channel.
   - Create an **Azure Bot** (Multi-tenant or Single-tenant) → it gives you a **Microsoft App ID + password/secret**.
   - Enable the **Microsoft Teams channel** on that bot.
   - Set the bot **messaging endpoint** to your deployed code: `https://<your-host>/api/messages`.

3. **A Teams app package** (manifest + icons) to install the bot into Teams. (See [`chatbot/manifest/manifest.json`](./chatbot/manifest/manifest.json).)
   - Sideload it (Teams → Apps → Manage your apps → Upload a custom app) for testing, or publish to your org's app catalog.
   - Requires admin to allow custom app uploads.

4. **An LLM + embeddings provider**. Pick one:
   - **Azure OpenAI** (most natural in a Microsoft shop; keeps data in your tenant/region). Models: `text-embedding-3-large` + `gpt-4o`.
   - **Google Gemini** (`text-embedding-004` + `gemini-1.5-pro`) — matches this repo's existing Gemini usage.
   - The scaffold abstracts this behind `rag/embeddings.js` and `rag/answer.js`, defaulting to Gemini, with Azure OpenAI shown in comments.

---

## 3. Step 1 — Pull knowledge from SharePoint (Microsoft Graph)

Authenticate app-only with MSAL, then read the document library.

Key Graph endpoints:

- Resolve the site: `GET /sites/{hostname}:/sites/{site-path}` → returns `site.id`.
- List document libraries (drives): `GET /sites/{site-id}/drives`.
- List/recurse files: `GET /drives/{drive-id}/root/children` (recurse folders).
- Download a file's content: `GET /drives/{drive-id}/items/{item-id}/content`.
- SharePoint **pages**: `GET /sites/{site-id}/pages` (needs `Sites.Read.All`).
- **List items** (knowledge stored in lists): `GET /sites/{site-id}/lists/{list-id}/items?expand=fields`.

**Incremental sync (recommended for freshness):** use **delta queries** —
`GET /drives/{drive-id}/root/delta` returns a `deltaLink` you persist and re-query
to fetch only changed items. Pair with Graph **change notifications (webhooks)** so
you re-index within minutes of an edit instead of on a fixed schedule.

See [`chatbot/src/graph/sharepointClient.js`](./chatbot/src/graph/sharepointClient.js).

---

## 4. Step 2 — Turn documents into a searchable index

1. **Extract text** per file type — `pdf-parse` (PDF), `mammoth` (.docx), strip HTML for pages. See [`chatbot/src/ingest/extractText.js`](./chatbot/src/ingest/extractText.js).
2. **Chunk** text into ~500–1000 token windows with overlap so retrieval has coherent passages. See [`chatbot/src/ingest/chunk.js`](./chatbot/src/ingest/chunk.js).
3. **Embed** each chunk into a vector. See [`chatbot/src/rag/embeddings.js`](./chatbot/src/rag/embeddings.js).
4. **Upsert** vectors + metadata (source URL, title, item id, chunk index) into the vector store. See [`chatbot/src/rag/vectorStore.js`](./chatbot/src/rag/vectorStore.js).

> The scaffold ships a **local JSON vector store** so you can run end-to-end on a laptop.
> For production swap in **Azure AI Search** (built-in vector + hybrid keyword search,
> stays in your tenant) or **pgvector**. The interface (`upsert`, `query`) is the same.

Run ingestion: `npm run ingest` (see [`chatbot/src/ingest/index.js`](./chatbot/src/ingest/index.js)).

---

## 5. Step 3 — Answer questions (RAG)

On each user question:

1. Embed the question.
2. Retrieve top-k nearest chunks from the vector store (optionally hybrid: vector + keyword).
3. Build a grounded prompt: *"Answer only from the context. If the answer isn't there, say so. Cite sources."*
4. Call the LLM, return the answer + source links.

See [`chatbot/src/rag/retriever.js`](./chatbot/src/rag/retriever.js) and [`chatbot/src/rag/answer.js`](./chatbot/src/rag/answer.js).

**Grounding matters**: instruct the model to refuse when context is insufficient, and
always return the source document URLs so users can verify. This is what keeps a
SharePoint Q&A bot trustworthy.

---

## 6. Step 4 — Put it in Teams (Bot Framework SDK, no Copilot Studio)

The bot is an HTTPS service built with `botbuilder`. Teams (via Azure Bot Service)
POSTs each user message to `/api/messages`; you run RAG and reply.

- Bot logic: [`chatbot/src/bot/teamsBot.js`](./chatbot/src/bot/teamsBot.js) (extends `ActivityHandler`).
- Server: [`chatbot/src/bot/index.js`](./chatbot/src/bot/index.js) (restify endpoint + auth).
- Teams package: [`chatbot/manifest/manifest.json`](./chatbot/manifest/manifest.json).

**Local testing loop:**

1. Run the bot locally (`npm run bot`).
2. Expose it with a tunnel (`dev tunnels` or `ngrok`) → public HTTPS URL.
3. Set the Azure Bot **messaging endpoint** to `https://<tunnel>/api/messages`.
4. Put the same **App ID** in `manifest.json`, zip the manifest + two icons, sideload into Teams.
5. Chat with the bot in Teams.

For production, deploy the bot to Azure App Service and point the messaging endpoint there.

---

## 7. Security & governance checklist

- **Honor SharePoint permissions.** App-only ingestion reads *everything* the app is granted. If different users should see different content, either (a) restrict the bot to a site whose audience matches all Teams users, or (b) implement trimming: store each chunk's source item, and at query time verify the asking user's access via Graph (on-behalf-of) before returning it.
- **Least privilege:** prefer `Sites.Selected` over `Sites.Read.All`.
- **Secrets** in Azure Key Vault / managed identity, never in code.
- **Data residency:** Azure OpenAI + Azure AI Search keep content in your tenant/region; third-party LLM APIs send chunk text out — confirm that's allowed.
- **PII / sensitivity labels:** consider excluding labeled-confidential files at ingestion.

---

## 8. Build order (suggested)

1. App registration + `Sites.Read.All` consent → confirm you can list files (`npm run ingest` against a test library).
2. Get RAG working from the CLI (`npm run ask "your question"`) before touching Teams.
3. Stand up the bot locally, tunnel, sideload manifest, chat in Teams.
4. Move vector store to Azure AI Search; add delta-sync ingestion on a timer.
5. Add permission trimming + deploy to Azure App Service.

See [`chatbot/README.md`](./chatbot/README.md) for the exact commands and env vars.
