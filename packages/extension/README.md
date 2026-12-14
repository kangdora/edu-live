# edu-live 확장 (M1)

강의 팩을 VS Code에서 혼자 풀 수 있게 하는 확장이다. 서버, 대시보드, AI 튜터는 없다(M2). 설계는 `DESIGN.md`(v0.1)와 `DESIGN-v0.2-proposal.md`, 강의 팩 포맷은 course-author 스킬의 `references/format.md`를 따른다.

## 되는 것

| 기능 | 내용 |
|---|---|
| 학생 언어 | `course.yaml`의 `language`(`vi`, `ko`)에 따라 화면 문구와 알림 상자 단어를 고른다. 문구는 `src/ui-text.ts`에 있다 |
| 과제 트리 | 활동 막대의 edu-live. 레슨별 항목, 종류별 아이콘, 진행 상태(vi: đã xong, chưa đạt, đã đọc / ko: 완료, 미통과, 읽음) |
| 과제 패널 | `task.md`를 그린다. `html preview`/`html result` 블록은 sandbox iframe에 결과를 그리고, 결과 위 탭 막대에 `<title>`을 보인다. `css preview`/`js preview`는 앞 블록에 붙는다. 알림 상자 |
| 어려워요 | `##` 절마다 버튼(vi: Khó hiểu?, ko: 어려워요). M1에서는 절별로 기록하고 손을 들라고 안내한다. M2에서는 AI의 "다시 설명"이 붙는다(v0.2 5.3) |
| 작업 폴더 | `<워크스페이스>/work/<레슨>/<항목>/`. 처음 열 때 `start/`를 복사한다. `carry: previous`면 앞 과제의 학생 작업을 이어받고, 앞 과제를 통과하지 못했으면 "내 코드로 계속"과 "앞 과제를 끝낸 상태로 시작"을 고르게 한다 |
| 미리보기 | 저장하지 않은 편집도 300ms 뒤 반영한다. 탭 막대(제목이 없으면 파일 이름), 콘솔, 없는 파일 경고 |
| 채점(Kiểm tra, 채점하기) | 버튼이나 `Ctrl+Alt+Enter`. 편집 중인 파일을 저장하고 `tests.js`를 sandbox iframe에서 돌린다. 요구사항별 ✓/✗ |
| 루프 가드 | 학생 스크립트의 반복문마다 횟수를 세어 10만 번이나 1초를 넘으면 멈춘다. 줄 번호는 그대로다(`src/loopguard.ts`) |
| 힌트 | `hints.yaml`의 l1, l2, l3. 규칙 선택은 format.md 13절, 단계 게이트는 v0.2 5.4절(채점 1회 뒤 L1, 그 뒤 채점마다 다음 단계) |
| 이론, 객관식 | 이론은 페이지 끝(footer)이 잠시 보이면 읽음으로 표시하고 트리에 초록 체크를 붙인다. "다 읽었어요" 버튼이나 "다음 →"으로 넘어가도 읽음이다. 객관식은 보기 고르기와 채점 |
| 다시 하기 | 트리의 ↺. 작업 폴더를 지우고 처음 열 때와 같은 방식으로 다시 만든다(이어지는 과제는 학생의 앞 과제 작업을 다시 가져온다) |
| 신호 내보내기 | 트리 제목의 … 메뉴. 이 PC의 절별 어려워요, 과제별 상태·채점 횟수·최고 힌트 단계, 테스트별 실패 횟수를 CSV로 쓴다. 여러 PC의 파일은 이어 붙이면 된다. course-author 스킬의 `revise`가 읽는다 |
| 모두 지우기 | 트리 제목의 … 메뉴. 확인을 받고 그 강의의 진행 기록과 `work/` 폴더를 모두 지운다. 시연을 처음부터 다시 하거나 컴퓨터실 PC를 다음 학생이 쓸 때 |
| 제한 모드 | 신뢰하지 않은 폴더에서도 돈다. 학생 코드는 sandbox iframe 안에서만 실행된다 |

## 수업에서 쓰기

1. 확장 설치 파일: `npm run package` → `packages/extension/edu-live.vsix`
2. 학생용 팩: 저장소 루트에서 `node packages/cli/edu-live.mjs pack courses/<id>` → `dist-packs/<id>-<version>-student.zip`. 먼저 검사(정적 검사 + 브라우저 테스트)를 돌리고, 실패하면 만들지 않는다. 정답(`solution/`), 강사 노트, 퀴즈(`polls/`), `hints.yaml`의 `apply`는 빠진다.
3. 학생 PC마다: `code --install-extension edu-live.vsix`, 팩 zip을 풀고 그 폴더를 VS Code로 연다. 확장이 `course.yaml`을 찾아 트리에 강의를 띄운다.

## 개발

```powershell
cd packages/extension
npm install
npm run build
npm test
code --new-window --extensionDevelopmentPath="$PWD" ..\..\playground
```

- `npm test`: 단위 테스트(`test/unit.test.ts`, node --test)와 브라우저 테스트(`test/browser.ts`). 브라우저 테스트는 설치된 Chrome이나 Edge를 headless로 띄워 확장의 러너로 두 강의 팩의 모든 실습을 채점한다. 시작 파일은 실패, 정답은 통과, `apply`가 있는 실수는 모두 자기 힌트 규칙을 골라야 한다. 무한 루프가 루프 가드에 멈추는지도 본다. `npm run test:unit`은 단위 테스트만.
- `playground/`와 `playground-ko/`는 git에 넣지 않는 연습 워크스페이스다. 각각 `.vscode/settings.json`에 `"eduLive.coursePath": "../courses/web-basics"`(베트남어), `"../courses/web-basics-ko"`(한국어 시연판)를 둔다. 설정이 없으면 워크스페이스 루트와 두 단계 아래까지 `course.yaml`을 찾는다.
- 강의마다 워크스페이스를 따로 둔다. 작업 폴더가 `work/<레슨>/<항목>/`이라 두 강의를 한 워크스페이스에 열면 같은 폴더를 쓴다.
- `media/runner.js`는 쓸 때마다 다시 읽고, 트리 제목의 새로 고침 버튼은 패널(`media/panel.js`, `panel.css`)을 다시 만든다. `src/`를 고치면 다시 빌드하고 개발 창을 다시 연다.

## 설계와 다른 점

이 확장은 v0.1 작업 지시서(WORK_ORDER.md)의 구조를 따르지 않는다. 그 지시서는 v0.2에서 바뀐 강의 팩 포맷(JetBrains 호환 제거)을 반영하지 않았다.

- 패키지 하나다(`packages/{protocol,core,runner,extension}` 모노레포가 아님). 데스크톱 전용이라 파일은 Node `fs`로 읽는다(web extension 아님).
- 웹뷰는 Preact 없이 순수 JS다. `task.md`의 원시 HTML을 허용하지 않으므로(markdown-it `html: false`) DOMPurify를 쓰지 않는다.
- 러너 방식은 v0.1 §10.1의 방식 A(srcdoc iframe)다. 웹뷰 CSP에 `script-src 'unsafe-inline'`이 있어야 학생 코드가 돈다. `connect-src`가 없어 네트워크는 막힌다.
- 루프 가드는 `<script>` 안의 반복문만 센다. `onclick=` 같은 인라인 이벤트 속성은 세지 않는다(v0.1 T2.3과 같다).
- 따라치기(L3)는 코드를 보여 주기만 한다(복사 불가). 에디터 데코레이션은 M3다.
- 진행 상태는 `workspaceState`에만 있다. 수업 연결, 이벤트 전송, AI 모드는 없다.

## 실제 VS Code와 브라우저 테스트에서 찾아 고친 것

- 채점 iframe을 화면 밖에 두면 Chrome이 숨은 cross-origin 프레임의 타이머를 늦춘다. 화면 안에 투명하게 두고, 테스트 사이는 마이크로태스크로 넘긴다.
- 미리보기 블록의 높이를 `<body>`로 재면 첫·마지막 요소의 바깥 여백이 빠진다. `<html>` 상자로 잰다.
- 테스트 matcher 메시지(`0 toBe 1`)는 학생에게 보이지 않고 Output › edu-live에만 남긴다.
- 과제를 열면 다른 과제의 작업 파일 탭(저장 안 된 것 제외)을 닫는다.
- 다시 하기가 이어지는 과제에서 학생 프로젝트 대신 예시 정답을 가져오던 것을 고쳤다.
- 채점 스크립트를 문서 끝에 붙이면, 학생이 `</style>`처럼 닫는 태그를 빠뜨렸을 때 스크립트가 그 요소 안에 삼켜져 테스트가 아예 돌지 않았다. 러너 바로 뒤(`<head>` 맨 앞)에 넣는다.
