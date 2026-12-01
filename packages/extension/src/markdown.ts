// Renders task.md (format.md 7): preview blocks, callouts, images. Raw HTML in Markdown is not allowed.
import * as fs from 'fs';
import * as path from 'path';
import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import type { Item } from './course';
import { buildBlock } from './document';

const md = new MarkdownIt({ html: false, linkify: false, typographer: false });

export interface Rendered {
  html: string;
  /** srcdoc documents for preview blocks, referenced by data-preview="<index>" */
  previews: { doc: string; code?: string; lang: string }[];
}

// format.md 7.3, every student language
const CALLOUTS: Record<string, string> = { 'Lưu ý:': 'note', 'Thử xem:': 'try', '주의:': 'note', '해 보기:': 'try' };

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Finds a file referenced from task.md: item folder first, then the exercise's start/ (format.md 7.2). */
export function assetFinder(item: Item) {
  return (ref: string) => {
    const clean = ref.split(/[?#]/)[0]!.replace(/^\.\//, '');
    for (const base of [item.abs, path.join(item.abs, 'start')]) {
      const p = path.join(base, ...clean.split('/'));
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return { name: clean, buf: fs.readFileSync(p) };
    }
    return undefined;
  };
}

export function renderTask(item: Item, runnerSrc: string, runIdPrefix: string): Rendered {
  const find = assetFinder(item);
  const tokens = md.parse(item.taskMd, {});
  const previews: Rendered['previews'] = [];

  // Attach css/js preview blocks to the closest html block before them in the same ## section.
  type Block = { token: Token; css: string[]; js: string[] };
  const blocks: Block[] = [];
  let lastHtml: Block | undefined;
  for (const t of tokens) {
    if (t.type === 'heading_open' && t.tag === 'h2') lastHtml = undefined;
    if (t.type !== 'fence') continue;
    const info = t.info.trim().toLowerCase();
    if (info === 'html preview' || info === 'html result') {
      lastHtml = { token: t, css: [], js: [] };
      blocks.push(lastHtml);
    } else if (info === 'css preview' && lastHtml) lastHtml.css.push(t.content);
    else if (info === 'js preview' && lastHtml) lastHtml.js.push(t.content);
  }
  for (const b of blocks) {
    const index = previews.length;
    const doc = buildBlock(b.token.content, b.css, b.js, find, runnerSrc, `${runIdPrefix}-${index}`);
    previews.push({ doc, lang: 'html', code: b.token.info.includes('result') ? undefined : b.token.content });
    b.token.meta = { preview: index };
  }

  const fence = md.renderer.rules.fence!;
  const r = new MarkdownIt({ html: false }).renderer;
  r.rules = { ...md.renderer.rules };
  r.rules.fence = (toks, idx, opts, env, self) => {
    const t = toks[idx]!;
    if (t.meta && typeof t.meta.preview === 'number') {
      const p = previews[t.meta.preview]!;
      const code = p.code !== undefined ? `<pre class="code"><code>${escapeHtml(p.code)}</code></pre>` : '';
      return `<div class="block">${code}<div class="el-preview" data-preview="${t.meta.preview}"></div></div>`;
    }
    const info = t.info.trim().split(/\s+/);
    if (info[1] === 'preview') return `<div class="block attached">${fence(toks, idx, opts, env, self)}</div>`;
    return fence(toks, idx, opts, env, self);
  };
  r.rules.image = (toks, idx) => {
    const t = toks[idx]!;
    const src = t.attrGet('src') ?? '';
    const f = find(src);
    const mime = f && { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif' }[path.extname(f.name).toLowerCase()];
    const uri = f && mime ? `data:${mime};base64,${f.buf.toString('base64')}` : '';
    return `<img src="${uri}" alt="${escapeHtml(t.content)}">`;
  };
  let html = r.render(tokens, md.options, {});
  // > **Lưu ý:** … becomes a styled box
  html = html.replace(/<blockquote>\s*<p><strong>([^<]+)<\/strong>/g, (all, word: string) => {
    const kind = CALLOUTS[word.trim()];
    return kind ? `<blockquote class="callout ${kind}"><p><strong>${word}</strong>` : all;
  });
  // ## sections get anchors (the AI "hard to understand" button will hang off these later)
  html = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (all, inner: string) =>
    `<h2 class="section" data-section="${sectionId(inner.replace(/<[^>]+>/g, ''))}">${inner}</h2>`);
  return { html, previews };
}

/**
 * A ## section's id: its title as a slug (DESIGN v0.2 6.4). Signals are counted per id, so a renamed title
 * starts a new count; live courses keep their titles (invariant I11).
 */
export function sectionId(title: string): string {
  const decoded = title.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  return decoded.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}

export function renderMarkdown(src: string): string {
  return md.render(src);
}

export function renderInline(src: string): string {
  return md.renderInline(src);
}

export { escapeHtml };
