# edu-live 확장 (프로토타입)

강의 팩(`courses/<id>/`)을 VS Code에서 혼자 풀 수 있게 하는 최소 확장이다. 서버, 대시보드, AI 튜터는 없다. 설계는 `DESIGN.md`(v0.1)와 `DESIGN-v0.2-proposal.md`, 강의 팩 포맷은 course-author 스킬의 `references/format.md`를 따른다.

## 되는 것

| 기능 | 내용 |
|---|---|
| 학생 언어 | `course.yaml`의 `language`(`vi`, `ko`)에 따라 화면 문구와 알림 상자 단어를 고른다. 문구는 `src/ui-text.ts`에 있다 |
| 과제 트리 | 활동 막대의 edu-live. 레슨별 항목, 종류별 아이콘, 진행 상태(vi: đã xong, chưa đạt, đã đọc / ko: 완료, 미통과, 읽음) |
| 과제 패널 | `task.md`를 그린다. `html preview`/`html result` 블록은 sandbox iframe에 결과를 그리고, 결과 위 탭 막대에 `<title>`을 보인다. `css preview`/`js preview`는 앞 블록에 붙는다. Lưu ý/Thử xem 상자 |
| 작업 폴더 | `<워크스페이스>/work/<레슨>/<항목>/`. 처음 열 때 `start/`를 복사한다. `carry: previous`면 앞 과제의 학생 작업을 이어받고, 앞 과제를 통과하지 못했으면 "내 코드로 계속"과 "앞 과제를 끝낸 상태로 시작"을 고르게 한다 |
| 미리보기 | 저장하지 않은 편집도 300ms 뒤 반영한다. 탭 막대(제목이 없으면 파일 이름), 콘솔, 없는 파일 경고 |
| 채점(Kiểm tra, 채점하기) | 버튼이나 `Ctrl+Alt+Enter`. 편집 중인 파일을 저장하고 `tests.js`를 sandbox iframe에서 돌린다. 요구사항별 ✓/✗ |
| 힌트 | `hints.yaml`의 l1, l2, l3. 규칙 선택은 format.md 13절, 단계 게이트는 v0.2 5.4절(채점 1회 뒤 L1, 그 뒤 채점마다 다음 단계) |
| 이론, 객관식 | "Đã đọc xong", 보기 고르기와 채점 |
| 다시 하기 | 트리의 ↺. 작업 폴더를 지우고 처음 열 때와 같은 방식으로 다시 만든다(이어지는 과제는 학생의 앞 과제 작업을 다시 가져온다) |
| 모두 지우기 | 트리 제목의 … 메뉴. 확인을 받고 그 강의의 진행 기록과 `work/` 폴더를 모두 지운다. 시연을 처음부터 다시 하거나 컴퓨터실 PC를 다음 학생이 쓸 때 |

## 돌리기

```powershell
cd packages/extension
npm install
npm run build
code --new-window --extensionDevelopmentPath="$PWD" ..\..\playground
```

- `playground/`와 `playground-ko/`는 git에 넣지 않는 학생용 연습 워크스페이스다. 각각 `.vscode/settings.json`에 `"eduLive.coursePath": "../courses/web-basics"`(베트남어), `"../courses/web-basics-ko"`(한국어 시연판)를 둔다. 설정이 없으면 워크스페이스 루트와 두 단계 아래까지 `course.yaml`을 찾는다.
- 강의마다 워크스페이스를 따로 둔다. 작업 폴더가 `work/<레슨>/<항목>/`이라 두 강의를 한 워크스페이스에 열면 같은 폴더를 쓴다.
- 한국어 시연판으로 보여 줄 때: `code --new-window --extensionDevelopmentPath="$PWD" ..\..\playground-ko`
- `media/runner.js`는 쓸 때마다 다시 읽고, 트리 제목의 새로 고침 버튼은 패널(`media/panel.js`, `panel.css`)을 다시 만든다. `src/`를 고치면 다시 빌드하고 개발 창을 다시 연다.

## 설계와 다른 점

이 프로토타입은 v0.1 작업 지시서(WORK_ORDER.md)의 구조를 따르지 않는다. 그 지시서는 v0.2에서 바뀐 강의 팩 포맷(JetBrains 호환 제거)을 반영하지 않았다.

- 패키지 하나다(`packages/{protocol,core,runner,extension}` 모노레포가 아님). 데스크톱 전용이라 파일은 Node `fs`로 읽는다(web extension 아님).
- 웹뷰는 Preact 없이 순수 JS다. `task.md`의 원시 HTML을 허용하지 않으므로(markdown-it `html: false`) DOMPurify를 쓰지 않는다.
- 러너 방식은 v0.1 §10.1의 방식 A(srcdoc iframe)다. 웹뷰 CSP에 `script-src 'unsafe-inline'`이 있어야 학생 코드가 돈다. `connect-src`가 없어 네트워크는 막힌다.
- 루프 가드(T2.3)가 없다. 학생 JS의 무한 루프는 패널을 멈출 수 있다.
- 따라치기(L3)는 코드를 보여 주기만 한다(복사 불가). 에디터 데코레이션은 M3다.
- 진행 상태는 `workspaceState`에만 있다. 수업 연결, 이벤트 전송, AI 모드는 없다.

## 실제 VS Code에서 확인하며 고친 것

- 채점 iframe을 화면 밖에 두면 Chrome이 숨은 cross-origin 프레임의 타이머를 늦춘다. 화면 안에 투명하게 두고, 테스트 사이는 마이크로태스크로 넘긴다.
- 미리보기 블록의 높이를 `<body>`로 재면 첫·마지막 요소의 바깥 여백이 빠진다. `<html>` 상자로 잰다.
- 테스트 matcher 메시지(`0 toBe 1`)는 학생에게 보이지 않고 Output › edu-live에만 남긴다.
- 과제를 열면 다른 과제의 작업 파일 탭(저장 안 된 것 제외)을 닫는다.
- 다시 하기가 이어지는 과제에서 학생 프로젝트 대신 예시 정답을 가져오던 것을 고쳤다.
