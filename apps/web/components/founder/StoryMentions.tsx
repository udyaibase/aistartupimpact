'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { Editor } from '@tiptap/react';
import { Building2, Loader2, User, Wrench } from 'lucide-react';

/**
 * "@" tagging in the story editor: type "@" and a name to tag a founder, a startup or an AI tool. The tag becomes an
 * ordinary link to their page on Udyaibase; when the story is saved, links like that are recorded as tags
 * (packages/database/article-mentions.ts), which is how the tagged founder hears about it and how the story shows
 * on their page.
 */
interface Result { type: 'founder' | 'startup' | 'tool'; name: string; href: string; avatar: string | null; subtitle: string }

// "@" at the start or after a space (so email addresses don't open it), then up to 40 characters of name.
const MENTION_RE = /(^|\s)@([^@\n]{0,40})$/;
const KIND: Record<Result['type'], { label: string; Icon: typeof User }> = {
  founder: { label: 'Founder', Icon: User },
  startup: { label: 'Startup', Icon: Building2 },
  tool: { label: 'AI tool', Icon: Wrench },
};

export function useStoryMentions(editor: Editor | null) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState({ left: 0, top: 0 });
  // Where "@query" sits in the document, so choosing a result replaces exactly that.
  const range = useRef<{ from: number; to: number } | null>(null);

  const close = useCallback(() => { setOpen(false); setQuery(''); range.current = null; }, []);

  useEffect(() => {
    if (!editor) return;
    const check = () => {
      const { selection } = editor.state;
      if (!selection.empty || !editor.isFocused || editor.isActive('link')) { setOpen(false); return; }
      const $from = selection.$from;
      const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
      const m = before.match(MENTION_RE);
      if (!m) { setOpen(false); return; }
      const typed = m[2];
      const from = $from.pos - typed.length - 1;
      range.current = { from, to: $from.pos };
      const at = editor.view.coordsAtPos(from);
      // Keep the list on screen on a narrow phone.
      setPos({ left: Math.max(8, Math.min(at.left, window.innerWidth - 296)), top: at.bottom + 6 });
      setQuery(typed.trim());
      setOpen(true);
    };
    editor.on('update', check);
    editor.on('selectionUpdate', check);
    editor.on('blur', close);
    return () => { editor.off('update', check); editor.off('selectionUpdate', check); editor.off('blur', close); };
  }, [editor, close]);

  const choose = useCallback((r: Result) => {
    const at = range.current;
    if (!editor || !at) { close(); return; }
    editor.chain().focus().insertContentAt(at, [
      { type: 'text', text: r.name, marks: [{ type: 'link', attrs: { href: r.href } }] },
      { type: 'text', text: ' ' },
    ]).run();
    close();
  }, [editor, close]);

  return open ? <MentionList query={query} pos={pos} onChoose={choose} onClose={close} /> : null;
}

function MentionList({ query, pos, onChoose, onClose }: { query: string; pos: { left: number; top: number }; onChoose: (r: Result) => void; onClose: () => void }) {
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (query.length < 2) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/founder/mentions?q=${encodeURIComponent(query)}`, { signal: stop.signal });
        const data = await res.json();
        setResults(Array.isArray(data.results) ? data.results : []);
        setActive(0);
      } catch {
        if (!stop.signal.aborted) setResults([]);
      } finally {
        if (!stop.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [query]);

  // Arrow keys, Enter and Escape belong to the list while it's open (caught before the editor sees them).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      if (!results.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); setActive((i) => (i + 1) % results.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); setActive((i) => (i - 1 + results.length) % results.length); }
      else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onChoose(results[active]); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [results, active, onChoose, onClose]);

  return (
    <div
      role="listbox"
      aria-label="Tag a founder, startup or AI tool"
      className="fixed z-modal w-72 max-h-72 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl font-jakarta"
      style={{ left: pos.left, top: pos.top }}
      // Clicking the list must not take the cursor out of the story.
      onMouseDown={(e) => e.preventDefault()}
    >
      {query.length < 2 ? (
        <p className="px-3 py-3 text-[13px] text-gray-500 dark:text-gray-400">Type a name to tag a founder, startup or AI tool.</p>
      ) : loading && results.length === 0 ? (
        <p className="flex items-center gap-2 px-3 py-3 text-[13px] text-gray-500 dark:text-gray-400"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Searching…</p>
      ) : results.length === 0 ? (
        <p className="px-3 py-3 text-[13px] text-gray-500 dark:text-gray-400">No one with a public page matches “{query}”. Keep typing to leave it as plain text.</p>
      ) : (
        <ul className="py-1">
          {results.map((r, i) => {
            const { label, Icon } = KIND[r.type];
            return (
              <li key={r.href} role="option" aria-selected={i === active}>
                <button type="button" onClick={() => onChoose(r)} onMouseEnter={() => setActive(i)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left ${i === active ? 'bg-gray-100 dark:bg-gray-800' : ''}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden bg-gray-100 dark:bg-gray-800 text-gray-500 ${r.type === 'founder' ? 'rounded-full' : 'rounded-md'}`}>
                    {r.avatar
                      ? <Image src={r.avatar} alt="" width={32} height={32} sizes="32px" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                      : <Icon className="h-4 w-4" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-900 dark:text-white">{r.name}</span>
                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{label}{r.subtitle ? ` · ${r.subtitle}` : ''}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
