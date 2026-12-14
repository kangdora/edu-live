# edu-live 확장 (M1 + M2)

강의 팩을 VS Code에서 풀게 하는 확장이다. 혼자서도 다 되고(M1), 수업 서버에 들어가면 강사 상황판과 AI 힌트 튜터가 붙는다(M2).
설계는 `DESIGN.md`(v0.1), `DESIGN-v0.2-proposal.md`, `DESIGN-M2-access.md`, 서버와 주고받는 모양은 `protocol/README.md`,
강의 팩 포맷은 course-author 스킬의 `references/format.md`를 따른다. 서버는 `server/`, 대시보드는 `dashboard/`에 있다.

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

### 수업 모드 (M2)

| 기능 | 내용 |
|---|---|
| 수업 들어가기 | 과제 패널 위 막대나 트리 제목의 플러그 버튼, 상태 표시줄. 방 코드, 이름, 좌석 번호를 넣는다. 서버 주소는 설정 `eduLive.serverUrl`(학생용 팩에 미리 넣을 수 있다) 또는 직접 입력. 학생 토큰은 SecretStorage에 두어 VS Code를 다시 켜도 같은 방에 다시 들어간다 |
| 이벤트 | 과제 열기, 상태, 채점 결과와 코드, 힌트, 어려워요, 리액션, 손들기, 30초마다 heartbeat. 큐에 쌓았다가 서버가 ack한 것만 지운다(최대 1000개, 넘치면 heartbeat부터). 끊기면 1초부터 30초까지 늘려 가며 다시 붙는다 |
| AI 힌트 | 힌트 1·2는 서버의 AI 튜터에게 묻는다(한 줄 메모 선택). AI가 꺼졌거나, 검증에 실패했거나, 제한에 걸렸거나, 응답이 없으면 강의 팩의 정적 힌트를 그대로 보인다. 힌트 3(따라 치기)은 늘 정적이다 |
| AI 도움 | 어려워요를 누르면 그 절을 다시 설명, 실행 오류의 "무슨 뜻이에요?", 개념 묻기, 통과 뒤 "더 좋게 만들려면?". 강사가 대시보드에서 모드별로 끌 수 있다 |
| 강사 → 학생 | 공지, 손들기 답장, 선생님 힌트, 힌트 단계 해금, 과제 따라오기(follow), 코드 요청. 방이 닫히면 혼자 하는 모드로 돌아간다 |
| 수업 열기 (강사) | 트리 제목의 … 메뉴. 열린 강의 팩(정답 포함)을 서버에 올리고(같은 버전이 있으면 건너뜀) 방을 만들고 대시보드를 연다. owner 토큰은 SecretStorage에 둔다 |

## 수업에서 쓰기

1. 확장 설치 파일: `npm run package` → `packages/extension/edu-live.vsix`
2. 학생용 팩: 저장소 루트에서 `node packages/cli/edu-live.mjs pack courses/<id> --server http://<서버 주소>:8080` → `dist-packs/<id>-<version>-student.zip`. 먼저 검사(정적 검사 + 브라우저 테스트)를 돌리고, 실패하면 만들지 않는다. 정답(`solution/`), 강사 노트, 퀴즈(`polls/`), `hints.yaml`의 `apply`는 빠진다. `--server`를 주면 팩에 `.vscode/settings.json`(서버 주소)이 들어가서 학생은 방 코드만 친다.
3. 학생 PC마다: `code --install-extension edu-live.vsix`, 팩 zip을 풀고 그 폴더를 VS Code로 연다. 확장이 `course.yaml`을 찾아 트리에 강의를 띄운다.
4. 수업 서버: `server/README.md`. 강사는 전체 강의 팩 폴더를 연 VS Code에서 "수업 열기 (강사)"를 하고, 칠판에 방 코드를 적는다.

## 개발

```powershell
cd packages/extension
npm install
npm run build
npm test
code --new-window --extensionDevelopmentPath="$PWD" ..\..\playground
```

- `npm run test:e2e`: 띄워 둔 수업 서버(`E2E_SERVER`, 기본 `http://localhost:8090`, 팀 비밀번호는 `E2E_PASSCODE`)에 확장의 수업 코드로 붙어서 팩 올리기부터 방 닫기까지 확인한다. 서버에 Claude 키가 있으면 실제 힌트를 받는다.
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
- 진행 상태는 `workspaceState`에 있고 서버로는 이벤트만 간다. 서버는 이벤트를 다시 재생해 상황판을 만든다.
- v0.1은 프롬프트를 클라이언트에서 조립했지만, v0.2(D7 뒤집기)대로 서버가 조립하고 검증한다. 확장은 모드, 단계, 파일, 마지막 채점 결과만 보낸다.
- 수업 막대와 AI 도움은 Preact 없이 기존 순수 JS 패널에 붙였다.

## 실제 VS Code와 브라우저 테스트에서 찾아 고친 것

- 채점 iframe을 화면 밖에 두면 Chrome이 숨은 cross-origin 프레임의 타이머를 늦춘다. 화면 안에 투명하게 두고, 테스트 사이는 마이크로태스크로 넘긴다.
- 미리보기 블록의 높이를 `<body>`로 재면 첫·마지막 요소의 바깥 여백이 빠진다. `<html>` 상자로 잰다.
- 테스트 matcher 메시지(`0 toBe 1`)는 학생에게 보이지 않고 Output › edu-live에만 남긴다.
- 과제를 열면 다른 과제의 작업 파일 탭(저장 안 된 것 제외)을 닫는다.
- 다시 하기가 이어지는 과제에서 학생 프로젝트 대신 예시 정답을 가져오던 것을 고쳤다.
- 채점 스크립트를 문서 끝에 붙이면, 학생이 `</style>`처럼 닫는 태그를 빠뜨렸을 때 스크립트가 그 요소 안에 삼켜져 테스트가 아예 돌지 않았다. 러너 바로 뒤(`<head>` 맨 앞)에 넣는다.
