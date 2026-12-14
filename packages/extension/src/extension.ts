// edu-live: course tree, task panel, live preview, checking and hints (M1), and class mode with the server and the
// AI tutor (M2). Without a class everything works offline as in M1.
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { api, ClassConnection, normalizeServer, type ClassInfo, type ServerMessage } from './class';
import { findCourseRoots, loadCourse, type Course, type Item } from './course';
import { buildWork } from './document';
import { levelStates, selectRule } from './hints';
import { escapeHtml, renderInline, renderMarkdown, renderTask } from './markdown';
import { TaskPanel, type FromWebview } from './panel';
import { ProgressStore, type Extra, type ShownHint, type TestResult } from './progress';
import { CourseTree } from './tree';
import { T, setLanguage } from './ui-text';
import { Work } from './work';
import { zip } from './zip';

const CLIENT_VERSION = '0.1.0';
const TEXT_FILE = /\.(html?|css|js|txt|md|json|svg)$/i;
type AiMode = 'hint' | 'error' | 'reexplain' | 'concept' | 'review';
type TutorOutcome = { ok: true; text: string; followup?: string } | { ok: false; notice: string };

function fill(tpl: string, vals: Record<string, unknown>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(vals[k] ?? ''));
}

class Controller {
  course: Course | undefined;
  progress: ProgressStore | undefined;
  current: Item | undefined;
  private work: Work;
  private panel: TaskPanel;
  private runSeq = 0;
  private pending = new Map<string, { item: Item; missingRefs: string[] }>();
  private previewTimer: NodeJS.Timeout | undefined;
  // class mode (M2)
  readonly cls: ClassConnection;
  private announcements: { text: string; at: number }[] = [];
  private reply: string | undefined;
  private handRaised = false;
  private unlocked = new Map<string, Set<number>>();
  private aiPending: string | undefined;
  private aiNotice: string | undefined;
  private readonly statusBar: vscode.StatusBarItem;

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
    this.cls = new ClassConnection(ctx.workspaceState, CLIENT_VERSION, () => this.classChanged(),
      (m) => void this.onServer(m), (s) => this.log.appendLine(s), () => this.current?.id);
    this.statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
    ctx.subscriptions.push(this.statusBar, { dispose: () => this.cls.stop() });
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
    this.aiNotice = undefined;
    this.panel.show(item.title);
    this.panel.post({ type: 'show', task: this.view(item) });
    if (this.isExercise(item)) this.sendPreview();
    this.cls.send('task.opened', { taskId: item.id });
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
      cls: this.classView(),
      aiPending: this.aiPending,
      aiNotice: this.aiNotice,
      extras: (p.extras ?? []).map((e) => ({ mode: e.mode, label: T.extraLabel[e.mode], html: this.extraHtml(e), sectionId: e.sectionId })),
    };
    if (this.isExercise(item)) {
      out.lastCheck = p.lastCheck;
      out.levels = levelStates(item, p, this.course!.checksBetweenLevels, this.unlockedFor(item.id));
      out.hints = p.hints.map((h) => ({ level: h.level, html: this.hintHtml(item, h), source: h.source ?? 'static' }));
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
    if (h.source === 'ai' && h.text) {
      const body = h.level === 2 ? renderMarkdown(h.text) : `<p>${escapeHtml(h.text)}</p>`;
      return body + (h.followup ? `<p class="followup">${escapeHtml(h.followup)}</p>` : '');
    }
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
    const after = this.progress.get(run.item.id);
    this.cls.send('check.completed', {
      taskId: run.item.id, attempt: after.attempts, passed,
      results: results.map((r) => ({ id: r.id, status: r.status })),
      runtimeErrors: m.errors.map((message) => ({ message })),
    });
    this.sendSnapshot(run.item, 'check');
    this.cls.send('task.status', { taskId: run.item.id, status: after.status, attempts: after.attempts });
    this.log.appendLine(`[check] ${run.item.id}: ${results.map((r) => `${r.status === 'pass' ? '✓' : '✗'} ${r.id}${r.status === 'pass' ? '' : ` (${r.status}: ${r.message ?? ''})`}`).join('  ')}${m.errors.length ? `  errors: ${m.errors.join('; ')}` : ''}`);
    this.update(run.item);
    if (passed) void vscode.window.showInformationMessage(T.passed);
  }

  /**
   * A hint level: in class with the AI hint mode on, levels 1 and 2 come from the AI tutor (DESIGN-v0.2 5.6);
   * otherwise, or when the AI cannot answer, the course pack's hints.yaml text. Level 3 is always type-along data.
   */
  private async hint(level: 1 | 2 | 3, note?: string): Promise<void> {
    const item = this.current;
    if (!item || !this.progress || !this.course || this.aiPending) return;
    const p = this.progress.get(item.id);
    const state = levelStates(item, p, this.course.checksBetweenLevels, this.unlockedFor(item.id)).find((l) => l.level === level);
    if (state?.state !== 'open') return;
    const rule = p.lastCheck ? selectRule(item.hints ?? [], p.lastCheck, (item.tests ?? []).map((t) => t.id)) : -1;
    if (level <= 2 && this.cls.aiOn('hint')) {
      const r = await this.askTutor(item, 'hint', { level, note });
      if (r.ok) {
        this.progress.update(item.id, (q) => ({ ...q, hints: [...q.hints, { level, rule, at: Date.now(), source: 'ai', text: r.text, followup: r.followup }], checksSinceHint: 0 }));
        this.cls.send('hint.shown', { taskId: item.id, level, source: 'ai' });
        this.log.appendLine(`[hint] ${item.id}: L${level} from the AI tutor`);
        this.update(item);
        return;
      }
      this.aiNotice = r.notice;
    }
    this.progress.update(item.id, (q) => ({ ...q, hints: [...q.hints, { level, rule, at: Date.now(), source: 'static' }], checksSinceHint: 0 }));
    this.cls.send('hint.shown', { taskId: item.id, level, source: 'static' });
    this.log.appendLine(`[hint] ${item.id}: L${level} from rule ${rule}`);
    this.update(item);
  }

  async next(): Promise<void> {
    if (!this.current || !this.course) return;
    // Moving on from a theory page counts as having read it (the panel also marks it at the end of the page).
    const cur = this.current;
    if (cur.kind === 'theory' && this.progress && this.progress.get(cur.id).status === 'new') {
      this.progress.update(cur.id, (p) => ({ ...p, status: 'done' }));
      this.cls.send('task.status', { taskId: cur.id, status: 'done', attempts: 0 });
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
    // the PC goes to the next student: forget the class token too (DESIGN-M2-access.md 3)
    if (this.cls.info) await this.leaveClass(true);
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

  // ---------------------------------------------------------------- class mode (M2)

  private get secretKey(): string {
    return 'eduLive.class.' + createHash('sha1').update(this.workspace.toLowerCase()).digest('hex').slice(0, 16);
  }

  /** Re-enters the class this workspace was in, so restarting VS Code keeps the student in class. */
  async resume(): Promise<void> {
    const saved = await this.ctx.secrets.get(this.secretKey);
    if (!saved) return this.classChanged();
    try {
      this.cls.start(JSON.parse(saved) as ClassInfo);
    } catch {
      await this.ctx.secrets.delete(this.secretKey);
    }
  }

  private classView(): Record<string, unknown> {
    const info = this.cls.info;
    return {
      state: this.cls.state,
      room: info?.room,
      name: info?.name,
      seat: info?.seat,
      hand: this.handRaised,
      reply: this.reply,
      announcements: this.announcements.slice(-3).map((a) => a.text),
      ai: Object.fromEntries((['hint', 'error', 'reexplain', 'concept', 'review'] as const).map((m) => [m, this.cls.aiOn(m)])),
    };
  }

  private classChanged(): void {
    const info = this.cls.info;
    void vscode.commands.executeCommand('setContext', 'eduLive.inClass', !!info);
    const st = this.cls.state;
    if (!info) {
      this.statusBar.text = `$(plug) ${T.classSolo}`;
      this.statusBar.tooltip = T.classJoin;
      this.statusBar.command = 'eduLive.joinClass';
    } else {
      const icon = st === 'online' ? '$(broadcast)' : '$(sync~spin)';
      this.statusBar.text = `${icon} ${st === 'online' ? fill(T.classOnline, { room: info.room, name: info.name }) : st === 'offline' ? T.classOffline : T.classConnecting}`;
      this.statusBar.tooltip = T.classLeave;
      this.statusBar.command = 'eduLive.leaveClass';
    }
    this.statusBar.show();
    if (this.current) this.update(this.current);
  }

  async joinClass(): Promise<void> {
    if (!this.course) return;
    if (this.cls.info) return this.classChanged();
    const configured = vscode.workspace.getConfiguration('eduLive').get<string>('serverUrl')?.trim();
    const server = configured || (await vscode.window.showInputBox({
      prompt: T.askServer, ignoreFocusOut: true,
      value: this.ctx.globalState.get<string>('eduLive.lastServer') ?? 'http://',
    }));
    if (!server) return;
    const room = await vscode.window.showInputBox({ prompt: T.askRoom, ignoreFocusOut: true, validateInput: (v) => (/^[\s\w-]{6,8}$/.test(v) ? undefined : T.askRoom) });
    if (!room) return;
    const name = await vscode.window.showInputBox({ prompt: T.askName, placeHolder: T.privacy, ignoreFocusOut: true, value: this.ctx.globalState.get<string>('eduLive.lastName') ?? '' });
    if (!name?.trim()) return;
    const seat = (await vscode.window.showInputBox({ prompt: T.askSeat, ignoreFocusOut: true })) ?? '';
    const base = normalizeServer(server);
    const code = room.replace(/[\s-]/g, '').toUpperCase();
    const r = await api(base, 'POST', `/api/v1/rooms/${code}/join`, {
      displayName: name.trim(), seat: seat.trim(), clientVersion: CLIENT_VERSION,
      courseId: this.course.id, courseVersion: this.course.version,
    });
    if (r.status !== 200) {
      const reason = r.status === 0 ? T.serverUnreachable : r.json.reason === 'room_not_found' ? T.roomNotFound
        : r.json.reason === 'room_closed' ? T.roomClosed : String(r.json.reason ?? r.status);
      void vscode.window.showErrorMessage(fill(T.joinFailed, { reason }));
      return;
    }
    const info: ClassInfo = { server: base, room: code, token: String(r.json.token), studentId: String(r.json.studentId), name: name.trim(), seat: seat.trim() };
    await this.ctx.secrets.store(this.secretKey, JSON.stringify(info));
    await this.ctx.globalState.update('eduLive.lastServer', base);
    await this.ctx.globalState.update('eduLive.lastName', info.name);
    if (r.json.courseMatches === false) void vscode.window.showWarningMessage(T.courseMismatch);
    this.cls.start(info);
    if (this.current) this.cls.send('task.opened', { taskId: this.current.id });
  }

  async leaveClass(quiet: boolean): Promise<void> {
    if (this.cls.info && this.handRaised) this.cls.send('hand.lowered', {});
    this.cls.stop();
    await this.ctx.secrets.delete(this.secretKey);
    this.handRaised = false;
    this.reply = undefined;
    this.announcements = [];
    this.unlocked.clear();
    if (!quiet) void vscode.window.showInformationMessage(T.classLeft);
    this.classChanged();
  }

  private async hand(raise: boolean): Promise<void> {
    if (!this.cls.info) return;
    if (!raise) {
      this.handRaised = false;
      this.cls.send('hand.lowered', {});
      return this.classChanged();
    }
    const text = await vscode.window.showInputBox({ prompt: T.handPrompt, placeHolder: T.privacy, ignoreFocusOut: true });
    if (text === undefined) return;
    this.handRaised = true;
    this.reply = undefined;
    this.cls.send('hand.raised', { taskId: this.current?.id, text: text.trim() || undefined });
    if (this.current) this.sendSnapshot(this.current, 'hand');
    void vscode.window.showInformationMessage(T.handRaised);
    this.classChanged();
  }

  private sendSnapshot(item: Item, reason: 'check' | 'hand' | 'request'): void {
    if (!this.cls.info || !this.isExercise(item)) return;
    const files = this.textFiles(item);
    if (files.reduce((n, f) => n + f.content.length, 0) > 200 * 1024) return;
    this.cls.send('snapshot.code', { taskId: item.id, files, reason });
  }

  private textFiles(item: Item): { path: string; content: string }[] {
    return [...this.work.read(item)].filter(([name]) => TEXT_FILE.test(name))
      .map(([name, data]) => ({ path: name, content: data.toString('utf8') }));
  }

  private unlockedFor(taskId: string): Set<number> {
    return new Set([...(this.unlocked.get('*') ?? []), ...(this.unlocked.get(taskId) ?? [])]);
  }

  private extraHtml(e: Extra): string {
    const q = e.question ? `<p class="asked">${escapeHtml(e.question)}</p>` : '';
    return q + renderMarkdown(e.text) + (e.followup ? `<p class="followup">${escapeHtml(e.followup)}</p>` : '');
  }

  /** POST /api/v1/tutor with this student's files, last check and console (protocol/README.md 3). */
  private async askTutor(item: Item, mode: AiMode, o: { level?: number; sectionId?: string; question?: string; note?: string }): Promise<TutorOutcome> {
    const info = this.cls.info;
    if (!info || !this.progress) return { ok: false, notice: T.aiUnavailable };
    const p = this.progress.get(item.id);
    const last = p.lastCheck;
    const body = {
      requestId: randomUUID(), taskId: item.id, mode, level: o.level ?? null,
      sectionId: o.sectionId ?? null, question: o.question ?? null, note: o.note?.trim() || null,
      files: this.isExercise(item) ? this.textFiles(item) : [],
      check: {
        failing: last ? last.results.filter((r) => r.status !== 'pass').map((r) => r.id) : [],
        errors: last ? last.errors.map((message) => ({ message })) : [],
      },
      console: last ? last.logs.map((l) => l.text).slice(-20) : [],
    };
    this.aiPending = mode + (o.level ?? '') + (o.sectionId ? `:${o.sectionId}` : '');
    this.aiNotice = undefined;
    this.update(item);
    try {
      const r = await api(info.server, 'POST', '/api/v1/tutor', body, info.token, 30_000);
      this.log.appendLine(`[ai] ${item.id} ${this.aiPending}: ${r.status}${r.status === 200 ? '' : ' ' + JSON.stringify(r.json)}`);
      if (r.status === 200 && typeof r.json.text === 'string') {
        return { ok: true, text: r.json.text, followup: typeof r.json.followupQuestion === 'string' ? r.json.followupQuestion : undefined };
      }
      if (r.status === 429) return { ok: false, notice: fill(T.aiWait, { sec: r.json.retryAfterSec }) };
      return { ok: false, notice: T.aiUnavailable };
    } finally {
      this.aiPending = undefined;
    }
  }

  /** AI help outside the hint ladder: re-explaining a section, a concept question, an error, a review. */
  private async askExtra(mode: Exclude<AiMode, 'hint'>, o: { sectionId?: string; question?: string } = {}): Promise<void> {
    const item = this.current;
    if (!item || !this.progress || this.aiPending || !this.cls.aiOn(mode)) return;
    if (mode === 'concept' && !o.question?.trim()) return;
    const r = await this.askTutor(item, mode, { sectionId: o.sectionId, question: o.question?.trim() });
    if (r.ok) {
      const extra: Extra = { mode, text: r.text, followup: r.followup, sectionId: o.sectionId, question: o.question?.trim(), at: Date.now() };
      this.progress.update(item.id, (q) => ({ ...q, extras: [...(q.extras ?? []), extra] }));
    } else {
      this.aiNotice = r.notice;
    }
    this.update(item);
  }

  /** Commands from the server (protocol/README.md 2.2). */
  private async onServer(m: ServerMessage): Promise<void> {
    const pl = m.payload ?? {};
    const text = typeof pl.text === 'string' ? pl.text : '';
    switch (m.type) {
      case 'cmd.announce':
        this.announcements.push({ text, at: Date.now() });
        void vscode.window.showInformationMessage(`${T.announcement}: ${text}`);
        break;
      case 'cmd.hand.reply':
        this.reply = text;
        void vscode.window.showInformationMessage(`${T.teacherReply}: ${text}`);
        break;
      case 'cmd.hand.resolved':
        this.handRaised = false;
        break;
      case 'cmd.hint.push': {
        const target = typeof pl.taskId === 'string' ? this.item(pl.taskId) : this.current;
        if (target && this.progress && text) {
          this.progress.update(target.id, (q) => ({ ...q, extras: [...(q.extras ?? []), { mode: 'teacher', text, at: Date.now() }] }));
          void vscode.window.showInformationMessage(`${T.teacherBadge}: ${text}`);
        }
        break;
      }
      case 'cmd.unlock': {
        const key = typeof pl.taskId === 'string' ? pl.taskId : '*';
        const levels = Array.isArray(pl.levels) ? pl.levels.filter((n): n is number => typeof n === 'number') : [1, 2, 3];
        this.unlocked.set(key, new Set([...(this.unlocked.get(key) ?? []), ...levels]));
        break;
      }
      case 'cmd.follow':
        if (typeof pl.taskId === 'string' && this.item(pl.taskId)) await this.open(pl.taskId);
        break;
      case 'cmd.snapshot.request': {
        const target = typeof pl.taskId === 'string' ? this.item(pl.taskId) : this.current;
        if (target) this.sendSnapshot(target, 'request');
        break;
      }
      case 'room.closed':
        await this.leaveClass(true);
        void vscode.window.showInformationMessage(T.classEnded);
        return;
      default:
        return;
    }
    this.classChanged();
  }

  // ---------------------------------------------------------------- instructor (M2)

  /**
   * Opens a class from the instructor's VS Code (DESIGN-M2-access.md 2): uploads the full course pack (with
   * solutions) unless the server has this id and version, creates the room and opens the dashboard.
   */
  async createClass(): Promise<void> {
    const course = this.course;
    if (!course) return;
    if (course.items.some((i) => this.isExercise(i) && !fs.existsSync(path.join(i.abs, 'solution')))) {
      void vscode.window.showErrorMessage('edu-live: 이 폴더는 정답(solution/)이 없는 학생용 팩이에요. 전체 강의 팩 폴더를 열고 다시 해 주세요.');
      return;
    }
    const configured = vscode.workspace.getConfiguration('eduLive').get<string>('serverUrl')?.trim();
    const server = configured || (await vscode.window.showInputBox({ prompt: '수업 서버 주소', ignoreFocusOut: true, value: this.ctx.globalState.get<string>('eduLive.lastServer') ?? 'http://localhost:8080' }));
    if (!server) return;
    const base = normalizeServer(server);
    const health = await api(base, 'GET', '/api/v1/health');
    if (health.status !== 200) {
      void vscode.window.showErrorMessage(`edu-live: 서버(${base})에 연결하지 못했어요.`);
      return;
    }
    const passcode = health.json.policy === 'open' ? '' : await vscode.window.showInputBox({ prompt: '팀 비밀번호 (서버 .env의 ROOM_CREATE_PASSCODE)', password: true, ignoreFocusOut: true });
    if (passcode === undefined) return;
    const title = await vscode.window.showInputBox({ prompt: '수업 이름', value: course.title, ignoreFocusOut: true });
    if (!title) return;
    const ownerName = await vscode.window.showInputBox({ prompt: '강사 이름', value: this.ctx.globalState.get<string>('eduLive.ownerName') ?? '', ignoreFocusOut: true });
    if (!ownerName) return;
    await this.ctx.globalState.update('eduLive.ownerName', ownerName);
    await this.ctx.globalState.update('eduLive.lastServer', base);

    const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'edu-live: 수업을 여는 중…' }, async () => {
      const has = await api(base, 'GET', `/api/v1/packs/${course.id}/${course.version}`);
      if (has.status === 404) {
        const form = new FormData();
        form.append('passcode', passcode);
        form.append('pack', new Blob([this.zipCourse(course)], { type: 'application/zip' }), `${course.id}-${course.version}.zip`);
        const up = await api(base, 'POST', '/api/v1/packs', form, undefined, 120_000);
        if (up.status !== 200 && up.status !== 201) return { error: `강의 팩을 올리지 못했어요: ${String(up.json.reason ?? up.status)} ${String(up.json.detail ?? '')}` };
      } else if (has.status !== 200) {
        return { error: `서버 오류: ${has.status}` };
      }
      const r = await api(base, 'POST', '/api/v1/rooms', { title, courseId: course.id, courseVersion: course.version, ownerName, passcode });
      if (r.status !== 201) {
        const why = r.json.reason === 'passcode' ? '팀 비밀번호가 틀렸어요' : r.json.reason === 'passcode_not_set' ? '서버에 ROOM_CREATE_PASSCODE가 비어 있어요' : String(r.json.reason ?? r.status);
        return { error: `방을 만들지 못했어요: ${why}` };
      }
      return { room: r.json };
    });
    if ('error' in result) {
      void vscode.window.showErrorMessage(`edu-live: ${result.error}`);
      return;
    }
    const room = result.room as { code: string; ownerToken: string; recoveryCode: string; instructorInviteCode: string; aiEnabled: boolean };
    await this.ctx.secrets.store(`eduLive.owner.${room.code}`, room.ownerToken);
    await this.ctx.globalState.update('eduLive.ownedRoom', { server: base, code: room.code });
    const open = '대시보드 열기';
    const pick = await vscode.window.showInformationMessage(
      `수업을 열었어요. 방 코드: ${room.code}`,
      { modal: true, detail: `학생에게 방 코드 ${room.code}를 알려 주세요.\n\n복구 코드(지금 한 번만 보여요, 적어 두세요): ${room.recoveryCode}\n공동 강사 초대 코드: ${room.instructorInviteCode}\nAI: ${room.aiEnabled ? '켜짐' : '꺼짐'}` },
      open);
    if (pick === open) await this.openDashboard();
  }

  async openDashboard(): Promise<void> {
    const owned = this.ctx.globalState.get<{ server: string; code: string }>('eduLive.ownedRoom');
    const token = owned ? await this.ctx.secrets.get(`eduLive.owner.${owned.code}`) : undefined;
    if (!owned || !token) {
      void vscode.window.showInformationMessage('edu-live: 이 PC에서 연 수업이 없어요. 먼저 "수업 열기"를 하세요.');
      return;
    }
    // the token rides in the fragment, which browsers never send to the server (DESIGN.md 15.2)
    await vscode.env.openExternal(vscode.Uri.parse(`${owned.server}/dashboard/#room=${owned.code}&token=${encodeURIComponent(token)}`));
  }

  /** The full course pack as a zip (solutions included, student work and dot folders left out). */
  private zipCourse(course: Course): Buffer {
    const entries: { name: string; data: Buffer }[] = [];
    const walk = (dir: string, rel: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name === 'node_modules' || (rel === '' && e.name === 'work')) continue;
        const abs = path.join(dir, e.name);
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) walk(abs, r);
        else if (e.isFile()) entries.push({ name: `${course.id}/${r}`, data: fs.readFileSync(abs) });
      }
    };
    walk(course.root, '');
    return zip(entries);
  }

  private async onMessage(m: FromWebview): Promise<void> {
    const item = this.current;
    switch (m.type) {
      case 'check': return this.check();
      case 'checkResult': return this.onCheckResult(m);
      case 'hint': return this.hint(m.level, m.note);
      case 'join': return this.joinClass();
      case 'leave': return this.leaveClass(false);
      case 'hand': return this.hand(m.raise);
      case 'reaction':
        this.cls.send('reaction.sent', { kind: m.kind });
        return;
      case 'explainError': return this.askExtra('error');
      case 'concept': return this.askExtra('concept', { question: m.question });
      case 'review': return this.askExtra('review');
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
          this.cls.send('section.reexplain', { taskId: item.id, sectionId: m.section });
          if (this.cls.aiOn('reexplain')) await this.askExtra('reexplain', { sectionId: m.section });
        }
        return;
      case 'markDone':
        if (item && this.progress) {
          this.progress.update(item.id, (p) => ({ ...p, status: 'done' }));
          this.cls.send('task.status', { taskId: item.id, status: 'done', attempts: 0 });
          this.update(item);
        }
        return;
      case 'choice':
        if (item && this.progress && item.answer) {
          const right = [...m.selected].sort().join() === [...item.answer].sort().join();
          const q = this.progress.update(item.id, (p) => ({ ...p, selected: m.selected, attempts: p.attempts + 1, status: right ? 'passed' : 'failed' }));
          this.cls.send('task.status', { taskId: item.id, status: q.status, attempts: q.attempts });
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
  void c.resume();
  ctx.subscriptions.push(
    vscode.commands.registerCommand('eduLive.openTask', (id: string) => c.open(id)),
    vscode.commands.registerCommand('eduLive.check', () => c.check()),
    vscode.commands.registerCommand('eduLive.resetTask', (node?: { item?: Item } | string) =>
      c.reset(typeof node === 'string' ? node : node?.item?.id)),
    vscode.commands.registerCommand('eduLive.reload', () => c.reload()),
    vscode.commands.registerCommand('eduLive.resetAll', () => c.resetAll()),
    vscode.commands.registerCommand('eduLive.exportSignals', () => c.exportSignals()),
    vscode.commands.registerCommand('eduLive.joinClass', () => c.joinClass()),
    vscode.commands.registerCommand('eduLive.leaveClass', () => c.leaveClass(false)),
    vscode.commands.registerCommand('eduLive.createClass', () => c.createClass()),
    vscode.commands.registerCommand('eduLive.openDashboard', () => c.openDashboard()),
    vscode.workspace.onDidChangeTextDocument((e) => c.schedulePreview(e.document.uri.fsPath)),
    vscode.workspace.onDidSaveTextDocument((d) => c.schedulePreview(d.uri.fsPath)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('eduLive.coursePath')) c.load(); }),
  );
}

export function deactivate(): void {}
