#!/usr/bin/env python3
"""Lecture slides (.pptx) or a PDF -> one compact Markdown file that the deck-import skill reads instead of the deck.

usage: python extract_deck.py <deck.pptx|deck.pdf> <out-dir>

Writes <out-dir>/source.md:
  - one "## S<n> · <title>" block per slide or page, text in reading order (top to bottom, left to right),
    code-looking text in ```code``` blocks, tables as rows, speaker notes as "> 노트:"
  - a [그림 n] mark where pictures are, so the writer knows something visual was there
  - at the end, the slides that need a person: mostly pictures with little text (screenshots of code or results)
The .pptx path needs only the Python standard library. A PDF needs PyMuPDF (pip install pymupdf) or pypdf.
"""
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {
    'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
    'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
    'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
}
REL_NS = '{http://schemas.openxmlformats.org/package/2006/relationships}'
MONO = re.compile(r'consol|courier|mono|d2coding|menlo|monaco|source code|fira code|cascadia|nanumgothiccoding', re.I)
CODEISH = re.compile(r'</?[a-zA-Z][\w-]*(\s[^<>]*)?>|^\s*[.#]?[\w-]+\s*\{|^\s*[\w-]+\s*:\s*[^:]+;\s*$|=>|console\.log|function\s*\w*\(')
LITTLE_TEXT = 40   # characters: a slide with a picture and less text than this probably shows its content as a picture


def q(tag):
    pre, name = tag.split(':')
    return '{%s}%s' % (NS[pre], name)


def clean(s):
    return s.replace('\xa0', ' ').replace('​', '').strip()


# ---------------------------------------------------------------- pptx
def slide_order(z):
    """Slide part names in presentation order (presentation.xml sldIdLst + its relationships)."""
    pres = ET.fromstring(z.read('ppt/presentation.xml'))
    rels = ET.fromstring(z.read('ppt/_rels/presentation.xml.rels'))
    target = {r.get('Id'): r.get('Target') for r in rels.iter(REL_NS + 'Relationship')}
    out = []
    for sid in pres.iter(q('p:sldId')):
        t = target.get(sid.get(q('r:id')))
        if t:  # relative to ppt/ ("slides/slide1.xml"), or absolute ("/ppt/slides/slide1.xml")
            out.append(t.lstrip('/') if t.startswith('/') else 'ppt/' + t)
    return out


def notes_for(z, slide_part):
    rel_part = slide_part.replace('slides/', 'slides/_rels/') + '.rels'
    if rel_part not in z.namelist():
        return ''
    rels = ET.fromstring(z.read(rel_part))
    for r in rels.iter(REL_NS + 'Relationship'):
        if r.get('Type', '').endswith('/notesSlide'):
            part = os.path.normpath(os.path.join(os.path.dirname(slide_part), r.get('Target'))).replace('\\', '/')
            if part in z.namelist():
                root = ET.fromstring(z.read(part))
                texts = []
                for sp in root.iter(q('p:sp')):
                    ph = sp.find('.//' + q('p:ph'))
                    if ph is not None and ph.get('type') in ('sldImg', 'sldNum', 'hdr', 'ftr', 'dt'):
                        continue
                    for para in sp.iter(q('a:p')):
                        t = clean(''.join(x.text or '' for x in para.iter(q('a:t'))))
                        if t:
                            texts.append(t)
                return ' '.join(texts)
    return ''


def shape_pos(el):
    off = el.find('.//' + q('a:off'))
    if off is None:
        return (10 ** 9, 10 ** 9)
    return (int(off.get('y', 0)), int(off.get('x', 0)))


def para_lines(txbody):
    """Paragraphs of a text body: (indent level, text, looks like code)."""
    out = []
    for para in txbody.iter(q('a:p')):
        runs = list(para.iter(q('a:r')))
        text = clean(''.join((r.findtext(q('a:t')) or '') for r in runs) or ''.join(x.text or '' for x in para.iter(q('a:t'))))
        if not text:
            continue
        ppr = para.find(q('a:pPr'))
        lvl = int(ppr.get('lvl', 0)) if ppr is not None else 0
        fonts = [lat.get('typeface', '') for r in runs for lat in r.iter(q('a:latin'))]
        mono = bool(fonts) and all(MONO.search(f) for f in fonts)
        out.append((lvl, text, mono or bool(CODEISH.search(text))))
    return out


def walk(tree, items):
    """Collect text shapes, tables and pictures with their positions (group shapes flattened)."""
    for el in tree:
        tag = el.tag
        if tag == q('p:grpSp'):
            walk(el, items)
        elif tag == q('p:sp'):
            body = el.find(q('p:txBody'))
            ph = el.find('.//' + q('p:ph'))
            kind = ph.get('type') if ph is not None else ''
            if kind in ('sldNum', 'dt', 'ftr'):
                continue
            if body is not None:
                lines = para_lines(body)
                if lines:
                    items.append((shape_pos(el), 'title' if kind in ('title', 'ctrTitle') else 'text', lines))
        elif tag == q('p:graphicFrame'):
            tbl = el.find('.//' + q('a:tbl'))
            if tbl is not None:
                rows = []
                for tr in tbl.iter(q('a:tr')):
                    cells = [clean(' '.join(clean(''.join(x.text or '' for x in tc.iter(q('a:t')))).split())) for tc in tr.iter(q('a:tc'))]
                    if any(cells):
                        rows.append(cells)
                if rows:
                    items.append((shape_pos(el), 'table', rows))
        elif tag == q('p:pic'):
            items.append((shape_pos(el), 'pic', None))


def render_slide(n, items, notes):
    items.sort(key=lambda it: it[0])
    title = next((' '.join(t for _, t, _ in it[2]) for it in items if it[1] == 'title'), '')
    if not title:
        first = next((it for it in items if it[1] == 'text'), None)
        title = first[2][0][1] if first else ''
    title = title[:80]
    out, chars, pics = [f'## S{n} · {title}'.rstrip(' ·')], 0, 0
    for _, kind, data in items:
        if kind == 'pic':
            pics += 1
            continue
        if kind == 'table':
            for row in data:
                out.append('| ' + ' | '.join(row) + ' |')
                chars += sum(len(c) for c in row)
            continue
        code = [t for _, t, c in data if c]
        if code and len(code) == len(data) and len(data) >= 1 and any('<' in t or '{' in t or ';' in t for t in code):
            out.append('```code')
            out.extend(t for _, t, _ in data)
            out.append('```')
        else:
            for lvl, t, c in data:
                out.append('  ' * lvl + '- ' + (f'`{t}`' if c and len(t) < 120 else t))
        chars += sum(len(t) for _, t, _ in data)
    if pics:
        out.append(f'[그림 {pics}]')
    if notes:
        out.append(f'> 노트: {notes}')
    return '\n'.join(out), chars, pics, title


def from_pptx(path):
    z = zipfile.ZipFile(path)
    slides = []
    for i, part in enumerate(slide_order(z), 1):
        root = ET.fromstring(z.read(part))
        tree = root.find('.//' + q('p:spTree'))
        items = []
        if tree is not None:
            walk(tree, items)
        slides.append(render_slide(i, items, notes_for(z, part)))
    return slides


# ---------------------------------------------------------------- pdf
def from_pdf(path):
    try:
        import pymupdf as fitz  # PyMuPDF >= 1.24
    except ImportError:
        try:
            import fitz  # older PyMuPDF
        except ImportError:
            fitz = None
    slides = []
    if fitz is not None:
        doc = fitz.open(path)
        for i, page in enumerate(doc, 1):
            d = page.get_text('dict')
            blocks = sorted(d['blocks'], key=lambda b: (round(b['bbox'][1]), b['bbox'][0]))
            out, chars, pics, title, biggest = [], 0, 0, '', 0
            for b in blocks:
                if b.get('type') == 1:
                    pics += 1
                    continue
                lines = []
                for ln in b.get('lines', []):
                    spans = ln.get('spans', [])
                    t = clean(''.join(s['text'] for s in spans))
                    if not t:
                        continue
                    mono = all(MONO.search(s.get('font', '')) for s in spans)
                    size = max(s.get('size', 0) for s in spans)
                    if size > biggest:
                        biggest, title = size, t
                    lines.append((t, mono or bool(CODEISH.search(t))))
                if not lines:
                    continue
                if all(c for _, c in lines) and any('<' in t or '{' in t or ';' in t for t, _ in lines):
                    out += ['```code'] + [t for t, _ in lines] + ['```']
                else:
                    out += ['- ' + (f'`{t}`' if c and len(t) < 120 else t) for t, c in lines]
                chars += sum(len(t) for t, _ in lines)
            pics += len(page.get_images())  # pictures not reported as image blocks
            head = [f'## S{i} · {title[:80]}'.rstrip(' ·')]
            body = out + ([f'[그림 {pics}]'] if pics else [])
            slides.append(('\n'.join(head + body), chars, pics, title))
        return slides
    try:
        from pypdf import PdfReader
    except ImportError:
        sys.exit('PDF를 읽으려면 PyMuPDF가 필요합니다: pip install pymupdf  (또는 pip install pypdf)')
    for i, page in enumerate(PdfReader(path).pages, 1):
        lines = [clean(t) for t in (page.extract_text() or '').splitlines() if clean(t)]
        title = lines[0] if lines else ''
        body = ['- ' + (f'`{t}`' if CODEISH.search(t) else t) for t in lines]
        slides.append(('\n'.join([f'## S{i} · {title[:80]}'.rstrip(' ·')] + body), sum(map(len, lines)), 0, title))
    return slides


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, out_dir = sys.argv[1], sys.argv[2]
    ext = os.path.splitext(src)[1].lower()
    if ext == '.pptx':
        slides = from_pptx(src)
    elif ext == '.pdf':
        slides = from_pdf(src)
    elif ext == '.ppt':
        sys.exit('.ppt(옛 형식)는 읽지 못합니다. PowerPoint에서 .pptx로 다시 저장하거나 PDF로 내보내 주세요.')
    else:
        sys.exit(f'지원하지 않는 파일: {src} (.pptx 또는 .pdf)')
    os.makedirs(out_dir, exist_ok=True)
    divider = re.compile(r'^(chapter|part|section|chương|phần)\s*\d+$|^\d+$', re.I)   # chapter covers are fine as pictures
    need = [(i, t) for i, (_, chars, pics, t) in enumerate(slides, 1)
            if pics and chars < LITTLE_TEXT and not divider.match(t.strip())]
    empty = [i for i, (_, chars, pics, _) in enumerate(slides, 1) if not chars and not pics]
    total = sum(chars for _, chars, _, _ in slides)
    head = [f'# {os.path.basename(src)}', '',
            f'슬라이드 {len(slides)}장, 글자 약 {total:,}자. 이 파일이 원본 대신 읽는 자료다. 슬라이드는 "S번호"로 가리킨다.', '']
    tail = ['', '## 사람이 봐야 할 슬라이드', '',
            '그림이 있고 글이 거의 없는 슬라이드. 코드나 결과 화면이 그림으로만 들어 있을 수 있다. '
            '필요하면 사용자에게 그 내용을 글로 받거나 건너뛴다.', '']
    tail += [f'- S{i} · {t[:60]}' for i, t in need] or ['- 없음']
    if empty:
        tail += ['', '빈 슬라이드: ' + ', '.join(f'S{i}' for i in empty)]
    with open(os.path.join(out_dir, 'source.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(head) + '\n' + '\n\n'.join(s for s, _, _, _ in slides) + '\n' + '\n'.join(tail) + '\n')
    print(f'{len(slides)} slides, {total:,} chars, {len(need)} need a person -> {os.path.join(out_dir, "source.md")}')


if __name__ == '__main__':
    main()
