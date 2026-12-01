// Builds the HTML document an iframe renders: the student's files (or a task.md preview block) with linked
// CSS, scripts and images inlined, plus the runner script (DESIGN v0.1 10.2, v0.2 6.4).
import * as path from 'path';
import { guardLoops } from './loopguard';
import { T } from './ui-text';

export type Files = Map<string, Buffer>;

const MIME: Record<string, string> = {
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp',
};

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

export interface RunnerConfig {
  runId: string;
  mode: 'preview' | 'check';
  timeoutMs?: number;
  perTestMs?: number;
  /** shown when the loop guard stops a loop; {line} is filled in */
  loopMessage?: string;
}

export interface Built {
  html: string;
  missingRefs: string[];
}

/** Escapes text that goes inside an inline <script>. */
function scriptSafe(s: string): string {
  return s.replace(/<\/script/gi, '<\\/script');
}

function dataUri(name: string, buf: Buffer): string | undefined {
  const mime = MIME[path.extname(name).toLowerCase()];
  return mime ? `data:${mime};base64,${buf.toString('base64')}` : undefined;
}

/** Inlines <link rel=stylesheet>, <script src> and <img src> that point at files found by `find`. */
export function inlineRefs(html: string, find: (ref: string) => { name: string; buf: Buffer } | undefined, missing: string[]): string {
  const local = (ref: string) => !EXTERNAL.test(ref) && ref.trim() !== '';
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel=["']?stylesheet/i.test(tag)) return tag;
    const m = tag.match(/href=["']([^"']+)["']/i);
    if (!m || !local(m[1]!)) return tag;
    const f = find(m[1]!);
    if (!f) { missing.push(m[1]!); return tag; }
    return `<style>${f.buf.toString('utf8')}</style>`;
  });
  html = html.replace(/<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, a: string, src: string, b: string) => {
    if (!local(src)) return tag;
    const f = find(src);
    if (!f) { missing.push(src); return tag; }
    return `<script${a}${b}>${scriptSafe(f.buf.toString('utf8'))}\n</script>`;
  });
  html = html.replace(/(<img\b[^>]*?\bsrc=["'])([^"']*)(["'])/gi, (all, pre: string, src: string, post: string) => {
    if (!local(src)) return all;
    const f = find(src);
    const uri = f && dataUri(f.name, f.buf);
    if (!uri) { missing.push(src); return all; }
    return `${pre}${uri}${post}`;
  });
  return html;
}

/** Puts `snippet` as early as possible in <head>, without pushing anything in front of <!DOCTYPE>. */
function injectEarly(html: string, snippet: string): string {
  const head = html.match(/<head\b[^>]*>/i);
  if (head && head.index !== undefined) return html.slice(0, head.index + head[0].length) + snippet + html.slice(head.index + head[0].length);
  const root = html.match(/<html\b[^>]*>/i);
  if (root && root.index !== undefined) return html.slice(0, root.index + root[0].length) + snippet + html.slice(root.index + root[0].length);
  const doctype = html.match(/<!doctype[^>]*>/i);
  if (doctype && doctype.index !== undefined) return html.slice(0, doctype.index + doctype[0].length) + snippet + html.slice(doctype.index + doctype[0].length);
  return snippet + html;
}

function injectLate(html: string, snippet: string): string {
  const i = html.search(/<\/body\s*>/i);
  return i >= 0 ? html.slice(0, i) + snippet + html.slice(i) : html + snippet;
}

export const TEST_PARAMS = ['test', 'expect', '$', '$$', 'exists', 'count', 'text', 'attr', 'css', 'rect', 'click', 'input', 'waitFor', 'fn', 'logs'];

/** Adds the loop guard to every classic inline script. Runs after inlining, before the runner goes in. */
function guardScripts(html: string): string {
  return html.replace(/(<script\b([^>]*)>)([\s\S]*?)(<\/script\s*>)/gi, (all, open: string, attrs: string, body: string, close: string) => {
    if (/\bsrc\s*=/i.test(attrs)) return all;
    const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase();
    if (type && !/javascript|ecmascript/.test(type)) return all; // modules, templates, JSON: left alone
    return open + guardLoops(body).code + close;
  });
}

function withRunner(html: string, runnerSrc: string, cfg: RunnerConfig, testsSrc?: string): string {
  html = guardScripts(html);
  const full = { loopMessage: T.loopTooLong, ...cfg };
  // Tests go in right after the runner, before any student markup: an unclosed <style>, <title>, <textarea> or
  // comment would swallow a script placed at the end, and the tests would never be registered. They run on load.
  const tests = cfg.mode === 'check' && testsSrc !== undefined
    ? `<script>__eduLive.register(function (${TEST_PARAMS.join(', ')}) {\n${scriptSafe(testsSrc)}\n});</script>`
    : '';
  return injectEarly(html, `<script>${scriptSafe(runnerSrc)}\n__eduLive.init(${JSON.stringify(full)});</script>${tests}`);
}

/** The student's work: entry file with its linked files inlined. */
export function buildWork(files: Files, entry: string, runnerSrc: string, cfg: RunnerConfig, testsSrc?: string): Built {
  const missing: string[] = [];
  const base = path.posix.dirname(entry);
  const find = (ref: string) => {
    const name = path.posix.normalize(path.posix.join(base, ref.split(/[?#]/)[0]!)).replace(/^\.\//, '');
    const buf = files.get(name);
    return buf ? { name, buf } : undefined;
  };
  const src = files.get(entry)?.toString('utf8') ?? '';
  const html = inlineRefs(src, find, missing);
  return { html: withRunner(html, runnerSrc, cfg, testsSrc), missingRefs: [...new Set(missing)] };
}

/** A task.md preview block. Fragments are wrapped in a full document so they render in standards mode. */
export function buildBlock(code: string, css: string[], js: string[], find: (ref: string) => { name: string; buf: Buffer } | undefined, runnerSrc: string, runId: string): string {
  let html = /<!doctype|<html\b/i.test(code)
    ? code
    : `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>\n${code}\n</body></html>`;
  html = inlineRefs(html, find, []);
  // Attached CSS comes last so it changes the block's result even over the block's own <style>.
  for (const c of css) html = injectLate(html, `<style>${c}</style>`);
  for (const j of js) html = injectLate(html, `<script>${scriptSafe(j)}\n</script>`);
  return withRunner(html, runnerSrc, { runId, mode: 'preview' });
}
