'use strict';
// Ingestion pipeline: SharePoint -> text -> chunks -> embeddings -> vector store.
// Run: npm run ingest
const {
  buildGraphClient,
  getSiteId,
  listDrives,
  listAllFiles,
  downloadFile,
} = require('../graph/sharepointClient');
const { extractText } = require('./extractText');
const { chunkText } = require('./chunk');
const { embedMany } = require('../rag/embeddings');
const vectorStore = require('../rag/vectorStore');

async function main() {
  const client = buildGraphClient();
  const siteId = await getSiteId(client);
  console.log('Site id:', siteId);

  const drives = await listDrives(client, siteId);
  console.log(`Found ${drives.length} document librar${drives.length === 1 ? 'y' : 'ies'}.`);

  let totalChunks = 0;

  for (const drive of drives) {
    const files = await listAllFiles(client, drive.id);
    console.log(`  ${drive.name}: ${files.length} files`);

    for (const file of files) {
      try {
        const buf = await downloadFile(client, file.driveId, file.itemId);
        const text = await extractText(buf, file.name, file.mimeType);
        if (!text.trim()) continue;

        const chunks = chunkText(text);
        if (chunks.length === 0) continue;

        const vectors = await embedMany(chunks);
        const records = chunks.map((chunk, i) => ({
          id: `${file.itemId}::${i}`,
          vector: vectors[i],
          text: chunk,
          metadata: {
            itemId: file.itemId,
            title: file.name,
            webUrl: file.webUrl,
            chunkIndex: i,
            lastModified: file.lastModified,
          },
        }));

        // Refresh: drop old chunks for this file, then upsert the new set.
        vectorStore.deleteBySource(file.itemId);
        vectorStore.upsert(records);
        totalChunks += records.length;
        console.log(`    indexed ${file.name} (${records.length} chunks)`);
      } catch (err) {
        console.warn(`    skipped ${file.name}: ${err.message}`);
      }
    }
  }

  console.log(`Done. ${totalChunks} chunks indexed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
