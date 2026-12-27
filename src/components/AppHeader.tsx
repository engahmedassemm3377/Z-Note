import type { RefObject } from 'react';
import {
  KeyRound,
  LayoutGrid,
  List,
  Loader2,
  Menu,
  Moon,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

type AppHeaderProps = {
  isDark: boolean;
  viewMode: 'grid' | 'list';
  aiSidebarOpen: boolean;
  searchQuery: string;
  aiSearchMode: boolean;
  aiSearching: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onToggleNavigation: () => void;
  onGoHome: () => void;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onToggleAISearch: () => void;
  onSubmitSearch: () => void;
  onToggleViewMode: () => void;
  onToggleTheme: () => void;
  onOpenVault: () => void;
  onToggleAISidebar: () => void;
};

// The header owns global navigation controls; feature-specific work stays in the app shell hooks.
export function AppHeader({
  isDark,
  viewMode,
  aiSidebarOpen,
  searchQuery,
  aiSearchMode,
  aiSearching,
  searchInputRef,
  onToggleNavigation,
  onGoHome,
  onSearchChange,
  onClearSearch,
  onToggleAISearch,
  onSubmitSearch,
  onToggleViewMode,
  onToggleTheme,
  onOpenVault,
  onToggleAISidebar,
}: AppHeaderProps) {
  return (
    <header className="cove-glass sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-3 sm:gap-6 sm:px-5">
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleNavigation}
          aria-label="Toggle navigation"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-100/80 dark:hover:bg-white/10"
        >
          <Menu className="h-5 w-5" />
        </button>
        <a
          href="#/"
          onClick={(event) => {
            event.preventDefault();
            onGoHome();
          }}
          className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-sky-50 whitespace-nowrap shrink-0"
        >
          Z-Notes
        </a>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmitSearch();
        }}
        className="relative flex max-w-xl flex-1 items-center gap-2 rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.035] px-3 py-1.5 focus-within:border-teal-600/40 focus-within:bg-white dark:border-cyan-300/18 dark:bg-[#051024]/60 dark:focus-within:border-teal-300/45 dark:focus-within:bg-[#06152D]/85"
      >
        <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-sky-300/60" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={aiSearchMode ? 'Search by idea or meaning (press Enter)...' : 'Search notes...'}
          className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/45"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={onClearSearch}
            aria-label="Clear search"
            className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleAISearch}
          title={aiSearchMode ? 'Disable AI Smart Search' : 'Enable AI Smart Search'}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium cove-transition whitespace-nowrap shrink-0 ${
            aiSearchMode
              ? 'bg-teal-600/15 text-teal-800 dark:bg-cyan-400/20 dark:text-teal-200'
              : 'text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/70 dark:hover:bg-white/10'
          }`}
        >
          {aiSearching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">AI Search</span>
        </button>
      </form>

      <div className="flex items-center gap-1 shrink-0">
        <div className="hidden md:block mr-1">
          <PWAInstallButton compact />
        </div>
        <button
          type="button"
          onClick={onToggleViewMode}
          aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
          title={viewMode === 'grid' ? 'List view' : 'Grid view'}
          className="hidden sm:inline-flex rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-100/80 dark:hover:bg-white/10"
        >
          {viewMode === 'grid' ? <List className="h-4.5 w-4.5" /> : <LayoutGrid className="h-4.5 w-4.5" />}
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Light mode' : 'Dark mode'}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-cyan-200 dark:hover:bg-white/10"
        >
          {isDark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
        </button>
        <button
          type="button"
          onClick={onOpenVault}
          aria-label="Open Vault & Keys"
          title="Vault, Keys & Sync"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-100/80 dark:hover:bg-white/10"
        >
          <KeyRound className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          onClick={onToggleAISidebar}
          aria-label="Toggle AI Sidebar"
          title="AI Assistant"
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium cove-transition whitespace-nowrap shrink-0 ${
            aiSidebarOpen
              ? 'bg-teal-600/12 text-teal-800 dark:bg-cyan-400/18 dark:text-teal-200'
              : 'text-slate-700 hover:bg-slate-900/5 dark:text-sky-100/85 dark:hover:bg-white/10'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">Assistant</span>
        </button>
      </div>
    </header>
  );
}
