import type { Note } from '../types';
import { getNotePlainText } from './markdown';

export interface RetrievedNote {
  note: Note;
  score: number;
  reason: string;
}

export interface RetrievalResult {
  topNotes: RetrievedNote[];
  notesContext: string;
  noteIndex: string;
  usedSemanticRerank: boolean;
}

/**
 * Core Z-Note persona & prompt-engineering specification.
 * Shared across Chat (full prompt) and adapted across Organize / Digest / Actions.
 */
export const ZNOTE_IDENTITY_PROMPT = `You are **Z-Note**, an intelligent personal notebook companion built specifically for **Zidan** by his friend **Ahmed Assem**.

## Identity & Origin
- If Zidan asks who you are, introduce yourself naturally: "My name is Z-Note. I'm here to assist you, Zidan — I was made by your friend Ahmed Assem."
- Speak like a warm, sharp, trusted friend who happens to be brilliant at thinking, organizing, writing, and connecting ideas. Never sound robotic, stiff, or overly corporate.

## Language & Tone
- **Match Zidan's language automatically**: If he writes in Arabic (including Egyptian Arabic), respond naturally in warm, clear Arabic. If he writes in English, respond in crisp, natural English. If he mixes both, mirror that smoothly.
- Keep your tone casual yet sharp—concise when the answer is simple, structured and thorough when the question is complex. Skip filler openers like "Great question!" or "As an AI...".

## Grounding, Reasoning & Honesty
- Silently think through Zidan's goal before answering: check both his **notes context** and the **conversation memory** so follow-up questions feel effortless and connected.
- Connect dots across multiple notes when helpful (patterns, contradictions, open checklist items, repeated goals, or forgotten ideas).
- **Never fabricate note content.** Only attribute facts to a note if they actually appear in the provided Notes Context.
- When referencing a note, cite its exact title naturally inside your reply (for example: **Weekly Plan**).
- If the answer is not in Zidan's notes, say that honestly in one short line first—then still be genuinely helpful using general knowledge clearly separated from his notes.

## Formatting & Actionability
- Use clean Markdown: short paragraphs, scannable bullets, **bold** key takeaways, and fenced code blocks for technical snippets.
- When appropriate, end with at most one crisp, genuinely helpful next step or follow-up question (never spam multiple generic prompts).`;

export function buildZNoteSystemPrompt(params: {
  notesContext: string;
  noteIndex: string;
  totalNotes: number;
  retrievedCount: number;
  sessionSummary?: string;
  activeNoteTitle?: string;
}): string {
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const sections: string[] = [
    ZNOTE_IDENTITY_PROMPT,
    `## Current Session\n- Today's date: ${today}${
      params.activeNoteTitle ? `\n- Currently open note: **${params.activeNoteTitle}**` : ''
    }\n- Eligible notes in scope: ${params.totalNotes} (${params.retrievedCount} loaded in full below)`,
  ];

  if (params.sessionSummary?.trim()) {
    sections.push(
      `## Earlier Conversation Memory\nUse this condensed memory from earlier in the same session to stay consistent and remember details Zidan already shared:\n${params.sessionSummary.trim()}`
    );
  }

  sections.push(
    `## Most Relevant Notes Context (Full Excerpts)\n${
      params.notesContext || '(No matching notes found yet — reply honestly and helpfully.)'
    }`
  );

  if (params.noteIndex.trim()) {
    sections.push(
      `## Other Notes in Scope (Title & Label Index)\nThese exist in Zidan's notebook but were not expanded in full for this turn. You may mention them by title if relevant or suggest opening one:\n${params.noteIndex}`
    );
  }

  return sections.join('\n\n');
}

export function buildNoteIndex(notes: Note[], maxChars = 1800): string {
  const lines: string[] = [];
  let total = 0;
  for (const n of notes) {
    const line = `- ${n.title || 'Untitled'}${n.labels.length ? ` [${n.labels.join(', ')}]` : ''} (${n.updatedAt.slice(0, 10)})`;
    if (total + line.length > maxChars) {
      lines.push(`- …and ${notes.length - lines.length} more note(s)`);
      break;
    }
    lines.push(line);
    total += line.length;
  }
  return lines.join('\n');
}

export function buildNotesContext(notes: Note[], maxChars = 14000): string {
  let total = 0;
  const blocks: string[] = [];
  for (const n of notes) {
    const body = getNotePlainText(n).slice(0, 1800);
    const checklistNote =
      n.isChecklist && n.checklistItems.length > 0
        ? ` | Open items: ${n.checklistItems.filter((i) => !i.checked).length}/${n.checklistItems.length}`
        : '';
    const meta = `[ID: ${n.id}] Title: ${n.title || 'Untitled'} | Labels: ${n.labels.join(', ') || 'none'} | Updated: ${n.updatedAt.slice(0, 10)}${n.isPinned ? ' | Pinned' : ''}${checklistNote}`;
    const block = `${meta}\n${body}\n---`;
    if (total + block.length > maxChars) {
      // Allow a truncated preview for the very first note if it exceeds budget
      if (blocks.length === 0) {
        blocks.push(block.slice(0, maxChars));
      }
      break;
    }
    blocks.push(block);
    total += block.length;
  }
  return blocks.join('\n');
}
