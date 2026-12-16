#!/usr/bin/env python3
"""What a course pack already teaches, in one short printout, so the planner does not read the whole pack.

usage: python course_state.py <courses/course-id>

Prints: the course line (id, version, status, language), project.about, glossary terms, every lesson with its items
(kind and introduces), quizzes, and the last lesson's "다음으로 미룬 것" and "다음 작성자에게" sections.
Standard library only: it reads the few YAML lines it needs with patterns, not a YAML parser.
"""
import os
import re
import sys


def read(path):
    try:
        with open(path, encoding='utf-8') as f:
            return f.read()
    except OSError:
        return ''


def scalar(text, key):
    m = re.search(rf'^{key}:\s*(.+)$', text, re.M)
    return m.group(1).strip().strip('"\'') if m else ''


def flow_list(text, key):
    """`key: [a, b]` or a block list under `key:`."""
    m = re.search(rf'^\s*{key}:\s*\[(.*?)\]', text, re.M)
    if m:
        return [x.strip().strip('"\'') for x in m.group(1).split(',') if x.strip()]
    m = re.search(rf'^(\s*){key}:\s*\n((?:\1\s+-\s.*\n?)+)', text, re.M)
    if m:
        return [re.sub(r'^\s*-\s*', '', ln).split('#')[0].strip().strip('"\'') for ln in m.group(2).splitlines() if ln.strip()]
    return []


def section(md, title):
    m = re.search(rf'^##\s*{re.escape(title)}.*?\n(.*?)(?=^##\s|\Z)', md, re.M | re.S)
    return m.group(1).strip() if m else ''


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    root = sys.argv[1]
    course = read(os.path.join(root, 'course.yaml'))
    if not course:
        sys.exit(f'course.yaml이 없습니다: {root}')
    print(f"강의 {scalar(course, 'id')} v{scalar(course, 'version')} · status {scalar(course, 'status')} · 학생 언어 {scalar(course, 'language')}")
    about = re.search(r'^\s+about:\s*(.+)$', course, re.M)
    if about:
        print('프로젝트:', about.group(1).strip().strip('"\''))
    terms = re.findall(r'^\s*-?\s*term:\s*(.+)$', read(os.path.join(root, 'glossary.yaml')), re.M)
    print('용어집:', ', '.join(t.strip().strip('"\'') for t in terms) or '(없음)')
    lessons = flow_list(course, 'lessons')
    taught = []
    for lesson in lessons:
        ly = read(os.path.join(root, lesson, 'lesson.yaml'))
        print(f"\n{lesson} — {scalar(ly, 'title')}")
        for item in flow_list(ly, 'items'):
            ty = read(os.path.join(root, lesson, item, 'task.yaml'))
            intro = flow_list(ty, 'introduces')
            taught += intro
            print(f"  {item} [{scalar(ty, 'kind') or 'theory'}] {scalar(ty, 'title')}" + (f" · introduces: {', '.join(intro)}" if intro else ''))
        polls = re.findall(r'\{\s*id:\s*([\w-]+)\s*,\s*after:\s*([\w-]+)\s*\}', ly)
        if polls:
            print('  퀴즈: ' + ', '.join(f'{p} (after {a})' for p, a in polls))
    print('\n이미 가르친 개념:', ', '.join(dict.fromkeys(taught)) or '(없음)')
    if lessons:
        note = read(os.path.join(root, lessons[-1], 'instructor.md'))
        for title in ('다음으로 미룬 것', '다음 작성자에게'):
            body = section(note, title)
            if body:
                print(f'\n[{lessons[-1]} 강사 노트] {title}\n{body}')


if __name__ == '__main__':
    main()
