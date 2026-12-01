"""Static checks for an edu-live course pack (references/format.md).

Usage:  python check_pack.py <course-dir>
Needs:  PyYAML

Checks files only; it does not run tests (see run_tests.js).
Covers schema and references, I1 (uses), I4, I5, I7, I8 (file contents),
I9 (introduces/uses), I10 (Hangul in student fields), I13 (counts).
Exit code 1 if any ERROR.
"""
import pathlib
import re
import sys

try:
    import yaml
except ImportError:
    sys.exit("PyYAML is required: python -m pip install pyyaml")

# format.md 7.1 / 7.3 -- add a column here when a new student language is added
HEADINGS = {
    "vi": {"requirements": "Yêu cầu", "expected": "Kết quả mong đợi", "summary": "Tóm tắt"},
    "ko": {"requirements": "요구사항", "expected": "기대 결과", "summary": "정리"},
}
HANGUL = re.compile(r"[가-힣]")
TAG = re.compile(r"</?[A-Za-z][^>]*>")
TEST_DEF = re.compile(r"""test\(\s*(['"`])([A-Za-z0-9_]+)\1\s*,\s*(['"`])((?:\\.|(?!\3).)*)\3""")
KINDS = {"theory", "closed", "open", "choice"}
INSTRUCTOR_SECTIONS = ["흐름", "항목 요약", "자주 막히는 곳", "다음으로 미룬 것"]  # format.md 5

findings = []  # (level, invariant, where, message)


def add(level, inv, where, msg):
    findings.append((level, inv, where, msg))


def err(inv, where, msg):
    add("ERROR", inv, where, msg)


def warn(inv, where, msg):
    add("WARN", inv, where, msg)


def load_yaml(path, where):
    if not path.exists():
        err("schema", where, f"missing {path.name}")
        return None
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as e:
        err("schema", where, f"{path.name}: YAML error: {e}")
        return None


def read_text(path):
    try:
        return path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, FileNotFoundError):
        return None


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


CSS_DECL = re.compile(r"^[a-z-]+ ?: ?[^;{}:]+;$", re.I)


def answer_line(n):
    """format.md 1.3: a normalized solution line counts if it is long enough or is one CSS declaration."""
    return len(n) >= 12 or bool(CSS_DECL.match(n))


def leaks(s, text):
    """Does solution-only line s appear in normalized text? A match starting mid-word does not count."""
    if not re.match(r"[\w-]", s):
        return s in text
    return re.search(r"(?<![\w-])" + re.escape(s), text) is not None


STUDENT_LANG = {"code": "vi"}  # set from course.yaml; the Hangul check only applies when students do not read Korean


def student_text(where, field, value):
    """I10: student-facing text must not contain Hangul (unless the student language is Korean)."""
    if STUDENT_LANG["code"] == "ko":
        return
    if isinstance(value, str) and HANGUL.search(value):
        err("I10", where, f"{field} contains Korean text (student field)")


def sections(md):
    """Return list of (title, body_lines) for '## ' sections."""
    out, cur = [], None
    for line in md.splitlines():
        if line.startswith("## "):
            cur = (line[3:].strip(), [])
            out.append(cur)
        elif cur is not None:
            cur[1].append(line)
    return out


def word_in(word, text):
    return re.search(rf"(?<!\w){re.escape(word.lower())}(?!\w)", text.lower()) is not None


def main(root):
    course = load_yaml(root / "course.yaml", "course.yaml")
    if not course:
        return
    for f in ["id", "version", "status", "title", "language", "audience", "project", "lessons"]:
        if f not in course:
            err("schema", "course.yaml", f"missing field {f}")
    if course.get("status") not in ("draft", "live"):
        err("schema", "course.yaml", "status must be draft or live")
    lang = course.get("language")
    STUDENT_LANG["code"] = lang
    heads = HEADINGS.get(lang)
    if not heads:
        err("schema", "course.yaml", f"language {lang!r} has no heading table in format.md 7.1")
        heads = HEADINGS["vi"]
    student_text("course.yaml", "title", course.get("title"))
    student_text("course.yaml", "project.title", (course.get("project") or {}).get("title"))
    outline = course.get("outline") or []
    if not isinstance(outline, list):
        err("schema", "course.yaml", "outline must be a list")
        outline = []
    for o in outline:
        if not isinstance(o, dict) or not o.get("lesson") or not o.get("topic"):
            err("schema", "course.yaml", f"outline entry needs lesson and topic: {o}")
    planned = [o.get("lesson") for o in outline if isinstance(o, dict)]
    for l in course.get("lessons", []):
        if planned and l not in planned:
            warn("schema", "course.yaml", f"lesson {l!r} is not in outline")

    glossary = load_yaml(root / "glossary.yaml", "glossary.yaml") or []
    terms = {}
    for g in glossary:
        t = g.get("term")
        if not t or "text" not in g:
            err("schema", "glossary.yaml", f"entry needs term and text: {g}")
            continue
        if t in terms:
            err("schema", "glossary.yaml", f"duplicate term {t!r}")
        terms[t] = g
        student_text("glossary.yaml", f"{t}.text", g.get("text"))

    learned = set()
    prev_ex = None  # (item_id, item_dir, task)
    theory_titles = set()  # '## ' titles of theory items so far; l1 may quote them (hints.md 3)
    used_polls = set()

    for lesson_dir in course.get("lessons", []):
        ld = root / lesson_dir
        lesson = load_yaml(ld / "lesson.yaml", lesson_dir)
        if not lesson:
            continue
        notes = read_text(ld / "instructor.md")
        if notes is None:
            warn("schema", lesson_dir, "missing instructor.md")
        else:
            titles = [t for t, _ in sections(notes)]
            for need in INSTRUCTOR_SECTIONS:
                if not any(t.startswith(need) for t in titles):
                    warn("schema", lesson_dir, f"instructor.md has no '## {need}' section")
        student_text(lesson_dir, "title", lesson.get("title"))
        goals = lesson.get("goals") or []
        if not 2 <= len(goals) <= 4:
            warn("I13", lesson_dir, f"goals: {len(goals)} (expected 2-4)")
        for g in goals:
            student_text(lesson_dir, "goal", g)
        items = lesson.get("items") or []
        learned_at = {}  # item -> concepts learned up to and including it (for poll uses)
        lesson_new = []
        theory_texts = []  # (item id, task.md) for the I7 cross-check below
        lesson_sol_only = {}  # solution-only line -> exercise id

        for item in items:
            td = ld / item
            tid = f"{lesson_dir}/{item}"
            task = load_yaml(td / "task.yaml", tid)
            if not task:
                continue
            kind = task.get("kind")
            if kind not in KINDS:
                err("schema", tid, f"bad kind {kind!r}")
                continue
            student_text(tid, "title", task.get("title"))
            intro = task.get("introduces") or []
            uses = task.get("uses") or []
            for c in intro + uses:
                if c not in terms:
                    err("I9", tid, f"concept {c!r} not in glossary")
            if kind == "theory":
                if not intro:
                    err("schema", tid, "theory needs introduces")
                elif len(intro) > 3:
                    warn("I13", tid, f"theory introduces {len(intro)} concepts (core concept + first examples, max 3)")
            elif "uses" not in task:
                err("schema", tid, "needs uses")
            missing = [c for c in uses if c not in learned and c not in intro]
            if missing:
                err("I1", tid, f"uses concepts not learned before: {missing}")
            lesson_new += intro

            if kind == "theory":
                md = check_theory(td, tid, heads)
                if md:
                    theory_texts.append((tid, md))
                    theory_titles |= {t for t, _ in sections(md)}
            elif kind == "choice":
                check_choice(task, tid)
            else:
                for s in check_exercise(td, tid, task, heads, prev_ex, theory_titles):
                    lesson_sol_only[s] = tid
                prev_ex = (tid, td, task)
            learned |= set(intro)
            learned_at[item] = set(learned)

        for p in lesson.get("polls") or []:
            if not isinstance(p, dict) or "id" not in p or "after" not in p:
                err("schema", lesson_dir, f"polls entry needs id and after: {p}")
                continue
            used_polls.add(p["id"])
            if p["after"] not in items:
                err("schema", lesson_dir, f"poll {p['id']}: after {p['after']!r} is not an item of this lesson")
            check_poll(root, p["id"], learned_at.get(p["after"]), terms)

        # I7: a theory example must not be a ready-made answer for an exercise in the same lesson
        for tid, md in theory_texts:
            nmd = norm(md)
            for s, ex in lesson_sol_only.items():
                if leaks(s, nmd):
                    err("I7", tid, f"contains a solution-only line of {ex}: {s!r}")

        if not 3 <= len(lesson_new) <= 6:
            warn("I13", lesson_dir, f"new concepts in lesson: {len(lesson_new)} (expected 3-6): {lesson_new}")

    poll_dir = root / "polls"
    if poll_dir.exists():
        for p in poll_dir.glob("*.yaml"):
            if p.stem not in used_polls:
                warn("schema", f"polls/{p.name}", "not referenced by any lesson")


def check_poll(root, pid, learned, terms):
    where = f"polls/{pid}"
    p = load_yaml(root / "polls" / f"{pid}.yaml", where)
    if not p:
        return
    uses = p.get("uses")
    if not uses:
        err("schema", where, "needs uses")
    else:
        for c in uses:
            if c not in terms:
                err("I9", where, f"concept {c!r} not in glossary")
        if learned is not None:
            missing = [c for c in uses if c not in learned]
            if missing:
                err("I1", where, f"asks about concepts not learned by its 'after' item: {missing}")
    if p.get("id") != pid:
        err("schema", where, "id must match file name")
    opts = p.get("options") or []
    if not 2 <= len(opts) <= 5:
        err("schema", where, f"options: {len(opts)} (2-5)")
    if not isinstance(p.get("answer"), int) or not 0 <= p["answer"] < len(opts):
        err("schema", where, "answer out of range")
    if not p.get("explain"):
        err("schema", where, "missing explain")
    for f in ("question", "explain"):
        student_text(where, f, p.get(f))
    for o in opts:
        student_text(where, "option", o)


def check_theory(td, tid, heads):
    md = read_text(td / "task.md")
    if md is None:
        err("schema", tid, "missing task.md")
        return
    student_text(tid, "task.md", md)
    if re.search(r"^# ", md, re.M):
        err("schema", tid, "task.md must not have a '# ' title")
    secs = sections(md)
    if not secs or secs[-1][0] != heads["summary"]:
        err("schema", tid, f"last section must be '## {heads['summary']}'")
    if not 3 <= len(secs) <= 6:
        warn("I13", tid, f"{len(secs)} sections (about 3-5 plus summary)")
    return md


def check_choice(task, tid):
    opts = task.get("options") or []
    if not 2 <= len(opts) <= 5:
        err("schema", tid, f"options: {len(opts)} (2-5)")
    ans = task.get("answer")
    answers = ans if isinstance(ans, list) else [ans]
    if not all(isinstance(a, int) and 0 <= a < len(opts) for a in answers):
        err("schema", tid, "answer out of range")
    for f in ("question", "explain"):
        if not task.get(f):
            err("schema", tid, f"missing {f}")
        student_text(tid, f, task.get(f))
    for o in opts:
        student_text(tid, "option", o)


def visible_md(md):
    """task.md as the student sees it: an `html result` block shows only its rendering, not its code."""
    return re.sub(r"```html result\n.*?```", "", md, flags=re.S)


def unquote_titles(text, titles):
    """Drop quoted theory section titles from l1 before the spoiler check (hints.md 3)."""
    for t in titles:
        for q in (f"“{t}”", f'"{t}"'):
            text = text.replace(q, "")
    return text


def check_exercise(td, tid, task, heads, prev_ex, theory_titles=frozenset()):
    files = task.get("files") or []
    if task.get("entry") not in files:
        err("schema", tid, "entry must be in files")
    ai = task.get("ai") or {}
    if not ai.get("objectives"):
        err("schema", tid, "missing ai.objectives")
    if "spoilers" not in ai:
        err("schema", tid, "missing ai.spoilers (may be [])")
    spoilers = ai.get("spoilers") or []

    start_norm, sol_only = set(), set()
    for f in files:
        for d in ("start", "solution"):
            if not (td / d / f).exists():
                err("schema", tid, f"{d}/{f} missing")
        st = read_text(td / "start" / f)
        if st is not None:
            start_norm |= {norm(l) for l in st.splitlines()}
    for f in files:
        so = read_text(td / "solution" / f)
        if so is not None:
            sol_only |= {norm(l) for l in so.splitlines() if answer_line(norm(l))}
    sol_only -= start_norm

    # tests
    src = read_text(td / "tests.js")
    tests = []
    if src is None:
        err("schema", tid, "missing tests.js")
    else:
        tests = [(m.group(2), m.group(4)) for m in TEST_DEF.finditer(src)]
        ids = [t[0] for t in tests]
        if len(ids) != len(set(ids)):
            err("schema", tid, "duplicate test ids")
        if not 2 <= len(tests) <= 4:
            warn("I13", tid, f"{len(tests)} tests (2-4)")
        for _, title in tests:
            student_text(tid, "test title", title)

    # task.md
    md = read_text(td / "task.md")
    if md is None:
        err("schema", tid, "missing task.md")
    else:
        student_text(tid, "task.md", md)
        if re.search(r"^# ", md, re.M):
            err("schema", tid, "task.md must not have a '# ' title")
        secs = dict((t, b) for t, b in sections(md))
        if heads["requirements"] not in secs:
            err("I4", tid, f"missing '## {heads['requirements']}'")
        else:
            body = [l for l in secs[heads["requirements"]] if l.strip()]
            non_list = [l for l in body if not l.startswith("- ")]
            if non_list:
                err("I4", tid, f"requirements section has non-list lines: {non_list[:2]}")
            reqs = [l[2:].strip() for l in body if l.startswith("- ")]
            if reqs != [t for _, t in tests]:
                err("I4", tid, f"requirements != test titles\n      task.md: {reqs}\n      tests:   {[t for _, t in tests]}")
        if heads["expected"] not in secs:
            err("schema", tid, f"missing '## {heads['expected']}'")
        nmd = norm(md)
        for s in sol_only:
            if leaks(s, nmd):
                err("I7", tid, f"task.md contains a solution-only line: {s!r}")
        seen = visible_md(md)
        for s in spoilers:
            if word_in(str(s), seen):
                warn("I7", tid, f"spoiler {s!r} already appears in task.md (students see it; hints.md 6)")

    # hints
    hints = load_yaml(td / "hints.yaml", tid) or []
    covered = set()
    test_ids = {t[0] for t in tests}
    for i, rule in enumerate(hints):
        rw = f"{tid} hints[{i}]"
        when = rule.get("when") or {}
        if ("failing" in when) == ("error" in when):
            err("schema", rw, "when needs exactly one of failing / error")
        for t in when.get("failing") or []:
            if t not in test_ids:
                err("I5", rw, f"unknown test id {t!r}")
            covered.add(t)
        for f in ("l1", "l2"):
            if not rule.get(f):
                err("I5", rw, f"missing {f}")
        if not rule.get("mistakes"):
            err("I5", rw, "missing mistakes")
        elif len(rule["mistakes"]) > 5:
            warn("I13", rw, f"{len(rule['mistakes'])} mistakes (1-5, only the ones students really make)")
        l1, l2 = rule.get("l1") or "", rule.get("l2") or ""
        student_text(rw, "l1", l1)
        student_text(rw, "l2", l2)
        if TAG.search(l1) or "```" in l1 or "`" in l1:
            err("I7", rw, "l1 contains code or a tag")
        l1_free = unquote_titles(l1, theory_titles)
        for s in spoilers:
            if word_in(str(s), l1_free):
                err("I7", rw, f"l1 contains spoiler {s!r}")
        for code in re.findall(r"```[^\n]*\n(.*?)```", l2, re.S):
            lines = [x for x in code.splitlines() if x.strip()]
            if len(lines) > 3:
                err("I7", rw, f"l2 code has {len(lines)} lines (max 3)")
            if "___" not in code:
                err("I7", rw, "l2 code has no ___ blank")
        for text, name in ((l1, "l1"), (l2, "l2")):
            nt = norm(text)
            for s in sol_only:
                if leaks(s, nt):
                    err("I7", rw, f"{name} contains a solution-only line: {s!r}")
        l3 = rule.get("l3")
        if l3:
            if l3.get("file") not in files:
                err("schema", rw, "l3.file not in files")
            else:
                st = read_text(td / "start" / l3["file"]) or ""
                if l3.get("at") not in st:
                    err("schema", rw, f"l3.at {l3.get('at')!r} not found in start/{l3['file']}")
        for j, m in enumerate(rule.get("mistakes") or []):
            if isinstance(m, dict):
                if not m.get("text"):
                    err("schema", rw, f"mistakes[{j}] needs text")
                content = {}
                for e in m.get("apply") or []:
                    f = e.get("file")
                    if f not in content:
                        content[f] = read_text(td / "solution" / f) if f in files else None
                    if content[f] is None:
                        err("schema", rw, f"mistakes[{j}].apply: file {f!r} not in files")
                        break
                    if e.get("find") not in content[f]:
                        err("schema", rw, f"mistakes[{j}].apply: find {e.get('find')!r} not found")
                        break
                    content[f] = content[f].replace(e["find"], e.get("replace", ""), 1)
    for t in test_ids - covered:
        err("I5", tid, f"test {t!r} is not in any hint rule")

    # carry
    if task.get("carry") == "previous":
        if prev_ex is None:
            err("I8", tid, "carry: previous but there is no previous exercise")
        else:
            pid, pdir, ptask = prev_ex
            for f in ptask.get("files") or []:
                a, b = pdir / "solution" / f, td / "start" / f
                if f not in files:
                    err("I8", tid, f"files must include {f!r} (previous exercise {pid} has it)")
                if not b.exists():
                    err("I8", tid, f"start/{f} missing (previous exercise {pid} has it)")
                elif a.exists() and a.read_bytes() != b.read_bytes():
                    err("I8", tid, f"start/{f} differs from {pid}/solution/{f}")
    elif task.get("carry") is not None:
        err("schema", tid, "carry must be 'previous' or absent")
    return sol_only


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    root = pathlib.Path(sys.argv[1])
    main(root)
    order = {"ERROR": 0, "WARN": 1}
    for level, inv, where, msg in sorted(findings, key=lambda f: (order[f[0]], f[1], f[2])):
        print(f"{level:5} {inv:6} {where}: {msg}")
    n_err = sum(1 for f in findings if f[0] == "ERROR")
    n_warn = sum(1 for f in findings if f[0] == "WARN")
    print(f"\n{n_err} error(s), {n_warn} warning(s)")
    sys.exit(1 if n_err else 0)
