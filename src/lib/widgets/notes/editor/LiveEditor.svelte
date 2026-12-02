<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
  import { markdown, markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown';
  import { syntaxHighlighting } from '@codemirror/language';
  import { codeHighlighter, codeLanguage } from '../code';
  import { Compartment, EditorState } from '@codemirror/state';
  import { drawSelection, EditorView, keymap, placeholder as cmPlaceholder } from '@codemirror/view';
  import { editorTheme, livePreview, markdownHighlight, mentionCompletion, refreshChips, wrapWith } from './livePreview';
  import { accordions, selectionTools, toolbarTheme } from './toolbar';
  import { annotations, annotationTheme, commentHandler, commentMarks, findQuote, setActiveComment, setComments, type CommentAnchor } from './annotations';

  /**
   * The notes editor (CodeMirror 6). Live preview renders markdown in place
   * and shows the source of the line being edited, like Obsidian; source mode
   * shows plain markdown. The parent keeps the text: `value` seeds the editor
   * whenever `docKey` (the note id) changes, and `onChange` reports edits.
   */
  export let value = '';
  export let docKey = '';
  export let live = true;
  export let placeholder = '';
  export let onChange: (text: string) => void = () => {};
  export let onSave: () => void = () => {};
  export let onBlur: () => void = () => {};
  export let onAction: (action: 'pick-date' | 'pick-time', pos: number) => void = () => {};
  /** Files pasted or dropped into the editor, and the position they go to. */
  export let onFiles: ((files: File[], pos: number) => void) | null = null;
  /** Open comments to underline in the text. */
  export let comments: CommentAnchor[] = [];
  /** The comment shown as selected. */
  export let activeComment: string | null = null;
  /** The user asked to comment on the selection; null hides the comment button. */
  export let onComment: ((quote: string, from: number, to: number) => void) | null = null;
  /** Bump to redraw chips after tasks or notes change. */
  export let refresh = 0;

  let host: HTMLDivElement;
  let view: EditorView | undefined;
  let loadedKey = '';
  const mode = new Compartment();
  const liveMode = (on: boolean) => (on ? [livePreview(), accordions(true), annotations(true)] : accordions(false));

  function createState(doc: string) {
    return EditorState.create({
      doc,
      extensions: [
        history(),
        drawSelection(),
        // Markdown with GFM (tasks, strikethrough, tables); fenced js / ts / py
        // blocks are parsed as code and coloured. Our own keymap is below.
        markdown({ base: markdownLanguage, codeLanguages: codeLanguage, addKeymap: false, completeHTMLTags: false, pasteURLAsLink: false }),
        markdownHighlight,
        syntaxHighlighting(codeHighlighter),
        mode.of(liveMode(live)),
        selectionTools(),
        commentMarks(),
        commentHandler.of((quote, from, to) => onComment?.(quote, from, to)),
        mentionCompletion((action, pos) => onAction(action, pos)),
        keymap.of([
          { key: 'Mod-b', run: wrapWith('**') },
          { key: 'Mod-i', run: wrapWith('_') },
          {
            key: 'Mod-s',
            run: () => {
              onSave();
              return true;
            },
          },
          ...markdownKeymap,
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.domEventHandlers({
          paste(e, v) {
            const files = Array.from(e.clipboardData?.files ?? []);
            if (!files.length || !onFiles) return false;
            e.preventDefault();
            onFiles(files, v.state.selection.main.head);
            return true;
          },
          drop(e, v) {
            const files = Array.from(e.dataTransfer?.files ?? []);
            if (!files.length || !onFiles) return false;
            e.preventDefault();
            onFiles(files, v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head);
            return true;
          },
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note editor', spellcheck: 'false' }),
        cmPlaceholder(placeholder),
        editorTheme,
        toolbarTheme,
        annotationTheme,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange(u.state.doc.toString());
          if (u.focusChanged && !u.view.hasFocus) onBlur();
        }),
      ],
    });
  }

  onMount(() => {
    view = new EditorView({ parent: host, state: createState(value) });
    loadedKey = docKey;
  });

  onDestroy(() => view?.destroy());

  // Another note: a fresh state, so undo history does not leak between notes.
  $: if (view && docKey !== loadedKey) {
    loadedKey = docKey;
    view.setState(createState(value));
  }
  $: view?.dispatch({ effects: mode.reconfigure(liveMode(live)) });
  // after a note change too (docKey), since that makes a fresh state
  $: if (view) view.dispatch({ effects: [setComments.of(loadedKey === docKey ? comments : []), setActiveComment.of(activeComment)] });
  $: if (view && refresh) view.dispatch({ effects: refreshChips.of(null) });

  export function focus() {
    view?.focus();
  }

  /** Put the caret at a position (clamped) and focus. */
  export function setCursor(pos: number) {
    if (!view) return;
    view.dispatch({ selection: { anchor: Math.min(pos, view.state.doc.length) } });
    view.focus();
  }

  /** Insert text at `at` (default: the caret), leaving the caret after it. */
  export function insert(text: string, at?: number) {
    if (!view) return;
    const pos = Math.min(at ?? view.state.selection.main.head, view.state.doc.length);
    view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length } });
    view.focus();
  }

  /**
   * Replace the text with `next` as one small edit (only the part that
   * differs), so the caret, scroll and undo behave.
   */
  export function setText(next: string) {
    if (!view) return;
    const cur = view.state.doc.toString();
    if (cur === next) return;
    let a = 0;
    while (a < cur.length && a < next.length && cur[a] === next[a]) a++;
    let b = 0;
    while (b < cur.length - a && b < next.length - a && cur[cur.length - 1 - b] === next[next.length - 1 - b]) b++;
    view.dispatch({ changes: { from: a, to: cur.length - b, insert: next.slice(a, next.length - b) } });
  }

  /** Select a quoted passage and scroll it into view. False when the text no longer has it. */
  export function reveal(quote: string): boolean {
    if (!view) return false;
    const at = findQuote(view.state.doc.toString(), quote);
    if (!at) return false;
    view.dispatch({ selection: { anchor: at.from, head: at.to }, effects: EditorView.scrollIntoView(at.from, { y: 'center' }) });
    return true;
  }

  /** Screen coordinates of a position (default: the caret), for popups. */
  export function coordsAt(pos?: number) {
    if (!view) return null;
    return view.coordsAtPos(pos ?? view.state.selection.main.head);
  }
</script>

<div class="live-editor" bind:this={host} />

<style>
  .live-editor {
    height: 100%;
    min-height: 0;
  }
  .live-editor :global(.cm-editor) {
    height: 100%;
  }
</style>
