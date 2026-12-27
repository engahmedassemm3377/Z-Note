import { ExternalLink } from 'lucide-react';
import { AI_PROVIDERS, type AIProviderId } from '../types';

export function VaultProviderOverview() {
  return (
    <div className="rounded-xl border border-sky-200/80 bg-white/60 p-4 dark:border-cyan-300/20 dark:bg-[#071934]/65">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-sky-50">
          Z-Notes supports 3 AI providers
        </h3>
        <span className="text-xs text-slate-500 dark:text-sky-200/70">
          Free-tier models only
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-sky-200/75">
        Add a provider key to use AI. Keys are encrypted in your local vault and sent directly to that provider when you use AI.
      </p>
      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
        {(['openrouter', 'google', 'groq'] as AIProviderId[]).map((providerId) => {
          const provider = AI_PROVIDERS[providerId];
          return (
            <div
              key={providerId}
              className="flex flex-col justify-between rounded-xl border border-sky-200/70 bg-white/75 p-3 dark:border-cyan-300/18 dark:bg-white/[0.04]"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-sky-50">
                  {provider.name}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-sky-200/70">
                  {provider.freeQuota}
                </p>
                <ul className="mt-2 space-y-0.5 text-[10.5px] text-slate-600 dark:text-sky-100/75">
                  {provider.presetModels.map((model) => (
                    <li key={model.id} className="truncate">
                      • {model.label}
                    </li>
                  ))}
                </ul>
              </div>
              <a
                href={provider.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-teal-700 hover:underline dark:text-cyan-300 dark:hover:text-teal-200"
              >
                <span>Get API Key</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            </div>
          );
        })}
      </div>
    </div>
  );
}
