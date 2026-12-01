// Loop guard (WORK_ORDER T2.3): student scripts run in the webview's renderer, so an endless loop would freeze
// the whole panel. Every loop gets a counter: __eduLive.e(id) before it starts, __eduLive.g(id, line) at the top
// of each pass; media/runner.js throws once a loop passes 100k iterations or 1 second. No line breaks are added,
// so line numbers in error messages stay the student's.
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import MagicString from 'magic-string';

const LOOPS = ['WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement'];

export interface Guarded {
  code: string;
  instrumented: boolean;
  parseError?: string;
}

type Node = acorn.Node & { body?: Node; loc?: acorn.SourceLocation; type: string };

export function guardLoops(code: string): Guarded {
  let ast: acorn.Program;
  try {
    ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true });
  } catch (e) {
    // The browser will report the syntax error itself; run the code as it is.
    return { code, instrumented: false, parseError: (e as Error).message };
  }
  const s = new MagicString(code);
  let next = 0;
  const visitors: Record<string, (node: acorn.Node, state: unknown, ancestors: acorn.Node[]) => void> = {};
  for (const type of LOOPS) {
    visitors[type] = (node, _state, ancestors) => {
      const loop = node as Node;
      const id = next++;
      const line = loop.loc?.start.line ?? 0;
      // A label must stay directly on its loop, so the reset goes in front of the outermost label.
      let target: acorn.Node = loop;
      for (let i = ancestors.length - 2; i >= 0 && ancestors[i]!.type === 'LabeledStatement'; i--) target = ancestors[i]!;
      // Wrapping in a block keeps `if (x) while (…)` meaning the same.
      s.appendLeft(target.start, `{__eduLive.e(${id});`);
      s.prependRight(target.end, '}');
      const body = loop.body!;
      if (body.type === 'BlockStatement') s.appendLeft(body.start + 1, `__eduLive.g(${id},${line});`);
      else {
        s.appendLeft(body.start, `{__eduLive.g(${id},${line});`);
        s.prependRight(body.end, '}');
      }
    };
  }
  walk.ancestor(ast, visitors as walk.AncestorVisitors<unknown>);
  return { code: s.toString(), instrumented: next > 0 };
}
