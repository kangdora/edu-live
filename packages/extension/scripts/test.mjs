// Bundles test/*.test.ts with esbuild and runs them with node --test, then runs the headless browser test.
//   node scripts/test.mjs            unit + browser
//   node scripts/test.mjs --unit     unit only
import * as esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const out = '.test-out';
fs.rmSync(out, { recursive: true, force: true });
const unit = fs.readdirSync('test').filter((f) => f.endsWith('.test.ts')).map((f) => path.join('test', f));
await esbuild.build({
  entryPoints: [...unit, 'test/browser.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outdir: out,
  outExtension: { '.js': '.cjs' },
  external: ['vscode'],
  logLevel: 'warning',
});
let ok = spawnSync(process.execPath, ['--test', ...unit.map((f) => path.join(out, path.basename(f, '.ts') + '.cjs'))], { stdio: 'inherit' }).status === 0;
if (!process.argv.includes('--unit')) {
  ok = spawnSync(process.execPath, [path.join(out, 'browser.cjs')], { stdio: 'inherit' }).status === 0 && ok;
}
process.exit(ok ? 0 : 1);
