// Task Panel webview. Renders what the extension host sends and runs preview/check iframes.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const UI = window.UI;
  const app = document.getElementById('app');
  const fill = (tpl, vals) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(vals[k]));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  let task = null;
  /** runId -> frame widget (preview blocks and the live preview) */
  const frames = new Map();
  /** runId -> pending check */
  const checks = new Map();

  // ---- frame widget: tab bar + sandboxed iframe + console ----
  function frameWidget(opts) {
    const wrap = document.createElement('div');
    wrap.className = 'frame' + (opts.live ? ' live' : '');
    wrap.innerHTML = '<div class="tabbar"><span class="tab"><span class="dot"></span><span class="tab-title"></span></span></div>'
      + '<iframe sandbox="allow-scripts" title="preview"></iframe><div class="console" hidden></div>';
    const iframe = wrap.querySelector('iframe');
    const w = {
      el: wrap,
      runId: '',
      minHeight: opts.live ? 220 : 40,
      maxHeight: opts.live ? 560 : 420,
      load(doc, runId) {
        if (w.runId) frames.delete(w.runId);
        w.runId = runId;
        frames.set(runId, w);
        wrap.querySelector('.tab-title').textContent = '';
        const con = wrap.querySelector('.console');
        con.innerHTML = '';
        con.hidden = true;
        iframe.srcdoc = doc;
      },
      onRunner(m) {
        // No <title>: a browser shows the file name, so the live preview falls back to the entry file.
        if (m.type === 'title') wrap.querySelector('.tab-title').textContent = m.title || w.fallbackTitle || '';
        else if (m.type === 'size') iframe.style.height = Math.min(w.maxHeight, Math.max(w.minHeight, m.height + 4)) + 'px';
        else if (m.type === 'console' || m.type === 'error') {
          const con = wrap.querySelector('.console');
          con.hidden = false;
          const line = document.createElement('div');
          line.className = 'log ' + (m.type === 'error' ? 'error' : m.level);
          line.textContent = m.type === 'error' ? (m.line ? `${m.text} (dòng ${m.line})` : m.text) : m.text;
          con.appendChild(line);
        }
      },
    };
    iframe.style.height = w.minHeight + 'px';
    return w;
  }

  // ---- messages ----
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.source === 'edu-live-runner') {
      const c = checks.get(m.runId);
      if (c) return c.onRunner(m);
      const f = frames.get(m.runId);
      if (f) f.onRunner(m);
      return;
    }
    if (m.type === 'show') {
      task = m.task;
      renderAll();
      window.scrollTo(0, 0);
    } else if (m.type === 'update') {
      Object.assign(task, m.task);
      renderDynamic();
    } else if (m.type === 'preview') {
      const live = app.querySelector('#live');
      if (live && live.widget) {
        live.widget.fallbackTitle = m.fallbackTitle || '';
        live.widget.load(m.doc, m.runId);
        const miss = app.querySelector('#missing');
        miss.innerHTML = (m.missingRefs || []).map((p) => `<div class="warn">${esc(fill(UI.missingFile, { path: p }))}</div>`).join('');
      }
    } else if (m.type === 'runCheck') {
      runCheck(m);
    }
  });

  // ---- check: hidden iframe, collect results, watchdog ----
  function runCheck(m) {
    setChecking(true);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.className = 'check-frame';
    const results = [];
    const errors = [];
    const logs = [];
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      checks.delete(m.runId);
      iframe.remove();
      const byId = new Map(results.map((r) => [r.id, r]));
      const ordered = m.tests.map((t) => byId.get(t.id) || { id: t.id, status: 'timeout', message: 'not finished' });
      setChecking(false);
      vscode.postMessage({ type: 'checkResult', runId: m.runId, results: ordered, errors, logs });
    };
    checks.set(m.runId, {
      onRunner(r) {
        if (r.type === 'result') results.push({ id: r.id, status: r.status, message: r.message });
        else if (r.type === 'error') errors.push(r.text);
        else if (r.type === 'console') logs.push({ level: r.level, text: r.text });
        else if (r.type === 'done') finish();
      },
    });
    const watchdog = setTimeout(finish, (m.timeoutMs || 3000) + 500);
    iframe.srcdoc = m.doc;
    document.body.appendChild(iframe);
  }

  function setChecking(on) {
    app.querySelectorAll('.btn-check').forEach((b) => {
      b.disabled = on;
      b.textContent = on ? UI.checking : UI.check;
    });
  }

  // ---- rendering ----
  function renderAll() {
    frames.clear();
    const t = task;
    let body = `<header class="head">
      <div class="crumb">${esc(t.lessonTitle)} · ${t.position}</div>
      <h1>${esc(t.title)}</h1>
    </header>`;
    if (t.kind === 'closed' || t.kind === 'open') {
      body += `<div class="toolbar"><button class="primary btn-check">${esc(UI.check)}</button><span id="summary"></span>
        <span class="spacer"></span><button class="link" id="open-file">${esc(UI.openFile)}</button></div>`;
    }
    body += `<article class="desc">${t.html}</article>`;
    if (t.kind === 'closed' || t.kind === 'open') {
      body += `<section class="sec"><h2 class="sec-title">${esc(UI.preview)}</h2><div id="live"></div><div id="missing"></div></section>
        <section class="sec"><h2 class="sec-title">${esc(UI.results)}</h2><div id="results"></div></section>
        <section class="sec"><h2 class="sec-title">${esc(UI.hints)}</h2><div id="levels" class="levels"></div><div id="hint-list"></div></section>`;
    } else if (t.kind === 'choice') {
      body += `<section class="sec choice"><div class="question">${t.choice.question}</div><div id="options"></div>
        <div class="toolbar plain"><button class="primary" id="submit-choice">${esc(UI.check)}</button></div><div id="choice-feedback"></div></section>`;
    }
    body += '<footer id="footer"></footer>';
    app.innerHTML = body;

    // preview blocks inside the description
    // "Hard to understand" on every ## section. M1 records it as a signal for revising the material; with a
    // class server (M2) it will ask the AI tutor to explain that section again.
    app.querySelectorAll('h2.section').forEach((h) => {
      const btn = document.createElement('button');
      btn.className = 'hard';
      btn.textContent = UI.hardButton;
      btn.addEventListener('click', () => {
        vscode.postMessage({ type: 'hard', section: h.dataset.section || '' });
        btn.disabled = true;
        const note = document.createElement('p');
        note.className = 'hard-note';
        note.textContent = UI.hardNoted;
        h.insertAdjacentElement('afterend', note);
      });
      h.appendChild(btn);
    });
    app.querySelectorAll('.el-preview').forEach((slot) => {
      const i = Number(slot.dataset.preview);
      const p = t.previews[i];
      const w = frameWidget({ live: false });
      slot.appendChild(w.el);
      w.load(p.doc, `${t.runPrefix}-${i}`);
    });
    const live = app.querySelector('#live');
    if (live) {
      const w = frameWidget({ live: true });
      live.appendChild(w.el);
      live.widget = w;
    }
    if (t.kind === 'choice') renderOptions();
    wire();
    renderDynamic();
    watchReading();
  }

  // Theory: scrolling to the end of the page counts as reading it, so the tree gets its check mark without the
  // student having to find the button. The footer has to stay in view for a moment, and not in the first instant
  // after rendering, when the preview frames have not grown to their real height yet.
  let readObserver = null;
  function watchReading() {
    if (readObserver) readObserver.disconnect();
    readObserver = null;
    const t = task;
    const footer = app.querySelector('#footer');
    if (!t || t.kind !== 'theory' || t.status === 'done' || !footer || typeof IntersectionObserver !== 'function') return;
    const shownAt = Date.now();
    let timer = 0;
    const observer = new IntersectionObserver((entries) => {
      clearTimeout(timer);
      if (!entries.some((e) => e.isIntersecting)) return;
      timer = setTimeout(() => {
        if (task !== t || t.status === 'done') return;
        observer.disconnect();
        vscode.postMessage({ type: 'markDone' });
      }, Math.max(800, 1500 - (Date.now() - shownAt)));
    }, { threshold: 0.9 });
    observer.observe(footer);
    readObserver = observer;
  }


  function renderOptions() {
    const t = task;
    const type = t.choice.multiple ? 'checkbox' : 'radio';
    app.querySelector('#options').innerHTML = t.choice.options.map((o, i) =>
      `<label class="option"><input type="${type}" name="opt" value="${i}"${(t.choice.selected || []).includes(i) ? ' checked' : ''}> <span>${o}</span></label>`).join('');
  }

  function renderDynamic() {
    const t = task;
    if (!t) return;
    const results = app.querySelector('#results');
    if (results) {
      const last = t.lastCheck;
      const summary = app.querySelector('#summary');
      if (!last) {
        results.innerHTML = `<p class="muted">${esc(UI.notRunYet)}</p>`;
        summary.textContent = '';
        summary.className = '';
      } else {
        const passed = last.results.filter((r) => r.status === 'pass').length;
        const all = passed === last.results.length && !last.errors.length;
        summary.textContent = all ? UI.passed : fill(UI.passedCount, { n: passed, total: last.results.length });
        summary.className = all ? 'ok' : 'bad';
        const byId = new Map(last.results.map((r) => [r.id, r]));
        results.innerHTML = '<ul class="results">' + t.tests.map((test) => {
          const r = byId.get(test.id);
          const ok = r && r.status === 'pass';
          // Matcher messages ("0 toBe 1") are for authors, not students: they go to the Output log only.
          return `<li class="${ok ? 'ok' : 'bad'}"><span class="mark">${ok ? '✓' : '✗'}</span><span>${esc(test.title)}</span></li>`;
        }).join('') + '</ul>'
          + (last.errors.length ? `<div class="errors"><b>${esc(UI.runtimeError)}</b>${last.errors.map((e) => `<div>${esc(e)}</div>`).join('')}</div>` : '');
      }
    }
    const levels = app.querySelector('#levels');
    if (levels) {
      levels.innerHTML = t.levels.map((l) =>
        `<div class="level ${l.state}"><button data-level="${l.level}" ${l.state === 'open' ? '' : 'disabled'}>${esc(l.label)}${l.state === 'shown' ? ' ✓' : ''}</button>`
        + (l.state === 'locked' && l.reason ? `<span class="reason">${esc(l.reason)}</span>` : '') + '</div>').join('');
      levels.querySelectorAll('button[data-level]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'hint', level: Number(b.dataset.level) })));
      app.querySelector('#hint-list').innerHTML = t.hints.slice().reverse().map((h) =>
        `<div class="hint l${h.level}"><div class="hint-label">${esc(UI.hintLevel[h.level - 1])}</div>${h.html}</div>`).join('');
    }
    if (t.kind === 'choice') {
      const fb = app.querySelector('#choice-feedback');
      if (t.choice.correct === undefined) fb.innerHTML = '';
      else fb.innerHTML = `<p class="${t.choice.correct ? 'ok' : 'bad'}">${esc(t.choice.correct ? UI.correct : UI.wrong)}</p>`
        + (t.choice.explain ? `<div class="explain">${t.choice.explain}</div>` : '');
    }
    const footer = app.querySelector('#footer');
    let f = '';
    if (t.kind === 'theory') f += `<button class="primary" id="mark-done" ${t.status === 'done' ? 'disabled' : ''}>${esc(t.status === 'done' ? UI.done : UI.markDone)}</button>`;
    const finished = t.status === 'passed' || t.status === 'done';
    if (t.hasNext) f += `<button class="${finished ? 'primary' : 'secondary'}" id="next">${esc(UI.next)}</button>`;
    footer.innerHTML = f;
    const md = footer.querySelector('#mark-done');
    if (md) md.addEventListener('click', () => vscode.postMessage({ type: 'markDone' }));
    const nx = footer.querySelector('#next');
    if (nx) nx.addEventListener('click', () => vscode.postMessage({ type: 'next' }));
  }

  function wire() {
    app.querySelectorAll('.btn-check').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'check' })));
    const of = app.querySelector('#open-file');
    if (of) of.addEventListener('click', () => vscode.postMessage({ type: 'openFile' }));
    const sc = app.querySelector('#submit-choice');
    if (sc) sc.addEventListener('click', () => {
      const selected = [...app.querySelectorAll('#options input:checked')].map((i) => Number(i.value));
      vscode.postMessage({ type: 'choice', selected });
    });
  }

  vscode.postMessage({ type: 'ready' });
})();
