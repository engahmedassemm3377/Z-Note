import type { FormEventHandler } from 'react';
import { Loader2, ShieldCheck, Unlock } from 'lucide-react';
import type { StoredVaultRecord } from '../types';

interface VaultPassphraseFormProps {
  vaultRecord: StoredVaultRecord | null;
  passphrase: string;
  confirmPassphrase: string;
  error: string;
  isBusy: boolean;
  onPassphraseChange: (passphrase: string) => void;
  onConfirmPassphraseChange: (passphrase: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
}

export function VaultPassphraseForm({
  vaultRecord,
  passphrase,
  confirmPassphrase,
  error,
  isBusy,
  onPassphraseChange,
  onConfirmPassphraseChange,
  onSubmit,
}: VaultPassphraseFormProps) {
  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-sm space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-600/20 bg-teal-600/10 text-teal-700 dark:border-cyan-300/25 dark:bg-cyan-400/12 dark:text-cyan-300">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-sky-50">
            {vaultRecord ? 'Unlock your encrypted vault' : 'Create your encryption passphrase'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-sky-200/75">
            {vaultRecord
              ? 'Enter your passphrase to decrypt your saved API keys and sync with Google Drive.'
              : 'This passphrase derives an AES-256-GCM key locally in your browser to protect your API keys and synced Drive notes. It is never sent anywhere.'}
          </p>
        </div>
      </div>
      <div className="space-y-2.5">
        <input
          type="password"
          value={passphrase}
          onChange={(event) => onPassphraseChange(event.target.value)}
          placeholder={vaultRecord ? 'Enter passphrase' : 'Create passphrase (min 6 chars)'}
          className="w-full rounded-lg border border-sky-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
        />
        {!vaultRecord && (
          <input
            type="password"
            value={confirmPassphrase}
            onChange={(event) => onConfirmPassphraseChange(event.target.value)}
            placeholder="Confirm passphrase"
            className="w-full rounded-lg border border-sky-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
          />
        )}
      </div>
      {error && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-300">{error}</p>
      )}
      <button
        type="submit"
        disabled={isBusy}
        className="cove-accent-btn inline-flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-medium disabled:opacity-50"
      >
        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
        <span>{vaultRecord ? 'Unlock Vault' : 'Create Encrypted Vault'}</span>
      </button>
    </form>
  );
}
