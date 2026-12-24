import { createId, type AttachmentMeta, type ChecklistItem, type Note, type NoteColor, type TextSize } from '../types';

const VALID_COLORS: NoteColor[] = ['default', 'mist', 'seafoam', 'sand', 'blush', 'lavender', 'sky', 'butter'];
const VALID_SIZES: TextSize[] = ['sm', 'md', 'lg', 'xl'];

export function sanitizeFileName(raw: string, fallbackId: string): string {
  const base = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48);
  const safeBase = base || 'untitled';
  const suffix = fallbackId.replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'note';
  return `${safeBase}-${suffix}.md`;
}

export function getNoteFileName(note: Note): string {
  return note.fileName && note.fileName.endsWith('.md')
    ? note.fileName
    : sanitizeFileName(note.title, note.id);
}

export function checklistToMarkdown(items: ChecklistItem[]): string {
  return items.map((item) => `- [${item.checked ? 'x' : ' '}] ${item.text}`).join('\n');
}

export function markdownToChecklist(body: string): ChecklistItem[] {
  const lines = body.split(/\r?\n/);
  const items: ChecklistItem[] = [];
  for (const line of lines) {
    const match = line.match(/^\s*-\s*\[([ xX])\]\s*(.*)$/);
    if (match) {
      items.push({
        id: createId('chk'),
        checked: match[1].toLowerCase() === 'x',
        text: match[2] ?? '',
      });
    } else if (line.trim()) {
      items.push({
        id: createId('chk'),
        checked: false,
        text: line.trim(),
      });
    }
  }
  return items;
}

function escapeYamlString(val: string): string {
  return JSON.stringify(val ?? '');
}

export function serializeNoteToMarkdown(note: Note, includeFrontmatter = true): string {
  const bodyContent = note.isChecklist
    ? checklistToMarkdown(note.checklistItems)
    : note.content;

  if (!includeFrontmatter) {
    return note.title ? `# ${note.title}\n\n${bodyContent}` : bodyContent;
  }

  const lines: string[] = [
    '---',
    `id: ${escapeYamlString(note.id)}`,
    `title: ${escapeYamlString(note.title)}`,
    `color: ${note.color}`,
    `pinned: ${note.isPinned ? 'true' : 'false'}`,
    `archived: ${note.isArchived ? 'true' : 'false'}`,
    `trashed: ${note.isTrashed ? 'true' : 'false'}`,
    `checklist: ${note.isChecklist ? 'true' : 'false'}`,
    `textSize: ${note.textSize}`,
    `labels: [${note.labels.map(escapeYamlString).join(', ')}]`,
    `createdAt: ${escapeYamlString(note.createdAt)}`,
    `updatedAt: ${escapeYamlString(note.updatedAt)}`,
  ];

  if (note.reminderAt) {
    lines.push(`reminderAt: ${escapeYamlString(note.reminderAt)}`);
  }
  if (note.trashedAt) {
    lines.push(`trashedAt: ${escapeYamlString(note.trashedAt)}`);
  }
  if (note.attachments.length > 0) {
    lines.push(
      `attachments: ${JSON.stringify(
        note.attachments.map((a) => ({
          id: a.id,
          name: a.name,
          mimeType: a.mimeType,
          size: a.size,
          isImage: a.isImage,
          createdAt: a.createdAt,
        }))
      )}`
    );
  }
  lines.push('---', '');

  return `${lines.join('\n')}${bodyContent}`;
}

export function parseMarkdownToNote(raw: string, fileName?: string): Note {
  const now = new Date().toISOString();
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  if (!fmMatch) {
    const titleMatch = raw.match(/^#\s+(.+)\r?\n+/);
    const title = titleMatch ? titleMatch[1].trim() : (fileName ? fileName.replace(/\.md$/i, '') : '');
    const content = titleMatch ? raw.slice(titleMatch[0].length) : raw;
    return {
      id: createId('note'),
      title,
      content,
      isChecklist: false,
      checklistItems: [],
      color: 'default',
      labels: [],
      isPinned: false,
      isArchived: false,
      isTrashed: false,
      textSize: 'md',
      attachments: [],
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local',
      fileName,
    };
  }

  const header = fmMatch[1];
  const body = fmMatch[2] ?? '';
  const meta: Record<string, string> = {};
  for (const line of header.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }

  const parseStr = (v?: string, fallback = '') => {
    if (!v) return fallback;
    try {
      const parsed = JSON.parse(v);
      return typeof parsed === 'string' ? parsed : fallback;
    } catch {
      return v.replace(/^['"]|['"]$/g, '');
    }
  };

  let labels: string[] = [];
  if (meta.labels) {
    try {
      const parsed = JSON.parse(meta.labels);
      if (Array.isArray(parsed)) {
        labels = parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      }
    } catch {
      labels = [];
    }
  }

  const noteId = parseStr(meta.id, createId('note'));
  let attachments: AttachmentMeta[] = [];
  if (meta.attachments) {
    try {
      const parsed = JSON.parse(meta.attachments);
      if (Array.isArray(parsed)) {
        attachments = parsed.map((a) => ({
          id: String(a.id || createId('att')),
          noteId,
          name: String(a.name || 'attachment'),
          mimeType: String(a.mimeType || 'application/octet-stream'),
          size: Number(a.size || 0),
          isImage: Boolean(a.isImage),
          createdAt: String(a.createdAt || now),
        }));
      }
    } catch {
      attachments = [];
    }
  }

  const color = VALID_COLORS.includes(meta.color as NoteColor) ? (meta.color as NoteColor) : 'default';
  const textSize = VALID_SIZES.includes(meta.textSize as TextSize) ? (meta.textSize as TextSize) : 'md';
  const isChecklist = meta.checklist === 'true';

  return {
    id: noteId,
    title: parseStr(meta.title, ''),
    content: isChecklist ? '' : body,
    isChecklist,
    checklistItems: isChecklist ? markdownToChecklist(body) : [],
    color,
    labels,
    isPinned: meta.pinned === 'true',
    isArchived: meta.archived === 'true',
    isTrashed: meta.trashed === 'true',
    trashedAt: meta.trashedAt ? parseStr(meta.trashedAt) : undefined,
    textSize,
    reminderAt: meta.reminderAt ? parseStr(meta.reminderAt) : undefined,
    attachments,
    createdAt: parseStr(meta.createdAt, now),
    updatedAt: parseStr(meta.updatedAt, now),
    syncStatus: 'local',
    fileName,
  };
}

export function getNotePlainText(note: Note): string {
  const body = note.isChecklist
    ? note.checklistItems.map((i) => `${i.checked ? '[x]' : '[ ]'} ${i.text}`).join('\n')
    : note.content;
  return `${note.title}\n${body}`.trim();
}
