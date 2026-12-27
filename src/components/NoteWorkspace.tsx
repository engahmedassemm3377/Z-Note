import type { ComponentProps, Dispatch, SetStateAction } from 'react';
import { WifiOff } from 'lucide-react';
import type { AppView, Note } from '../types';
import { exportNoteAsMarkdown } from '../lib/exports';
import { BIRTHDAY_NOTE_ID } from '../lib/birthdayGift';
import { Composer } from './Composer';
import { NoteCard } from './NoteCard';
import { WrappedGiftCard } from './BirthdayGiftBox';

type ComposerProps = ComponentProps<typeof Composer>;
type NoteCardProps = ComponentProps<typeof NoteCard>;

type NoteWorkspaceProps = {
  isDark: boolean;
  isOnline: boolean;
  isHydrating: boolean;
  viewMode: 'grid' | 'list';
  activeView: AppView;
  activeLabelFilter?: string;
  activeNoteId: string | null;
  searchQuery: string;
  aiSearchMode: boolean;
  aiMatches: Record<string, string> | null;
  aiReady: boolean;
  giftUnwrapped: boolean;
  giftClicks: number;
  giftShakeKey: number;
  allLabels: string[];
  filteredNotes: Note[];
  pinnedNotes: Note[];
  otherNotes: Note[];
  trashCount: number;
  persistNote: (note: Note) => Promise<void>;
  setActiveNoteId: Dispatch<SetStateAction<string | null>>;
  setEditorOpen: Dispatch<SetStateAction<boolean>>;
  onCreateNote: ComposerProps['onCreate'];
  onAISuggest: ComposerProps['onAISuggest'];
  onGiftTap: () => void;
  onEmptyTrash: () => void;
  onOpenVault: (tab: 'keys' | 'folder') => void;
  onArchive: NoteCardProps['onArchive'];
  onTrash: NoteCardProps['onTrash'];
  onRestore: NoteCardProps['onRestore'];
  onDeleteForever: NoteCardProps['onDeleteForever'];
  onQuickAIOrganize: NoteCardProps['onQuickAIOrganize'];
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
};

// The workspace owns note-list presentation; persistence and feature behavior remain injectable.
export function NoteWorkspace({
  isDark,
  isOnline,
  isHydrating,
  viewMode,
  activeView,
  activeLabelFilter,
  activeNoteId,
  searchQuery,
  aiSearchMode,
  aiMatches,
  aiReady,
  giftUnwrapped,
  giftClicks,
  giftShakeKey,
  allLabels,
  filteredNotes,
  pinnedNotes,
  otherNotes,
  trashCount,
  persistNote,
  setActiveNoteId,
  setEditorOpen,
  onCreateNote,
  onAISuggest,
  onGiftTap,
  onEmptyTrash,
  onOpenVault,
  onArchive,
  onTrash,
  onRestore,
  onDeleteForever,
  onQuickAIOrganize,
  onNotify,
}: NoteWorkspaceProps) {
  const renderGrid = (list: Note[]) => (
    <div
      className={
        viewMode === 'list'
          ? 'mx-auto flex w-full max-w-2xl flex-col gap-3'
          : 'columns-1 gap-4 sm:columns-2 xl:columns-3'
      }
    >
      {list.map((note) =>
        !giftUnwrapped &&
        note.id === BIRTHDAY_NOTE_ID &&
        !note.isTrashed &&
        !note.isArchived ? (
          <WrappedGiftCard
            key={note.id}
            clicks={giftClicks}
            shakeKey={giftShakeKey}
            listView={viewMode === 'list'}
            onTap={onGiftTap}
          />
        ) : (
          <NoteCard
            key={note.id}
            note={note}
            isDark={isDark}
            isSelected={activeNoteId === note.id}
            listView={viewMode === 'list'}
            showGiftSeal={note.id === BIRTHDAY_NOTE_ID}
            aiReason={aiSearchMode && aiMatches ? aiMatches[note.id] : undefined}
            aiReady={aiReady}
            onOpen={(selectedNote) => {
              setActiveNoteId(selectedNote.id);
              setEditorOpen(true);
            }}
            onTogglePin={(selectedNote) =>
              persistNote({
                ...selectedNote,
                isPinned: !selectedNote.isPinned,
                updatedAt: new Date().toISOString(),
                syncStatus: 'local',
              })
            }
            onColorChange={(selectedNote, color) =>
              persistNote({
                ...selectedNote,
                color,
                updatedAt: new Date().toISOString(),
                syncStatus: 'local',
              })
            }
            onArchive={onArchive}
            onTrash={onTrash}
            onRestore={onRestore}
            onDeleteForever={onDeleteForever}
            onToggleChecklistItem={(selectedNote, itemId) =>
              persistNote({
                ...selectedNote,
                checklistItems: selectedNote.checklistItems.map((item) =>
                  item.id === itemId ? { ...item, checked: !item.checked } : item
                ),
                updatedAt: new Date().toISOString(),
                syncStatus: 'local',
              })
            }
            onToggleMarkdownCheckbox={(selectedNote, lineIndex) => {
              const lines = selectedNote.content.split(/\r?\n/);
              const line = lines[lineIndex];
              if (!line) return;
              lines[lineIndex] = line.match(/^\s*-\s*\[[xX]\]/)
                ? line.replace(/^(\s*-\s*\[)[xX](\])/, '$1 $2')
                : line.replace(/^(\s*-\s*\[) (\])/, '$1x$2');
              persistNote({
                ...selectedNote,
                content: lines.join('\n'),
                updatedAt: new Date().toISOString(),
                syncStatus: 'local',
              });
            }}
            onQuickAIOrganize={onQuickAIOrganize}
            onExportMd={(selectedNote) => {
              exportNoteAsMarkdown(selectedNote, true);
              onNotify('Downloaded Markdown file.', 'success');
            }}
          />
        )
      )}
    </div>
  );

  return (
    <main className="flex-1 min-w-0 px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl">
        {!isOnline && (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-300/25 dark:bg-amber-400/10 dark:text-amber-200">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>You are offline. All notes remain editable locally and will sync when you reconnect.</span>
          </div>
        )}

        {activeView !== 'notes' && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-sky-50">
              {activeLabelFilter
                ? activeLabelFilter
                : activeView === 'archive'
                ? 'Archive'
                : activeView === 'reminders'
                ? 'Reminders'
                : 'Trash'}
            </h1>
            {activeView === 'trash' && trashCount > 0 && (
              <button
                type="button"
                onClick={onEmptyTrash}
                className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-400/35 dark:text-rose-300 dark:hover:bg-rose-500/15"
              >
                Empty Trash
              </button>
            )}
          </div>
        )}

        {(activeView === 'notes' || Boolean(activeLabelFilter)) && (
          <Composer
            isDark={isDark}
            allLabels={allLabels}
            activeLabel={activeLabelFilter}
            aiReady={aiReady}
            onCreate={onCreateNote}
            onAISuggest={onAISuggest}
          />
        )}

        {isHydrating ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-36 animate-pulse rounded-2xl border border-slate-200/70 bg-white/50 dark:border-cyan-300/10 dark:bg-white/[0.04]"
              />
            ))}
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="mx-auto mt-12 max-w-md text-center">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-sky-50">
              {searchQuery
                ? 'No matching notes'
                : activeView === 'trash'
                ? 'Trash is empty'
                : activeView === 'archive'
                ? 'No archived notes'
                : activeView === 'reminders'
                ? 'No reminders scheduled'
                : 'Your notebook is ready'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-sky-200/70">
              {searchQuery
                ? 'Try a different keyword or turn on AI Search to match ideas by meaning.'
                : 'Write your first note above. Everything saves on your device as Markdown—and stays private with optional encrypted Google Drive sync.'}
            </p>
            {!searchQuery && activeView === 'notes' && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenVault('folder')}
                  className="rounded-lg border border-slate-200 bg-white/75 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-white dark:border-cyan-300/20 dark:bg-white/[0.07] dark:text-sky-100"
                >
                  Connect .md Folder
                </button>
                <button
                  type="button"
                  onClick={() => onOpenVault('keys')}
                  className="cove-accent-btn rounded-lg px-4 py-2 text-xs font-medium"
                >
                  Configure AI Keys
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {pinnedNotes.length > 0 && (
              <section>
                <h2 className="mb-3 text-xs font-medium text-slate-500 dark:text-sky-200/65">
                  Pinned
                </h2>
                {renderGrid(pinnedNotes)}
              </section>
            )}
            {otherNotes.length > 0 && (
              <section>
                {pinnedNotes.length > 0 && (
                  <h2 className="mb-3 text-xs font-medium text-slate-500 dark:text-sky-200/65">
                    Others
                  </h2>
                )}
                {renderGrid(otherNotes)}
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
