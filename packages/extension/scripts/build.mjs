// Bundles the extension host code into dist/extension.js. The webview and runner scripts in media/ are plain
// browser JavaScript and are served as they are.
import * as esbuild from 'esbuild';

const watch = process.argv.includes("--watch");
const production = process.argv.includes("--production");
const options = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  // ws's optional native speed-ups are not installed; ws falls back to plain JavaScript without them
  external: ['vscode', 'bufferutil', 'utf-8-validate'],
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
