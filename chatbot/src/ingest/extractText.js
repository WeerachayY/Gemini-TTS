'use strict';
// Extract plain text from a downloaded SharePoint file buffer, by mime/extension.
const mammoth = require('mammoth');
const pdfParse = require('pdf-parse');

async function extractText(buffer, name, mimeType) {
  const lower = (name || '').toLowerCase();

  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    const data = await pdfParse(buffer);
    return data.text;
  }

  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const { value } = await mammoth.extractRawText({ buffer });
    return value;
  }

  if (lower.endsWith('.txt') || lower.endsWith('.md') || (mimeType || '').startsWith('text/')) {
    return buffer.toString('utf8');
  }

  if (lower.endsWith('.html') || lower.endsWith('.aspx') || mimeType === 'text/html') {
    return buffer
      .toString('utf8')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Unsupported (images, xlsx, pptx, etc.) — extend as needed.
  return '';
}

module.exports = { extractText };
