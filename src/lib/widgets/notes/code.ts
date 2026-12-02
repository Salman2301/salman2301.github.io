import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { pythonLanguage } from '@codemirror/lang-python';
import type { Language } from '@codemirror/language';
import { highlightCode, tagHighlighter, tags as t } from '@lezer/highlight';

/**
 * Colour for fenced code blocks in notes (```js, ```ts, ```py and friends),
 * the same in the editor and the read view. Tokens get `code-*` classes; the
 * colours are in Notes.svelte and derive from the theme's variables.
 */

const LANGUAGES: Record<string, Language> = {
  js: javascriptLanguage,
  javascript: javascriptLanguage,
  mjs: javascriptLanguage,
  cjs: javascriptLanguage,
  node: javascriptLanguage,
  jsx: jsxLanguage,
  ts: typescriptLanguage,
  typescript: typescriptLanguage,
  mts: typescriptLanguage,
  cts: typescriptLanguage,
  tsx: tsxLanguage,
  py: pythonLanguage,
  python: pythonLanguage,
  python3: pythonLanguage,
};

/** The language for a fence's info string ("ts", "Python", "js title=x"), or null. */
export function codeLanguage(info: string): Language | null {
  const name = info.trim().split(/[\s{]/)[0]?.toLowerCase() ?? '';
  return LANGUAGES[name] ?? null;
}

export const codeHighlighter = tagHighlighter([
  { tag: t.comment, class: 'code-comment' },
  { tag: [t.keyword, t.self, t.null], class: 'code-keyword' },
  { tag: [t.string, t.special(t.string), t.regexp, t.escape], class: 'code-string' },
  { tag: [t.number, t.bool, t.atom], class: 'code-number' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName))], class: 'code-function' },
  { tag: [t.typeName, t.className, t.definition(t.className), t.namespace], class: 'code-type' },
  { tag: [t.propertyName, t.definition(t.propertyName)], class: 'code-property' },
  { tag: [t.operator, t.punctuation, t.bracket], class: 'code-punct' },
]);

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Code as HTML with highlight spans, or null when the language is not one we colour. */
export function highlightToHtml(code: string, info: string): string | null {
  const lang = codeLanguage(info);
  if (!lang) return null;
  let html = '';
  highlightCode(
    code,
    lang.parser.parse(code),
    codeHighlighter,
    (text, classes) => {
      html += classes ? `<span class="${classes}">${escapeHtml(text)}</span>` : escapeHtml(text);
    },
    () => {
      html += '\n';
    },
  );
  return html;
}
