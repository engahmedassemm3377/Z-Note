import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { Note } from '../types';
import { getAttachmentBlob } from './db';
import { getNoteFileName, serializeNoteToMarkdown } from './markdown';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function baseFileStem(note: Note): string {
  const name = getNoteFileName(note).replace(/\.md$/i, '');
  return name || 'note';
}

export function exportNoteAsMarkdown(note: Note, includeFrontmatter = true) {
  const md = serializeNoteToMarkdown(note, includeFrontmatter);
  triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${baseFileStem(note)}.md`);
}

function parseInlineRuns(text: string, sizeHalfPts = 22): TextRun[] {
  const runs: TextRun[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(new TextRun({ text: text.slice(lastIndex, match.index), size: sizeHalfPts, font: 'Calibri' }));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(new TextRun({ text: token.slice(2, -2), bold: true, size: sizeHalfPts, font: 'Calibri' }));
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(new TextRun({ text: token.slice(1, -1), italics: true, size: sizeHalfPts, font: 'Calibri' }));
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: 'Consolas',
          size: Math.max(18, sizeHalfPts - 2),
          color: '0F766E',
        })
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    runs.push(new TextRun({ text: text.slice(lastIndex), size: sizeHalfPts, font: 'Calibri' }));
  }
  return runs.length > 0 ? runs : [new TextRun({ text, size: sizeHalfPts, font: 'Calibri' })];
}

export async function exportNoteAsDocx(note: Note) {
  const children: Paragraph[] = [];
  if (note.title) {
    children.push(
      new Paragraph({
        text: note.title,
        heading: HeadingLevel.TITLE,
        spacing: { after: 160 },
      })
    );
  }

  const metaParts: string[] = [];
  if (note.labels.length > 0) metaParts.push(note.labels.join(', '));
  metaParts.push(`Updated ${new Date(note.updatedAt).toLocaleDateString()}`);
  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: metaParts.join(' · '),
          color: '64748B',
          size: 18,
          italics: true,
        }),
      ],
      spacing: { after: 240 },
    })
  );

  if (note.isChecklist) {
    for (const item of note.checklistItems) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: item.checked ? '☑ ' : '☐ ', size: 22 }),
            new TextRun({
              text: item.text,
              size: 22,
              strike: item.checked,
              color: item.checked ? '64748B' : '1E293B',
            }),
          ],
          spacing: { after: 100 },
        })
      );
    }
  } else {
    const lines = note.content.split(/\r?\n/);
    let inCode = false;
    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 19, color: '0F172A' })],
            shading: { fill: 'F1F5F9' },
            spacing: { after: 40 },
          })
        );
        continue;
      }
      if (line.startsWith('### ')) {
        children.push(new Paragraph({ text: line.slice(4), heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 100 } }));
      } else if (line.startsWith('## ')) {
        children.push(new Paragraph({ text: line.slice(3), heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 100 } }));
      } else if (line.startsWith('# ')) {
        children.push(new Paragraph({ text: line.slice(2), heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } }));
      } else if (line.startsWith('> ')) {
        children.push(
          new Paragraph({
            children: parseInlineRuns(line.slice(2), 21),
            indent: { left: 400 },
            spacing: { before: 80, after: 100 },
          })
        );
      } else if (/^\s*-\s*\[([ xX])\]\s*/.test(line)) {
        const m = line.match(/^\s*-\s*\[([ xX])\]\s*(.*)$/)!;
        const checked = m[1].toLowerCase() === 'x';
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: checked ? '☑ ' : '☐ ', size: 22 }),
              new TextRun({ text: m[2], size: 22, strike: checked }),
            ],
            spacing: { after: 80 },
          })
        );
      } else if (/^\s*[-*]\s+/.test(line)) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: '• ', size: 22 }), ...parseInlineRuns(line.replace(/^\s*[-*]\s+/, ''), 22)],
            indent: { left: 260 },
            spacing: { after: 80 },
          })
        );
      } else {
        children.push(
          new Paragraph({
            children: parseInlineRuns(line || ' ', 22),
            spacing: { after: 110 },
          })
        );
      }
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: 'Exported from Z-Notes · By Ahmed Assem', size: 16, color: '94A3B8' })],
      spacing: { before: 320 },
    })
  );

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${baseFileStem(note)}.docx`);
}

export function exportNoteAsPdf(note: Note) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 52;
  const maxW = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }
  };

  if (note.title) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.setTextColor(24, 34, 48);
    const titleLines = pdf.splitTextToSize(note.title, maxW) as string[];
    ensureSpace(titleLines.length * 26);
    pdf.text(titleLines, margin, y);
    y += titleLines.length * 26 + 4;
  }

  const meta = [
    ...(note.labels.length ? [note.labels.join(', ')] : []),
    `Updated ${new Date(note.updatedAt).toLocaleDateString()}`,
  ].join('  ·  ');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(meta, margin, y);
  y += 14;
  pdf.setDrawColor(218, 224, 232);
  pdf.line(margin, y, pageWidth - margin, y);
  y += 22;

  const bodyFontSize = note.textSize === 'sm' ? 10 : note.textSize === 'lg' ? 12.5 : note.textSize === 'xl' ? 14 : 11;

  if (note.isChecklist) {
    for (const item of note.checklistItems) {
      ensureSpace(20);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(bodyFontSize);
      pdf.setTextColor(item.checked ? 120 : 30, item.checked ? 130 : 41, item.checked ? 145 : 59);
      const line = `${item.checked ? '[x]' : '[ ]'}  ${item.text}`;
      const wrapped = pdf.splitTextToSize(line, maxW) as string[];
      pdf.text(wrapped, margin, y);
      y += wrapped.length * (bodyFontSize + 6) + 2;
    }
  } else {
    const lines = note.content.split(/\r?\n/);
    let inCode = false;
    for (const raw of lines) {
      if (raw.trim().startsWith('```')) {
        inCode = !inCode;
        y += 6;
        continue;
      }
      if (inCode) {
        pdf.setFont('courier', 'normal');
        pdf.setFontSize(9.5);
        pdf.setTextColor(15, 23, 42);
        const wrapped = pdf.splitTextToSize(raw || ' ', maxW - 18) as string[];
        const blockH = wrapped.length * 14 + 4;
        ensureSpace(blockH);
        pdf.setFillColor(241, 245, 249);
        pdf.rect(margin, y - 10, maxW, blockH, 'F');
        pdf.text(wrapped, margin + 9, y);
        y += blockH;
        continue;
      }

      if (raw.startsWith('# ')) {
        ensureSpace(28);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(17);
        pdf.setTextColor(20, 30, 46);
        const wrapped = pdf.splitTextToSize(raw.slice(2), maxW) as string[];
        pdf.text(wrapped, margin, y + 4);
        y += wrapped.length * 22 + 8;
      } else if (raw.startsWith('## ')) {
        ensureSpace(24);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(14);
        pdf.setTextColor(20, 30, 46);
        const wrapped = pdf.splitTextToSize(raw.slice(3), maxW) as string[];
        pdf.text(wrapped, margin, y + 2);
        y += wrapped.length * 19 + 6;
      } else if (raw.startsWith('### ')) {
        ensureSpace(20);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(12);
        pdf.setTextColor(30, 41, 59);
        const wrapped = pdf.splitTextToSize(raw.slice(4), maxW) as string[];
        pdf.text(wrapped, margin, y);
        y += wrapped.length * 16 + 4;
      } else if (!raw.trim()) {
        y += 8;
      } else {
        const cleanText = raw
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/\*([^*]+)\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/^\s*[-*]\s+/, '• ');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(bodyFontSize);
        pdf.setTextColor(34, 42, 54);
        const wrapped = pdf.splitTextToSize(cleanText, maxW) as string[];
        ensureSpace(wrapped.length * (bodyFontSize + 6));
        pdf.text(wrapped, margin, y);
        y += wrapped.length * (bodyFontSize + 6) + 2;
      }
    }
  }

  // Page footer numbers
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`Z-Notes  ·  Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 28, {
      align: 'right',
    });
  }

  pdf.save(`${baseFileStem(note)}.pdf`);
}

export async function exportNotebookAsZip(notes: Note[]) {
  const zip = new JSZip();
  const attFolder = zip.folder('attachments');
  for (const note of notes) {
    if (note.isTrashed) continue;
    zip.file(getNoteFileName(note), serializeNoteToMarkdown(note, true));
    if (attFolder) {
      for (const att of note.attachments) {
        const blob = await getAttachmentBlob(att.id);
        if (blob) {
          const safeName = `${att.id}_${att.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          attFolder.file(safeName, blob);
        }
      }
    }
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `z-notes-backup-${dateStamp}.zip`);
}
