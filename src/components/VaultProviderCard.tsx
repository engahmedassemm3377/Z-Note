import { Check, ExternalLink, Loader2, Trash2 } from 'lucide-react';
import {
  AI_PROVIDERS,
  sanitizeFreeModelId,
  type AIProviderId,
} from '../types';

interface VaultProviderCardProps {
  providerId: AIProviderId;
  isActive: boolean;
  apiKey: string;
  model: string;
  isTesting: boolean;
  hasSavedKey: boolean;
  onSelect: () => void;
  onApiKeyChange: (apiKey: string) => void;
  onModelChange: (model: string) => void;
  onTest: () => void;
  onRemoveKey: () => void;
}

export function VaultProviderCard({
  providerId,
  isActive,
  apiKey,
  model,
  isTesting,
  hasSavedKey,
  onSelect,
  onApiKeyChange,
  onModelChange,
  onTest,
  onRemoveKey,
}: VaultProviderCardProps) {
  const provider = AI_PROVIDERS[providerId];
  const selectedModel = sanitizeFreeModelId(providerId, model);
  const modelQuota =
    provider.presetModels.find((preset) => preset.id === selectedModel) ??
    provider.presetModels[0];

  return (
    <div
      className={`rounded-xl border p-4 cove-transition ${
        isActive
          ? 'border-teal-600/40 bg-teal-600/[0.04] dark:border-cyan-300/40 dark:bg-cyan-400/[0.07]'
          : 'border-slate-200 bg-white/50 dark:border-sky-300/15 dark:bg-white/[0.03]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <input
            type="radio"
            name="active-provider"
            checked={isActive}
            onChange={onSelect}
            className="h-4 w-4 accent-teal-600"
          />
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-sky-50">
              {provider.name}
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-sky-200/65">
              {provider.description}
            </div>
          </div>
        </div>
        <a
          href={provider.docsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-cyan-300"
        >
          <span>Get key</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-sky-200/70">
            API Key (stored encrypted)
          </label>
          <input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => onApiKeyChange(event.target.value)}
            placeholder={provider.placeholder}
            className="w-full rounded-lg border border-slate-200 bg-white/85 px-3 py-2 font-mono text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-sky-200/70">
            Free-tier model (recommended first)
          </label>
          <select
            value={selectedModel}
            onChange={(event) => onModelChange(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white/85 px-3 py-2 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
          >
            {provider.presetModels.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[10.5px] text-slate-500 dark:text-sky-200/65">
            {modelQuota.quota}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onTest}
          disabled={isTesting || !apiKey.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-45 dark:border-cyan-300/20 dark:text-sky-100 dark:hover:bg-white/10"
        >
          {isTesting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          Test Connection
        </button>
        {hasSavedKey && (
          <button
            type="button"
            onClick={onRemoveKey}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
