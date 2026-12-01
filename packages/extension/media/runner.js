// Runs inside the sandboxed preview/check iframe (sandbox="allow-scripts", opaque origin).
// Captures console output and errors, reports the document title, and in check mode runs tests.js.
// Test API and matcher semantics follow the course-author skill's references/tests.md 2.
/* eslint-disable no-var */
var __eduLive = (function () {
  'use strict';
  var cfg = { runId: '', mode: 'preview', timeoutMs: 3000, perTestMs: 1000, loopMessage: 'Loop ran too long (line {line})' };
  var logs = [];
  var errors = [];
  var registered = null;
  var loopCount = {};
  var loopStart = {};
  var origConsole = {};

  function post(msg) {
    msg.source = 'edu-live-runner';
    msg.runId = cfg.runId;
    try { parent.postMessage(msg, '*'); } catch (e) { /* ignore */ }
  }

  function fmt(v) {
    if (typeof v === 'string') return v;
    try {
      var seen = [];
      return JSON.stringify(v, function (k, x) {
        if (typeof x === 'object' && x !== null) {
          if (seen.indexOf(x) >= 0) return '[Circular]';
          seen.push(x);
        }
        if (typeof x === 'function') return '[Function ' + (x.name || 'anonymous') + ']';
        if (x === undefined) return 'undefined';
        return x;
      }) || String(v);
    } catch (e) {
      return String(v);
    }
  }

  ['log', 'info', 'warn', 'error'].forEach(function (level) {
    origConsole[level] = console[level];
    console[level] = function () {
      var text = Array.prototype.map.call(arguments, fmt).join(' ');
      logs.push({ level: level, text: text });
      post({ type: 'console', level: level, text: text });
      try { origConsole[level].apply(console, arguments); } catch (e) { /* ignore */ }
    };
  });

  window.addEventListener('error', function (e) {
    var msg = (e.error && e.error.message) || e.message || 'Error';
    errors.push(msg);
    post({ type: 'error', text: msg, line: e.lineno });
  });
  window.addEventListener('unhandledrejection', function (e) {
    var msg = (e.reason && e.reason.message) || String(e.reason);
    errors.push(msg);
    post({ type: 'error', text: msg });
  });

  // ---- test API ----
  var NAMED = { transparent: [0, 0, 0, 0] };
  function toRgba(c) {
    if (c == null) return null;
    c = String(c).trim().toLowerCase();
    if (NAMED[c]) return NAMED[c];
    var m = c.match(/^rgba?\(([^)]+)\)$/);
    if (!m) {
      // Let the browser resolve names and hex: computed style of a probe element.
      var probe = document.createElement('span');
      probe.style.color = '';
      probe.style.color = c;
      if (!probe.style.color) return null;
      (document.body || document.documentElement).appendChild(probe);
      var resolved = getComputedStyle(probe).color;
      probe.remove();
      m = resolved.match(/^rgba?\(([^)]+)\)$/);
      if (!m) return null;
    }
    var p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (p.length < 3 || p.some(isNaN)) return null;
    return [Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), p.length > 3 ? Math.round(p[3] * 1000) / 1000 : 1];
  }

  function makeApi(queue) {
    function el(s) { return typeof s === 'string' ? document.querySelector(s) : s; }
    return {
      test: function (id, title, fn) { queue.push({ id: id, title: title, fn: fn }); },
      expect: function (actual) {
        function make(neg) {
          function check(ok, msg) { if (Boolean(ok) === neg) throw new Error((neg ? 'not ' : '') + msg); }
          return {
            toBe: function (v) { check(Object.is(actual, v), fmt(actual) + ' toBe ' + fmt(v)); },
            toEqual: function (v) { check(JSON.stringify(actual) === JSON.stringify(v), 'toEqual ' + fmt(v)); },
            toBeTruthy: function () { check(!!actual, 'toBeTruthy'); },
            toBeFalsy: function () { check(!actual, 'toBeFalsy'); },
            toContain: function (v) { check(actual != null && actual.indexOf(v) >= 0, 'toContain ' + fmt(v)); },
            toMatch: function (re) { check(new RegExp(re).test(String(actual)), 'toMatch ' + re); },
            toBeGreaterThan: function (v) { check(actual > v, actual + ' > ' + v); },
            toBeLessThan: function (v) { check(actual < v, actual + ' < ' + v); },
            toHaveLength: function (n) { check(actual != null && actual.length === n, 'length ' + n); },
            toBeColor: function (c) {
              var a = toRgba(actual);
              var b = toRgba(c);
              if (!b) throw new Error('toBeColor: unknown expected color ' + fmt(c));
              if (!a) throw new Error('toBeColor: no color (actual ' + fmt(actual) + ')');
              check(a.join() === b.join(), 'color ' + c + ' (actual ' + actual + ')');
            },
          };
        }
        var api = make(false);
        api.not = make(true);
        return api;
      },
      $: function (s) { return document.querySelector(s); },
      $$: function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); },
      exists: function (s) { return !!document.querySelector(s); },
      count: function (s) { return document.querySelectorAll(s).length; },
      text: function (s) { var e = document.querySelector(s); return e ? e.textContent : ''; },
      attr: function (s, n) { var e = document.querySelector(s); return e ? e.getAttribute(n) : null; },
      css: function (s, p) { var e = el(s); return e ? getComputedStyle(e).getPropertyValue(p) : null; },
      rect: function (s) {
        var e = el(s);
        if (!e) return null;
        var r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      },
      click: function (s) { var e = el(s); if (!e) throw new Error('click: ' + s + ' not found'); e.click(); },
      input: function (s, v) {
        var e = el(s);
        if (!e) throw new Error('input: ' + s + ' not found');
        e.value = v;
        e.dispatchEvent(new Event('input', { bubbles: true }));
      },
      waitFor: function (pred, timeout) {
        timeout = timeout === undefined ? 800 : timeout;
        var t0 = Date.now();
        return new Promise(function (resolve, reject) {
          (function loop() {
            try { if (pred()) return resolve(); } catch (e) { /* keep waiting */ }
            if (Date.now() - t0 >= timeout) return reject(new Error('timeout'));
            setTimeout(loop, 20);
          })();
        });
      },
      fn: function (name) {
        try { var v = (0, eval)(name); return typeof v === 'function' ? v : undefined; } catch (e) { return undefined; }
      },
      logs: function () { return logs.slice(); },
    };
  }

  function runTests() {
    var queue = [];
    var api = makeApi(queue);
    var names = ['test', 'expect', '$', '$$', 'exists', 'count', 'text', 'attr', 'css', 'rect', 'click', 'input', 'waitFor', 'fn', 'logs'];
    try {
      registered.apply(null, names.map(function (n) { return api[n]; }));
    } catch (e) {
      errors.push('tests.js: ' + e.message);
    }
    var results = [];
    var i = 0;
    function next() {
      if (i >= queue.length) {
        post({ type: 'done', results: results, errors: errors, logs: logs });
        return;
      }
      var t = queue[i++];
      var finished = false;
      function finish(status, message) {
        if (finished) return;
        finished = true;
        results.push({ id: t.id, status: status, message: message });
        post({ type: 'result', id: t.id, status: status, message: message });
        // A microtask, not setTimeout: Chrome throttles timers in cross-origin frames it considers hidden.
        Promise.resolve().then(next);
      }
      var timer = setTimeout(function () { finish('timeout', 'timeout'); }, cfg.perTestMs);
      Promise.resolve()
        .then(function () { return t.fn(); })
        .then(function () { clearTimeout(timer); finish('pass'); },
          function (e) { clearTimeout(timer); finish('fail', e && e.message ? e.message : String(e)); });
    }
    next();
  }

  // Content height, so the panel can size the frame. The <html> box holds everything, including the margins
  // of the first and last elements that fold through <body>; unlike scrollHeight it does not grow with the
  // frame. Frames below the fold may not be laid out at load, so keep reporting on resize.
  var lastHeight = -1;
  function reportSize() {
    var h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (h !== lastHeight && h > 0) {
      lastHeight = h;
      post({ type: 'size', height: h });
    }
  }

  function onLoad() {
    post({ type: 'title', title: document.title || '' });
    reportSize();
    if (window.ResizeObserver) new ResizeObserver(reportSize).observe(document.documentElement);
    if (cfg.mode === 'check') Promise.resolve().then(runTests);
  }

  return {
    init: function (c) {
      for (var k in c) cfg[k] = c[k];
      if (document.readyState === 'complete') Promise.resolve().then(onLoad);
      else window.addEventListener('load', onLoad);
    },
    register: function (fn) { registered = fn; },
    // Loop guard (src/loopguard.ts): e() before a loop starts, g() at the top of every pass.
    e: function (id) { loopCount[id] = 0; loopStart[id] = Date.now(); },
    g: function (id, line) {
      var n = ++loopCount[id];
      if (n > 100000 || (n % 1000 === 0 && Date.now() - loopStart[id] > 1000)) {
        loopCount[id] = 0;
        throw new Error(cfg.loopMessage.replace('{line}', line));
      }
    },
  };
})();
