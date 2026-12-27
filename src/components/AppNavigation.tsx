import {
  Archive,
  Bell,
  Cloud,
  FileArchive,
  FolderOpen,
  Gift,
  KeyRound,
  LayoutGrid,
  Pencil,
  Tag,
  Trash2,
} from 'lucide-react';
import { AI_PROVIDERS, type AIProviderId, type AppView } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

type AppNavigationProps = {
  desktopOpen: boolean;
  mobileOpen: boolean;
  activeView: AppView;
  allLabels: string[];
  trashCount: number;
  provider: AIProviderId | null;
  driveConnected: boolean;
  localFolderName: string | null;
  onChangeView: (view: AppView) => void;
  onOpenLabels: () => void;
  onOpenVault: (tab: 'keys' | 'sync' | 'folder') => void;
  onExportAll: () => void;
  onRestoreGift: () => void;
  onCloseMobile: () => void;
};

// Keep the same navigation available in desktop and mobile layouts without duplicating its behavior.
export function AppNavigation({
  desktopOpen,
  mobileOpen,
  activeView,
  allLabels,
  trashCount,
  provider,
  driveConnected,
  localFolderName,
  onChangeView,
  onOpenLabels,
  onOpenVault,
  onExportAll,
  onRestoreGift,
  onCloseMobile,
}: AppNavigationProps) {
  const navigation = (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-1">
        {[
          { id: 'notes' as AppView, label: 'Notes', icon: LayoutGrid },
          { id: 'reminders' as AppView, label: 'Reminders', icon: Bell },
          { id: 'archive' as AppView, label: 'Archive', icon: Archive },
          { id: 'trash' as AppView, label: trashCount ? `Trash (${trashCount})` : 'Trash', icon: Trash2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onChangeView(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium cove-transition whitespace-nowrap ${
                active
                  ? 'bg-teal-600/12 text-teal-900 dark:bg-gradient-to-r dark:from-cyan-500/20 dark:to-teal-400/15 dark:text-teal-200'
                  : 'text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900 dark:text-sky-100/75 dark:hover:bg-white/[0.06] dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate tabular-nums">{item.label}</span>
            </button>
          );
        })}

        <div className="my-3 border-t border-slate-900/[0.07] pt-3 dark:border-cyan-300/12">
          <div className="flex items-center justify-between px-3 pb-1.5">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-sky-200/60">
              Labels
            </span>
            <button
              type="button"
              onClick={onOpenLabels}
              aria-label="Edit labels"
              className="rounded p-1 text-slate-400 hover:bg-slate-900/5 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Pencil className="h-3 w-3" />
            </button>
          </div>
          {allLabels.length === 0 ? (
            <button
              type="button"
              onClick={onOpenLabels}
              className="w-full rounded-xl px-3 py-1.5 text-left text-xs text-slate-400 hover:text-slate-700 dark:text-sky-300/50 dark:hover:text-sky-100"
            >
              + Create a label
            </button>
          ) : (
            allLabels.map((label) => {
              const active = activeView === `label:${label}`;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    onChangeView(`label:${label}`);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-sm cove-transition ${
                    active
                      ? 'bg-teal-600/12 font-medium text-teal-900 dark:bg-cyan-400/15 dark:text-teal-200'
                      : 'text-slate-600 hover:bg-slate-900/[0.04] dark:text-sky-100/75 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="space-y-1 border-t border-slate-900/[0.07] pt-3 dark:border-cyan-300/12">
        <button
          type="button"
          onClick={() => onOpenVault('keys')}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.04] dark:text-sky-100/85 dark:hover:bg-white/[0.06]"
        >
          <KeyRound className="h-4 w-4 text-teal-600 dark:text-cyan-300" />
          <span className="truncate">
            Vault & Keys{provider ? ` · ${AI_PROVIDERS[provider].name}` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onOpenVault('sync')}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.04] dark:text-sky-100/85 dark:hover:bg-white/[0.06]"
        >
          <Cloud className="h-4 w-4 text-sky-600 dark:text-sky-300" />
          <span className="truncate">
            {driveConnected ? 'Drive Connected' : 'Connect Google Drive'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onOpenVault('folder')}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.04] dark:text-sky-100/85 dark:hover:bg-white/[0.06]"
        >
          <FolderOpen className="h-4 w-4 text-slate-500 dark:text-teal-300" />
          <span className="truncate">
            {localFolderName ? `Folder: ${localFolderName}` : 'Local .md Folder'}
          </span>
        </button>
        <button
          type="button"
          onClick={onExportAll}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-900/[0.04] dark:text-sky-200/75 dark:hover:bg-white/[0.06]"
        >
          <FileArchive className="h-4 w-4" />
          <span>Export All (.zip)</span>
        </button>
        <div className="pt-1.5">
          <PWAInstallButton />
        </div>
        <button
          type="button"
          onClick={onRestoreGift}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/15 cove-transition"
        >
          <Gift className="h-4 w-4 shrink-0" />
          <span className="truncate">Restore Gift Note</span>
        </button>
        <p className="px-3 pt-1.5 text-[11.5px] font-medium text-slate-500/85 dark:text-sky-200/55">
          By Ahmed Assem
        </p>
      </div>
    </div>
  );

  return (
    <>
      {desktopOpen && (
        <aside className="cove-glass hidden w-[236px] shrink-0 border-r lg:block">
          <div className="sticky top-16 h-[calc(100vh-4rem)] cove-scroll overflow-y-auto">
            {navigation}
          </div>
        </aside>
      )}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="cove-glass relative h-full w-64 border-r shadow-2xl">
            {navigation}
          </aside>
        </div>
      )}
    </>
  );
}
