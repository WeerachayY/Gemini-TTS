'use strict';
// App-only Microsoft Graph client for reading a SharePoint site's documents.
// Requires an Entra ID app registration with Sites.Read.All (or Sites.Selected) consented.
require('isomorphic-fetch');
const { ConfidentialClientApplication } = require('@azure/msal-node');
const { Client } = require('@microsoft/microsoft-graph-client');
const config = require('../config');

function buildGraphClient() {
  const { tenantId, clientId, clientSecret } = config.graph;
  const cca = new ConfidentialClientApplication({
    auth: {
      clientId,
      clientSecret,
      authority: `https://login.microsoftonline.com/${tenantId}`,
    },
  });

  return Client.init({
    authProvider: async (done) => {
      try {
        const result = await cca.acquireTokenByClientCredential({
          scopes: ['https://graph.microsoft.com/.default'],
        });
        done(null, result.accessToken);
      } catch (err) {
        done(err, null);
      }
    },
  });
}

// Resolve "contoso.sharepoint.com" + "sites/Knowledge" to a Graph site id.
async function getSiteId(client) {
  const { hostname, sitePath } = config.sharepoint;
  const site = await client.api(`/sites/${hostname}:/${sitePath}`).get();
  return site.id;
}

// List all document libraries (drives) on the site.
async function listDrives(client, siteId) {
  const res = await client.api(`/sites/${siteId}/drives`).get();
  return res.value; // [{ id, name, ... }]
}

// Recursively list every file (driveItem with a `file` facet) under a drive.
async function listAllFiles(client, driveId, itemId = 'root') {
  const files = [];
  const path =
    itemId === 'root'
      ? `/drives/${driveId}/root/children`
      : `/drives/${driveId}/items/${itemId}/children`;

  let page = await client.api(path).get();
  while (true) {
    for (const item of page.value) {
      if (item.folder) {
        const nested = await listAllFiles(client, driveId, item.id);
        files.push(...nested);
      } else if (item.file) {
        files.push({
          driveId,
          itemId: item.id,
          name: item.name,
          webUrl: item.webUrl,
          mimeType: item.file.mimeType,
          size: item.size,
          lastModified: item.lastModifiedDateTime,
        });
      }
    }
    if (!page['@odata.nextLink']) break;
    page = await client.api(page['@odata.nextLink']).get();
  }
  return files;
}

// Download a file's raw bytes.
async function downloadFile(client, driveId, itemId) {
  // .getStream() returns a readable stream; collect to a Buffer.
  const stream = await client.api(`/drives/${driveId}/items/${itemId}/content`).getStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

module.exports = { buildGraphClient, getSiteId, listDrives, listAllFiles, downloadFile };
