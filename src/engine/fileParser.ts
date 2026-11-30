import type { ParsedFile } from './contract';

export class UnsupportedFileError extends Error {
  constructor() {
    super('Please choose a .pdf, .docx or .txt file.');
    this.name = 'UnsupportedFileError';
  }
}

/** Nothing here leaves the browser: the pdf.js worker ships with the app. */
export async function parseFile(file: File): Promise<ParsedFile> {
  const ext = file.name.toLowerCase().split('.').pop();
  const fileName = file.name;
  if (ext === 'txt') return { fileName, kind: 'txt', text: normalise(await file.text()), scanned: false };
  if (ext === 'docx') {
    const { default: mammoth } = await import('mammoth');
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { fileName, kind: 'docx', text: normalise(value), scanned: false };
  }
  if (ext === 'pdf') {
    const { text, pages } = await readPdf(await file.arrayBuffer());
    return { fileName, kind: 'pdf', text, scanned: isScanned(text, pages) };
  }
  throw new UnsupportedFileError();
}

export function isScanned(text: string, pages: number): boolean {
  return text.replace(/\s/g, '').length < 40 * Math.max(1, pages);
}

function normalise(s: string): string {
  return s.replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/ /g, ' ').normalize('NFC');
}

async function readPdf(data: ArrayBuffer): Promise<{ text: string; pages: number }> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      let out = '';
      for (const item of items) if ('str' in item) out += item.str + (item.hasEOL ? '\n' : '');
      pages.push(out);
    }
    return { text: normalise(pages.join('\n\n')), pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}
