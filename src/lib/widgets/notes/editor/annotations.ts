import { EditorSelection, Facet, StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { activeLines, inCode } from './livePreview';

/**
 * Highlights and comments in the notes editor.
 *
 *   - ==text== is highlighted (as in Obsidian). Live preview hides the == marks
 *     except on the line being edited. Mod+Shift+H adds or removes them.
 *   - Comments live on the note, not in its text (see NoteComment). Each open
 *     comment underlines the first place its quoted passage appears; a click
 *     on it reports the comment id through `data-comment`.
 */

/** ==text== on one line, not touching spaces on the inside. */
export const HIGHLIGHT = /==(?=\S)([^\n]*?\S)==/g;

/* ----------------------------------------------------------- highlight */

const hide = Decoration.replace({});
const hl = Decoration.mark({ class: 'cm-lp-hl' });

function highlightDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const active = activeLines(view);
  const out: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    const a = state.doc.lineAt(from).from;
    const text = state.doc.sliceString(a, state.doc.lineAt(to).to);
    for (const m of text.matchAll(HIGHLIGHT)) {
      const start = a + (m.index ?? 0);
      const end = start + m[0].length;
      if (inCode(state, start)) continue;
      out.push(hl.range(start + 2, end - 2));
      if (!active.has(state.doc.lineAt(start).number)) {
        out.push(hide.range(start, start + 2));
        out.push(hide.range(end - 2, end));
      }
    }
  }
  return Decoration.set(out, true);
}

const highlightPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = highlightDecorations(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged) this.decorations = highlightDecorations(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);

/** Wrap the selection in ==, or take the == away when it already has them. */
export function toggleHighlight(view: EditorView): boolean {
  const { state } = view;
  view.dispatch(
    state.changeByRange((r) => {
      const before = state.doc.sliceString(r.from - 2, r.from);
      const after = state.doc.sliceString(r.to, r.to + 2);
      if (before === '==' && after === '==') {
        return { changes: [{ from: r.from - 2, to: r.from }, { from: r.to, to: r.to + 2 }], range: EditorSelection.range(r.from - 2, r.to - 2) };
      }
      const inner = state.doc.sliceString(r.from, r.to);
      if (inner.length > 4 && inner.startsWith('==') && inner.endsWith('==')) {
        return { changes: { from: r.from, to: r.to, insert: inner.slice(2, -2) }, range: EditorSelection.range(r.from, r.to - 4) };
      }
      return {
        changes: [
          { from: r.from, insert: '==' },
          { from: r.to, insert: '==' },
        ],
        range: EditorSelection.range(r.from + 2, r.to + 2),
      };
    }),
    { userEvent: 'input.format' },
  );
  view.focus();
  return true;
}

/* ------------------------------------------------------------ comments */

export interface CommentAnchor {
  id: string;
  quote: string;
}

/** What to do when the user asks to comment on the selection (its text, and where it is). */
export const commentHandler = Facet.define<(quote: string, from: number, to: number) => void, ((quote: string, from: number, to: number) => void) | null>({
  combine: (v) => v[v.length - 1] ?? null,
});

/** Replace the comments the editor marks. */
export const setComments = StateEffect.define<CommentAnchor[]>();
/** Mark one comment as the selected one (or none). */
export const setActiveComment = StateEffect.define<string | null>();

/** Where a quote is in the text: the first match, or null. */
export function findQuote(doc: string, quote: string): { from: number; to: number } | null {
  if (!quote) return null;
  const i = doc.indexOf(quote);
  return i < 0 ? null : { from: i, to: i + quote.length };
}

interface CommentState {
  list: CommentAnchor[];
  active: string | null;
  deco: DecorationSet;
}

function commentDecorations(doc: string, list: CommentAnchor[], active: string | null): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const c of list) {
    const at = findQuote(doc, c.quote);
    if (!at || at.from === at.to) continue;
    out.push(Decoration.mark({ class: `cm-comment${c.id === active ? ' cm-comment-active' : ''}`, attributes: { 'data-comment': c.id } }).range(at.from, at.to));
  }
  return Decoration.set(out, true);
}

const commentField = StateField.define<CommentState>({
  create: () => ({ list: [], active: null, deco: Decoration.none }),
  update(value, tr) {
    let { list, active } = value;
    let changed = tr.docChanged;
    for (const e of tr.effects) {
      if (e.is(setComments)) (list = e.value), (changed = true);
      if (e.is(setActiveComment)) (active = e.value), (changed = true);
    }
    if (!changed) return value;
    return { list, active, deco: commentDecorations(tr.state.doc.toString(), list, active) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

/** Comment on the selection, through the editor's comment handler. */
export function commentOnSelection(view: EditorView): boolean {
  const handler = view.state.facet(commentHandler);
  const r = view.state.selection.main;
  if (!handler || r.empty) return false;
  // a passage ending in a line break would underline nothing visible past it
  const quote = view.state.doc.sliceString(r.from, r.to).replace(/\s+$/, '');
  if (!quote.trim()) return false;
  handler(quote, r.from, r.from + quote.length);
  return true;
}

/** The highlight marks (live preview only) and the comment marks (both modes). */
export function annotations(live: boolean): Extension {
  return live ? highlightPlugin : [];
}

export function commentMarks(): Extension {
  return [
    commentField,
    keymap.of([
      { key: 'Mod-Shift-h', run: toggleHighlight },
      { key: 'Mod-Alt-m', run: commentOnSelection },
    ]),
  ];
}

export const annotationTheme = EditorView.theme({
  '.cm-lp-hl': {
    backgroundColor: 'color-mix(in srgb, #f5c518 38%, transparent)',
    borderRadius: '3px',
    padding: '0 1px',
    color: 'var(--t2)',
  },
  '.cm-comment': {
    backgroundColor: 'color-mix(in srgb, var(--hl1) 12%, transparent)',
    borderBottom: '2px solid color-mix(in srgb, var(--hl1) 65%, transparent)',
    cursor: 'pointer',
  },
  '.cm-comment-active': { backgroundColor: 'color-mix(in srgb, var(--hl1) 28%, transparent)' },
});
