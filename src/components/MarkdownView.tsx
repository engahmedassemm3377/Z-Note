import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { isSafeUrl } from '../types';

interface MarkdownViewProps {
  content: string;
  sizeClass?: string;
  compact?: boolean;
  maxLines?: number;
  onToggleCheckbox?: (lineIndex: number) => void;
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-900 text-slate-100 dark:border-cyan-400/20 dark:bg-[#040B1A]/90">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-[11px] font-mono text-slate-300">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white cove-transition whitespace-nowrap shrink-0"
          aria-label="Copy code"
        >
          {copied ? <Check className="h-3 w-3 text-teal-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="cove-scroll overflow-x-auto px-3 py-2.5 text-[12.5px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Handles bold, italic, strikethrough, inline code, and safe markdown links
  const pattern = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m && isSafeUrl(m[2])) {
        nodes.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="underline decoration-teal-500/60 underline-offset-2 text-teal-700 hover:text-teal-900 dark:text-cyan-300 dark:hover:text-teal-200"
          >
            {m[1]}
          </a>
        );
      } else if (m) {
        nodes.push(m[1]);
      }
    } else if (token.startsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-slate-900 dark:text-sky-50">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('~~')) {
      nodes.push(
        <del key={key++} className="opacity-60">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[0.9em] font-mono text-teal-800 dark:bg-cyan-400/12 dark:text-teal-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    last = match.index + token.length;
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({
  content,
  sizeClass = 'text-[14px] leading-[1.6]',
  compact = false,
  maxLines,
  onToggleCheckbox,
}) => {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    if (maxLines && elements.length >= maxLines) break;
    const line = lines[i];

    // Fenced code block
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const lang = fence[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      if (compact) {
        elements.push(
          <div
            key={`cb-${i}`}
            className="my-1.5 truncate rounded-md border border-slate-200/70 bg-slate-900/[0.05] px-2.5 py-1.5 font-mono text-[12px] text-slate-700 dark:border-cyan-400/20 dark:bg-[#040C1E]/70 dark:text-cyan-200"
          >
            {codeLines[0] || (lang ? `${lang} snippet` : 'code block')}
          </div>
        );
      } else {
        elements.push(<CodeBlock key={`cb-${i}`} code={codeLines.join('\n')} lang={lang} />);
      }
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      elements.push(
        <h4 key={i} className={`${compact ? 'text-[13.5px]' : 'text-[15.5px]'} mt-2 mb-1 font-semibold text-slate-900 dark:text-sky-50`}>
          {renderInline(line.slice(4))}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(
        <h3 key={i} className={`${compact ? 'text-[14px]' : 'text-[17.5px]'} mt-2.5 mb-1 font-semibold text-slate-900 dark:text-sky-50`}>
          {renderInline(line.slice(3))}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      elements.push(
        <h2 key={i} className={`${compact ? 'text-[15px]' : 'text-[20px]'} mt-2.5 mb-1 font-semibold tracking-tight text-slate-900 dark:text-sky-50`}>
          {renderInline(line.slice(2))}
        </h2>
      );
      i++;
      continue;
    }

    // Blockquote (subtle bordered container, no thick left bar)
    if (line.startsWith('> ')) {
      elements.push(
        <blockquote
          key={i}
          className="my-1.5 rounded-lg border border-slate-200/80 bg-slate-900/[0.03] px-3 py-1.5 italic text-slate-600 dark:border-cyan-400/18 dark:bg-sky-400/[0.05] dark:text-sky-100/80"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    // Interactive checklist item
    const chk = line.match(/^\s*-\s*\[([ xX])\]\s*(.*)$/);
    if (chk) {
      const checked = chk[1].toLowerCase() === 'x';
      const lineIdx = i;
      elements.push(
        <label
          key={i}
          className="my-0.5 flex items-start gap-2 cursor-pointer select-none"
          onClick={(e) => {
            if (onToggleCheckbox) {
              e.stopPropagation();
              e.preventDefault();
              onToggleCheckbox(lineIdx);
            }
          }}
        >
          <span
            className={`mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border cove-transition ${
              checked
                ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-400 dark:bg-teal-400 dark:text-slate-950'
                : 'border-slate-400/70 dark:border-sky-300/40'
            }`}
          >
            {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
          </span>
          <span className={checked ? 'line-through opacity-55' : ''}>{renderInline(chk[2])}</span>
        </label>
      );
      i++;
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      elements.push(
        <div key={i} className="my-0.5 flex items-start gap-2 pl-1">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-slate-500/70 dark:bg-cyan-300/70" aria-hidden="true" />
          <span>{renderInline(line.replace(/^\s*[-*]\s+/, ''))}</span>
        </div>
      );
      i++;
      continue;
    }

    // Ordered list
    const numMatch = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={i} className="my-0.5 flex items-start gap-2 pl-0.5">
          <span className="shrink-0 font-mono text-[0.88em] tabular-nums text-slate-500 dark:text-sky-300/70">
            {numMatch[1]}.
          </span>
          <span>{renderInline(numMatch[2])}</span>
        </div>
      );
      i++;
      continue;
    }

    // Empty line
    if (!line.trim()) {
      if (!compact) elements.push(<div key={i} className="h-2" />);
      i++;
      continue;
    }

    elements.push(
      <p key={i} className={`${compact ? 'my-0.5' : 'my-1'} whitespace-pre-wrap break-words`}>
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return (
    <div className={`${sizeClass} text-slate-700 dark:text-sky-50/90 break-words`}>
      {elements}
    </div>
  );
};
