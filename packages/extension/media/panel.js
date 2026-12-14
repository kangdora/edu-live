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
    let body = `<div id="classbar" class="classbar"></div><div id="banners"></div><header class="head">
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
        <section class="sec"><h2 class="sec-title">${esc(UI.hints)}</h2>
          <div id="ai-note-wrap" class="ai-note" hidden><label for="ai-note">${esc(UI.noteLabel)}</label>
            <input id="ai-note" type="text" maxlength="200"><div class="privacy">${esc(UI.privacy)}</div></div>
          <div id="review-wrap" hidden><button class="secondary" id="review">${esc(UI.review)}</button></div>
          <div id="ai-status"></div><div id="levels" class="levels"></div><div id="hint-list"></div></section>`;
    } else if (t.kind === 'choice') {
      body += `<section class="sec choice"><div class="question">${t.choice.question}</div><div id="options"></div>
        <div class="toolbar plain"><button class="primary" id="submit-choice">${esc(UI.check)}</button></div><div id="choice-feedback"></div></section>`;
    }
    body += `<section class="sec ask" id="ask" hidden><h2 class="sec-title">${esc(UI.askConcept)}</h2>
      <div class="ask-row"><input id="ask-input" type="text" maxlength="300" placeholder="${esc(UI.conceptPlaceholder)}">
      <button class="secondary" id="ask-btn">${esc(UI.ask)}</button></div><div class="privacy">${esc(UI.privacy)}</div></section>
      <div id="extras"></div>`;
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
          + (last.errors.length ? `<div class="errors"><b>${esc(UI.runtimeError)}</b>${last.errors.map((e) => `<div>${esc(e)}</div>`).join('')}`
            + (cls(t).ai.error ? `<button class="link" id="explain-error" ${t.aiPending ? 'disabled' : ''}>${esc(UI.explainError)}</button>` : '') + '</div>' : '');
      }
    }
    const levels = app.querySelector('#levels');
    if (levels) {
      levels.innerHTML = t.levels.map((l) =>
        `<div class="level ${l.state}"><button data-level="${l.level}" ${l.state === 'open' && !t.aiPending ? '' : 'disabled'}>${esc(l.label)}${l.state === 'shown' ? ' ✓' : ''}</button>`
        + (l.state === 'locked' && l.reason ? `<span class="reason">${esc(l.reason)}</span>` : '') + '</div>').join('');
      levels.querySelectorAll('button[data-level]').forEach((b) => b.addEventListener('click', () => {
        const note = app.querySelector('#ai-note');
        vscode.postMessage({ type: 'hint', level: Number(b.dataset.level), note: note ? note.value : '' });
        if (note) note.value = '';
      }));
      app.querySelector('#hint-list').innerHTML = t.hints.slice().reverse().map((h) =>
        `<div class="hint l${h.level}"><div class="hint-label">${esc(UI.hintLevel[h.level - 1])}${h.source === 'ai' ? ` <span class="badge">${esc(UI.aiBadge)}</span>` : ''}</div>${h.html}</div>`).join('');
      app.querySelector('#ai-note-wrap').hidden = !cls(t).ai.hint || t.status === 'passed';
      app.querySelector('#review-wrap').hidden = !(cls(t).ai.review && t.status === 'passed');
      app.querySelector('#review').disabled = !!t.aiPending;
    }
    if (t.kind === 'choice') {
      const fb = app.querySelector('#choice-feedback');
      if (t.choice.correct === undefined) fb.innerHTML = '';
      else fb.innerHTML = `<p class="${t.choice.correct ? 'ok' : 'bad'}">${esc(t.choice.correct ? UI.correct : UI.wrong)}</p>`
        + (t.choice.explain ? `<div class="explain">${t.choice.explain}</div>` : '');
    }
    renderClass(t);
    renderExtras(t);
    const ask = app.querySelector('#ask');
    if (ask) {
      ask.hidden = !cls(t).ai.concept;
      app.querySelector('#ask-btn').disabled = !!t.aiPending;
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

  const REACT = { lost: 'reactionLost', done: 'reactionDone', too_fast: 'reactionTooFast', too_slow: 'reactionTooSlow' };
  const cls = (t) => t.cls || { state: 'off', ai: {} };

  // Class bar (M2): who and where, hand, reactions; announcements and the teacher's reply under it.
  function renderClass(t) {
    const c = cls(t);
    const bar = app.querySelector('#classbar');
    if (!bar) return;
    let html;
    if (c.state === 'off') {
      html = `<span class="cls-state">${esc(UI.classSolo)}</span><span class="spacer"></span><button class="link" data-act="join">${esc(UI.classJoin)}</button>`;
    } else if (c.state !== 'online') {
      html = `<span class="cls-state warn">${esc(c.state === 'offline' ? UI.classOffline : UI.classConnecting)}</span>`;
    } else {
      html = `<span class="cls-state ok">${esc(fill(UI.classOnline, { room: c.room, name: c.name }))}${c.seat ? ' · ' + esc(fill(UI.classSeat, { seat: c.seat })) : ''}</span><span class="spacer"></span>`
        + Object.keys(REACT).map((k) => `<button class="react" data-act="react" data-kind="${k}">${esc(UI[REACT[k]])}</button>`).join('')
        + `<button class="${c.hand ? 'primary' : 'secondary'} hand" data-act="${c.hand ? 'hand-down' : 'hand-up'}">✋ ${esc(c.hand ? UI.lowerHand : UI.raiseHand)}</button>`;
    }
    bar.innerHTML = html;
    app.querySelector('#banners').innerHTML = (c.announcements || []).map((a) => `<div class="banner"><b>${esc(UI.announcement)}:</b> ${esc(a)}</div>`).join('')
      + (c.reply ? `<div class="banner reply"><b>${esc(UI.teacherReply)}:</b> ${esc(c.reply)}</div>` : '');
  }

  // AI answers outside the hint ladder and teacher hints; re-explanations sit under their section.
  function renderExtras(t) {
    const extras = t.extras || [];
    const badge = (e) => (e.mode === 'teacher' ? '' : ` <span class="badge">${esc(UI.aiBadge)}</span>`);
    const box = app.querySelector('#extras');
    if (box) {
      box.innerHTML = extras.filter((e) => e.mode !== 'reexplain').slice().reverse().map((e) =>
        `<div class="extra ${e.mode}"><div class="hint-label">${esc(e.label)}${badge(e)}</div>${e.html}</div>`).join('');
    }
    app.querySelectorAll('.reexplain-box, .ai-pending, .ai-notice').forEach((n) => n.remove());
    for (const e of extras) {
      if (e.mode !== 'reexplain' || !e.sectionId) continue;
      const div = document.createElement('div');
      div.className = 'reexplain-box';
      div.innerHTML = `<div class="hint-label">${esc(e.label)}${badge(e)}</div>${e.html}`;
      afterSection(e.sectionId, div);
    }
    // waiting for the tutor, or why it could not answer
    const note = (text, cls2) => {
      const p = document.createElement('p');
      p.className = cls2;
      p.textContent = text;
      return p;
    };
    const status = app.querySelector('#ai-status');
    if (t.aiPending) {
      const p = note(UI.aiThinking, 'ai-pending');
      if (t.aiPending.startsWith('reexplain:')) afterSection(t.aiPending.slice('reexplain:'.length), p);
      else if (t.aiPending.startsWith('hint') && status) status.appendChild(p);
      else if (box) box.prepend(p);
    } else if (t.aiNotice) {
      const p = note(t.aiNotice, 'ai-notice');
      if (status) status.appendChild(p);
      else if (box) box.prepend(p);
    }
  }

  function afterSection(sectionId, el) {
    const h = [...app.querySelectorAll('h2.section')].find((x) => x.dataset.section === sectionId);
    if (!h) return;
    let anchor = h;
    while (anchor.nextElementSibling && anchor.nextElementSibling.matches('.hard-note, .reexplain-box')) anchor = anchor.nextElementSibling;
    anchor.insertAdjacentElement('afterend', el);
  }

  app.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'join') vscode.postMessage({ type: 'join' });
    else if (act === 'hand-up') vscode.postMessage({ type: 'hand', raise: true });
    else if (act === 'hand-down') vscode.postMessage({ type: 'hand', raise: false });
    else if (act === 'react') {
      vscode.postMessage({ type: 'reaction', kind: b.dataset.kind });
      b.classList.add('sent');
      setTimeout(() => b.classList.remove('sent'), 1500);
    } else if (b.id === 'explain-error') vscode.postMessage({ type: 'explainError' });
    else if (b.id === 'review') vscode.postMessage({ type: 'review' });
    else if (b.id === 'ask-btn') {
      const input = app.querySelector('#ask-input');
      if (input && input.value.trim()) {
        vscode.postMessage({ type: 'concept', question: input.value.trim() });
        input.value = '';
      }
    }
  });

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
