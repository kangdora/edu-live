// The Task Panel webview. One panel, reused for every item.
import * as vscode from 'vscode';
import { T } from './ui-text';

export type FromWebview =
  | { type: 'ready' }
  | { type: 'check' }
  | { type: 'checkResult'; runId: string; results: { id: string; status: string; message?: string }[]; errors: string[]; logs: { level: string; text: string }[] }
  | { type: 'hint'; level: 1 | 2 | 3; note?: string }
  | { type: 'join' }
  | { type: 'leave' }
  | { type: 'hand'; raise: boolean }
  | { type: 'reaction'; kind: 'lost' | 'done' | 'too_fast' | 'too_slow' }
  | { type: 'explainError' }
  | { type: 'concept'; question: string }
  | { type: 'review' }
  | { type: 'hard'; section: string }
  | { type: 'markDone' }
  | { type: 'choice'; selected: number[] }
  | { type: 'next' }
  | { type: 'openFile' }
  | { type: 'reset' };

function isFromWebview(m: unknown): m is FromWebview {
  return typeof m === 'object' && m !== null && typeof (m as { type?: unknown }).type === 'string';
}

export class TaskPanel {
  private panel: vscode.WebviewPanel | undefined;
  private ready = false;
  private queue: unknown[] = [];

  constructor(private readonly extUri: vscode.Uri, private readonly onMessage: (m: FromWebview) => void) {}

  get visible(): boolean {
    return !!this.panel;
  }

  show(title: string): void {
    if (this.panel) {
      this.panel.title = title;
      if (!this.panel.visible) this.panel.reveal(vscode.ViewColumn.Two, true);
      return;
    }
    const media = vscode.Uri.joinPath(this.extUri, 'media');
    this.panel = vscode.window.createWebviewPanel('eduLive.task', title, { viewColumn: vscode.ViewColumn.Two, preserveFocus: true }, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [media],
    });
    this.ready = false;
    this.panel.webview.html = this.html(this.panel.webview, media);
    this.panel.webview.onDidReceiveMessage((m: unknown) => {
      if (!isFromWebview(m)) return;
      if (m.type === 'ready') {
        this.ready = true;
        for (const q of this.queue.splice(0)) void this.panel?.webview.postMessage(q);
      }
      this.onMessage(m);
    });
    this.panel.onDidDispose(() => {
      this.panel = undefined;
      this.ready = false;
      this.queue = [];
    });
  }

  dispose(): void {
    this.panel?.dispose();
  }

  post(msg: unknown): void {
    if (!this.panel) return;
    if (this.ready) void this.panel.webview.postMessage(msg);
    else this.queue.push(msg);
  }

  private html(webview: vscode.Webview, media: vscode.Uri): string {
    const css = webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.css'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.js'));
    // Preview and check iframes use srcdoc and inherit this policy: student inline scripts and styles run,
    // images only as data URIs, and no network (connect-src falls back to 'none').
    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data: blob:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src ${webview.cspSource} 'unsafe-inline'`,
      `font-src ${webview.cspSource} data:`,
      'frame-src data: blob: about:',
    ].join('; ');
    return `<!DOCTYPE html>
<html lang="${T.lang}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${css}">
<title>edu-live</title>
</head>
<body>
<div id="app"><p class="muted">…</p></div>
<script>window.UI = ${JSON.stringify(T)};</script>
<script src="${js}"></script>
</body>
</html>`;
  }
}
