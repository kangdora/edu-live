// edu-live prototype: course tree, task panel, live preview, Kiểm tra, static hints. No server, no AI.
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { findCourseRoots, loadCourse, type Course, type Item } from './course';
import { buildWork } from './document';
import { levelStates, selectRule } from './hints';
import { escapeHtml, renderInline, renderMarkdown, renderTask } from './markdown';
import { TaskPanel, type FromWebview } from './panel';
import { ProgressStore, type ShownHint, type TestResult } from './progress';
import { CourseTree } from './tree';
import { T, setLanguage } from './ui-text';
import { Work } from './work';

class Controller {
  course: Course | undefined;
  progress: ProgressStore | undefined;
  current: Item | undefined;
  private work: Work;
  private panel: TaskPanel;
  private runSeq = 0;
  private pending = new Map<string, { item: Item; missingRefs: string[] }>();
  private previewTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly workspace: string,
    private readonly runnerPath: string,
    private readonly tree: CourseTree,
    private readonly treeView: vscode.TreeView<unknown>,
    private readonly log: vscode.OutputChannel,
  ) {
    this.work = new Work(workspace);
    this.panel = new TaskPanel(ctx.extensionUri, (m) => void this.onMessage(m));
  }

  /** Read on every use, so edits to media/runner.js apply without restarting the extension. */
  private get runnerSrc(): string {
    return fs.readFileSync(this.runnerPath, 'utf8');
  }

  /** Reloads the course pack and recreates the panel (which re-reads media/panel.js and panel.css). */
  reload(): void {
    this.panel.dispose();
    this.load();
    if (this.current) void this.open(this.current.id);
  }

  load(): void {
    const setting = vscode.workspace.getConfiguration('eduLive').get<string>('coursePath') ?? '';
    const roots = findCourseRoots(this.workspace, setting);
    if (!roots.length) {
      this.course = undefined;
      this.treeView.message = T.noCourse;
      this.tree.course = undefined;
      this.tree.refresh();
      return;
    }
    if (roots.length > 1) this.log.appendLine(`Several course packs found, using the first: ${roots.join(', ')}`);
    const { course, issues } = loadCourse(roots[0]!);
    for (const i of issues) this.log.appendLine(`[course] ${i}`);
    if (issues.length) void vscode.window.showWarningMessage(`edu-live: ${issues.length} problem(s) in the course pack. See Output › edu-live.`);
    if (!course) return;
    setLanguage(course.language);
    this.course = course;
    this.progress = new ProgressStore(this.ctx.workspaceState, course.id);
    this.progress.onChange(() => this.tree.refresh());
    this.tree.course = course;
    this.tree.progress = this.progress;
    this.treeView.message = undefined;
    this.treeView.title = course.title;
    this.tree.refresh();
    this.log.appendLine(`Loaded ${course.id} ${course.version} from ${course.root}: ${course.items.length} items`);
  }

  item(id: string): Item | undefined {
    return this.course?.items.find((i) => i.id === id);
  }

  isExercise(item: Item): boolean {
    return item.kind === 'closed' || item.kind === 'open';
  }

  async open(id: string): Promise<void> {
    const item = this.item(id);
    if (!item || !this.progress) return;
    if (this.isExercise(item)) {
      if (!(await this.work.prepare(item, this.progress))) return;
      await this.closeTabs((p) => this.work.inWork(p) && !this.work.inItem(item, p), false);
      const doc = await vscode.workspace.openTextDocument(this.work.file(item, item.entry!));
      await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preview: false });
    }
    this.current = item;
    this.panel.show(item.title);
    this.panel.post({ type: 'show', task: this.view(item) });
    if (this.isExercise(item)) this.sendPreview();
  }

  private view(item: Item): Record<string, unknown> {
    const runPrefix = `blk${++this.runSeq}`;
    const r = renderTask(item, this.runnerSrc, runPrefix);
    const lessonItems = item.lesson.items;
    return {
      id: item.id,
      kind: item.kind,
      title: item.title,
      lessonTitle: item.lesson.title,
      position: `${lessonItems.indexOf(item) + 1}/${lessonItems.length}`,
      html: r.html,
      previews: r.previews,
      runPrefix,
      tests: item.tests ?? [],
      ...this.dynamic(item),
    };
  }

  /** The parts of the view that change after a check, a hint or an answer. */
  private dynamic(item: Item): Record<string, unknown> {
    const p = this.progress!.get(item.id);
    const out: Record<string, unknown> = {
      status: p.status,
      hasNext: !!this.course && item.index < this.course.items.length - 1,
    };
    if (this.isExercise(item)) {
      out.lastCheck = p.lastCheck;
      out.levels = levelStates(item, p, this.course!.checksBetweenLevels);
      out.hints = p.hints.map((h) => ({ level: h.level, html: this.hintHtml(item, h) }));
    }
    if (item.kind === 'choice') {
      const answered = p.selected !== undefined;
      out.choice = {
        question: renderMarkdown(item.question ?? ''),
        options: (item.options ?? []).map((o) => renderInline(o)),
        multiple: item.multiple,
        selected: p.selected,
        correct: answered ? p.status === 'passed' : undefined,
        explain: answered && item.explain ? renderMarkdown(item.explain) : undefined,
      };
    }
    return out;
  }

  private hintHtml(item: Item, h: ShownHint): string {
    const rule = item.hints?.[h.rule];
    if (!rule) return `<p>${escapeHtml(T.hintNoRule)}</p>`;
    if (h.level === 1) return `<p>${escapeHtml(rule.l1)}</p>`;
    if (h.level === 2) return renderMarkdown(rule.l2);
    if (!rule.l3) return `<p>${escapeHtml(T.hintNoL3)}</p>`;
    const code = escapeHtml(rule.l3.code).replace(/\{\{([^}]*)\}\}/g, '<span class="slot">$1</span>');
    return `<p>${escapeHtml(T.hintTypeAlong)} <code>${escapeHtml(rule.l3.at)}</code> (${escapeHtml(rule.l3.file)})</p><pre><code>${code}</code></pre>`;
  }

  private update(item: Item): void {
    if (this.current?.id === item.id) this.panel.post({ type: 'update', task: this.dynamic(item) });
  }

  sendPreview(): void {
    const item = this.current;
    if (!item || !this.isExercise(item) || !this.panel.visible) return;
    const runId = `live${++this.runSeq}`;
    const built = buildWork(this.work.read(item), item.entry!, this.runnerSrc, { runId, mode: 'preview' });
    this.panel.post({ type: 'preview', runId, doc: built.html, missingRefs: built.missingRefs, fallbackTitle: path.posix.basename(item.entry!) });
  }

  schedulePreview(fsPath: string): void {
    if (!this.current || !this.course) return;
    if (this.work.owner(fsPath, this.course.items)?.id !== this.current.id) return;
    clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => this.sendPreview(), 300);
  }

  async check(): Promise<void> {
    const item = this.current;
    if (!item || !this.isExercise(item)) {
      void vscode.window.showInformationMessage('edu-live: open an exercise first.');
      return;
    }
    await this.work.saveOpen(item);
    const runId = `check${++this.runSeq}`;
    const built = buildWork(this.work.read(item), item.entry!, this.runnerSrc,
      { runId, mode: 'check', timeoutMs: item.timeoutMs, perTestMs: 1000 }, item.testsSrc);
    this.pending.set(runId, { item, missingRefs: built.missingRefs });
    this.panel.show(item.title);
    this.panel.post({ type: 'runCheck', runId, doc: built.html, tests: item.tests, timeoutMs: item.timeoutMs });
  }

  private onCheckResult(m: Extract<FromWebview, { type: 'checkResult' }>): void {
    const run = this.pending.get(m.runId);
    if (!run || !this.progress) return;
    this.pending.delete(m.runId);
    const results = m.results as TestResult[];
    const passed = results.length > 0 && results.every((r) => r.status === 'pass') && !m.errors.length;
    this.progress.update(run.item.id, (p) => ({
      ...p,
      status: passed ? 'passed' : 'failed',
      attempts: p.attempts + 1,
      checksSinceHint: p.checksSinceHint + 1,
      testFails: results.reduce((acc, r) => (r.status === 'pass' ? acc : { ...acc, [r.id]: (acc[r.id] ?? 0) + 1 }), p.testFails ?? {}),
      lastCheck: { results, errors: m.errors, logs: m.logs, missingRefs: run.missingRefs, at: Date.now() },
    }));
    this.log.appendLine(`[check] ${run.item.id}: ${results.map((r) => `${r.status === 'pass' ? '✓' : '✗'} ${r.id}${r.status === 'pass' ? '' : ` (${r.status}: ${r.message ?? ''})`}`).join('  ')}${m.errors.length ? `  errors: ${m.errors.join('; ')}` : ''}`);
    this.update(run.item);
    if (passed) void vscode.window.showInformationMessage(T.passed);
  }

  private hint(level: 1 | 2 | 3): void {
    const item = this.current;
    if (!item || !this.progress || !this.course) return;
    const p = this.progress.get(item.id);
    const state = levelStates(item, p, this.course.checksBetweenLevels).find((l) => l.level === level);
    if (state?.state !== 'open' || !p.lastCheck) return;
    const rule = selectRule(item.hints ?? [], p.lastCheck, (item.tests ?? []).map((t) => t.id));
    this.progress.update(item.id, (q) => ({ ...q, hints: [...q.hints, { level, rule, at: Date.now() }], checksSinceHint: 0 }));
    this.log.appendLine(`[hint] ${item.id}: L${level} from rule ${rule}`);
    this.update(item);
  }

  async next(): Promise<void> {
    if (!this.current || !this.course) return;
    // Moving on from a theory page counts as having read it (the panel also marks it at the end of the page).
    const cur = this.current;
    if (cur.kind === 'theory' && this.progress && this.progress.get(cur.id).status === 'new') {
      this.progress.update(cur.id, (p) => ({ ...p, status: 'done' }));
    }
    const n = this.course.items[this.current.index + 1];
    if (n) await this.open(n.id);
  }

  async reset(id?: string): Promise<void> {
    const item = id ? this.item(id) : this.current;
    if (!item || !this.isExercise(item)) return;
    const ok = await vscode.window.showWarningMessage(T.resetConfirm, { modal: true }, T.reset);
    if (ok !== T.reset) return;
    // Close the editors of this item's files first so stale buffers do not overwrite the fresh copy.
    await this.closeTabs((p) => this.work.inItem(item, p), true);
    // Start over the same way the task first started: a carry task takes the student's own previous work
    // again (or asks), so the student keeps their project instead of getting the example solution.
    this.work.clear(item);
    await this.open(item.id);
  }

  /**
   * Writes this PC's signals for revising the material (DESIGN v0.2 6.5, course-author pedagogy.md 6) as a
   * long CSV: one row per item and signal. Files from several PCs can be concatenated as they are.
   */
  async exportSignals(): Promise<void> {
    if (!this.course || !this.progress) return;
    const course = this.course;
    const rows: (string | number)[][] = [['course', 'version', 'item', 'target', 'signal', 'value']];
    for (const item of course.items) {
      const p = this.progress.get(item.id);
      const row = (target: string, signal: string, value: number) => rows.push([course.id, course.version, item.id, target, signal, value]);
      for (const [section, n] of Object.entries(p.hard ?? {})) row(section, 'hard', n);
      if (p.status === 'new' && !p.hard) continue;
      row('', 'status_' + p.status, 1);
      if (this.isExercise(item) || item.kind === 'choice') row('', 'attempts', p.attempts);
      if (this.isExercise(item)) {
        row('', 'max_hint', p.hints.length ? Math.max(...p.hints.map((h) => h.level)) : 0);
        for (const [test, n] of Object.entries(p.testFails ?? {})) row(test, 'test_fail', n);
      }
    }
    const csv = rows.map((r) => r.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(',')).join('\n') + '\n';
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(this.workspace, `edu-live-signals-${course.id}.csv`)),
      filters: { CSV: ['csv'] },
    });
    if (!target) return;
    fs.writeFileSync(target.fsPath, '﻿' + csv, 'utf8'); // BOM so Excel reads UTF-8
    void vscode.window.showInformationMessage(`edu-live: ${rows.length - 1} signal rows → ${target.fsPath}`);
  }

  /** Starts the whole course over: progress and every work file. For demos and for reusing a classroom PC. */
  async resetAll(): Promise<void> {
    if (!this.progress) return;
    const ok = await vscode.window.showWarningMessage(T.resetAllConfirm, { modal: true }, T.resetAll);
    if (ok !== T.resetAll) return;
    await this.closeTabs((p) => this.work.inWork(p), true);
    this.panel.dispose();
    this.current = undefined;
    this.work.clearAll();
    this.progress.clear();
  }

  /**
   * Closes editor tabs whose file matches. Tabs with unsaved changes stay, unless `discard`: then their
   * changes are reverted first, so closing does not ask to save (tabGroups.close has no "don't save").
   */
  private async closeTabs(match: (fsPath: string) => boolean, discard: boolean): Promise<void> {
    const uriOf = (tab: vscode.Tab) => (tab.input as { uri?: vscode.Uri } | undefined)?.uri;
    const targets = vscode.window.tabGroups.all.flatMap((g) => g.tabs).map(uriOf)
      .filter((u): u is vscode.Uri => !!u && match(u.fsPath));
    for (const uri of targets) {
      const find = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => uriOf(t)?.toString() === uri.toString());
      let tab = find();
      if (!tab) continue;
      if (tab.isDirty) {
        if (!discard) continue;
        const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
        if (doc) {
          await vscode.window.showTextDocument(doc, { preview: false });
          await vscode.commands.executeCommand('workbench.action.files.revert');
        }
        tab = find();
        if (!tab) continue;
      }
      await vscode.window.tabGroups.close(tab);
    }
  }

  private async onMessage(m: FromWebview): Promise<void> {
    const item = this.current;
    switch (m.type) {
      case 'check': return this.check();
      case 'checkResult': return this.onCheckResult(m);
      case 'hint': return this.hint(m.level);
      case 'next': return this.next();
      case 'reset': return this.reset();
      case 'openFile':
        if (item && this.isExercise(item)) {
          const doc = await vscode.workspace.openTextDocument(this.work.file(item, item.entry!));
          await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One });
        }
        return;
      case 'hard':
        if (item && this.progress) {
          this.progress.update(item.id, (p) => ({ ...p, hard: { ...(p.hard ?? {}), [m.section]: (p.hard?.[m.section] ?? 0) + 1 } }));
          this.log.appendLine(`[hard] ${item.id} # ${m.section}`);
        }
        return;
      case 'markDone':
        if (item && this.progress) {
          this.progress.update(item.id, (p) => ({ ...p, status: 'done' }));
          this.update(item);
        }
        return;
      case 'choice':
        if (item && this.progress && item.answer) {
          const right = [...m.selected].sort().join() === [...item.answer].sort().join();
          this.progress.update(item.id, (p) => ({ ...p, selected: m.selected, attempts: p.attempts + 1, status: right ? 'passed' : 'failed' }));
          this.update(item);
        }
        return;
      default:
        return;
    }
  }
}

export function activate(ctx: vscode.ExtensionContext): void {
  const log = vscode.window.createOutputChannel('edu-live');
  ctx.subscriptions.push(log);
  const folder = vscode.workspace.workspaceFolders?.[0];
  const tree = new CourseTree();
  const treeView = vscode.window.createTreeView('eduLive.course', { treeDataProvider: tree });
  ctx.subscriptions.push(treeView);
  if (!folder) {
    treeView.message = T.noCourse;
    return;
  }
  const c = new Controller(ctx, folder.uri.fsPath, path.join(ctx.extensionPath, 'media', 'runner.js'), tree, treeView as vscode.TreeView<unknown>, log);
  c.load();
  ctx.subscriptions.push(
    vscode.commands.registerCommand('eduLive.openTask', (id: string) => c.open(id)),
    vscode.commands.registerCommand('eduLive.check', () => c.check()),
    vscode.commands.registerCommand('eduLive.resetTask', (node?: { item?: Item } | string) =>
      c.reset(typeof node === 'string' ? node : node?.item?.id)),
    vscode.commands.registerCommand('eduLive.reload', () => c.reload()),
    vscode.commands.registerCommand('eduLive.resetAll', () => c.resetAll()),
    vscode.commands.registerCommand('eduLive.exportSignals', () => c.exportSignals()),
    vscode.workspace.onDidChangeTextDocument((e) => c.schedulePreview(e.document.uri.fsPath)),
    vscode.workspace.onDidSaveTextDocument((d) => c.schedulePreview(d.uri.fsPath)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('eduLive.coursePath')) c.load(); }),
  );
}

export function deactivate(): void {}
