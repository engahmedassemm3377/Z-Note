import { NOTE_COLORS, type ChatMessage, type Note, type NoteColor, type OrganizeProposal } from '../types';
import { callNonStreaming, getFastCreds, type ActiveProviderCreds } from './aiProviderTransport';
import { buildNotesContext, buildZNoteSystemPrompt, ZNOTE_IDENTITY_PROMPT } from './aiNoteContext';
import { extractJsonObject } from './aiProviderResponses';

/**
 * Rolling session memory condenser so long chats stay coherent without overflowing context.
 */
export async function summarizeChatHistory(
  creds: ActiveProviderCreds,
  existingSummary: string,
  messagesToCondense: ChatMessage[]
): Promise<string> {
  if (messagesToCondense.length === 0) return existingSummary;
  const transcript = messagesToCondense
    .filter((m) => !m.error && m.content.trim())
    .map((m) => `${m.role === 'user' ? 'Zidan' : 'Z-Note'}: ${m.content.slice(0, 600)}`)
    .join('\n');
  if (!transcript.trim()) return existingSummary;

  const updated = await callNonStreaming(
    getFastCreds(creds),
    [
      {
        role: 'system',
        content:
          'You maintain concise session memory for Z-Note, an AI companion assisting Zidan. Update the running summary with durable facts, user preferences, key topics discussed, decisions made, and open follow-ups from the older messages. Keep it strictly factual, neutral, and under 160 words as crisp bullet points. Preserve the language of key proper nouns/terms.',
      },
      {
        role: 'user',
        content: `${existingSummary.trim() ? `Existing memory:\n${existingSummary.trim()}\n\n` : ''}New older turns to fold in:\n${transcript}`,
      },
    ]
  );

  return updated.trim() || existingSummary;
}

export type TransformKind =
  | 'summarize'
  | 'rewrite_clear'
  | 'rewrite_concise'
  | 'rewrite_formal'
  | 'rewrite_casual'
  | 'rewrite_technical'
  | 'fix_grammar'
  | 'expand'
  | 'to_checklist'
  | 'action_items';

const TRANSFORM_INSTRUCTIONS: Record<TransformKind, string> = {
  summarize: 'Summarize this note clearly in 2-4 crisp bullet points preserving key facts. Return clean Markdown only.',
  rewrite_clear: 'Rewrite this note to be clearer, cleaner, and easier to scan while preserving all meaning. Return clean Markdown only.',
  rewrite_concise: 'Tighten this note to be concise and direct without losing essential details. Return clean Markdown only.',
  rewrite_formal: 'Rewrite this note in a polished, professional tone suitable for sharing with stakeholders. Return clean Markdown only.',
  rewrite_casual: 'Rewrite this note in a warm, relaxed, friendly tone. Return clean Markdown only.',
  rewrite_technical: 'Rewrite this note with crisp technical precision, clear headings, and code formatting where helpful. Return clean Markdown only.',
  fix_grammar: 'Fix spelling, grammar, and punctuation errors while keeping the author voice intact. Return clean Markdown only.',
  expand: 'Thoughtfully expand this note into a well-structured draft with concise sections and practical detail. Return clean Markdown only.',
  to_checklist: 'Convert the content into a clean Markdown checklist using "- [ ] item" lines only.',
  action_items: 'Extract concrete action items and next steps from this note as "- [ ] ..." checklist lines.',
};

export async function transformNoteText(
  creds: ActiveProviderCreds,
  title: string,
  content: string,
  kind: TransformKind
): Promise<string> {
  return callNonStreaming(creds, [
    {
      role: 'system',
      content: `You are Z-Note, the sharp writing assistant inside Z-Notes (built for Zidan by Ahmed Assem). Keep the exact language of the input note (Arabic stays Arabic, English stays English). ${TRANSFORM_INSTRUCTIONS[kind]} Output only the transformed content with zero preamble or commentary.`,
    },
    {
      role: 'user',
      content: `Title: ${title || 'Untitled'}\n\n${content}`,
    },
  ]);
}

export async function suggestTitleTagsColor(
  creds: ActiveProviderCreds,
  content: string,
  existingLabels: string[]
): Promise<{ title: string; labels: string[]; color: NoteColor }> {
  const validColors = NOTE_COLORS.map((c) => c.id).join(', ');
  const raw = await callNonStreaming(
    getFastCreds(creds),
    [
      {
        role: 'system',
        content: `You are Z-Note's smart organizer. Match the note's language for the suggested title (keep Arabic notes titled in Arabic, English in English). Respond ONLY with a JSON object matching {"title": string, "labels": string[], "color": string}. Pick 1-3 short labels (reuse existing labels when appropriate: ${existingLabels.join(', ') || 'none'}). Pick color strictly from: ${validColors}.`,
      },
      { role: 'user', content: content.slice(0, 3000) },
    ],
    { jsonMode: true }
  );
  const parsed = extractJsonObject(raw) as {
    title?: string;
    labels?: string[];
    color?: string;
  };
  const validSet = new Set(NOTE_COLORS.map((c) => c.id));
  const color = validSet.has(parsed.color as NoteColor) ? (parsed.color as NoteColor) : 'default';
  const labels = Array.isArray(parsed.labels)
    ? parsed.labels.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 4)
    : [];
  return {
    title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 80) : '',
    labels,
    color,
  };
}

export async function organizeNotesWithAI(
  creds: ActiveProviderCreds,
  notes: Note[],
  existingLabels: string[]
): Promise<OrganizeProposal[]> {
  const active = notes.filter((n) => !n.isTrashed && !n.isArchived).slice(0, 25);
  if (active.length === 0) return [];
  const validColors = NOTE_COLORS.map((c) => c.id).join(', ');
  const raw = await callNonStreaming(
    creds,
    [
      {
        role: 'system',
        content: `You are Z-Note, an intelligent organizer built for Zidan by Ahmed Assem. Review the notes below and suggest improvements ONLY where genuinely helpful (naming untitled notes, adding missing labels, or harmonizing colors). Match each note's language for suggested titles. Reuse existing labels when fitting (${existingLabels.join(', ') || 'none'}). Allowed colors: ${validColors}. Return ONLY JSON: {"proposals":[{"noteId":"...","suggestedTitle":"optional","suggestedLabels":["optional"],"suggestedColor":"optional","reason":"brief plain reason"}]}. Max 8 proposals.`,
      },
      { role: 'user', content: buildNotesContext(active, 11000) },
    ],
    { jsonMode: true }
  );
  const parsed = extractJsonObject(raw) as {
    proposals?: Array<{
      noteId?: string;
      suggestedTitle?: string;
      suggestedLabels?: string[];
      suggestedColor?: string;
      reason?: string;
    }>;
  };
  const noteMap = new Map(active.map((n) => [n.id, n]));
  const colorSet = new Set(NOTE_COLORS.map((c) => c.id));
  return (parsed.proposals ?? [])
    .filter((p) => p.noteId && noteMap.has(p.noteId))
    .map((p, i) => {
      const target = noteMap.get(p.noteId!)!;
      return {
        id: `prop_${Date.now().toString(36)}_${i}`,
        noteId: target.id,
        currentTitle: target.title || 'Untitled note',
        suggestedTitle: p.suggestedTitle?.trim() || undefined,
        suggestedLabels: Array.isArray(p.suggestedLabels)
          ? p.suggestedLabels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 4)
          : undefined,
        suggestedColor:
          p.suggestedColor && colorSet.has(p.suggestedColor as NoteColor)
            ? (p.suggestedColor as NoteColor)
            : undefined,
        reason: p.reason?.trim() || 'Improves note organization and findability.',
      };
    });
}

export async function generateWeeklyDigest(
  creds: ActiveProviderCreds,
  notes: Note[]
): Promise<{ title: string; content: string }> {
  const active = notes.filter((n) => !n.isTrashed && !n.isArchived).slice(0, 25);
  const content = await callNonStreaming(creds, [
    {
      role: 'system',
      content: `${ZNOTE_IDENTITY_PROMPT}\n\n## Task: Notebook Digest\nCreate a calm, warm, well-structured Markdown digest for Zidan summarizing key themes, standout ideas, connections across notes, and open checklist items. Keep it scannable and grounded strictly in the notes below. Use the dominant language of the notes.`,
    },
    { role: 'user', content: buildNotesContext(active, 12000) },
  ]);
  const today = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return { title: `Notebook Digest — ${today}`, content };
}
