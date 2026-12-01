// The student's work folder: work/<lesson>/<item>/, created from start/ or carried over from the previous
// exercise (format.md 8).
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { Item } from './course';
import type { Files } from './document';
import type { ProgressStore } from './progress';
import { T } from './ui-text';

export class Work {
  constructor(private readonly workspace: string) {}

  dir(item: Item): string {
    return path.join(this.workspace, 'work', item.lesson.dir, item.dir);
  }

  file(item: Item, name: string): string {
    return path.join(this.dir(item), ...name.split('/'));
  }

  exists(item: Item): boolean {
    return !!item.entry && fs.existsSync(this.file(item, item.entry));
  }

  /** Creates the work folder if it is not there yet. Returns false if the student cancelled. */
  async prepare(item: Item, progress: ProgressStore): Promise<boolean> {
    if (this.exists(item)) return true;
    let fromPrev = false;
    const prev = item.prev;
    if (item.carry && prev && this.exists(prev)) {
      if (progress.get(prev.id).status === 'passed') fromPrev = true;
      else {
        const pick = await vscode.window.showQuickPick([T.carryMine, T.carryFinished], { title: T.carryTitle, ignoreFocusOut: true });
        if (!pick) return false;
        fromPrev = pick === T.carryMine;
      }
    }
    this.copyIn(item, fromPrev);
    return true;
  }

  /** Removes the whole work/ folder of the workspace. */
  clearAll(): void {
    fs.rmSync(path.join(this.workspace, 'work'), { recursive: true, force: true });
  }

  /** Removes the work folder; the next prepare() creates it again. */
  clear(item: Item): void {
    fs.rmSync(this.dir(item), { recursive: true, force: true });
  }

  inWork(fsPath: string): boolean {
    return path.normalize(fsPath).toLowerCase().startsWith(path.normalize(path.join(this.workspace, 'work') + path.sep).toLowerCase());
  }

  inItem(item: Item, fsPath: string): boolean {
    return path.normalize(fsPath).toLowerCase().startsWith(path.normalize(this.dir(item) + path.sep).toLowerCase());
  }

  private copyIn(item: Item, fromPrev: boolean): void {
    const prev = item.prev;
    for (const name of item.files ?? []) {
      const dest = this.file(item, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const fromPrevFile = fromPrev && prev && (prev.files ?? []).includes(name) ? this.file(prev, name) : undefined;
      const src = fromPrevFile && fs.existsSync(fromPrevFile) ? fromPrevFile : path.join(item.abs, 'start', ...name.split('/'));
      fs.copyFileSync(src, dest);
    }
  }

  /** Current file contents, including unsaved edits in open editors. */
  read(item: Item): Files {
    const out: Files = new Map();
    const open = new Map(vscode.workspace.textDocuments.map((d) => [path.normalize(d.uri.fsPath).toLowerCase(), d]));
    for (const name of item.files ?? []) {
      const p = this.file(item, name);
      const doc = open.get(path.normalize(p).toLowerCase());
      if (doc) out.set(name, Buffer.from(doc.getText(), 'utf8'));
      else if (fs.existsSync(p)) out.set(name, fs.readFileSync(p));
    }
    return out;
  }

  /** Which item a file belongs to, if it is inside work/. */
  owner(fsPath: string, items: Item[]): Item | undefined {
    const p = path.normalize(fsPath).toLowerCase();
    return items.find((i) => i.files && p.startsWith(path.normalize(this.dir(i) + path.sep).toLowerCase()));
  }

  async saveOpen(item: Item): Promise<void> {
    const dir = path.normalize(this.dir(item) + path.sep).toLowerCase();
    for (const d of vscode.workspace.textDocuments) {
      if (d.isDirty && path.normalize(d.uri.fsPath).toLowerCase().startsWith(dir)) await d.save();
    }
  }
}
