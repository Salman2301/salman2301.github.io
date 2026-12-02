import DOMPurify from 'dompurify';
import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: true });

// ==text== is a highlight, as in the editor.
marked.use({
  extensions: [
    {
      name: 'highlight',
      level: 'inline',
      start: (src: string) => src.indexOf('=='),
      tokenizer(src: string) {
        const m = /^==(?=\S)([^\n]*?\S)==/.exec(src);
        if (m) return { type: 'highlight', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) };
        return undefined;
      },
      renderer(token) {
        return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`;
      },
    },
  ],
});

// Links open in a new tab; task-list checkboxes become clickable.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
  if (node.tagName === 'INPUT' && node.getAttribute('type') === 'checkbox') {
    node.removeAttribute('disabled');
  }
});

/** An image whose address is a video (a screen recording in a note) plays as one. */
const VIDEO_IMG = /<img\b[^>]*?\bsrc="(https:\/\/[^"]+?\.(?:mp4|webm|mov|m4v))"[^>]*>/gi;

/** Markdown to sanitized HTML. */
export function renderMarkdown(src: string): string {
  const html = DOMPurify.sanitize(marked.parse(src, { async: false }) as string);
  return html
    .replace(/<li>(\s*)<input/g, '<li class="task">$1<input')
    .replace(VIDEO_IMG, (_, url: string) => `<video controls preload="metadata" playsinline src="${url}"></video>`);
}

/** Toggle the n-th task checkbox ("- [ ]" / "- [x]") in the markdown source. */
export function toggleTask(src: string, index: number): string {
  let i = -1;
  return src.replace(/^(\s*(?:[-*+]|\d+\.)\s+)\[( |x|X)\]/gm, (match, prefix: string, mark: string) => {
    i += 1;
    if (i !== index) return match;
    return `${prefix}[${mark === ' ' ? 'x' : ' '}]`;
  });
}
