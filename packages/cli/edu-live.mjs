#!/usr/bin/env node
// edu-live course pack tools.
//
//   edu-live validate <course-dir>                  run the course-author skill's two checkers
//   edu-live pack <course-dir> [--out <dir>] [--server <url>] [--no-validate]
//                                                   validate, then write <id>-<version>-student.zip
//
// The student pack (DESIGN v0.2 8.2, format.md 12) is the course pack without what would give answers away:
//   solution/          the answers
//   instructor.md      teacher notes
//   polls/             quiz answers; the dashboard reads them from the full pack
//   hints.yaml apply   checker-only edits made from solution lines
// tests.js and hints.yaml stay: local checking and hints without AI need them.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { zip } from './zip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SKILL_SCRIPTS = path.resolve(here, '../../.claude/skills/course-author/scripts');

function usage(code = 2) {
  console.error('usage: edu-live validate <course-dir>\n       edu-live pack <course-dir> [--out <dir>] [--server <url>] [--no-validate]');
  process.exit(code);
}

function run(cmd, args, env) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.error) {
    console.error(`could not run ${cmd}: ${r.error.message}`);
    return false;
  }
  return r.status === 0;
}

export function validate(courseDir) {
  console.log(`== static checks (check_pack.py)`);
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const okStatic = run(python, [path.join(SKILL_SCRIPTS, 'check_pack.py'), courseDir]);
  console.log(`\n== tests in a headless browser (run_tests.js --browser)`);
  // run_tests.js needs the yaml package: lend it ours.
  const okTests = run(process.execPath, [path.join(SKILL_SCRIPTS, 'run_tests.js'), courseDir, '--browser'],
    { NODE_PATH: path.join(here, 'node_modules') });
  return okStatic && okTests;
}

/** Files of the student pack, as [{ name, data }] with names relative to the course folder. */
export function studentFiles(courseDir) {
  const out = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(courseDir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name === 'solution' || e.name === 'work' || e.name.startsWith('.')) continue;
        if (!rel && e.name === 'polls') continue;
        walk(r);
      } else {
        if (e.name === 'instructor.md') continue;
        let data = fs.readFileSync(path.join(courseDir, r));
        if (e.name === 'hints.yaml') data = Buffer.from(stripApply(data.toString('utf8')), 'utf8');
        out.push({ name: r, data });
      }
    }
  };
  walk('');
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Removes mistakes[].apply, keeping comments and layout of the rest. */
export function stripApply(text) {
  const doc = YAML.parseDocument(text);
  YAML.visit(doc, {
    Pair(_, pair) {
      if (YAML.isScalar(pair.key) && pair.key.value === 'apply') return YAML.visit.REMOVE;
      return undefined;
    },
  });
  return doc.toString();
}

/**
 * server: the class server address. When given, the pack carries .vscode/settings.json with eduLive.serverUrl,
 * so students only type the room code (DESIGN-M2-access.md 3).
 */
export function pack(courseDir, outDir, server) {
  const course = YAML.parse(fs.readFileSync(path.join(courseDir, 'course.yaml'), 'utf8'));
  const files = studentFiles(courseDir);
  if (server) {
    const url = (/^https?:\/\//i.test(server) ? server : `http://${server}`).replace(/\/+$/, '');
    files.push({ name: '.vscode/settings.json', data: Buffer.from(JSON.stringify({ 'eduLive.serverUrl': url }, null, 2) + '\n') });
  }
  const top = `${course.id}`;
  const buf = zip(files.map((f) => ({ name: `${top}/${f.name}`, data: f.data })));
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, `${course.id}-${course.version}-student.zip`);
  fs.writeFileSync(target, buf);
  return { target, count: files.length, bytes: buf.length };
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const flags = rest.filter((a) => a.startsWith('--'));
  const pos = rest.filter((a, i) => !a.startsWith('--') && rest[i - 1] !== '--out' && rest[i - 1] !== '--server');
  const courseDir = pos[0];
  if (!cmd || !courseDir) usage();
  if (!fs.existsSync(path.join(courseDir, 'course.yaml'))) {
    console.error(`no course.yaml in ${courseDir}`);
    process.exit(2);
  }
  if (cmd === 'validate') process.exit(validate(courseDir) ? 0 : 1);
  if (cmd === 'pack') {
    if (!flags.includes('--no-validate') && !validate(courseDir)) {
      console.error('\nvalidation failed: no pack written (use --no-validate to pack anyway)');
      process.exit(1);
    }
    const i = rest.indexOf('--out');
    const outDir = i >= 0 && rest[i + 1] ? rest[i + 1] : path.resolve('dist-packs');
    const s = rest.indexOf('--server');
    const server = s >= 0 ? rest[s + 1] : undefined;
    const { target, count, bytes } = pack(courseDir, outDir, server);
    console.log(`\nstudent pack: ${target} (${count} files, ${Math.round(bytes / 1024)} KB)`);
    return;
  }
  usage();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
