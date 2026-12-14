// Builds the srcdoc for the read-only preview of a student's code snapshot: the entry HTML with the snapshot's own
// CSS, JS and SVG files inlined (same idea as the extension's document.ts). The result only ever goes into an
// <iframe sandbox="allow-scripts" srcdoc>, never into the dashboard's DOM. No DOM here, so it runs in Node tests.
import type { SnapshotFile } from './types.ts';

/** URLs with a scheme, protocol-relative URLs and fragments are left alone. */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

/** Joins and normalises POSIX paths: "a/b" + "../c.css" → "a/c.css". Returns null for paths outside the snapshot. */
export function resolvePath(base: string, ref: string): string | null {
  const clean = ref.split(/[?#]/)[0]!.trim();
  if (clean === '') return null;
  const parts = clean.startsWith('/') ? [] : base.split('/').filter((s) => s !== '');
  for (const seg of clean.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join('/');
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/** index.html at the top, else the shallowest index.html, else the first HTML file. */
export function pickEntry(files: readonly SnapshotFile[]): SnapshotFile | undefined {
  const html = files.filter((f) => /\.html?$/i.test(f.path));
  const depth = (f: SnapshotFile) => normalizePath(f.path).split('/').length;
  const index = html.filter((f) => /(^|\/)index\.html?$/i.test(normalizePath(f.path))).sort((a, b) => depth(a) - depth(b));
  return index[0] ?? html[0];
}

/** Keeps an inlined script from closing its own <script> element early. */
function scriptSafe(s: string): string {
  return s.replace(/<\/script/gi, '<\\/script');
}

function styleSafe(s: string): string {
  return s.replace(/<\/style/gi, '<\\/style');
}

export interface Preview {
  html: string;
  /** local references that are not in the snapshot (e.g. images: snapshots only carry text files) */
  missing: string[];
}

export function buildPreview(files: readonly SnapshotFile[], entry: SnapshotFile): Preview {
  const byPath = new Map(files.map((f) => [normalizePath(f.path), f.content]));
  const base = dirname(normalizePath(entry.path));
  const missing = new Set<string>();
  const find = (ref: string): string | undefined => {
    if (EXTERNAL.test(ref.trim())) return undefined;
    const p = resolvePath(base, ref);
    const content = p === null ? undefined : byPath.get(p);
    if (content === undefined) missing.add(ref);
    return content;
  };

  let html = entry.content;
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel\s*=\s*["']?stylesheet\b/i.test(tag)) return tag;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || EXTERNAL.test(href.trim())) return tag;
    const css = find(href);
    return css === undefined ? tag : `<style>${styleSafe(css)}</style>`;
  });
  html = html.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script\s*>/gi,
    (tag, before: string, src: string, after: string) => {
      if (EXTERNAL.test(src.trim())) return tag;
      const js = find(src);
      const attrs = `${before} ${after}`.trim().replace(/\s+/g, ' ');
      return js === undefined ? tag : `<script${attrs ? ` ${attrs}` : ''}>${scriptSafe(js)}\n</script>`;
    });
  html = html.replace(/(<img\b[^>]*?\bsrc\s*=\s*["'])([^"']*)(["'])/gi, (all, pre: string, src: string, post: string) => {
    if (EXTERNAL.test(src.trim()) || src.trim() === '') return all;
    if (!/\.svg$/i.test(src.split(/[?#]/)[0]!)) {
      missing.add(src);
      return all;
    }
    const svg = find(src);
    return svg === undefined ? all : `${pre}data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}${post}`;
  });
  return { html, missing: [...missing] };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** The document's <title> as plain text (shown above the preview like a browser tab, v0.2 6.4). */
export function htmlTitle(html: string): string | null {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  if (!m) return null;
  const text = m[1]!
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all;
      }
      return ENTITIES[e.toLowerCase()] ?? all;
    })
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}
