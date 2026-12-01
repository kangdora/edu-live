# edu-live 설계도

- 상태: 초안 v0.1 (2026-11-27)
- 이름: edu-live는 가칭이다. 바꾸면 패키지명, 설정 키(`eduLive.*`), 명령 ID를 같이 바꾼다.

---

## 1. 목적

해외 봉사활동에서 **HTML, CSS, JavaScript 기초**를 가르칠 때 쓸 VS Code 확장과 그 주변 시스템을 만든다.

1. **IDE 안에서 과제와 즉시 채점.** JetBrains Academy 플러그인처럼 과제 설명, 템플릿 코드, 테스트가 에디터 안에 있고 버튼 하나로 채점된다. 강의 포맷은 JetBrains Academy와 호환되게 해서 기존 강의와 저작 도구(JetBrains IDE의 Course Creator)를 그대로 쓸 수 있게 한다.
2. **실시간 수업 연동.** 강사는 반 전체가 어디서 막혔는지 실시간으로 보고, 해금, 공지, 힌트, follow-me로 수업을 이끈다.
3. **"몰라서 쓰는 AI"를 학습 경로로.** 귀찮아서 AI를 쓰는 건 막을 수 없다고 인정한다. 대신 **몰라서 막힌 학생에게 정답보다 나은 길**(3단계 도움 사다리)을 먼저 보여 준다. 마지막 단계도 답 붙여넣기가 아니라 **따라치기**다.

### 1.1 설계 원칙

- **추가는 대부분 데이터로 한다.** 새 강의, 힌트, 기법 카드, 퀴즈, 번역, AI 프로필은 YAML/MD 파일만 넣으면 되게 한다. 코드를 고치는 건 새 **종류**(과제 유형, 채점 방식, 힌트 출처)가 생길 때뿐이다.
- **확장 지점은 바뀔 게 확실한 곳에만 둔다.** 나머지는 그냥 내부 코드다(§7).
- **모든 상호작용은 이벤트다.** 대시보드, 해금 정책, 리플레이는 이벤트 구독자다(§8).
- **core는 환경을 모른다.** vscode, DOM, Node를 모르는 core 하나를 데스크톱과 vscode.dev가 같이 쓰고, 테스트는 Node에서 바로 돌린다.
- **AI는 생성보다 선택을 시킨다.** 특히 코드는 사람이 검수한 데이터(기법 카드, 정적 힌트)에서 고르게 하고, AI가 새 코드를 쓰는 범위를 최소화한다.

---

## 2. 범위

### 2.1 포함

- VS Code 확장: 데스크톱과 web extension(vscode.dev, code-server) 둘 다
- 브라우저 러너: HTML/CSS/JS 채점, 미리보기, 콘솔 캡처, 무한루프 방지
- 과제 유형: 코드 과제(닫힌), 열린 과제, 이론, 객관식
- 3단계 도움 사다리: 정적 힌트, AI 프로필, 기법 카드, 따라치기
- 이벤트 프로토콜, 오프라인 큐
- 서버(Spring Boot): 방, WebSocket, 이벤트 저장·집계, AI 게이트웨이, 힌트 뱅크
- 강사 대시보드: 상황판, 에러 집계, 손들기, 수업 제어, 힌트 통계·승격, 갤러리
- CLI: 강의 팩 검증, 정적 힌트 초안 생성

### 2.2 제외 (비목표)

| 항목 | 이유 |
|---|---|
| Python 등 다른 언어 실행 | 범위가 웹 기초다. 필요해지면 §18 D2 참조 |
| 서버 측 채점 | 웹 과제는 브라우저 안에서 채점이 끝난다 |
| 동시 편집(CRDT) | 강사 모니터링이 목적이다. 복잡도 대비 이득이 작다 |
| 계정 시스템, LMS, 성적 관리 | 방 코드와 표시 이름만 쓴다 |
| 치팅 방지 | 테스트와 정적 힌트는 학생 PC에 있다. 귀찮아서 쓰는 건 막지 않는다는 전제다 |
| 강의 저작 GUI | JetBrains IDE의 Course Creator를 쓰거나 YAML을 직접 쓰고, `edu-live validate`로 검증한다 |

### 2.3 환경 가정

- 학생 PC는 중간 사양이고, 브라우저는 Chrome이나 Edge 최신판이다.
- 인터넷은 대체로 괜찮다. 끊김에는 대비하되(오프라인 큐, 로컬 채점), 오프라인 우선 설계는 아니다.
- 학생은 설치형 VS Code나 vscode.dev를 쓴다. 어떤 배포 경로를 쓸지는 스파이크 S2에서 정한다.
- 강사는 노트북 1대로 서버를 띄울 수 있다(LAN 모드, §15.5).

---

## 3. 용어

| 용어 | 뜻 |
|---|---|
| 강의 팩 | JetBrains Academy 포맷 강의 폴더에 edu-live 사이드카 파일을 더한 것 |
| 작업 폴더 | 학생이 실제로 편집하는 파일이 있는 곳(`work/…`). 강의 팩 원본은 건드리지 않는다 |
| 닫힌 과제 | 정답이 정해져 있고 테스트로 채점하는 과제 |
| 열린 과제 | "좋아하는 걸 소개하는 페이지 만들기"처럼 내용은 학생 마음이고 요구사항만 정해진 과제 |
| 요구사항 체크 | 열린 과제의 구조적 테스트. 예: `h1`이 있는가, `img`에 `alt`가 있는가 |
| 도움 사다리 | L1 방향, L2 위치·뼈대, L3 따라치기 |
| 게이트 | 다음 단계 도움이 열리는 조건 |
| AI 프로필 | 미리 정의된 AI. 역할, 단계별 허용 범위, 출력 형식, 모델 등급을 담은 데이터 |
| 기법 카드 | 사람이 검수한 작은 코드 예제. 내용 자리는 `{{…}}`로 비워 둔다. 열린 과제 L3의 재료다 |
| AI 게이트웨이 | API 키를 들고 제한을 거는 얇은 프록시 |

---

## 4. 전체 구조

```mermaid
flowchart LR
  subgraph PC["학생 PC: VS Code 데스크톱 또는 vscode.dev"]
    EXT["extension host<br/>core + extension"]
    PANEL["Task Panel 웹뷰"]
    IFR["runner iframe<br/>sandbox=allow-scripts"]
    ED["에디터<br/>따라치기 데코레이션"]
    EXT <-->|postMessage| PANEL
    PANEL <-->|postMessage| IFR
    EXT --> ED
  end
  subgraph SRV["서버: Spring Boot"]
    WS["WebSocket 게이트웨이"]
    API["REST API<br/>방, 힌트 뱅크"]
    AIGW["AI 게이트웨이"]
    DB[("PostgreSQL<br/>이벤트 로그, 집계")]
  end
  LLM["LLM API"]
  DASH["강사 대시보드"]
  EXT <-->|"WebSocket, JSON envelope"| WS
  EXT -->|HTTPS| API
  EXT -->|HTTPS| AIGW
  DASH <-->|WebSocket| WS
  DASH -->|HTTPS| API
  WS --> DB
  API --> DB
  AIGW --> LLM
  AIGW --> DB
```

- **서버 없이도** 강의 로드, 채점, 정적 힌트, 따라치기는 전부 동작한다. 서버는 실시간 연동과 AI를 위한 것이다.
- AI 게이트웨이는 기본적으로 Spring 서버의 엔드포인트다. 서버 없이 AI만 쓰고 싶으면 Cloudflare Worker 구현으로 바꿔 끼울 수 있다(§11.7).

### 4.1 채점 흐름

```mermaid
sequenceDiagram
  participant S as 학생
  participant X as extension host
  participant P as Task Panel
  participant R as runner iframe
  S->>X: Check
  X->>X: 작업 파일과 강의 팩의 tests 수집
  X->>P: run(files, tests, timeout)
  P->>R: 문서 조립 후 로드
  R-->>P: console, error, result, done
  P-->>X: CheckResult
  X->>X: EventBus에 check.completed
  X-->>S: 트리, 패널, 사다리 상태 갱신
```

### 4.2 도움 요청 흐름

```mermaid
sequenceDiagram
  participant S as 학생
  participant X as extension host (core)
  participant G as AI 게이트웨이
  S->>X: L2 요청
  X->>X: GatePolicy.evaluate → 열림
  X->>X: HintChain: Static 먼저
  alt 정적 힌트 매칭
    X-->>S: 정적 힌트
  else 매칭 없음, 수업 연결 상태
    X-->>S: 질문 템플릿 (시도/기대/실제)
    S->>X: 질문 제출
    X->>X: AI 프로필로 프롬프트 조립
    X->>G: messages (방 토큰)
    G-->>X: 응답
    X->>X: 출력 검증 (형식, 단계 규칙)
    X-->>S: AI 힌트 또는 "강사에게 묻기"
  end
```

---

## 5. 패키지 구조와 의존 규칙

```
packages/protocol   ← 아무것도 의존하지 않음 (ajv만)
packages/core       ← protocol
packages/runner     ← protocol            (브라우저 전용)
packages/extension  ← core, runner, protocol, vscode
packages/cli        ← core, protocol      (Node)
server/             ← protocol 스키마에서 코드 생성
dashboard/          ← protocol
```

- npm workspaces 모노레포를 쓴다. 서버는 `server/`의 Gradle 프로젝트다.
- extension 번들은 esbuild로 네 개를 만든다.
  - `dist/node/extension.js`: platform node, cjs, `vscode` external
  - `dist/web/extension.js`: platform browser, `vscode` external
  - `dist/webview/panel.js`: browser, iife
  - `dist/runner/harness.js`: browser, iife. 문자열로 웹뷰에 주입한다
- 위반 감지: ESLint 규칙과, `core`/`protocol` 소스에 금지 import가 없는지 확인하는 테스트 하나.

---

## 6. 도메인 모델 (core)

```ts
type LocalizedText = string | Record<string, string>;   // "en", "ko", "es" …

interface Course {
  id: string;                 // edu-live.course.yaml의 id
  version: string;
  title: LocalizedText;
  lessons: Lesson[];
  settings: CourseSettings;   // 기본 AI 프로필, 게이트, 로케일
  aiProfiles: Map<string, AiProfile>;
  techniques: Map<string, TechniqueCard>;
}

interface Lesson { dir: string; title: LocalizedText; tasks: Task[] }

interface Task {
  id: string;                 // "<lessonDir>/<taskDir>". 안정적이며 이벤트에 그대로 쓴다
  kind: 'closed' | 'open' | 'theory' | 'choice';
  title: LocalizedText;
  description: { format: 'md' | 'html'; source: string; baseDir: string };
  files: TaskFile[];          // visible, hidden
  web?: { entry: string; tests?: string; timeoutMs: number };
  hints: StaticHintRule[];
  ai?: TaskAiConfig;          // 프로필 ID, 목표, 루브릭, 허용 기법 카드
  gate: GateParams;           // 강의 기본값을 과제가 덮어쓴 결과
  choice?: ChoiceSpec;
}

interface TaskFile {
  path: string;
  visible: boolean;
  authorText: string;         // 강의 팩 원본. 정답이 들어 있을 수 있다
  placeholders: Placeholder[];
}

interface Placeholder { offset: number; length: number; placeholderText: string }
```

### 6.1 과제 상태 (진행 저장소)

```ts
interface TaskState {
  status: 'not_started' | 'in_progress' | 'passed' | 'failed' | 'done';
  attempts: number;
  firstOpenedAt?: number;
  lastCheckAt?: number;
  lastFailingTestIds: string[];
  lastRuntimeErrors: RuntimeError[];
  failedChecksSince: { l1?: number; l2?: number; l3?: number };  // 해당 단계를 본 뒤 실패한 채점 수
  hintShownAt: { l1?: number; l2?: number; l3?: number };
  instructorUnlocked: { l1?: boolean; l2?: boolean; l3?: boolean };
  ghost?: { status: 'active' | 'completed' | 'cancelled'; pasteFlag: boolean };
}
```

진행 상태는 이벤트를 받는 순수 리듀서 `(state, event) => state`로 만든다. 저장은 `Storage` 인터페이스를 쓰고, 확장에서는 `workspaceState`다.

---

## 7. 확장 지점 (Registry)

| 확장 지점 | 인터페이스 | 기본 구현 | 나중에 올 것 |
|---|---|---|---|
| 강의 로더 | `CourseLoader` | JetBrains YAML + 사이드카 | 자체 포맷 |
| 과제 유형 | `TaskTypeHandler` | closed, open, theory, choice | CSS 배틀, 퀴즈 세트 |
| 채점기 | `Checker` | web(브라우저 러너) | 다른 언어(§18 D2) |
| 도움 출처 | `HintProvider` | static, technique, ai | 강사 힌트 뱅크 오버레이 |
| 게이트 정책 | `GatePolicy` | default(시도 수 OR 시간) | 퀴즈 통과형 |

```ts
interface Disposable { dispose(): void }

interface Registry {
  courseLoaders: Slot<CourseLoader>;
  taskTypes: Slot<TaskTypeHandler>;
  checkers: Slot<Checker>;
  hintProviders: Slot<HintProvider>;   // priority 오름차순으로 체인
  gatePolicies: Slot<GatePolicy>;
}
interface Slot<T extends { id: string }> {
  register(item: T): Disposable;       // 같은 id가 이미 있으면 throw
  get(id: string): T | undefined;
  list(): readonly T[];
}

interface CourseLoader {
  id: string;
  canLoad(fs: FileSystem, root: string): Promise<boolean>;
  load(fs: FileSystem, root: string): Promise<LoadResult<Course>>;  // 오류를 모아서 반환
}

interface Checker {
  id: string;
  supports(task: Task): boolean;
  run(input: CheckInput, env: CheckEnv, signal: AbortSignal): Promise<CheckResult>;
}
// CheckEnv.runInBrowser(...)는 extension이 Task Panel의 RunnerHost로 이어 준다.

interface HintProvider {
  id: string;
  priority: number;                    // static=10, technique=20, ai=30
  provide(req: HintRequest): Promise<HintResult | undefined>;  // undefined면 다음 출처로
}

interface GatePolicy {
  id: string;
  evaluate(state: TaskState, level: 1 | 2 | 3, now: number, params: GateParams): GateDecision;
}
```

**외부 확장:** extension의 `activate()`가 `EduLiveApi { version: 1; registry; events }`를 반환한다. 다른 VS Code 확장은 `extensionDependencies`로 이 확장을 지정하고 새 과제 유형 등을 등록할 수 있다. MVP에서는 API 형태만 고정하고 문서화는 나중에 한다.

---

## 8. 이벤트와 프로토콜

### 8.1 버스와 전송

- core의 `EventBus`는 **도메인 이벤트**(envelope 없음)를 동기적으로 순서대로 전달한다. 구독자 하나가 예외를 던져도 다른 구독자에게는 영향이 없다.
- 전송 계층이 도메인 이벤트를 envelope로 감싸 서버에 보낸다. 수업에 연결돼 있지 않으면 보내지 않는다. 연결 중 끊기면 오프라인 큐에 쌓는다.

```jsonc
// envelope (v1)
{
  "v": 1,
  "id": "uuid",            // 클라이언트가 만들고, 서버는 이 값으로 중복 제거
  "type": "check.completed",
  "ts": "2026-11-27T08:00:00.000Z",
  "room": "K7PQ2M",
  "student": "s_abc",       // 서버가 발급한 학생 세션 ID
  "course": { "id": "web-basics", "version": "1.0.0" },
  "payload": { }
}
```

- 서버는 처리한 이벤트에 `{ "type": "ack", "id": "…" }`를 돌려준다. 큐는 ack를 받은 것만 지운다(at-least-once).
- 스키마의 원천은 `packages/protocol/schema/`다. TS 타입은 json-schema-to-typescript로, Java는 jsonschema2pojo로 생성한다. 계약 샘플 JSON(`packages/protocol/samples/`)은 TS와 서버 테스트가 같이 쓴다.
- 버전 규칙: 필드 추가는 하위 호환이므로 `v`를 그대로 둔다. 필드 의미 변경이나 삭제는 `v`를 올리고, 서버는 v1과 v2를 같이 받는다.

### 8.2 학생 → 서버 이벤트

| type | payload | 언제 |
|---|---|---|
| `session.joined` | displayName, clientVersion, host(`desktop`\|`web`), locale, galleryConsent | 수업 입장 |
| `task.opened` | taskId | 과제 열기 |
| `heartbeat` | taskId?, activeMs | 30초마다. 활동은 편집이나 패널 조작 |
| `check.completed` | taskId, attempt, passed, results[{id,status}], runtimeErrors[{message,file,line}], durationMs | 채점 완료 |
| `snapshot.code` | taskId, files[{path,content}] (합계 200KB 상한), reason(`check`\|`hand`\|`request`) | 채점 시, 손들기 시, 강사 요청 시 |
| `hint.requested` | taskId, level, kind(`closed`\|`open`) | 사다리 버튼 |
| `hint.shown` | taskId, level, source(`static`\|`technique`\|`ai`\|`instructor`), hintId | 힌트 표시 |
| `ai.answered` | taskId, level, profileId, requestId, ok, validatorFailures[] | AI 응답 처리 |
| `ghost.started` / `ghost.cancelled` | taskId, hintId | 따라치기 |
| `ghost.progress` | taskId, ratio | 2초 스로틀 |
| `ghost.paste_detected` | taskId, chars | 따라치기 중 큰 삽입 |
| `ghost.completed` | taskId, durationMs, quizCorrect? | 따라치기 완료 |
| `review.requested` | taskId | 열린 과제의 AI 피드백 요청 |
| `reaction.sent` | kind(`lost`\|`done`\|`too_fast`\|`too_slow`) | 리액션 바 |
| `hand.raised` / `hand.lowered` | taskId?, note? | 손들기 |

### 8.3 서버 → 학생 명령

| type | payload |
|---|---|
| `ack` | id |
| `cmd.announce` | text(LocalizedText) |
| `cmd.hint.push` | taskId?, text, level? (출처는 `instructor`) |
| `cmd.unlock` | taskId 또는 `*`, levels[] |
| `cmd.follow` | taskId, file?, line? |
| `cmd.snapshot.request` | taskId |
| `cmd.hand.resolved` | (없음) |

### 8.4 오프라인 큐

- 최대 1000개까지 쌓고 `Storage`에 영속화한다.
- 넘치면 `ghost.progress`와 `heartbeat`부터 버린다. 나머지는 오래된 것부터 버린다.
- 재연결하면 순서대로 보낸다.

---

## 9. 강의 팩

자세한 내용은 `docs/COURSE_FORMAT.md`에 있다. 요점만 적는다.

- JetBrains Academy 파일(`course-info.yaml`, `lesson-info.yaml`, `task-info.yaml`, `task.md`)은 **그대로** 둔다. JetBrains 플러그인에서도 열려야 한다.
- edu-live 전용 정보는 **사이드카 파일**에 둔다. JetBrains 파서가 모르는 키 때문에 깨지는 것을 피하기 위해서다.
  - `edu-live.course.yaml`: 강의 ID, 기본 게이트, AI 프로필, 기법 카드 목록
  - `<task>/edu-live.yaml`: 과제 종류(open 등), 웹 설정, 정적 힌트, AI 설정
  - `ai/profiles/*.yaml`, `techniques/*.yaml`
- 학생 작업 폴더는 `<workspace>/work/<lessonDir>/<taskDir>/`다. 처음 열 때 visible 파일을 복사하고 placeholder를 적용한다. 강의 팩 원본은 읽기 전용으로 다룬다.

---

## 10. 러너 (브라우저 채점기)

### 10.1 구조

- Task Panel 웹뷰 안의 `RunnerHost`가 iframe을 관리한다.
  - **미리보기 iframe**은 보이게 두고 편집할 때마다 갱신한다(디바운스 500ms).
  - **채점 iframe**은 숨겨 두고 채점할 때마다 새로 만들었다가 결과를 받으면 없앤다.
- iframe은 `sandbox="allow-scripts"`만 쓴다. 웹뷰 CSP와 srcdoc의 관계, 무한루프가 웹뷰 전체를 멈추는지는 **스파이크 S1에서 확인한 뒤** 확정한다. 후보는 두 가지다.
  - A: `srcdoc`로 로드. 웹뷰 CSP를 상속받는다
  - B: 웹뷰 리소스 URI로 `runner.html`(자체 CSP)을 띄우고 postMessage로 문서를 주입
- 외부 네트워크는 기본 차단(`connect-src 'none'`)이 목표다. 이미지 CDN 허용 여부는 S1 결과를 보고 정한다.

### 10.2 문서 조립 (`buildDocument`)

- 입력: 파일 맵, entry(`index.html`), 모드(`preview`\|`check`), 테스트 소스, 옵션
- `<link rel="stylesheet" href="X">`에서 X가 작업 파일이면 `<style data-file="X">`로 인라인한다.
- `<script src="Y">`도 같은 방식으로 인라인하고, 루프 가드를 적용한 코드 끝에 `//# sourceURL=Y`를 붙인다. 그러면 에러 위치가 `Y:줄번호`로 나온다.
- 하네스는 `<head>`의 맨 앞에 넣는다. 콘솔과 에러를 학생 코드보다 먼저 잡아야 해서다. 테스트는 check 모드에서만 `<body>` 맨 끝에 넣는다.
- HTML 파싱은 웹뷰 안에서 `DOMParser`로 한다. 단위 테스트는 happy-dom 환경을 쓴다.

### 10.3 테스트 API (강의 작성자용)

```js
// tests/test.js
test('header_is_flex', { en: 'Header uses flexbox', ko: '헤더가 flexbox를 사용' }, () => {
  expect(css('header', 'display')).toBe('flex');
});

test('sum_works', 'sum(2, 3) returns 5', () => {
  expect(fn('sum')(2, 3)).toBe(5);
});

test('click_changes_text', 'Clicking the button shows Hello', async () => {
  click('#btn');
  await waitFor(() => text('#out') === 'Hello');
});

test('logs_hello', 'Prints hello to the console', () => {
  expect(logs().some(l => l.text === 'hello')).toBe(true);
});
```

- `test(id, title, fn)`의 id는 정적 힌트 매칭과 이벤트에 쓰이므로 **바꾸지 않는다.**
- matcher: `toBe`, `toEqual`, `toBeTruthy`, `toBeFalsy`, `toContain`, `toMatch`, `toBeGreaterThan`, `toBeLessThan`, `toHaveLength`, `toBeColor`, `.not`
- helper: `$`, `$$`, `exists`, `count`, `text`, `attr`, `css`, `click`, `input`, `waitFor(pred, timeout=1000)`, `fn(name)`, `logs()`
- `fn(name)`은 학생 코드의 전역 렉시컬 바인딩(`const`/`let` 함수 포함)까지 찾아야 한다. 클래식 스크립트끼리는 전역 렉시컬 스코프를 공유하므로 `new Function`으로 이름을 조회한다.
- 결과 상태는 `pass` \| `fail` \| `error` \| `timeout`이다. 과제당 전체 타임아웃은 기본 3초, 테스트 하나당 1초다.

### 10.4 JS 기초를 위한 장치

- **콘솔 캡처:** `console.log/info/warn/error`를 감싸 패널의 Console 섹션으로 실시간 전달한다. 인자는 안전하게 직렬화한다(순환 참조 처리, DOM 노드는 `<div#id.class>` 요약, 2KB 상한). 미리보기 모드에서도 동작한다.
- **에러 위치:** `window.onerror`와 `unhandledrejection`을 `{message, file, line, col}`로 바꾼다. 패널에서 누르면 해당 파일의 해당 줄로 이동한다.
- **루프 가드:** acorn으로 파싱하고 magic-string으로 for, while, do-while, for-in, for-of 본문 첫머리에 가드 호출을 넣는다.
  - **줄바꿈을 추가하지 않는다.** 줄 번호가 보존돼야 한다.
  - 반복 10만 회 또는 루프 진입 후 1초를 넘으면 `LoopGuardError("line N 루프가 너무 오래 돕니다. 무한루프인가요?")`를 던진다.
  - 파싱 에러가 나면 계측하지 않고 브라우저의 SyntaxError를 그대로 보여 준다.
- **watchdog:** `done`이 `timeoutMs + 500ms` 안에 오지 않으면 iframe을 제거하고, 끝나지 않은 테스트를 `timeout`으로 처리한다.

### 10.5 iframe ↔ 웹뷰 메시지

```ts
type RunnerMsg =
  | { source: 'edu-live-runner'; runId: string; kind: 'ready' }
  | { source: 'edu-live-runner'; runId: string; kind: 'console'; level: string; text: string; file?: string; line?: number }
  | { source: 'edu-live-runner'; runId: string; kind: 'error'; message: string; file?: string; line?: number; col?: number }
  | { source: 'edu-live-runner'; runId: string; kind: 'result'; id: string; title: LocalizedText; status: TestStatus; message?: string; durationMs: number }
  | { source: 'edu-live-runner'; runId: string; kind: 'done' };
```

`runId`가 다른 메시지는 버린다. 이전 실행에서 늦게 도착한 메시지일 수 있어서다.

---

## 11. 도움 사다리와 AI

### 11.1 단계 정의

| 단계 | 닫힌 과제 | 열린 과제 | 금지 |
|---|---|---|---|
| **L1 방향** | 필요한 개념, 되묻는 질문, MDN 링크 | 학생이 하려는 것을 되물어 개념으로 연결 | 코드, 문법 표기 |
| **L2 위치·뼈대** | 고칠 파일과 위치, 빈칸(`___`) 뼈대 | 학생 코드의 어디에 무엇을 넣을지, 빈칸 뼈대 | 완성 코드 |
| **L3 따라치기** | 정답 코드를 따라치기(정적 힌트 또는 placeholder 정답) | 기법 카드를 따라치기, `{{…}}` 자리는 학생 내용 | 붙여넣기 (막지는 않고 표시만) |

- **AI는 L1과 L2만 텍스트로 생성한다.** L3의 코드는 항상 사람이 검수한 데이터에서 나온다. 열린 과제에서 AI는 L3 때 **기법 카드 ID를 고르기만** 한다.
- 닫힌 과제에 정적 L3가 없으면 L3 버튼은 "강사에게 도움 요청"(손들기)으로 바뀐다.

### 11.2 도움 출처 체인

정렬 순서는 priority 오름차순이다.

1. **static (10):** 과제 사이드카의 `hints` 규칙. 실패한 테스트 ID, 런타임 에러 정규식, 코드 조건으로 매칭한다. 첫 번째로 맞는 규칙을 쓰고, 그 규칙에 요청 단계가 없으면 다음 규칙으로 넘어간다.
2. **technique (20):** L3 요청이고 과제에 허용 기법 카드가 하나뿐이거나 실패한 테스트에 연결된 카드가 있으면, AI 없이 그 카드를 쓴다.
3. **ai (30):** 수업에 연결돼 있을 때만 등록된다. 질문 템플릿(시도한 것, 기대한 것, 실제 결과)을 받아 AI 프로필로 호출한다.
4. 아무 출처도 응답하지 않으면 "강사에게 묻기"로 이어진다.

강사가 보낸 힌트(`cmd.hint.push`)는 체인과 별개로 패널에 바로 표시된다.

### 11.3 게이트 기본값

| 단계 | 닫힌 과제 | 열린 과제 |
|---|---|---|
| L1 | 실패한 채점 1회 이상 | 과제를 연 지 활동 시간 3분 또는 채점 1회 |
| L2 | L1을 본 뒤 (실패 채점 2회 **또는** 90초) | L1을 본 뒤 (채점 1회 **또는** 120초) |
| L3 | L2를 본 뒤 (실패 채점 1회 **또는** 120초) | L2를 본 뒤 (120초) |

- 강의(`edu-live.course.yaml`)에서 기본값을 정하고 과제가 덮어쓸 수 있다. 값을 `null`로 두면 그 조건 분기를 끈다.
- 강사의 `cmd.unlock`은 모든 조건을 무시하고 연다.
- `GateDecision`은 데이터로만 돌려준다. 예: `{ available: false, reason: { kind: 'attempts', remaining: 1 } | { kind: 'time', remainingMs } | { kind: 'previousLevel' } | { kind: 'notTriedYet' } }`. 문구는 UI에서 l10n으로 만든다.

### 11.4 AI 프로필 ("미리 정의된 AI")

AI 프로필은 강의 팩에 들어가는 데이터다. 확장에도 기본 프로필 4개를 동봉하고, 강의 팩이 같은 ID로 덮어쓰거나 새 ID를 추가할 수 있다.

| 기본 프로필 | 용도 |
|---|---|
| `hint-closed` | 닫힌 과제의 L1/L2 |
| `hint-open` | 열린 과제의 L1/L2 및 L3 기법 카드 선택 |
| `review-open` | 열린 과제 피드백: 루브릭 기준으로 잘한 점 1개, 다음 개선 1개. 점수는 매기지 않는다 |
| `ideation` | 열린 과제에서 주제를 못 정했을 때. 질문 2개와 방향 3개만 제시하고, 내용을 대신 써 주지 않는다 |

```yaml
# ai/profiles/hint-open.yaml
id: hint-open
model: smart                 # 게이트웨이가 실제 모델로 매핑 (§11.7)
max_tokens: 400
role: >
  You are a patient web-development tutor for absolute beginners.
  The student owns the CONTENT of their page. You only help with HOW.
levels:
  1:
    allow: [concept_names, questions, mdn_links]
    forbid: [code, syntax, tag_names_in_angle_brackets]
  2:
    allow: [file_and_location, skeleton_with_blanks]
    forbid: [complete_code]
    max_code_lines: 4
  3:
    mode: select_technique   # 기법 카드 ID 하나를 고른다. 텍스트 생성은 짧은 이유 한 줄만
output:
  format: json               # {"text": "...", "technique": "img-basic"?, "followup_question": "..."?}
  language: student_locale
  tone: encouraging, short sentences, no jargon without explanation
```

**프롬프트 조립**은 core의 `ai/prompt.ts`에서 순수 함수로 한다. 입력은 다음과 같다.

- 프로필
- 과제 설명(요약)과 과제의 `ai.objectives`, `ai.rubric`
- 허용된 기법 카드 목록(ID와 한 줄 설명)
- 학생의 visible 파일(16KB 상한, 넘으면 관련 파일 우선으로 자름)
- 실패한 테스트 ID와 제목, 런타임 에러
- 학생 질문(템플릿)
- 단계, 학생 로케일

**출력 검증**은 core의 `ai/validate.ts`에서 한다.

1. 응답이 JSON 스키마에 맞는가
2. 단계 규칙을 지키는가
   - L1: 코드 펜스, 꺾쇠 태그, `{`나 `;`가 들어간 코드형 줄이 없는가
   - L2: 코드 줄 수가 `max_code_lines` 이하이고 빈칸이 있는가
3. L3에서 고른 기법 카드가 허용 목록에 있는가
4. 닫힌 과제라면 정답 문자열(placeholder 정답이나 정적 L3 ghost)이 응답에 그대로 들어 있지 않은가

검증에 실패하면 실패 사유를 넣어 **1회 재시도**하고, 그래도 실패하면 "강사에게 묻기"로 넘어간다. 결과는 `ai.answered` 이벤트로 남긴다.

### 11.5 기법 카드

```yaml
# techniques/img-basic.yaml
id: img-basic
title: { en: Add an image, ko: 이미지 넣기 }
concept: { en: "The img tag shows a picture. alt describes it for people who can't see it." }
tests: [has_img_with_alt]          # 이 카드와 관련된 요구사항 체크
ghost:
  language: html
  code: |
    <img src="{{image file or URL}}" alt="{{what the picture shows}}">
quiz:
  q: { en: "Why do we write alt?" }
  options: [{ en: "To make it load faster" }, { en: "To describe the image" }, { en: "To set its size" }]
  answer: 1
```

`{{…}}`는 **자유 구간**이다. 따라치기 중 학생이 아무거나 입력해도 되고, 다음 고정 문자가 나오면 자유 구간이 끝난다(§11.6).

### 11.6 따라치기 (L3)

**시작 위치(앵커)**

1. 정적 힌트 `l3.at`: 학생의 현재 파일에서 앵커 문자열을 처음 찾은 줄의 다음 줄에 빈 줄을 하나 넣고 거기서 시작한다.
2. placeholder 정답: 현재 파일에서 `placeholderText`를 찾아 지운 자리에서 시작한다.
3. 기법 카드: 커서 위치에서 시작한다. 카드에 `insert_hint`(예: "body 안")가 있으면 먼저 보여 준다.
4. 앵커를 못 찾으면 "커서 위치에서 시작할까요?"라고 묻는다.

**매칭 (core, 순수 함수)**

- 비교 범위는 시작 위치부터 커서까지 학생이 친 부분과 목표 코드다.
- 너그럽게 볼 것: 줄 앞 들여쓰기 차이, CRLF/LF, 줄 끝 공백.
- 자동 닫힘 괄호(`{}`, `()`, `""`)는 커서 뒤에 있으므로 비교 범위 밖이다. 따로 처리할 필요가 없다.
- 자유 구간 `{{…}}`에서는 다음 고정 문자가 나올 때까지 아무 입력이나 받는다. 다음 고정 문자가 없으면 줄 끝까지다.
- 출력: `{ matchedTarget, ok, errorRange?, currentLine, totalLines, ratio, done }`

**렌더링 (extension)**

- 현재 목표 줄의 **남은 부분만** 회색으로 보여 준다. 일치한 위치의 길이 0 range에 `after.contentText` 데코레이션을 붙이고, 색은 `ThemeColor('editorGhostText.foreground')`를 쓴다.
- 데코레이션은 줄을 새로 만들 수 없다. 다음 줄들은 Task Panel의 "Next lines"와 상태 표시줄(`Type-along 2/5`)에 보여 준다.
- 잘못 친 부분은 빨간 물결 밑줄로 표시하고, 고칠 때까지 ghost를 숨긴다.
- **`InlineCompletionItemProvider`는 쓰지 않는다.** Tab 한 번에 전부 들어가 버린다.

**붙여넣기**

- 따라치기 구간 안에서 한 번에 30자(설정 가능) 이상 들어오면 `pasteFlag`를 세우고 `ghost.paste_detected`를 보낸다.
- 알림은 세션당 한 번만 띄운다. **막거나 되돌리지는 않는다.** IntelliSense 수락과 구분이 완벽하지 않아서다.

**종료**

- 목표 코드를 끝까지 일치시키면 데코레이션을 지우고, 퀴즈가 있으면 패널에 띄운 뒤 `ghost.completed`를 보낸다.
- 취소는 Esc(컨텍스트 `eduLive.ghostActive`일 때)나 패널 버튼으로 한다.
- 앵커가 있던 구간을 학생이 지우면 자동으로 취소한다.
- 앵커 앞쪽이 편집되면 `contentChanges`로 시작 오프셋을 옮긴다.

### 11.7 AI 게이트웨이

**키는 게이트웨이에만 있다.** 확장, 웹뷰, 강의 팩에는 절대 넣지 않는다. .vsix는 zip이고 web extension 코드는 그대로 보이기 때문이다.

```
POST /api/v1/ai/messages
Authorization: Bearer <학생 세션 토큰>
{ "profileId": "hint-open", "model": "smart", "max_tokens": 400,
  "system": "...", "messages": [ ... ], "requestId": "uuid", "taskId": "...", "level": 2 }
```

- 하는 일은 다섯 가지다.
  1. 방 토큰 검증. 방이 닫혔거나 그 방의 AI가 꺼져 있으면 거부한다(§15.2).
  2. 모델 별칭 매핑과 허용 목록 확인. 기본은 `smart` → Sonnet 계열, `fast` → Haiku 계열이고, 실제 모델 ID는 서버 설정에 둔다.
  3. `max_tokens` 상한(기본 600).
  4. 학생, 과제, 단계별 호출 제한(기본 10분에 3회)과 방 전체 일일 상한.
  5. 요청과 응답 메타데이터를 로그로 남긴다(힌트 승격용).
- 프롬프트 조립과 검증은 클라이언트 core에서 한다. 그래서 게이트웨이는 얇게 유지되고 Cloudflare Worker로도 같은 계약을 구현할 수 있다.
- 알려진 약점: 학생이 클라이언트를 고치면 게이트웨이를 범용 챗봇처럼 쓸 수 있다. 피해는 호출 제한, 방 수명, 토큰 상한으로 묶여 있다. 문제가 되면 프롬프트 조립을 서버로 옮긴다(§18 D7).

### 11.8 힌트 승격

1. 강사가 대시보드에서 괜찮은 AI 힌트를 고른다.
2. 매칭 조건(실패 테스트 ID 등)을 정해 **힌트 뱅크**에 저장한다.
3. 힌트 뱅크를 `edu-live.yaml` 형식 YAML로 내보내 강의 팩에 넣는다.

다음 기수부터 그 힌트는 정적 힌트(비용 0, 검수됨)로 나간다. 수업 중 실시간 반영(뱅크 → 연결된 학생에게 정적 힌트 오버레이)은 스트레치 목표다.

### 11.9 정적 힌트 초안 생성 (CLI)

`edu-live hints draft <coursePath> --task <id>`는 과제의 테스트 ID별로 L1~L3 초안을 AI로 만들어 `edu-live.draft.yaml`에 쓴다. **사람이 검수한 뒤** `edu-live.yaml`로 옮긴다. 강의 작성자 PC에서 작성자 본인의 API 키(환경변수)로 돌린다.

---

## 12. UI

### 12.1 구성

- **액티비티 바** "edu-live" 뷰 컨테이너
  - `Course` 트리: 레슨 → 과제. 아이콘은 상태별로 다르다(통과 `pass`, 실패 `error`, 미시작 `circle-outline`, 이론 `book`, 객관식 `checklist`, 열린 과제 `lightbulb`).
  - `Class` 뷰: 연결 상태, 방 코드, 큐에 쌓인 이벤트 수, 입장/퇴장 버튼
- **Task Panel** 웹뷰(에디터 옆, 하나를 재사용)
  1. Description
  2. Preview (새로고침, 새 창 크기 토글)
  3. Results: 테스트별 상태. 열린 과제에서는 "요구사항"으로 표시
  4. Console: preview와 check 로그, `file:line` 링크
  5. Help: L1/L2/L3 버튼, 잠금 사유와 카운트다운, 받은 힌트 기록, Ask AI 폼(질문 템플릿), 열린 과제의 "Get feedback"과 "Need an idea?"
  6. 하단 바: 리액션 4개, 손들기 토글
- **상태 표시줄:** 수업 연결 상태, 따라치기 진행

### 12.2 명령

`eduLive.openTask`, `eduLive.check`, `eduLive.resetTask`, `eduLive.requestHint`, `eduLive.startGhost`, `eduLive.cancelGhost`, `eduLive.joinClass`, `eduLive.leaveClass`, `eduLive.raiseHand`, `eduLive.validateCourse`, `eduLive.showPanel`, `eduLive.createClass`, `eduLive.openDashboard`, `eduLive.closeClass`

`eduLive.createClass`를 쓰면 그 VS Code가 **owner**가 된다. Class 뷰에는 다음이 보인다.
- 방 코드(크게 표시, 복사 버튼)
- 공동 강사 초대 코드
- "Open dashboard", "Close class" 버튼

owner는 학생 기능(채점, 사다리)도 그대로 쓸 수 있다. 강의 미리 풀어 보기용이다. 다만 owner의 이벤트는 학생 집계에서 빠진다.

### 12.3 설정

| 키 | 기본값 | 뜻 |
|---|---|---|
| `eduLive.coursePath` | `""` | 비우면 자동 탐색 |
| `eduLive.workDir` | `"work"` | 작업 폴더 |
| `eduLive.serverUrl` | `""` | 수업 서버 |
| `eduLive.locale` | `"auto"` | 강의 텍스트 로케일 |
| `eduLive.preview.debounceMs` | `500` | 미리보기 갱신 간격 |
| `eduLive.ghost.pasteThreshold` | `30` | 따라치기 중 붙여넣기 판정 기준(글자 수) |

### 12.4 웹뷰 구현

- Preact를 쓰고 VS Code 테마 CSS 변수를 따른다.
- `retainContextWhenHidden`은 `false`로 둔다(저사양 고려). 상태는 `vscode.setState`와 호스트의 재전송으로 복원한다.
- 호스트 ↔ 웹뷰 메시지는 양방향 모두 판별 유니온 타입이며 `extension/src/panel/messages.ts` 한 곳에 정의한다.
- Markdown은 호스트에서 `marked`로 HTML로 바꾼다. 상대 경로 이미지는 `asWebviewUri`로 바꾸고, JetBrains 힌트 `<div class="hint">`는 `<details>`로 바꾼다. 웹뷰에서 DOMPurify를 거친 뒤 넣는다.

---

## 13. 저장

| 위치 | 키/경로 | 내용 |
|---|---|---|
| workspaceState | `eduLive.progress.v1` | 과제별 TaskState |
| workspaceState | `eduLive.queue.v1` | 오프라인 큐 |
| workspaceState | `eduLive.hints.v1` | 과제별 받은 힌트 기록 |
| globalState | `eduLive.profile.v1` | 표시 이름, 마지막 서버 URL, 갤러리 동의 |
| 파일 | `work/<lesson>/<task>/…` | 학생 작업 파일 |

키에 버전을 붙이고, 읽을 때 마이그레이션 훅을 거친다.

---

## 14. 배포

- **데스크톱:** `.vsix`를 사이드로드한다(`code --install-extension`). 오프라인 현장에서도 가능하다.
- **vscode.dev / code-server:** Marketplace나 Open VSX 공개가 필요할 수 있다. S2에서 현장에 맞는 경로를 확정한다.
- **강의 팩:** zip 또는 git으로 배포한다. 학생은 폴더를 열기만 하면 확장이 `course-info.yaml`을 찾는다.
- **서버:** Docker 이미지와 `docker-compose.yml`(서버 + PostgreSQL)로 배포한다.

---

## 15. 서버 (Spring Boot)

### 15.1 기술 선택

- Java 21 이상, Spring Boot 최신 안정판(작업 시점에 확인), Gradle Kotlin DSL
- PostgreSQL, Flyway, Testcontainers
- 기능별 패키지: `room`, `session`, `ingest`, `projection`, `command`, `ai`, `hintbank`, `dashboard`
- WebSocket은 **raw WebSocket + JSON envelope**를 쓴다. STOMP는 쓰지 않는다(§18 D4).

### 15.2 방과 인증

**방을 만든 사람이 그 방의 관리자다.** 서버 전체에 걸친 강사 계정은 두지 않는다.

| 역할 | 누가 | 할 수 있는 것 |
|---|---|---|
| `owner` | 방을 만든 사람 | 수업 제어 전부, 공동 강사 초대·내보내기, 방 닫기 |
| `instructor` | owner가 초대한 공동 강사 | 수업 제어 전부 (초대와 방 닫기는 불가) |
| `student` | 방 코드로 들어온 사람 | 학생 기능 |

봉사 현장에는 강사가 여러 명인 경우가 많아서 공동 강사 역할을 따로 둔다.

**방 만들기**

- 요청은 `POST /api/v1/rooms { title, courseId, courseVersion, ownerName, passcode? }`이다.
- 응답은 `{ code, ownerToken, recoveryCode, instructorInviteCode }`이다.
- 확장의 `eduLive.createClass`나 대시보드 첫 화면에서 만든다. 확장에서 만들면 지금 열려 있는 강의 팩의 ID와 버전이 방에 묶인다. 학생이 다른 강의 팩으로 들어오면 경고를 띄운다.
- `ownerToken`은 만든 쪽 클라이언트에만 둔다. 확장은 SecretStorage, 대시보드는 그 탭의 sessionStorage에 저장한다.
- `recoveryCode`는 만든 직후 한 번만 보여 주고, 서버에는 해시만 남긴다. 토큰을 잃어버렸을 때 owner 토큰을 다시 받는 데 쓴다.
- 확장에서 방을 만들면 대시보드를 `https://<server>/dashboard/#room=K7PQ2M&token=…` 주소로 연다. 토큰을 URL fragment에 넣는 이유는 서버 로그에 남지 않게 하려는 것이다. 대시보드는 토큰을 읽자마자 fragment를 지운다.

**생성 정책** (서버 설정 `ROOM_CREATE_POLICY`)

| 값 | 동작 | 권장 환경 |
|---|---|---|
| `passcode` | 팀 비밀번호 `ROOM_CREATE_PASSCODE`가 있어야 만들 수 있다 | 인터넷에 공개된 서버 (기본값) |
| `open` | 누구나 만들 수 있다. IP당 시간당 5개로 제한한다 | LAN 모드 |

**AI는 방 단위로 켜진다.** `passcode` 정책으로 만든 방은 기본으로 켜진다. `open` 정책으로 만든 방은 `AI_FOR_OPEN_ROOMS=true`일 때만 켜진다. 아무나 방을 만들어 AI 비용을 쓰는 것을 막기 위해서다.

**공동 강사**

- 공동 강사는 `POST /api/v1/rooms/{code}/instructors { inviteCode, name }`로 instructor 토큰을 받는다.
- owner가 초대 코드를 다시 발급하면 이전 코드는 무효가 된다. owner는 공동 강사를 내보낼 수 있다.

**학생 입장**

- 학생은 `POST /api/v1/rooms/{code}/join { displayName, locale, galleryConsent }`로 들어온다. 응답은 `{ studentId, token }`이다.

**공통 규칙**

- 방 코드는 헷갈리는 글자(0, O, 1, I, L)를 뺀 대문자와 숫자 6자리다.
- 모든 토큰은 무작위 32바이트이고, 서버에는 해시만 저장한다.
- owner가 닫거나 마지막 활동 후 `ROOM_IDLE_HOURS`(기본 24시간)가 지나면 방이 닫힌다. 닫히면 모든 토큰이 만료된다.
- 토큰을 URL 쿼리 문자열에 넣지 않는다(§15.3).

### 15.3 WebSocket

- 엔드포인트는 `/ws/student`와 `/ws/instructor` 두 개다.
  - 연결한 뒤 **첫 메시지**로 `{ "type": "auth", "token": "…" }`를 보낸다. 5초 안에 인증하지 못하면 서버가 연결을 끊는다.
  - 서버는 `auth.ok { role, room, studentId? }` 또는 `auth.error { reason }`로 답한다.
  - 브라우저 WebSocket은 헤더를 붙일 수 없는데, 토큰을 URL에 넣으면 프록시나 접근 로그에 남는다. 그래서 첫 메시지로 보낸다.
  - `/ws/instructor`는 owner와 instructor 토큰을 모두 받는다. 방은 토큰으로 정해진다.
- 들어온 이벤트는 스키마로 검증하고, `id`로 중복을 거른 뒤 저장한다. 그다음 ack를 보내고, 프로젝션을 갱신하고, 해당 방의 강사 세션에 전달한다.
- 강사의 명령은 대상(학생 하나, 여러 명, 전체)을 받아 학생 세션으로 보낸다.
- 세션별 송신 버퍼에 상한을 둔다(`ConcurrentWebSocketSessionDecorator`).

### 15.4 저장과 집계

- `events`: id(uuid, PK), room, student, type, ts, payload(jsonb), received_at. 추가만 한다.
- 프로젝션은 메모리에 두고, 방 단위로 서버가 시작될 때 이벤트를 재생해 복구한다.
  - 학생 × 과제 상태 행렬
  - **막힘 감지:** 같은 테스트 3회 연속 실패, 또는 활동 중인데 5분간 진전 없음
  - **에러 집계:** 테스트 ID별 실패 비율, 런타임 에러 메시지 정규화 그룹
  - 단계별 도움 사용 수, 붙여넣기 표시, 손들기 대기열
- 대시보드에는 처음에 전체 스냅샷을 보내고 이후 2초 간격으로 변경분을 보낸다.
- 보존: 방을 닫고 30일(설정 가능)이 지나면 이벤트를 삭제한다.

### 15.5 LAN 모드

강사 노트북에서 docker-compose로 서버를 띄우고, 학생은 `http://<강사 IP>:8080`으로 접속한다. 인터넷이 필요한 건 AI 게이트웨이의 외부 호출뿐이다. 현장 체크리스트는 `docs/FIELD_CHECKLIST.md`(Phase 7)에 둔다.

---

## 16. 강사 대시보드

- Vite, TypeScript, Preact로 만든다. 빌드 결과는 Spring이 `/dashboard`에서 정적으로 서빙한다.
- 화면:
  1. **상황판:** 행은 학생, 열은 과제. 셀 색은 상태이고, 배지로 도움 단계 사용(1/2/3), 붙여넣기 표시, 막힘(깜빡임)을 보여 준다. 막힌 순으로 정렬할 수 있다.
  2. **에러 집계:** 과제별로 상위 실패 테스트의 비율과 런타임 에러 묶음을 보여 준다. 누르면 해당 학생 목록이 나온다.
  3. **손들기 대기열:** 학생 코드 스냅샷(읽기 전용)과 렌더링된 미리보기(sandbox iframe), "해결" 버튼
  4. **수업 제어:** 과제나 도움 단계 해금(전체 또는 개인), 공지, 힌트 보내기, follow-me
  5. **도움 통계와 승격:** 과제별 단계 사용량, AI 힌트 로그, 승격 폼, YAML 내보내기
  6. **갤러리:** 과제별로 동의한 학생의 최신 결과물을 sandbox iframe 격자로 보여 준다. 익명 토글과 크게 띄우기가 있다.

---

## 17. 보안과 개인정보

- 학생 코드 실행은 `sandbox="allow-scripts"`만 쓴다. 갤러리, 손들기 미리보기, 러너 모두 같다.
- 모든 원격 텍스트와 AI 응답은 DOMPurify를 거친다. 따라치기 ghost는 데코레이션 텍스트라서 HTML로 해석되지 않는다.
- 학생 정보는 표시 이름만 받는다. 갤러리 노출은 동의한 학생만(`galleryConsent`) 가능하고, 익명 표시를 지원한다.
- **AI로 학생 코드가 나간다.** 열린 과제("나를 소개하기")에는 개인정보가 들어갈 수 있고, 학생이 미성년자일 수도 있다.
  - 입장 화면과 Ask AI 폼에 "개인정보(전화번호, 주소, 사진 속 얼굴 등)를 넣지 마세요" 안내를 넣는다.
  - 게이트웨이는 요청 본문을 저장하지 않고 메타데이터만 남긴다. 단, 승격 후보인 응답 텍스트는 저장한다.
  - 사용할 LLM API의 데이터 처리 정책을 확인해 `docs/PRIVACY.md`에 적는다.
- API 키는 게이트웨이 환경변수에만 둔다.

---

## 18. 결정 기록 (요약)

| # | 결정 | 이유 |
|---|---|---|
| D1 | JetBrains 포맷은 그대로 두고 edu-live 정보는 사이드카에 | JetBrains 플러그인과의 양방향 호환, 기존 저작 도구 재사용 |
| D2 | 다른 언어 실행은 범위 밖. 필요해지면 Pyodide 대신 **RustPython WASM에서 필요한 부분만** 뽑아 `Checker`로 추가 | 기초 교육에는 전체 런타임이 과하다. 크기와 시작 속도. 팀에 RustPython 경험이 있다 |
| D3 | 동시 편집 제외, 강사 모니터링 중심 | 목적 대비 복잡도 |
| D4 | raw WebSocket + 자체 JSON envelope | TS와 Java 양쪽 클라이언트가 단순하다. 프로토콜을 우리가 소유한다 |
| D5 | AI는 L1/L2 텍스트만 생성, L3 코드는 검수된 데이터(정적 힌트, placeholder 정답, 기법 카드)에서만 | 잘못된 코드를 따라치게 하는 위험 차단, 비용과 일관성 |
| D6 | AI API 키는 게이트웨이에만 | 클라이언트 번들은 공개된 것과 같다 |
| D7 | 프롬프트 조립과 출력 검증은 클라이언트 core에서, 게이트웨이는 얇게 | 서버 없이 Worker로 대체 가능. 남용 위험은 호출 제한으로 묶는다. 문제가 생기면 서버로 이전 |
| D8 | 따라치기는 데코레이션으로, InlineCompletion은 쓰지 않음 | Tab 일괄 수락 방지 |
| D9 | 붙여넣기는 표시만 하고 막지 않음 | IntelliSense와 구분이 불완전하다. 강사에게 정보를 주는 것으로 충분하다 |
| D10 | 테스트와 정적 힌트는 학생 PC에 있음 (치팅 방지는 비목표) | 오프라인 채점이 우선이다. 귀찮아서 쓰는 건 막지 않는다는 전제 |
| D11 | 웹뷰는 Preact, 대시보드도 Preact | 번들이 작고, 둘이 같은 지식을 쓴다 |
| D12 | 방을 만든 사람이 owner, 공동 강사는 초대 코드, 전역 강사 계정 없음 | 계정 시스템 없이 현장에서 바로 수업을 열 수 있다. 공개 서버는 생성 비밀번호와 방 단위 AI 스위치로 비용 남용을 막는다 |
| D13 | WebSocket 토큰은 URL이 아니라 첫 메시지로 | 브라우저 WebSocket은 헤더를 못 붙이고, URL은 로그에 남는다 |

---

## 19. 리스크와 스파이크

| # | 리스크 | 스파이크 | 실패 시 대안 |
|---|---|---|---|
| R1 | 웹뷰 CSP 때문에 srcdoc iframe의 인라인 스크립트가 막힘 | S1 | 방식 B(리소스 URI의 runner.html) |
| R2 | iframe 무한루프가 웹뷰 전체를 멈추게 함 | S1 | 루프 가드에 더 의존. 순수 JS 테스트는 Web Worker로 분리 |
| R3 | vscode.dev에 확장 설치나 로컬 폴더 열기가 현장에서 어려움 | S2 | 설치형 VS Code + .vsix 사이드로드로 통일 |
| R4 | extension host(node/webworker)에서 WebSocket을 못 씀 | S2 | node 쪽은 `ws` 패키지 |
| R5 | 데코레이션 ghost가 자동 닫힘이나 IME와 어긋남 | S3 | ghost를 패널에만 표시하고 에디터에는 진행 표시만 |
| R6 | JetBrains placeholder의 offset 의미를 잘못 이해함 | T1.3에서 실제 강의로 검증 | 검증 결과에 맞춰 변환 |
