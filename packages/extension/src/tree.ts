// Lessons and items in the activity bar, with progress icons.
import * as vscode from 'vscode';
import type { Course, Item, Lesson } from './course';
import type { ProgressStore } from './progress';
import { T } from './ui-text';

type Node = { kind: 'lesson'; lesson: Lesson; n: number } | { kind: 'item'; item: Item };

const KIND_ICON: Record<string, string> = { theory: 'book', closed: 'code', open: 'edit', choice: 'checklist' };

export class CourseTree implements vscode.TreeDataProvider<Node> {
  private readonly changed = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.changed.event;
  course: Course | undefined;
  progress: ProgressStore | undefined;

  refresh(): void {
    this.changed.fire(undefined);
  }

  getChildren(node?: Node): Node[] {
    if (!this.course) return [];
    if (!node) return this.course.lessons.map((lesson, i) => ({ kind: 'lesson', lesson, n: i + 1 }));
    if (node.kind === 'lesson') return node.lesson.items.map((item) => ({ kind: 'item', item }));
    return [];
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === 'lesson') {
      const t = new vscode.TreeItem(`${node.n}. ${node.lesson.title}`, vscode.TreeItemCollapsibleState.Expanded);
      t.id = node.lesson.dir;
      return t;
    }
    const item = node.item;
    const status = this.progress?.get(item.id).status ?? 'new';
    const t = new vscode.TreeItem(item.title, vscode.TreeItemCollapsibleState.None);
    t.id = item.id;
    t.description = T.status[status] ?? '';
    t.contextValue = item.files ? 'exercise' : item.kind;
    t.iconPath = status === 'passed' || status === 'done'
      ? new vscode.ThemeIcon('pass-filled', new vscode.ThemeColor('testing.iconPassed'))
      : status === 'failed'
        ? new vscode.ThemeIcon(KIND_ICON[item.kind] ?? 'circle-outline', new vscode.ThemeColor('testing.iconFailed'))
        : new vscode.ThemeIcon(KIND_ICON[item.kind] ?? 'circle-outline');
    t.command = { command: 'eduLive.openTask', title: '', arguments: [item.id] };
    return t;
  }
}
