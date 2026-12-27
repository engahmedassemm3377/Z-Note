import { useEffect, useState } from 'react';
import { Download, Paperclip, X } from 'lucide-react';
import { formatBytes, type AttachmentMeta } from '../types';
import { getAttachmentBlob } from '../lib/db';

interface NoteAttachmentItemProps {
  attachment: AttachmentMeta;
  onRemove: () => void;
}

export function NoteAttachmentItem({
  attachment,
  onRemove,
}: NoteAttachmentItemProps) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    getAttachmentBlob(attachment.id).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id]);

  if (attachment.isImage) {
    return (
      <div className="group relative overflow-hidden rounded-xl border border-slate-200/80 dark:border-cyan-300/20">
        {url ? (
          <img src={url} alt={attachment.name} className="h-36 w-full object-cover" />
        ) : (
          <div className="flex h-36 items-center justify-center bg-slate-100 text-xs text-slate-400 dark:bg-slate-900/50">
            Loading image...
          </div>
        )}
        <div className="flex items-center justify-between gap-2 bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-[#061327]/90 dark:text-sky-200">
          <span className="truncate">{attachment.name}</span>
          <div className="flex items-center gap-1 shrink-0">
            {url && (
              <a
                href={url}
                download={attachment.name}
                className="rounded p-0.5 hover:bg-slate-900/10 dark:hover:bg-white/10"
                title="Download"
              >
                <Download className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onRemove}
              className="rounded p-0.5 hover:bg-rose-500/15 hover:text-rose-600"
              title="Remove"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/60 px-3 py-2 text-xs text-slate-700 dark:border-cyan-300/20 dark:bg-[#061327]/60 dark:text-sky-100">
      <div className="flex min-w-0 items-center gap-2">
        <Paperclip className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
        <span className="truncate font-medium">{attachment.name}</span>
        <span className="shrink-0 text-slate-400 tabular-nums">{formatBytes(attachment.size)}</span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {url && (
          <a
            href={url}
            download={attachment.name}
            className="rounded p-1 hover:bg-slate-900/5 dark:hover:bg-white/10"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
          </a>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="rounded p-1 hover:bg-rose-500/10 hover:text-rose-600"
          title="Remove file"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
