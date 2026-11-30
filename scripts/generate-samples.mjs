// Writes text-based sample files from the fictional tenancy text. Runs before dev and build.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const text = (await readFile('src/data/sampleTenancy.txt', 'utf8')).replace(/\r\n/g, '\n').trimEnd();
const paragraphs = text.split('\n');
await mkdir('public/samples', { recursive: true });

const pdf = await PDFDocument.create();
pdf.setTitle('Sample tenancy agreement (fictional)');
const font = await pdf.embedFont(StandardFonts.TimesRoman);
const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
const [width, height, margin, size, leading] = [595, 842, 64, 11, 15];
let page = pdf.addPage([width, height]);
let y = height - margin;
for (const [i, p] of paragraphs.entries()) {
  const face = i === 0 ? bold : font;
  const lines = [''];
  for (const word of p.split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (face.widthOfTextAtSize(next, size) > width - margin * 2) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  for (const line of lines) {
    if (y < margin) {
      page = pdf.addPage([width, height]);
      y = height - margin;
    }
    page.drawText(line, { x: margin, y, size, font: face });
    y -= leading;
  }
}
await writeFile('public/samples/sample-tenancy.pdf', await pdf.save());

const doc = new Document({
  title: 'Sample tenancy agreement (fictional)',
  sections: [{ children: paragraphs.map((p, i) => new Paragraph({ children: [new TextRun({ text: p, bold: i === 0 })] })) }],
});
await writeFile('public/samples/sample-tenancy.docx', await Packer.toBuffer(doc));
await writeFile('public/samples/sample-tenancy.txt', `${text}\n`);
console.log(`Samples written (${pdf.getPageCount()} PDF pages).`);
