export type NoteColor =
  | 'default'
  | 'mist'
  | 'seafoam'
  | 'sand'
  | 'blush'
  | 'lavender'
  | 'sky'
  | 'butter';

export type TextSize = 'sm' | 'md' | 'lg' | 'xl';

export type AIProviderId = 'openrouter' | 'google' | 'groq';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'conflict';

export type AppView = 'notes' | 'reminders' | 'archive' | 'trash' | `label:${string}`;

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface AttachmentMeta {
  id: string;
  noteId: string;
  name: string;
  mimeType: string;
  size: number;
  isImage: boolean;
  createdAt: string;
  driveFileId?: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  isChecklist: boolean;
  checklistItems: ChecklistItem[];
  color: NoteColor;
  labels: string[];
  isPinned: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  trashedAt?: string;
  textSize: TextSize;
  reminderAt?: string;
  attachments: AttachmentMeta[];
  createdAt: string;
  updatedAt: string;
  driveFileId?: string;
  contentHash?: string;
  syncStatus: SyncStatus;
  fileName?: string;
}

export interface EncryptedPayload {
  version: 1;
  iv: string; // base64 96-bit
  data: string; // base64 ciphertext
}

export interface StoredVaultRecord {
  id: 'primary';
  salt: string; // base64 128-bit
  verifier: EncryptedPayload;
  encryptedKeys?: EncryptedPayload;
  syncKeysToDrive: boolean;
  activeProvider: AIProviderId;
  providerModels: Record<AIProviderId, string>;
  updatedAt: string;
}

export interface DecryptedApiKeys {
  openrouter?: string;
  google?: string;
  groq?: string;
}

export interface DriveConflict {
  noteId: string;
  localNote: Note;
  remoteNote: Note;
}

export interface ChatCitation {
  noteId: string;
  title: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: ChatCitation[];
  createdAt: string;
  error?: boolean;
}

export interface ChatSessionRecord {
  messages: ChatMessage[];
  summary: string;
  summarizedCount?: number;
  updatedAt: string;
}

export interface OrganizeProposal {
  id: string;
  noteId: string;
  currentTitle: string;
  suggestedTitle?: string;
  suggestedLabels?: string[];
  suggestedColor?: NoteColor;
  reason: string;
  applied?: boolean;
  dismissed?: boolean;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export const NOTE_COLORS: Array<{
  id: NoteColor;
  label: string;
  lightSwatch: string;
  darkSwatch: string;
  className: string;
}> = [
  { id: 'default', label: 'Default', lightSwatch: '#FFFFFF', darkSwatch: '#13284A', className: 'note-tint-default' },
  { id: 'mist', label: 'Mist', lightSwatch: '#DDE8F1', darkSwatch: '#123A5C', className: 'note-tint-mist' },
  { id: 'seafoam', label: 'Seafoam', lightSwatch: '#D5EDE7', darkSwatch: '#0E4855', className: 'note-tint-seafoam' },
  { id: 'sand', label: 'Sand', lightSwatch: '#EFE4D0', darkSwatch: '#473D32', className: 'note-tint-sand' },
  { id: 'blush', label: 'Blush', lightSwatch: '#F2DCDE', darkSwatch: '#4C2840', className: 'note-tint-blush' },
  { id: 'lavender', label: 'Lavender', lightSwatch: '#E4DEF4', darkSwatch: '#33285C', className: 'note-tint-lavender' },
  { id: 'sky', label: 'Sky', lightSwatch: '#D6E6F7', darkSwatch: '#163D76', className: 'note-tint-sky' },
  { id: 'butter', label: 'Butter', lightSwatch: '#F2EBC8', darkSwatch: '#3F4432', className: 'note-tint-butter' },
];

export const TEXT_SIZE_OPTIONS: Array<{ id: TextSize; label: string; editorClass: string; previewClass: string }> = [
  { id: 'sm', label: 'S', editorClass: 'text-[13.5px] leading-[1.6]', previewClass: 'text-[12.5px] leading-[1.5]' },
  { id: 'md', label: 'M', editorClass: 'text-[15px] leading-[1.65]', previewClass: 'text-[13.5px] leading-[1.55]' },
  { id: 'lg', label: 'L', editorClass: 'text-[17px] leading-[1.65]', previewClass: 'text-[15px] leading-[1.6]' },
  { id: 'xl', label: 'XL', editorClass: 'text-[20px] leading-[1.6]', previewClass: 'text-[16.5px] leading-[1.55]' },
];

export interface ProviderModelPreset {
  id: string;
  label: string;
  quota: string;
  recommended?: boolean;
}

export interface ProviderMeta {
  id: AIProviderId;
  name: string;
  placeholder: string;
  docsUrl: string;
  defaultModel: string;
  freeQuota: string;
  presetModels: ProviderModelPreset[];
  description: string;
}

export const AI_PROVIDERS: Record<AIProviderId, ProviderMeta> = {
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    placeholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    defaultModel: 'openrouter/free',
    freeQuota: 'Free tier: 20 req/min · 50 req/day (auto-router avoids hitting limits)',
    presetModels: [
      {
        id: 'openrouter/free',
        label: 'Auto Free Router (Recommended)',
        quota: 'Best availability · auto-switches free models',
        recommended: true,
      },
      {
        id: 'nvidia/nemotron-3.5-lightning:free',
        label: 'Nemotron 3.5 Lightning (Free)',
        quota: 'Fast text · 20 RPM / 50 RPD',
      },
      {
        id: 'nvidia/nemotron-3.5-super-vl:free',
        label: 'Nemotron 3.5 Super VL (Free)',
        quota: 'All-rounder · 20 RPM / 50 RPD',
      },
      {
        id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        label: 'Nemotron 3 Ultra (Free)',
        quota: 'Deeper reasoning · 20 RPM / 50 RPD',
      },
    ],
    description: '100% free-tier models with automatic failover via openrouter/free.',
  },
  google: {
    id: 'google',
    name: 'Google Gemini',
    placeholder: 'AIza...',
    docsUrl: 'https://aistudio.google.com/apikey',
    defaultModel: 'gemini-3.5-flash-lite',
    freeQuota: 'Free tier · highest speed & daily quota on Flash-Lite',
    presetModels: [
      {
        id: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash-Lite (Recommended)',
        quota: 'Fastest · highest free quota',
        recommended: true,
      },
      {
        id: 'gemini-helium',
        label: 'Gemini Helium (Free)',
        quota: 'Deeper reasoning · slower free tier',
      },
    ],
    description: 'Server-powered free-tier Gemini models—works out of the box.',
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    placeholder: 'gsk_...',
    docsUrl: 'https://console.groq.com/keys',
    defaultModel: 'openai/gpt-oss-20b',
    freeQuota: 'Free tier: 10 req/min · 100 req/day · 200K tokens/day per model',
    presetModels: [
      {
        id: 'openai/gpt-oss-20b',
        label: 'GPT-OSS 20B (Recommended)',
        quota: 'Fastest · 100 req/day free',
        recommended: true,
      },
      {
        id: 'qwen/qwen3.8-27b',
        label: 'Qwen 3.8 27B (Free)',
        quota: 'Balanced · 100 req/day free',
      },
      {
        id: 'openai/gpt-oss-120b',
        label: 'GPT-OSS 120B (Free)',
        quota: 'Smarter · 100 req/day free',
      },
    ],
    description: 'Ultra-fast free-tier inference (100 req/day per model).',
  },
};

export function sanitizeFreeModelId(provider: AIProviderId, modelId?: string): string {
  const allowed = AI_PROVIDERS[provider].presetModels;
  if (modelId && allowed.some((m) => m.id === modelId)) {
    return modelId;
  }
  return AI_PROVIDERS[provider].defaultModel;
}

export function createId(prefix = 'n'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getTextSizeMeta(size: TextSize) {
  return TEXT_SIZE_OPTIONS.find((t) => t.id === size) ?? TEXT_SIZE_OPTIONS[1];
}

export function getNoteColorClass(color: NoteColor): string {
  return NOTE_COLORS.find((c) => c.id === color)?.className ?? 'note-tint-default';
}

export function formatRelativeDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}
