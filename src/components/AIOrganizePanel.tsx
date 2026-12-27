import { Check, Loader2, Sparkles, Wand2 } from 'lucide-react';
import type { OrganizeProposal } from '../types';

interface AIOrganizePanelProps {
  proposals: OrganizeProposal[];
  isOrganizing: boolean;
  isDigesting: boolean;
  onOrganize: () => void;
  onDigest: () => void;
  onApplyAll: () => void;
  onApply: (proposal: OrganizeProposal) => void;
  onDismiss: (proposalId: string) => void;
  onJumpToNote: (noteId: string) => void;
}

export function AIOrganizePanel({
  proposals,
  isOrganizing,
  isDigesting,
  onOrganize,
  onDigest,
  onApplyAll,
  onApply,
  onDismiss,
  onJumpToNote,
}: AIOrganizePanelProps) {
  const pendingProposals = proposals.filter(
    (proposal) => !proposal.applied && !proposal.dismissed
  );

  return (
    <div className="cove-scroll flex-1 space-y-4 overflow-y-auto p-4">
      <p className="text-xs leading-relaxed text-slate-600 dark:text-sky-200/75">
        Scan your active notes to suggest better titles, consistent labels, and calm color groupings. Nothing changes until you apply.
      </p>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={isOrganizing}
          onClick={onOrganize}
          className="cove-accent-btn inline-flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium disabled:opacity-50"
        >
          {isOrganizing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Wand2 className="h-4 w-4" />
          )}
          <span>{isOrganizing ? 'Analyzing notes...' : 'Suggest Organization'}</span>
        </button>
        <button
          type="button"
          disabled={isDigesting}
          onClick={onDigest}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white/60 py-2 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-cyan-300/20 dark:bg-white/[0.06] dark:text-sky-100 dark:hover:bg-white/10"
        >
          {isDigesting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          <span>Create Digest Note</span>
        </button>
      </div>

      {pendingProposals.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-sky-100">
              Suggested updates
            </span>
            <button
              type="button"
              onClick={onApplyAll}
              className="font-medium text-teal-700 hover:underline dark:text-cyan-300"
            >
              Apply all
            </button>
          </div>
          {pendingProposals.map((proposal) => (
            <div
              key={proposal.id}
              className="rounded-xl border border-slate-900/[0.08] bg-white/70 p-3 text-xs dark:border-cyan-300/18 dark:bg-[#071934]/65"
            >
              <button
                type="button"
                onClick={() => onJumpToNote(proposal.noteId)}
                className="font-semibold text-slate-900 hover:underline dark:text-sky-50"
              >
                {proposal.currentTitle}
              </button>
              <p className="mt-1 text-slate-500 dark:text-sky-200/70">{proposal.reason}</p>
              <div className="mt-2 space-y-1 text-slate-700 dark:text-sky-100">
                {proposal.suggestedTitle && (
                  <div>
                    <span className="text-slate-400">Title:</span> {proposal.suggestedTitle}
                  </div>
                )}
                {proposal.suggestedLabels && proposal.suggestedLabels.length > 0 && (
                  <div>
                    <span className="text-slate-400">Labels:</span>{' '}
                    {proposal.suggestedLabels.join(', ')}
                  </div>
                )}
                {proposal.suggestedColor && (
                  <div>
                    <span className="text-slate-400">Color:</span> {proposal.suggestedColor}
                  </div>
                )}
              </div>
              <div className="mt-2.5 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => onDismiss(proposal.id)}
                  className="rounded-md px-2.5 py-1 text-slate-500 hover:bg-slate-900/5 dark:hover:bg-white/10"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => onApply(proposal)}
                  className="cove-accent-btn inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium"
                >
                  <Check className="h-3 w-3" />
                  Apply
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
