import React, { useState } from 'react';
import { AI_PROVIDERS, type AIProviderId } from '../types';
import type { ActiveProviderCreds } from '../lib/aiProviders';

interface AIProviderSwitcherProps {
  creds: ActiveProviderCreds;
  onChange: (provider: AIProviderId, model: string) => Promise<void>;
  onConfigure: () => void;
}

export const AIProviderSwitcher: React.FC<AIProviderSwitcherProps> = ({
  creds,
  onChange,
  onConfigure,
}) => {
  const [switching, setSwitching] = useState(false);
  const provider = creds.provider;
  const providerOptions = ['google', 'openrouter', 'groq'] as AIProviderId[];

  const changeProvider = async (nextProvider: AIProviderId) => {
    setSwitching(true);
    try {
      await onChange(nextProvider, AI_PROVIDERS[nextProvider].defaultModel);
    } finally {
      setSwitching(false);
    }
  };

  const changeModel = async (model: string) => {
    setSwitching(true);
    try {
      await onChange(provider, model);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="mt-1 flex min-w-0 gap-1.5">
      <select
        value={provider}
        disabled={switching}
        aria-label="AI provider"
        onChange={(event) => changeProvider(event.target.value as AIProviderId)}
        className="min-w-0 max-w-[112px] rounded-md border border-slate-900/[0.08] bg-white/70 px-1.5 py-1 text-[10.5px] text-slate-600 outline-none focus:border-teal-500 dark:border-cyan-300/15 dark:bg-[#051024]/70 dark:text-sky-100"
      >
        {providerOptions.map((option) => (
          <option key={option} value={option}>
            {AI_PROVIDERS[option].name}
          </option>
        ))}
      </select>
      <select
        value={creds.model}
        disabled={switching}
        aria-label="AI free-tier model"
        onChange={(event) => changeModel(event.target.value)}
        className="min-w-0 flex-1 rounded-md border border-slate-900/[0.08] bg-white/70 px-1.5 py-1 text-[10.5px] text-slate-600 outline-none focus:border-teal-500 dark:border-cyan-300/15 dark:bg-[#051024]/70 dark:text-sky-100"
      >
        {AI_PROVIDERS[provider].presetModels.map((model) => (
          <option key={model.id} value={model.id}>
            {model.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onConfigure}
        className="shrink-0 rounded-md px-1.5 py-1 text-[10.5px] font-medium text-teal-700 hover:bg-teal-600/10 dark:text-cyan-300 dark:hover:bg-cyan-300/10"
        title="Configure AI keys"
      >
        Keys
      </button>
    </div>
  );
};
