import { useRef } from 'react';
import { FolderOpen, FolderSync, Upload } from 'lucide-react';
import { isFileSystemAccessSupported } from '../lib/localFolder';

interface VaultFolderPanelProps {
  localFolderName: string | null;
  isSyncingFolder: boolean;
  onConnectLocalFolder: () => Promise<void>;
  onSyncLocalFolder: () => Promise<void>;
  onDisconnectLocalFolder: () => Promise<void>;
  onImportMarkdownFiles: (files: FileList) => Promise<void>;
  onExportAllZip: () => Promise<void>;
}

export function VaultFolderPanel({
  localFolderName,
  isSyncingFolder,
  onConnectLocalFolder,
  onSyncLocalFolder,
  onDisconnectLocalFolder,
  onImportMarkdownFiles,
  onExportAllZip,
}: VaultFolderPanelProps) {
  const importRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white/60 p-5 dark:border-cyan-300/18 dark:bg-[#071934]/65">
        <h3 className="text-base font-semibold text-slate-900 dark:text-sky-50">
          Local Markdown Folder Sync
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-sky-200/75">
          Save every note as a real <span className="font-mono text-xs">.md</span> file with YAML frontmatter and an <span className="font-mono text-xs">attachments/</span> subfolder directly on your computer—compatible with Obsidian, VS Code, and any Markdown editor.
        </p>

        {isFileSystemAccessSupported() ? (
          <div className="mt-4 space-y-3">
            {localFolderName ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-600/25 bg-teal-600/[0.06] px-3.5 py-2.5 dark:border-teal-300/25 dark:bg-teal-400/[0.08]">
                <span className="text-sm font-medium text-teal-800 dark:text-teal-200">
                  Linked folder: {localFolderName}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSyncingFolder}
                    onClick={onSyncLocalFolder}
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    <FolderSync className={`h-3.5 w-3.5 ${isSyncingFolder ? 'animate-spin' : ''}`} />
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnectLocalFolder}
                    className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white/60 dark:text-sky-200"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={onConnectLocalFolder}
                className="cove-accent-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Connect Local Folder</span>
              </button>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
            Live folder sync is available in Chrome, Edge, and desktop Chromium browsers. Use Markdown import and ZIP backup below on this browser.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white/50 p-4 dark:border-cyan-300/15 dark:bg-white/[0.03]">
        <input
          ref={importRef}
          type="file"
          accept=".md,text/markdown,text/plain"
          multiple
          className="hidden"
          onChange={async (event) => {
            if (event.target.files?.length) {
              await onImportMarkdownFiles(event.target.files);
              event.target.value = '';
            }
          }}
        />
        <button
          type="button"
          onClick={() => importRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-white dark:border-cyan-300/20 dark:bg-white/[0.07] dark:text-sky-100 dark:hover:bg-white/10"
        >
          <Upload className="h-3.5 w-3.5" />
          Import .md Files
        </button>
        <button
          type="button"
          onClick={onExportAllZip}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-white dark:border-cyan-300/20 dark:bg-white/[0.07] dark:text-sky-100 dark:hover:bg-white/10"
        >
          <FolderSync className="h-3.5 w-3.5" />
          Export Full Notebook (.zip)
        </button>
      </div>
    </div>
  );
}
