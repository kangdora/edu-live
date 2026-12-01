# edu-live 작업지시서

이 문서는 Claude Code가 위에서부터 순서대로 수행할 작업 목록이다. 작업 방식과 절대 규칙은 `CLAUDE.md`, 근거는 `docs/DESIGN.md`(이하 D§), 강의 포맷은 `docs/COURSE_FORMAT.md`(이하 CF§)를 따른다.

## 읽는 법

모든 태스크는 같은 틀을 따른다.

- **선행**: 끝나 있어야 하는 태스크
- **목표**: 한 문장
- **산출물**: 만들거나 고칠 경로
- **요구사항**: 번호 목록. 하나라도 빠지면 미완료다
- **테스트**: 반드시 작성할 테스트
- **완료 기준(DoD)**: 체크박스를 `[x]`로 바꾸기 전에 확인할 것

`S`로 시작하는 태스크는 스파이크다. 버려도 되는 PoC 코드는 `spikes/<id>/`에 두고 결과 문서를 남긴다. 결과가 D§의 가정과 다르면 DESIGN 수정안을 쓰고 **멈춘다.**

## 진행 현황

- Phase 0: 저장소, 스파이크 ........ [ ] T0.1 [ ] S1 [ ] S2 [ ] S3
- Phase 1: protocol, core ......... [ ] T1.1 ~ [ ] T1.13
- Phase 2: runner .................. [ ] T2.1 ~ [ ] T2.4
- Phase 3: 예제 강의, CLI .......... [ ] T3.1 ~ [ ] T3.3
- Phase 4: extension ............... [ ] T4.1 ~ [ ] T4.11
- Phase 5: server .................. [ ] T5.1 ~ [ ] T5.8
- Phase 6: dashboard ............... [ ] T6.1 ~ [ ] T6.7
- Phase 7: 통합, 현장 준비 ......... [ ] T7.1 ~ [ ] T7.3

**마일스톤**

- **M1 (Phase 0~4, T4.10까지):** 서버 없이 혼자 쓰는 버전. 강의 로드, 채점, 정적 힌트, 기법 카드, 따라치기.
- **M2 (Phase 5, T6.2~T6.5):** 실시간 수업과 AI.
- **M3 (나머지):** 갤러리, 승격, 현장 준비.

---

# Phase 0: 저장소와 스파이크

### T0.1 저장소 골격

- [ ] 완료
- **선행:** 없음
- **목표:** 모노레포를 세팅하고, 의존 규칙이 기계적으로 강제되게 한다.
- **산출물:** 루트 `package.json`(workspaces), `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `vitest.workspace.ts`, `packages/{protocol,core,runner,extension,cli}/`, `docs/{DECISIONS,BACKLOG,QA}.md`, `.github/workflows/ci.yml`
- **요구사항:**
  1. npm workspaces로 패키지 5개를 만든다. 각 패키지에 `package.json`, `tsconfig.json`(base 상속), `src/index.ts`를 둔다.
  2. TypeScript는 strict로 설정하고 `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`를 켠다.
  3. ESLint flat config:
     - `core`, `protocol`: `no-restricted-imports`로 `vscode`, `fs`, `path`, `os`, `child_process`, `node:*`를 금지하고, `no-restricted-globals`로 `window`, `document`, `localStorage`, `Date`의 직접 사용 중 `Date.now`를 금지한다(규칙 또는 커스텀 규칙).
     - `runner`: `vscode`와 Node 내장 모듈을 금지한다.
  4. 금지 import를 `packages/core/src/**`에서 정규식으로 찾는 테스트(`packages/core/test/boundaries.test.ts`)를 넣는다. ESLint가 우회됐을 때를 대비한 이중 장치다.
  5. extension 빌드는 esbuild 스크립트(`packages/extension/scripts/build.mjs`)로 D§5의 번들 4개를 만든다. 이 단계에서는 빈 진입점이어도 된다.
  6. extension `package.json`에 `main`(`dist/node/extension.js`)과 `browser`(`dist/web/extension.js`)를 넣는다. `engines.vscode`는 `vscode.l10n`과 web extension을 지원하는 버전 이상으로 정하고 DECISIONS에 기록한다.
  7. 루트 스크립트 `lint`, `typecheck`, `test`, `build`를 만든다. `test:browser`, `test:web`, `package`, `gen:protocol`은 자리만 잡는다.
  8. CI에서 lint, typecheck, test, build를 돌린다.
  9. CLAUDE.md의 "명령" 섹션을 실제 값으로 갱신한다.
- **테스트:** 패키지마다 1개 이상의 자리표시 테스트, boundaries 테스트
- **DoD:** 깨끗한 클론에서 `npm ci && npm run lint && npm run typecheck && npm test && npm run build`가 통과한다. `core`에 `import * as vscode from 'vscode'`를 임시로 넣으면 lint와 boundaries 테스트가 둘 다 실패한다(확인 후 되돌림).

### S1 러너 스파이크: 웹뷰 + sandbox iframe

- [ ] 완료
- **선행:** T0.1
- **목표:** D§10.1의 방식 A와 B 중 하나를 정한다.
- **산출물:** `spikes/s1-runner/`(최소 확장), `docs/spikes/S1-runner.md`
- **확인할 질문:**
  1. 웹뷰 CSP 아래에서 `srcdoc` iframe(sandbox=allow-scripts)의 인라인 `<script>`가 실행되는가? 실행되려면 웹뷰 CSP가 어떠해야 하고, 그게 웹뷰 자체 보안에 어떤 의미인가?
  2. 방식 B(`asWebviewUri`로 띄운 `runner.html` + 자체 CSP meta + postMessage로 문서 주입)가 동작하는가?
  3. iframe에서 `while(true){}`를 돌리면 웹뷰 UI(버튼 클릭, 타이머)가 멈추는가? 부모의 watchdog `setTimeout`이 불리는가?
  4. iframe → 웹뷰 → 호스트 postMessage 왕복 지연(중앙값)은?
  5. iframe에서 `fetch('https://example.com')`와 외부 `<img>`가 차단되는가? 각각 무엇으로 제어되는가?
  6. 데스크톱 VS Code와 `@vscode/test-web`(Chromium) 둘 다에서 같은 결과가 나오는가?
- **DoD:** 질문마다 관찰 결과와 근거(스크린샷이나 로그)가 있고, 결론으로 방식 A 또는 B와 웹뷰 CSP 문자열을 정했다. 결론이 D§10과 다르면 DESIGN 수정안을 쓴다.

### S2 web extension과 연결 스파이크

- [ ] 완료
- **선행:** T0.1
- **목표:** vscode.dev, code-server 환경의 제약을 확정한다.
- **산출물:** `spikes/s2-web/`, `docs/spikes/S2-web.md`
- **확인할 질문:**
  1. `@vscode/test-web`으로 최소 web extension(트리뷰 1개, 웹뷰 1개)이 뜨는가?
  2. node extension host와 webworker extension host 각각에서 `globalThis.WebSocket`, `fetch`, `crypto.randomUUID`를 쓸 수 있는가?
  3. `vscode.workspace.fs`로 로컬 폴더(File System Access API로 연 폴더)를 읽고 쓰는 게 Chrome과 Edge에서 되는가?
  4. 학생이 vscode.dev에 우리 확장을 설치하는 현실적인 경로(Marketplace 공개, 위치 지정 설치 등)와, code-server에서의 경로(Open VSX, .vsix)를 조사한다. **현장 권장 배포 방식** 하나를 고른다.
- **DoD:** 질문별 결론과, 현장 권장 배포 방식이 적혀 있다. WebSocket을 못 쓰는 호스트가 있으면 대안(`ws` 패키지 등)을 정했다.

### S3 따라치기 데코레이션 스파이크

- [ ] 완료
- **선행:** T0.1
- **목표:** D§11.6의 렌더링 방식이 실제 에디터 동작과 맞는지 확인한다.
- **산출물:** `spikes/s3-ghost/`, `docs/spikes/S3-ghost.md`
- **확인할 질문:**
  1. 커서 위치의 길이 0 range에 `after.contentText` 데코레이션을 붙이면, 자동 닫힌 `}`나 `)` 앞에 렌더링되는가?
  2. HTML 파일에서 태그 자동 닫힘(`<li>` 입력 시 `</li>` 자동 삽입)이 켜져 있을 때 `contentChanges`가 어떻게 오는가?
  3. 붙여넣기, IntelliSense 수락, Emmet 확장, 스니펫이 `onDidChangeTextDocument`의 `contentChanges`에서 각각 어떻게 보이는가? 붙여넣기만 구분할 신호가 있는가?
  4. IME 조합 중(한국어, 일본어 등) 이벤트가 어떻게 오는가? 조합 중 ghost가 깜빡이지 않으려면 어떻게 해야 하는가?
  5. `ThemeColor('editorGhostText.foreground')`가 밝은 테마와 어두운 테마에서 잘 보이는가?
- **DoD:** 질문별 결론이 있다. D§11.6을 수정해야 하면(예: HTML 자동 닫힘 때문에 비교 범위 규칙 변경) 수정안을 쓴다.

---

# Phase 1: protocol과 core

### T1.1 프로토콜 스키마와 생성 타입

- [ ] 완료
- **선행:** T0.1
- **목표:** D§8의 envelope, 이벤트, 명령을 JSON Schema로 정의하고 TS 타입과 검증기를 만든다.
- **산출물:** `packages/protocol/schema/{envelope,events,commands,common}.schema.json`, `packages/protocol/src/generated.ts`(생성), `packages/protocol/src/{validate,constants,index}.ts`, `packages/protocol/samples/**/*.json`
- **요구사항:**
  1. `type`으로 구분하는 판별 유니온 스키마를 만든다. D§8.2와 D§8.3의 모든 type을 포함한다. `LocalizedText`, `RuntimeError`, `TestStatus` 같은 공통 정의는 `common.schema.json`에 둔다.
  2. `npm run gen:protocol`은 json-schema-to-typescript로 `generated.ts`를 만든다. CI에서 생성 결과가 커밋본과 같은지 확인한다(`git diff --exit-code`).
  3. 검증은 ajv로 한다. `validateEnvelope(x: unknown): Result<Envelope, ValidationIssue[]>`, `validateCommand(...)`. 브라우저 번들에서도 동작해야 한다. CSP 때문에 `new Function`이 막힐 수 있으니 ajv standalone 코드 생성을 쓸지 정하고 DECISIONS에 기록한다.
  4. `PROTOCOL_VERSION = 1`, 크기 상한 상수(`SNAPSHOT_MAX_BYTES = 200_000` 등)를 둔다.
  5. 각 type마다 유효 샘플 1개 이상, 무효 샘플 1개 이상을 `samples/valid/`, `samples/invalid/`에 둔다. 서버 계약 테스트도 이 파일을 쓴다.
- **테스트:** 모든 유효 샘플은 통과하고 모든 무효 샘플은 실패한다. 알 수 없는 type은 실패한다. 추가 필드가 있어도 통과한다(하위 호환).
- **DoD:** 샘플 테스트 100% 통과, 생성 파일 최신, 브라우저 번들 크기를 DECISIONS에 기록.

### T1.2 FileSystem 추상화와 강의 팩 파서

- [ ] 완료
- **선행:** T1.1
- **목표:** CF§1~5를 읽어 D§6의 `Course` 모델을 만든다.
- **산출물:** `packages/core/src/fs.ts`, `packages/core/src/course/{model,loader-jetbrains,sidecar,localized,errors}.ts`, `packages/core/test/fixtures/courses/*`
- **요구사항:**
  1. `interface FileSystem { readText(p): Promise<string>; list(dir): Promise<{name; type: 'file'|'dir'}[]>; exists(p): Promise<boolean> }`. 경로는 강의 루트 기준 POSIX 상대 경로다. 메모리 구현 `MemoryFileSystem`을 테스트용으로 같이 만든다.
  2. YAML 파서는 `yaml` 패키지를 쓴다.
  3. **JetBrains 키 검증:** `JetBrains/educational-plugin` 저장소에서 YAML 직렬화 코드와 테스트 데이터를 찾아 `course-info`, `lesson-info`, `task-info`의 실제 키 이름과 `type` 값을 확인한다. CF§2의 "검증 필요" 표시를 갱신한다. 웹에 접근할 수 없으면 CF§2의 가정대로 구현하고, 사람 확인 항목으로 QA.md에 남긴다.
  4. 오류는 첫 번째에서 멈추지 않고 모은다: `LoadResult<T> = { value?: T; issues: Issue[] }`, `Issue = { severity: 'error'|'warning'; file; yamlPath?; message; code }`.
  5. JetBrains 파일의 모르는 키는 warning으로만 보고한다(앞으로의 호환을 위해). 사이드카의 모르는 키는 error다.
  6. 사이드카가 없는 과제는 `kind: closed`이고 힌트가 없다. `web.entry` 기본값은 `index.html`이고, `web.tests`는 `tests/test.js`가 있으면 그것을 쓴다.
  7. 게이트 병합 순서: 내장 기본값(D§11.3) → 강의 → 과제.
  8. `ai/profiles/*.yaml`과 `techniques/*.yaml`을 읽는다. 내장 기본 프로필 4개(T1.11에서 정의)와 병합하며, 같은 ID면 강의 것이 이긴다.
  9. `resolveText(text: LocalizedText, locale: string, fallback = 'en'): string`
  10. section은 오류로 처리한다(CF§1).
- **테스트:** 픽스처를 최소 6개 둔다. 최소 강의, 레슨 여러 개, 사이드카 없는 과제, 열린 과제, theory/choice, 오류 종합(없는 파일, 잘못된 YAML, 모르는 사이드카 키). 게이트 병합 테스트, resolveText 테스트도 넣는다.
- **DoD:** 픽스처가 기대한 Course 또는 이슈 목록과 정확히 일치하고, CF§2의 검증 상태가 갱신됐다.

### T1.3 placeholder 적용 (작업 파일 생성)

- [ ] 완료
- **선행:** T1.2
- **목표:** 원본 파일과 placeholder 목록으로 학생용 초기 텍스트와 정답 목록을 만든다.
- **산출물:** `packages/core/src/course/materialize.ts`
- **요구사항:**
  1. `materialize(file: TaskFile): { studentText: string; answers: PlaceholderAnswer[] }`. `PlaceholderAnswer = { index; studentOffset; studentLength; answer; placeholderText }`
  2. offset 역순으로 바꿔서 앞쪽 offset이 밀리지 않게 한다. `studentOffset`은 바뀐 텍스트 기준으로 다시 계산한다.
  3. 범위가 겹치거나 파일 밖이면 Issue로 보고한다.
  4. **의미 검증(R6):** JetBrains 테스트 데이터나 공개 강의에서 실제 예를 하나 찾아 "원본 파일의 offset 범위 = 정답"이라는 가정이 맞는지 확인하고 결과를 DECISIONS에 남긴다. offset이 문자 단위인지(UTF-16 코드 유닛인지 코드포인트인지)도 확인한다.
- **테스트:** placeholder 0개, 1개, 여러 개(정렬 안 된 입력), 이모지나 한글이 포함된 파일, 겹침 오류, 범위 밖 오류
- **DoD:** 테스트 통과, R6 결론 기록.

### T1.4 EventBus

- [ ] 완료
- **선행:** T1.1
- **목표:** 도메인 이벤트용 타입 안전 버스를 만든다.
- **산출물:** `packages/core/src/events/bus.ts`, `packages/core/src/disposable.ts`
- **요구사항:**
  1. `DomainEvent`는 protocol 이벤트 payload에 `type`을 붙인 유니온(envelope 없음)에, 서버로 보내지 않는 로컬 이벤트(`local.*`, 예: `local.activity`, `local.task.markedDone`)를 더한 것이다. 로컬 이벤트 타입은 `core/src/events/local.ts`에 정의한다.
  2. `publish(e)`, `subscribe(type | '*', handler): Disposable`. 구독 순서대로 동기적으로 전달한다.
  3. 핸들러 예외는 잡아서 `onError` 훅으로 보내고, 나머지 구독자는 계속 받는다.
  4. 핸들러 안에서 다시 publish하면 현재 전달이 끝난 뒤에 처리한다(큐잉, 재진입 안전).
- **테스트:** 순서, 와일드카드, dispose, 예외 격리, 재진입 순서
- **DoD:** 테스트 통과.

### T1.5 Registry

- [ ] 완료
- **선행:** T1.4
- **목표:** D§7의 확장 지점 슬롯을 만든다.
- **산출물:** `packages/core/src/registry.ts`, `packages/core/src/builtins.ts`
- **요구사항:**
  1. D§7의 인터페이스(`CourseLoader`, `TaskTypeHandler`, `Checker`, `HintProvider`, `GatePolicy`)를 정의한다.
  2. `Slot<T>`: `register`는 Disposable을 반환하고 중복 ID면 throw한다. `list()`는 hintProviders만 priority 오름차순이고 나머지는 등록 순서다.
  3. `registerBuiltins(registry, deps)`는 이후 태스크에서 만들 기본 구현을 등록하는 자리다. 지금은 빈 함수여도 된다.
- **테스트:** 등록, 조회, 중복, dispose 후 재등록, priority 정렬
- **DoD:** 테스트 통과.

### T1.6 진행 상태 저장소

- [ ] 완료
- **선행:** T1.4
- **목표:** D§6.1의 `TaskState`를 이벤트로 갱신하는 리듀서와 영속화를 만든다.
- **산출물:** `packages/core/src/progress/{state,reducer,store,storage}.ts`
- **요구사항:**
  1. `reduce(state: ProgressState, e: DomainEvent, now: number): ProgressState`는 순수 함수다.
  2. 반영할 이벤트: `task.opened`, `check.completed`, `hint.shown`, `ghost.*`, `cmd.unlock`(명령도 도메인 이벤트로 변환해 넣는다), 이론 과제의 "done"(로컬 이벤트 `local.task.markedDone`).
  3. `failedChecksSince`: 실패한 `check.completed`가 오면, 이미 본 단계마다 카운트를 늘린다.
  4. 활동 시간(`activeMs`)도 TaskState에 누적한다. 입력은 로컬 이벤트 `local.activity`(extension이 편집이나 패널 조작 시 발행)다.
  5. `Storage` 인터페이스(`get<T>(key)`, `set(key, value)`)와 `ProgressStore`(구독 가능, 300ms 디바운스 저장, 키 `eduLive.progress.v1`, 마이그레이션 훅)를 만든다.
- **테스트:** 리듀서 표 기반 테스트(이벤트 시퀀스 → 기대 상태) 15개 이상, 디바운스 저장(가짜 타이머), 마이그레이션 훅 호출
- **DoD:** 테스트 통과.

### T1.7 게이트 정책

- [ ] 완료
- **선행:** T1.6
- **목표:** D§11.3 기본값과 CF§4의 파라미터로 단계별 열림 여부와 사유를 계산한다.
- **산출물:** `packages/core/src/gate/{params,default-policy}.ts`
- **요구사항:**
  1. `evaluate(state, level, now, params, kind)`는 `GateDecision`을 반환한다(D§11.3).
  2. 단계 안의 조건은 OR이다. `null`인 조건은 무시한다. 조건이 모두 `null`이면 항상 열린다.
  3. 이전 단계를 보지 않았으면 `previousLevel`, 닫힌 과제에서 한 번도 채점하지 않았으면 `notTriedYet`을 사유로 준다.
  4. 사유가 여러 개면 학생에게 가장 가까운 것 하나를 고른다. 시간이 1분 안쪽으로 남았으면 time, 아니면 attempts를 우선한다.
  5. `instructorUnlocked`면 무조건 열린다.
- **테스트:** 닫힌/열린 과제 × L1~L3 × 경계값(정확히 90초, 89.999초), null 분기, 강사 해금
- **DoD:** 테스트 통과.

### T1.8 도움 출처 체인과 정적 힌트

- [ ] 완료
- **선행:** T1.5, T1.3
- **목표:** D§11.2의 체인과 CF§5.1의 매칭 규칙을 만든다.
- **산출물:** `packages/core/src/hints/{types,chain,static-provider,match}.ts`
- **요구사항:**
  1. `HintRequest = { task, level, kind, state, files: Map<path,text>, locale, question? }`
  2. `HintResult = { id, level, source, text?: string, ghost?: GhostSpec, quiz?: Quiz, technique?: string }`. text는 로케일이 이미 적용된 문자열이다.
  3. 체인은 provider를 priority 순으로 돌려 처음 나온 결과를 쓴다. provider 예외는 로그만 남기고 다음으로 넘어간다.
  4. 정적 매칭은 CF§5.1을 따른다. `test`(목록은 OR), `error`(정규식, 잘못된 정규식은 로드 시점 Issue), `code`(contains/not_contains/regex)이고 조건끼리는 AND다. 규칙에 요청 단계가 없으면 다음 규칙으로 간다.
  5. L3 대체: 정적 L3가 없고 placeholder가 있으면, 학생 파일에 placeholderText가 아직 남아 있는 첫 placeholder의 정답으로 `GhostSpec{source:'placeholder'}`를 만든다.
  6. `GhostSpec = { file; anchor: {kind:'after-line', text} | {kind:'replace', text} | {kind:'cursor'}; target: string; quiz? }`
- **테스트:** 규칙 순서, AND 조건, 정규식, 단계 누락 시 다음 규칙, 기본 규칙, placeholder 대체, provider 예외 격리
- **DoD:** 테스트 통과.

### T1.9 기법 카드 출처

- [ ] 완료
- **선행:** T1.8
- **목표:** D§11.2의 technique 출처(priority 20)를 만든다.
- **산출물:** `packages/core/src/hints/technique-provider.ts`
- **요구사항:**
  1. L3 요청에서만 동작한다.
  2. 실패한 테스트 중 `techniques[].tests`에 연결된 카드가 있으면 그 카드를 고른다. 여러 개면 과제의 `ai.techniques` 목록 순서를 따른다. 없고 허용 카드가 하나뿐이면 그 카드를 고른다. 그 외에는 `undefined`를 반환해 AI가 고르게 한다.
  3. 결과의 `ghost.target`은 카드 코드 그대로다(`{{…}}` 포함). anchor는 `cursor`, `insert_hint`는 text로 넣는다.
- **테스트:** 연결 테스트 매칭, 단일 카드, 해당 없음 → undefined
- **DoD:** 테스트 통과.

### T1.10 따라치기 매처와 세션

- [ ] 완료
- **선행:** T1.4, S3
- **목표:** D§11.6의 매칭과 세션 상태 기계를 순수 로직으로 만든다.
- **산출물:** `packages/core/src/ghost/{tokenize,matcher,session}.ts`
- **요구사항:**
  1. `tokenize(target)`은 고정 문자열 조각과 자유 구간(`{{label}}`)의 목록을 만든다. 줄 단위 정보(줄 번호, 줄 시작 여부)를 유지한다.
  2. `match(typed, tokens)`는 `{ matchedUntil (target 기준 위치), ok, errorStartInTyped?, currentLine, totalLines, ratio, done }`를 반환한다.
     - 줄 시작의 공백과 탭은 양쪽 다 건너뛴다. CRLF는 LF로 맞춘다. 줄 끝 공백은 무시한다.
     - 자유 구간은 다음 고정 문자 직전까지 아무 입력이나 받는다. 다음 고정 문자가 없으면 줄 끝까지 받는다. 자유 구간이 비어 있으면 아직 미완료로 본다.
  3. `GhostSession`:
     - 입력: `start(anchorOffset, tokens)`, `onDocChange(changes, newText)`, `onCursor(offset)`
     - 출력: `RenderModel { ghostText (현재 줄에서 남은 부분, 자유 구간은 '…'), ghostAt (문서 오프셋), errorRange?, nextLines[], progress }`
     - 시작 오프셋보다 앞에서 편집이 일어나면 오프셋을 옮긴다. 시작 오프셋을 지우는 편집이면 `cancelled(reason:'anchor-deleted')`
     - 구간 안에서 한 번에 `pasteThreshold` 이상 삽입되면 `pasteFlag`를 세우고 `paste` 신호를 낸다(한 번만).
     - 상태: `active` → `completed` | `cancelled`
  4. S3에서 정한 IME와 HTML 자동 닫힘 처리 규칙을 반영한다.
- **테스트(시나리오):** 한 줄 정확 입력, 여러 줄, 들여쓰기 폭 차이(2칸/4칸/탭), 자동 닫힘 `{}` `()` `""`, 오타 후 수정, 자유 구간(내용 입력 후 고정 문자로 넘어가기), 자유 구간 뒤 고정 문자가 없는 줄, 붙여넣기, 앵커 앞 편집, 앵커 삭제, CRLF 문서
- **DoD:** 테스트 통과. 시나리오별 기대 RenderModel 스냅샷이 있다.

### T1.11 AI 프로필과 프롬프트 조립

- [ ] 완료
- **선행:** T1.2, T1.8
- **목표:** D§11.4의 프로필 모델, 내장 기본 프로필 4개, 프롬프트 조립 순수 함수를 만든다.
- **산출물:** `packages/core/src/ai/{profile,builtin-profiles,prompt,context}.ts`
- **요구사항:**
  1. 프로필 스키마 검증은 CF§6을 따른다. 내장 프로필은 `hint-closed`, `hint-open`, `review-open`, `ideation`이다.
     - `review-open`의 출력: `{ "good": "...", "next": "...", "rubric": [{ "item": n, "met": true|false }] }`. 점수는 매기지 않는다.
     - `ideation`의 출력: `{ "questions": [2개], "directions": [3개] }`. 학생 대신 내용을 써 주지 않는다는 규칙을 넣는다.
  2. `buildPrompt(input): { system: string; messages: Msg[]; model; max_tokens; responseSchema }`
     - system: role, 단계 규칙(allow/forbid를 문장으로), 출력 JSON 스키마, 언어와 톤, 내용은 학생 몫이라는 원칙(열린 과제), 개인정보를 되묻거나 기록하지 말라는 규칙
     - user 메시지에 넣을 것: 과제 제목과 설명 요약(2KB 상한), objectives와 rubric, 허용 기법 카드(ID + 한 줄), 실패한 테스트(ID + 제목), 런타임 에러, 학생 질문(템플릿 3칸), 학생 파일
  3. 학생 파일 자르기: 합계 16KB 상한. 우선순위는 실패한 테스트와 관련된 파일 → entry → 나머지다. 잘린 파일에는 `[truncated]`를 표시한다.
  4. 닫힌 과제에서 정답(placeholder 정답, 정적 L3 ghost)은 **프롬프트에 넣지 않는다.** 검증용으로만 따로 반환한다(`forbiddenStrings`).
  5. 순수 함수이고 결정적이다(같은 입력이면 같은 출력). 스냅샷 테스트를 한다.
- **테스트:** 프로필별 스냅샷, 자르기 경계, forbiddenStrings 분리, 로케일 반영
- **DoD:** 테스트 통과.

### T1.12 AI 출력 검증과 AI 출처

- [ ] 완료
- **선행:** T1.11
- **목표:** D§11.4의 검증과 재시도, 그리고 `AiHintProvider`(priority 30)를 만든다.
- **산출물:** `packages/core/src/ai/{validate,client,ai-provider}.ts`
- **요구사항:**
  1. `validate(response, profile, level, ctx): { ok: true; value } | { ok: false; failures: Failure[] }`
     - JSON 파싱 실패, 스키마 위반
     - L1: 코드 펜스(```` ``` ````), `<태그>` 패턴, 코드형 줄(줄에 `{`, `}`, `;`, `=>`, `:` 다음에 CSS 값 패턴이 들어 있는 것 등)이 있으면 실패. 규칙 목록은 상수로 두고 테스트로 고정한다.
     - L2: 코드 줄 수가 `max_code_lines`를 넘으면 실패. 코드가 있는데 빈칸(`___`)이 하나도 없으면 실패.
     - L3: `technique`가 허용 목록 밖이면 실패.
     - `forbiddenStrings` 중 공백을 정규화한 버전이 응답에 들어 있으면 실패.
  2. `AiClient` 인터페이스: `send(req: GatewayRequest, signal): Promise<GatewayResponse>`. 실제 HTTP 구현은 extension에서 주입한다.
  3. `AiHintProvider.provide`: 질문이 없으면 `needsQuestion` 결과를 돌려 UI가 폼을 띄우게 한다. 호출 → 검증 → 실패하면 실패 사유를 덧붙여 1회 재시도 → 그래도 실패하면 `fallback: 'ask_instructor'`. 결과마다 `ai.answered` 이벤트를 발행한다.
  4. L3: AI가 고른 technique으로 T1.9와 같은 형태의 결과를 만든다.
  5. 리뷰(`review-open`)와 아이디어(`ideation`)는 사다리와 별개인 `requestReview`, `requestIdeas` 함수로 노출한다. 게이트는 없고 호출 제한은 게이트웨이가 건다.
- **테스트:** 검증 규칙 표(통과/실패 문장 각 20개 이상, 한국어와 스페인어 포함), 재시도 흐름(가짜 클라이언트), 폴백, 이벤트 발행
- **DoD:** 테스트 통과.

### T1.13 전송 계층과 오프라인 큐

- [ ] 완료
- **선행:** T1.1, T1.4
- **목표:** D§8.1과 D§8.4를 구현한다.
- **산출물:** `packages/core/src/transport/{transport,ws-transport,queue,envelope}.ts`
- **요구사항:**
  1. `SocketFactory`를 주입받는다(`(url) => SocketLike`). `SocketLike`는 WebSocket의 최소 부분집합이다.
  2. 상태: `disconnected` \| `connecting` \| `connected` \| `offline`(연결된 적이 있다가 끊김). 상태 변경을 구독할 수 있다.
  3. 재연결: 지수 백오프(1s, 2s, 4s … 최대 30s) + 지터(주입한 Random). 25초마다 ping.
  4. `toEnvelope(event, ctx)`는 id(IdGen), ts(Clock), room, student, course를 붙인다. `local.*` 이벤트는 절대 envelope로 만들지 않는다(타입 수준에서 막는다).
  5. `OfflineQueue`: 최대 1000개, Storage에 영속(`eduLive.queue.v1`), D§8.4의 버리는 순서, 연결되면 순서대로 내보내기, ack를 받으면 제거.
  6. 연결 직후 첫 메시지로 `auth { token }`을 보내고, `auth.ok`를 받은 뒤에만 큐를 내보낸다. `auth.error`면 재연결하지 않고 상태를 `disconnected(reason)`으로 바꾼다(D§15.3). `auth`, `auth.ok`, `auth.error`는 T1.1 스키마에 추가한다.
  7. 받은 메시지는 protocol 검증기를 통과해야 한다. 실패하면 버리고 로그를 남긴다. 통과한 명령은 도메인 이벤트로 바꿔 버스에 넣는다.
- **테스트:** 가짜 소켓과 가짜 타이머로: 연결/끊김/재연결 백오프, 큐 적재와 순서 보장, 넘칠 때 버리는 순서, ack 제거, 잘못된 명령 버리기, 영속 후 복원
- **DoD:** 테스트 통과.

---

# Phase 2: runner

### T2.1 문서 조립

- [ ] 완료
- **선행:** T0.1, S1
- **목표:** D§10.2의 `buildDocument`를 만든다.
- **산출물:** `packages/runner/src/build.ts`
- **요구사항:**
  1. 입력: `{ files: Record<path,string>; entry; mode: 'preview'|'check'; tests?; harness: string; runId; options: {timeoutMs; perTestMs; loopGuard: boolean} }`
  2. D§10.2의 인라인 규칙을 따른다. 상대 경로는 entry 기준으로 해석한다(`./style.css`, `css/a.css`).
  3. 작업 파일에 없는 로컬 참조는 경고 목록에 넣는다(`missingRefs`). `http(s)://` 참조는 그대로 둔다(S1 결론에 따라 CSP가 처리).
  4. `<head>`나 `<body>`가 없으면 만든다. 학생이 `<!DOCTYPE>`을 빼먹어도 동작해야 한다.
  5. 루프 가드(T2.3)는 모든 `<script>` 본문(HTML 안에 직접 쓴 것과 파일에서 인라인한 것 모두)에 적용한다. `onclick=` 같은 인라인 이벤트 속성은 MVP에서 계측하지 않는다(BACKLOG에 기록).
  6. S1에서 정한 방식(A: srcdoc 문자열, B: 주입용 구조체)에 맞는 출력을 만든다.
- **테스트(happy-dom):** link/script 인라인, 상대 경로, missingRefs, head/body 없음, check 모드에서만 테스트 삽입, sourceURL 존재, 줄 번호 보존(학생 스크립트의 N번째 줄이 sourceURL 기준 N번째 줄)
- **DoD:** 테스트 통과.

### T2.2 하네스

- [ ] 완료
- **선행:** T2.1
- **목표:** D§10.3~10.5의 테스트 API, 콘솔 캡처, 에러 캡처, 메시지 프로토콜을 만든다.
- **산출물:** `packages/runner/src/harness/{index,expect,helpers,console,errors,serialize}.ts`, 빌드 결과 `dist/runner/harness.js`(iife)
- **요구사항:**
  1. 전역으로 `test`, `expect`, `$`, `$$`, `exists`, `count`, `text`, `attr`, `css`, `click`, `input`, `waitFor`, `fn`, `logs`를 노출한다. 학생 코드와 이름이 겹칠 수 있으므로 하네스 내부 구현은 `__eduLive` 네임스페이스에 두고, 전역 helper는 테스트 스크립트가 실행되기 직전에만 정의한다.
  2. `toBeColor(expected)`: 임시 요소에 색을 넣어 computed style로 맞춘 뒤 비교한다(`red`, `#f00`, `rgb(255,0,0)`이 같다고 판정).
  3. `fn(name)`은 D§10.3의 전역 렉시컬 바인딩까지 조회한다. 없으면 `"Function sum was not found. Did you name it correctly?"` 같은 친절한 실패로 처리한다.
  4. 실패 메시지는 학생용 영어로 짧게 쓴다(`Expected "flex" but got "block"`). 메시지 템플릿은 하네스 안에 키로 두고, 번역은 패널이 한다(키와 인자를 같이 보냄).
  5. 실행 순서: `ready` → (check 모드) `load` 이벤트 + 마이크로태스크 1회 뒤 테스트를 순서대로 실행 → 테스트별 `result` → `done`. 테스트 하나당 `perTestMs` 타임아웃을 둔다.
  6. 콘솔 직렬화 규칙은 D§10.4를 따른다. 원래 console 동작도 유지한다(DevTools용).
  7. 모든 메시지에 `source: 'edu-live-runner'`와 `runId`를 붙인다.
- **테스트(Playwright, Chromium):** 정적 HTML을 조립해 실제 브라우저에서 실행하고 메시지를 수집한다. pass/fail/error/timeout, toBeColor, fn과 const 함수, click + waitFor, logs, window.onerror의 file과 line, unhandledrejection, 순환 객체 로그
- **DoD:** `npm run test:browser` 통과.

### T2.3 루프 가드

- [ ] 완료
- **선행:** T2.1
- **목표:** D§10.4의 계측을 만든다.
- **산출물:** `packages/runner/src/loopguard.ts`
- **요구사항:**
  1. acorn(`ecmaVersion: 'latest'`, `sourceType: 'script'`)과 magic-string을 쓴다.
  2. 다섯 가지 루프 본문 맨 앞에 `__eduLive.g(<loopId>,<line>);`를 넣는다. 본문이 블록이 아니면 `{ … }`로 감싼다. **줄바꿈은 추가하지 않는다.**
  3. 루프 진입 직전에 `__eduLive.e(<loopId>)`로 시작 시각과 카운터를 초기화한다. 같은 줄에 넣는다.
  4. 한도는 10만 회 또는 1초이고, 옵션으로 바꿀 수 있다. 넘으면 `LoopGuardError`(메시지 키 `loop.tooLong`, 인자 line)를 던진다.
  5. 파싱 실패 시 원본을 그대로 반환하고 `{ instrumented: false, parseError }`를 같이 돌려준다.
  6. 라벨이 붙은 루프, `continue`, `break`, 중첩 루프에서도 동작이 바뀌지 않아야 한다.
- **테스트(Node):** 변환 전후 줄 수 동일, 다섯 가지 루프, 블록 없는 본문, 라벨과 continue, 중첩, 파싱 실패. **(Playwright):** `while(true){}`가 1초쯤 뒤 error 메시지로 끝나고 `done`까지 온다.
- **DoD:** 테스트 통과.

### T2.4 RunnerHost

- [ ] 완료
- **선행:** T2.2, T2.3
- **목표:** 웹뷰에서 쓰는 미리보기와 채점 관리자를 만든다.
- **산출물:** `packages/runner/src/host.ts`
- **요구사항:**
  1. `new RunnerHost(container: HTMLElement, opts)`
     - `preview(files, entry)`: 보이는 iframe 1개를 재사용해 갱신한다.
     - `check(files, entry, tests): Promise<CheckResult>`: 숨긴 iframe을 매번 새로 만든다.
     - `onConsole(cb)`, `dispose()`
  2. iframe은 `sandbox="allow-scripts"`만 쓰고, S1에서 정한 로드 방식을 따른다.
  3. watchdog: `timeoutMs + 500ms` 안에 `done`이 없으면 iframe을 제거하고, 받지 못한 테스트를 `timeout`으로 채운다. 테스트 목록은 T3.2의 정적 추출을 재사용하거나, 하네스가 `ready` 때 등록된 테스트 ID 목록을 보내게 한다(이 방식을 권장하며 하네스 메시지에 추가).
  4. 동시에 check가 들어오면 앞의 것을 취소한다(AbortController).
  5. `CheckResult = { passed; results[]; runtimeErrors[]; logs[]; durationMs; missingRefs[] }`
- **테스트(Playwright):** 통과 과제, 실패 과제, 무한루프 과제(timeout이 아니라 가드 에러로 끝남), 하네스를 죽이는 과제(`document.write`로 전체 덮어쓰기 → watchdog timeout), 연속 check 취소
- **DoD:** 테스트 통과.

---

# Phase 3: 예제 강의와 CLI

### T3.1 예제 강의 팩 `examples/web-basics`

- [ ] 완료
- **선행:** T1.2, T2.2
- **목표:** 실제로 수업에 쓸 수 있는 수준의 작은 강의를 만든다. 이후 모든 수동 테스트의 기준이 된다.
- **산출물:** `examples/web-basics/**`
- **요구사항:**
  1. 레슨 3개, 과제 10개:
     - **HTML:** 이론(HTML이란), 닫힌(제목과 문단 추가), 객관식(링크 태그는?), **열린(나를 소개하는 페이지: h1, 이미지와 alt, 목록)**
     - **CSS:** 닫힌(제목 색 바꾸기, placeholder 사용), 닫힌(헤더를 flex로, 정적 L3 at/ghost), 닫힌(상자 가운데 정렬)
     - **JS:** 닫힌(console.log로 hello 출력, logs 사용), 닫힌(sum 함수, fn 사용), 닫힌(버튼 클릭 시 글자 바꾸기, click + waitFor)
  2. 닫힌 과제는 테스트마다 정적 힌트 L1과 L2를 두고, L3는 정적 ghost나 placeholder 정답 중 하나로 반드시 있게 한다. 퀴즈는 2개 이상 넣는다.
  3. 기법 카드 4개(`heading-basic`, `img-basic`, `list-basic`, `link-basic`)를 만든다. 열린 과제의 요구사항 체크와 연결한다.
  4. 모든 LocalizedText는 `en`, `ko`를 채운다. `es`는 열린 과제 하나만 채워 validate 경고 동작을 확인한다.
  5. 이미지 자산은 직접 만든 SVG만 쓴다(저작권).
  6. 사람 확인 항목: 같은 폴더가 JetBrains IDE의 JetBrains Academy 플러그인에서 열리는지 QA.md에 절차를 적는다.
- **DoD:** T3.2의 validate가 오류 0개를 낸다(경고는 의도한 es 누락만). 모든 닫힌 과제의 "정답 상태" 파일로 채점하면 전부 pass, 초기 상태로 채점하면 1개 이상 fail이다. 이 둘을 자동 테스트(`examples.test.ts`, Playwright)로 고정한다.

### T3.2 `edu-live validate`

- [ ] 완료
- **선행:** T1.2, T1.3, T1.11
- **목표:** CF§8의 검사를 CLI와 공용 함수로 제공한다.
- **산출물:** `packages/core/src/validate/*.ts`(검사 로직), `packages/cli/src/{main,node-fs,commands/validate}.ts`, bin `edu-live`
- **요구사항:**
  1. 검사 로직은 core에 둔다. extension의 `eduLive.validateCourse`도 같은 함수를 쓴다.
  2. 테스트 ID 정적 추출: acorn으로 최상위 `test(<문자열 리터럴>, …)` 호출을 찾는다. 템플릿 리터럴이나 변수는 경고 처리한다.
  3. 출력: 사람용(파일:줄, 색상)과 `--json`
  4. exit code: 오류가 있으면 1, 경고만 있으면 0, `--strict`면 경고도 1
- **테스트:** 픽스처별 기대 이슈 목록, 예제 강의 통과
- **DoD:** 테스트 통과, `npx edu-live validate examples/web-basics` 성공.

### T3.3 `edu-live hints draft`

- [ ] 완료
- **선행:** T3.2, T1.11
- **목표:** D§11.9의 정적 힌트 초안을 생성한다.
- **산출물:** `packages/cli/src/commands/hints-draft.ts`
- **요구사항:**
  1. `edu-live hints draft <coursePath> [--task <id>] [--levels 1,2,3] [--provider anthropic] [--model <id>]`
  2. API 키는 환경변수(`ANTHROPIC_API_KEY` 등)에서만 읽는다. 파일이나 인자로는 받지 않는다.
  3. 테스트 ID별로 초안 생성 프롬프트를 만든다. 정답 파일을 참고하되, L1과 L2 출력은 T1.12 검증기를 통과해야 한다. L3는 AI로 만들지 않고, 정답 diff에서 `at`/`ghost` 후보를 계산해 제안한다(정답 파일과 초기 파일의 diff).
  4. 결과는 `edu-live.draft.yaml`에 쓴다. 기존 `edu-live.yaml`은 건드리지 않는다. 파일 맨 위에 "검수 후 옮길 것" 주석을 단다.
  5. `--dry-run`이면 프롬프트만 출력한다.
- **테스트:** 가짜 provider로 파일 생성 형식, 검증 실패 시 재시도와 `# FAILED` 표시, L3 diff 후보 계산
- **DoD:** 테스트 통과. 실제 키로 돌리는 건 사람 확인 항목이다.

---

# Phase 4: extension

### T4.1 활성화와 서비스 연결

- [ ] 완료
- **선행:** Phase 1, T2.4, S2
- **목표:** 데스크톱과 웹에서 같이 동작하는 서비스 컨테이너를 만든다.
- **산출물:** `packages/extension/src/{extension,services,adapters/*,discovery,log}.ts`
- **요구사항:**
  1. `activationEvents`: `workspaceContains:course-info.yaml`, `workspaceContains:*/course-info.yaml`, 각 view와 command
  2. 어댑터:
     - `VscodeFileSystem`(`vscode.workspace.fs`, 강의 루트 기준 경로)
     - `WorkspaceStorage`(`workspaceState`)
     - `SystemClock`, `CryptoIdGen`(`crypto.randomUUID`)
     - S2 결론에 따른 `SocketFactory`, `FetchAiClient`
  3. 강의 탐색: 설정 `eduLive.coursePath` → 워크스페이스 루트 → 한 단계 아래 순서로 찾는다. 여러 개면 QuickPick으로 고른다. 로드 이슈는 Problems 패널(DiagnosticCollection)에 보여 준다.
  4. 출력 채널 `edu-live`를 만들고 레벨별로 로그를 남긴다.
  5. `activate()`는 `EduLiveApi { version: 1, registry, events }`를 반환한다.
- **테스트:** 서비스 조립 단위 테스트(vscode 모킹 최소화, 어댑터는 얇게). `npm run test:web` 스모크: 예제 강의를 열면 활성화되고 오류 진단이 0개다.
- **DoD:** 데스크톱(F5 개발 호스트)과 test-web 둘 다 활성화된다. 데스크톱은 수동 확인 절차를 QA.md에 적는다.

### T4.2 Course 트리와 과제 열기

- [ ] 완료
- **선행:** T4.1
- **목표:** D§12.1의 트리, `openTask`, `resetTask`를 만든다.
- **산출물:** `packages/extension/src/tree/*`, `packages/extension/src/commands/{openTask,resetTask}.ts`, `media/icon.svg`
- **요구사항:**
  1. 레슨 → 과제 트리. 과제 종류와 상태별 ThemeIcon(D§12.1), tooltip에 시도 횟수 표시. ProgressStore 변경을 구독해 갱신한다.
  2. `openTask`:
     - `work/<lesson>/<task>/`에 작업 파일이 없으면 materialize해서 쓴다(visible 파일만).
     - visible 파일을 연다(첫 파일 활성).
     - Task Panel을 옆에 연다.
     - `task.opened`를 발행한다.
  3. `resetTask`: 모달로 확인한 뒤 작업 파일을 다시 만든다. 진행 상태는 유지하고 `attempts`도 유지한다.
  4. 작업 폴더를 `files.exclude`로 숨기지 않는다(학생이 봐야 함). 강의 팩 폴더의 hidden 파일(tests 등)은 워크스페이스 설정 `files.exclude`에 제안만 한다(첫 실행 때 알림으로 한 번).
- **테스트:** 트리 데이터 제공자 단위 테스트, materialize 쓰기(메모리 FS 어댑터)
- **DoD:** 예제 강의에서 과제 10개가 보이고, 열기와 리셋이 동작한다(test-web 스모크에 열기 추가).

### T4.3 Task Panel 웹뷰

- [ ] 완료
- **선행:** T4.2
- **목표:** D§12.1과 D§12.4의 패널을 만든다(Help 섹션은 T4.5에서 채운다).
- **산출물:** `packages/extension/src/panel/{panel,messages,render-markdown}.ts`, `packages/extension/webview/**`(Preact)
- **요구사항:**
  1. 패널 하나를 재사용하고, 과제가 바뀌면 `init` 메시지로 다시 그린다.
  2. `messages.ts`에 호스트 ↔ 웹뷰 판별 유니온을 둔다. 웹뷰 쪽에서 받은 메시지를 런타임 검증한다(간단한 타입 가드).
  3. 섹션: Description, Preview, Results, Console, Help(자리), 하단 바(자리)
  4. Markdown은 D§12.4를 따른다. 웹뷰는 모든 HTML을 DOMPurify로 정화한 뒤 넣는다.
  5. CSP는 S1에서 정한 문자열을 쓰고, 스크립트는 nonce로 허용한다.
  6. 미리보기: 작업 파일 변경(onDidChangeTextDocument, 저장 전 내용 포함)을 디바운스해 `preview` 메시지를 보낸다. RunnerHost.preview로 갱신한다.
  7. Console의 `file:line`을 누르면 호스트에 `reveal`을 보내 해당 위치를 연다.
  8. 이론 과제는 "Mark as done", 객관식은 옵션과 제출 버튼을 보여 준다. 객관식 제출 결과는 `check.completed`로 처리한다(오답 = 실패).
  9. `retainContextWhenHidden: false`. `vscode.setState`로 스크롤과 열린 섹션을 복원한다.
  10. 모든 문자열은 호스트가 보낸 메시지 번들(`l10n`)을 쓴다.
- **테스트:** 메시지 가드 단위 테스트, render-markdown 단위 테스트(이미지 URI 변환, hint div 변환), 웹뷰 컴포넌트 테스트(happy-dom + @testing-library/preact)
- **DoD:** 예제 강의의 모든 과제 유형이 패널에 제대로 그려진다(QA.md에 스크린샷 체크리스트).

### T4.4 채점 흐름

- [ ] 완료
- **선행:** T4.3
- **목표:** D§4.1을 연결한다.
- **산출물:** `packages/extension/src/commands/check.ts`, `packages/extension/src/checkers/web-checker.ts`
- **요구사항:**
  1. `eduLive.check`(단축키 `Ctrl+Alt+Enter`/`Cmd+Alt+Enter`, 충돌하면 DECISIONS에 기록)와 패널 버튼
  2. `WebChecker`(Registry 등록): 작업 visible 파일과 강의 팩의 tests 파일을 모아 `CheckEnv.runInBrowser`로 패널에 보낸다.
  3. 패널이 닫혀 있으면 열고 실행한다. 실행 중에 다시 누르면 이전 것을 취소한다.
  4. 결과를 받으면 `check.completed`를 발행한다(attempt 번호 포함). 수업에 연결돼 있으면 `snapshot.code`도 발행한다(200KB 상한, 넘으면 큰 파일부터 잘라 표시).
  5. 통과하면 알림 1회와 트리 아이콘 갱신, 실패하면 알림 없이 패널만 갱신한다.
  6. `missingRefs`는 Results 위에 경고로 보여 준다("style.css를 찾을 수 없어요. 파일 이름을 확인하세요").
- **테스트:** WebChecker 단위 테스트(가짜 CheckEnv), test-web 스모크로 예제 과제 1개 채점 → fail → 정답 입력 → pass
- **DoD:** 예제 강의 전 과제에서 채점이 동작한다.

### T4.5 도움 사다리 UI

- [ ] 완료
- **선행:** T4.4, T1.7, T1.8, T1.9
- **목표:** Help 섹션과 `eduLive.requestHint`를 만든다.
- **산출물:** `packages/extension/src/help/*`, `webview/sections/Help.tsx`
- **요구사항:**
  1. L1, L2, L3 버튼이 있고 상태는 `available` \| `locked(reason)` \| `shown`이다. 잠긴 사유는 l10n 문구로 보여 준다("Try 1 more check or wait 0:45"). 패널이 보이는 동안 1초마다 카운트다운을 갱신한다(호스트가 아니라 웹뷰 타이머, 호스트는 기준 시각만 보냄).
  2. 요청 흐름: 호스트에서 게이트를 다시 확인 → 체인 → `hint.requested`와 `hint.shown` 발행 → 패널의 힌트 기록에 추가 → `eduLive.hints.v1`에 영속
  3. 체인 결과가 `needsQuestion`이면 Ask AI 폼을 보여 준다. 칸은 "What did you try?", "What did you expect?", "What happened?"이고 각각 최소 5자다. 개인정보 안내 문구가 있고, 수업에 연결되지 않았으면 "Connect to class to ask AI"로 대신한다.
  4. `fallback: ask_instructor`면 "Ask your teacher" 버튼을 보여 준다(`hand.raised`, 수업 연결 시).
  5. L3 결과에 ghost가 있으면 "Start type-along" 버튼(T4.6), 퀴즈는 따라치기를 마친 뒤 보여 준다.
  6. 열린 과제에서는 사다리 아래에 "Get feedback"(review-open)과 "Need an idea?"(ideation, `allow_ideation`일 때)를 둔다. 결과는 구조화된 카드로 보여 준다(잘한 점 / 다음에 해 볼 것 / 루브릭 체크).
  7. 강사가 보낸 힌트(`cmd.hint.push`)는 기록 맨 위에 출처 배지와 함께 넣는다.
- **테스트:** 버튼 상태 계산 단위 테스트, 웹뷰 컴포넌트 테스트(카운트다운, 폼 검증)
- **DoD:** 예제 강의에서 서버 없이 L1 → L2 → L3까지 게이트에 따라 열린다(QA 시나리오 문서화).

### T4.6 따라치기 어댑터

- [ ] 완료
- **선행:** T4.5, T1.10
- **목표:** D§11.6의 에디터 쪽을 만든다.
- **산출물:** `packages/extension/src/ghost/{controller,decorations,anchor}.ts`
- **요구사항:**
  1. `eduLive.startGhost(hintId)`:
     - 앵커를 찾는다(`after-line`이면 빈 줄 삽입, `replace`면 placeholder 텍스트 삭제, `cursor`).
     - 못 찾으면 "Start at cursor?"라고 묻는다.
     - 커서를 이동하고 화면에 보이게 한다.
     - `ghost.started`를 발행한다.
  2. 데코레이션 타입 2개를 만든다. ghost(`after.contentText`, `editorGhostText.foreground`)와 error(빨간 물결 밑줄)다.
  3. `onDidChangeTextDocument`(해당 문서만)와 `onDidChangeTextEditorSelection`을 GhostSession에 넘기고, RenderModel로 데코레이션을 다시 그린다. 렌더는 `requestAnimationFrame`이 없으므로 16ms 마이크로 디바운스를 건다.
  4. 상태 표시줄에 `Type-along 2/5`를 보여 주고, 누르면 취소 메뉴가 나온다. 패널에는 Next lines(자유 구간 라벨 포함)를 보여 준다.
  5. 컨텍스트 키 `eduLive.ghostActive`를 두고, Esc 키 바인딩(`when: eduLive.ghostActive && editorTextFocus && !suggestWidgetVisible`)으로 취소한다.
  6. 붙여넣기 신호가 오면 알림을 한 번 보내고 `ghost.paste_detected`를 발행한다. 막지 않는다.
  7. 완료하면 데코레이션을 지우고, 퀴즈를 패널에 띄우고, 정답 여부와 함께 `ghost.completed`를 발행한다.
  8. 다른 파일로 가거나 패널을 닫으면 일시정지한다(세션 유지, 데코레이션 제거). 돌아오면 재개한다.
- **테스트:** anchor 탐색 단위 테스트. 데코레이션 계산은 core 스냅샷을 재사용한다. 수동 QA 시나리오: 예제 CSS flex 과제 L3, 열린 과제 list-basic 카드(자유 구간)
- **DoD:** QA 시나리오 2개를 통과한다(QA.md에 절차와 결과).

### T4.7 수업 연결

- [ ] 완료
- **선행:** T4.5, T1.13, T5.4(서버가 없으면 가짜 서버로 먼저 진행 가능)
- **목표:** D§8의 학생 쪽 연결을 완성한다.
- **산출물:** `packages/extension/src/class/{join,status,commands-handler,heartbeat}.ts`, `packages/extension/test/fake-server.ts`
- **요구사항:**
  1. `eduLive.joinClass`:
     - 서버 URL 입력(설정값을 기본으로), 방 코드 입력(대문자로 자동 변환, 6자 검증), 표시 이름 입력(기억해 둠)
     - 갤러리 동의 QuickPick(Yes/No, 설명 포함)과 개인정보 안내
     - `POST /api/v1/rooms/{code}/join` → 토큰 → WebSocket 연결 → `session.joined`
  2. 토큰은 `SecretStorage`에 저장한다. 재시작하면 자동으로 재연결하되, 방이 닫혔으면(401/410) 정리한다.
  3. Class 뷰와 상태 표시줄에 상태와 큐 길이를 보여 준다.
  4. 명령 처리:
     - `cmd.announce`: 알림 + 패널 배너
     - `cmd.hint.push`: T4.5-7
     - `cmd.unlock`: ProgressStore
     - `cmd.follow`: "Teacher is showing task X"와 함께 과제와 줄을 연다. 학생이 편집 중이면 알림만 띄우고 버튼으로 이동한다.
     - `cmd.snapshot.request`: 즉시 `snapshot.code`
     - `cmd.hand.resolved`: 손들기 해제
  5. 30초마다 heartbeat. 활동 시간은 `local.activity`에서 집계한다.
  6. AI 클라이언트(`FetchAiClient`)를 학생 토큰으로 등록하고, 연결되면 `AiHintProvider`를 Registry에 등록, 끊기면 해제한다.
  7. `eduLive.leaveClass`: 큐를 비울지 묻는다.
  8. **방 만들기(owner), D§15.2 · D§12.2:**
     - `eduLive.createClass`: 서버 URL, 수업 제목, 표시 이름, (서버가 요구하면) 생성 비밀번호를 받는다. 지금 열린 강의 팩의 ID와 버전으로 방을 만든다.
     - 응답의 `recoveryCode`는 모달로 **한 번만** 보여 준다. "복사했어요"를 눌러야 닫힌다.
     - `ownerToken`은 SecretStorage에 저장한다. Class 뷰를 owner 모드로 바꾼다(방 코드 크게, 복사, 초대 코드, Open dashboard, Close class).
     - `eduLive.openDashboard`: `vscode.env.openExternal`로 `…/dashboard/#room=…&token=…`를 연다.
     - `eduLive.closeClass`: 확인 모달을 띄운 뒤 `POST …/close`
     - owner 모드에서도 채점과 사다리는 동작한다. 이 클라이언트가 보내는 이벤트에는 서버가 `role: owner`를 붙여 집계에서 뺀다(서버 쪽 처리, T5.5).
- **테스트:** 가짜 서버(Node, `ws`)로 통합 테스트: 입장, 이벤트 송신과 ack, 끊김 → 큐 → 재연결 → 전송, 명령 처리, **방 만들기 → owner 모드 → 대시보드 URL 생성(fragment에만 토큰) → 닫기**
- **DoD:** 가짜 서버 통합 테스트 통과, 실제 서버(T5.4 이후)와 수동 확인.

### T4.8 리액션과 손들기

- [ ] 완료
- **선행:** T4.7
- **목표:** 패널 하단 바를 만든다.
- **산출물:** `webview/sections/BottomBar.tsx`, `packages/extension/src/class/hand.ts`
- **요구사항:**
  1. 리액션 버튼 4개(아이콘과 짧은 라벨, 현지어 번역)를 둔다. 연타 방지로 10초 쿨다운을 건다.
  2. 손들기는 토글이고 메모를 선택적으로 받는다. 올릴 때 `snapshot.code(reason:'hand')`를 같이 보낸다. `eduLive.raiseHand` 명령도 있다.
  3. 연결되지 않았으면 비활성화하고 tooltip으로 이유를 보여 준다.
- **DoD:** 가짜 서버 테스트에 이벤트 수신이 추가된다.

### T4.9 l10n

- [ ] 완료
- **선행:** T4.3 이후 아무 때나(마지막 정리는 T4.10 전에)
- **목표:** CLAUDE.md 규칙 7을 완성한다.
- **산출물:** `package.nls.json`, `package.nls.ko.json`, `l10n/bundle.l10n.ko.json`, 하네스 메시지 키 번역표
- **요구사항:**
  1. 확장의 모든 문자열을 `vscode.l10n.t`로 바꾼다. 웹뷰 번들은 호스트가 `init` 때 넘긴다.
  2. 하네스 실패 메시지 키(T2.2-4)를 번역한다.
  3. 강의 텍스트 로케일: `eduLive.locale`이 auto면 `vscode.env.language`(지역 코드는 떼고) → 강의 `default_locale` → `en` 순서다.
  4. 하드코딩된 문자열을 찾는 lint 규칙 또는 스크립트를 넣는다(경고 수준).
- **DoD:** VS Code 표시 언어를 한국어로 바꾸면 UI가 한국어로 나온다(QA).

### T4.10 패키징과 스모크

- [ ] 완료
- **선행:** T4.1 ~ T4.9
- **목표:** M1을 배포 가능한 상태로 만든다.
- **산출물:** `npm run package` → `edu-live-<ver>.vsix`, `packages/extension/README.md`(학생용), `docs/QA.md` 갱신
- **요구사항:**
  1. `@vscode/vsce`로 패키징하고 `.vscodeignore`를 정리한다(소스와 테스트 제외). vsix 크기를 기록한다.
  2. 학생용 README: 설치(S2 권장 방식), 강의 열기, 채점, 도움 사다리, 수업 입장. 그림은 직접 만든 SVG나 스크린샷으로.
  3. test-web 스모크 시나리오: 활성화 → 트리 → 과제 열기 → 채점 실패 → L1 → 정답 → 통과
  4. QA.md에 M1 수동 체크리스트: 데스크톱(Windows, macOS 중 가능한 것), vscode.dev(Chrome), 저사양 시뮬레이션(Chrome DevTools CPU 4x throttle에서 미리보기와 채점 반응)
- **DoD:** vsix가 만들어지고 스모크가 통과한다. **M1 완료.**

### T4.11 확장 API 문서

- [ ] 완료
- **선행:** T4.10
- **목표:** 외부 확장이 과제 유형이나 도움 출처를 추가하는 방법을 문서화한다.
- **산출물:** `docs/EXTENDING.md`, `examples/extension-sample/`(새 HintProvider 하나를 등록하는 최소 확장)
- **DoD:** 샘플 확장을 같이 설치하면 그 provider가 체인에 끼어든다(test-web 또는 수동).

---

# Phase 5: server (Spring Boot)

### T5.1 서버 골격

- [ ] 완료
- **선행:** T1.1
- **목표:** D§15.1의 프로젝트를 세팅한다.
- **산출물:** `server/**`, `server/docker-compose.yml`, `server/Dockerfile`
- **요구사항:**
  1. Java 21 이상, Spring Boot 최신 안정판(버전을 DECISIONS에 기록), Gradle Kotlin DSL
  2. 의존성: web, websocket, validation, data-jdbc 또는 jpa(선택을 DECISIONS에 기록), flyway, postgresql, actuator, testcontainers
  3. 기능별 패키지 골격(D§15.1)
  4. 설정: `ROOM_CREATE_POLICY`(`passcode`|`open`, 기본 `passcode`), `ROOM_CREATE_PASSCODE`, `AI_FOR_OPEN_ROOMS`(기본 false), `ROOM_IDLE_HOURS`(기본 24), `DB_*`, `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL_SMART`, `AI_MODEL_FAST`, `AI_MAX_TOKENS_CAP`, `RETENTION_DAYS`. 키 값은 로그에 절대 찍지 않는다.
  5. `/actuator/health`
  6. CI에 `./gradlew test`를 추가한다.
- **DoD:** `docker compose up`으로 뜨고 health가 UP이다. 빈 테스트가 통과한다.

### T5.2 프로토콜 코드 생성과 계약 테스트

- [ ] 완료
- **선행:** T5.1
- **목표:** `packages/protocol/schema`에서 Java 타입을 만들고 같은 샘플로 검증한다.
- **요구사항:**
  1. jsonschema2pojo(Gradle 플러그인)로 생성한다. 생성 위치는 `build/generated`이고 커밋하지 않는다.
  2. networknt json-schema-validator로 수신 메시지를 검증한다.
  3. 계약 테스트: `packages/protocol/samples/valid/**`는 역직렬화와 검증을 통과하고, `invalid/**`는 실패해야 한다.
- **DoD:** 계약 테스트 통과. 스키마를 바꾸면 TS와 Java가 같이 깨지는지 확인한다(일부러 필드를 바꿔 보고 되돌림).

### T5.3 방과 인증

- [ ] 완료
- **선행:** T5.2
- **목표:** D§15.2의 "만든 사람 = owner" 모델을 구현한다.
- **요구사항:**
  1. 엔드포인트:
     - `POST /api/v1/rooms`: 생성 정책 검사 → `{ code, ownerToken, recoveryCode, instructorInviteCode }`
     - `POST /api/v1/rooms/{code}/join`: 학생
     - `POST /api/v1/rooms/{code}/instructors`: 초대 코드로 공동 강사 입장
     - `POST /api/v1/rooms/{code}/instructors/invite`: owner가 초대 코드 재발급(이전 코드 무효)
     - `DELETE /api/v1/rooms/{code}/instructors/{id}`: owner가 공동 강사 내보내기
     - `POST /api/v1/rooms/{code}/recover { recoveryCode }`: 새 ownerToken 발급, 이전 ownerToken 무효
     - `POST /api/v1/rooms/{code}/close`: owner
     - `GET /api/v1/rooms/{code}`: owner와 instructor
  2. 인가: 역할별 허용 표를 한 곳(`RoomPermission`)에 정의하고, 컨트롤러는 그 표만 참조한다. 표 자체를 테스트한다.
  3. 토큰, 초대 코드, 복구 코드는 전부 해시로 저장한다. 비교는 상수 시간으로 한다. 원문은 응답에서만 한 번 나간다.
  4. 생성 정책: `passcode`면 비밀번호를 상수 시간으로 비교한다. `open`이면 IP당 시간당 5개로 제한한다. 방 레코드에 `aiEnabled`(D§15.2 규칙)를 저장한다.
  5. 방 상태 `open` | `closed`. `ROOM_IDLE_HOURS` 동안 활동이 없으면 스케줄러가 닫는다. 닫힌 방의 모든 토큰은 401.
  6. 입장과 복구 요청은 IP당 분당 10회로 제한한다. 복구 코드를 5회 틀리면 그 방의 복구를 1시간 잠근다.
  7. 응답 바디에 토큰이 있는 엔드포인트는 `Cache-Control: no-store`. 요청과 응답 로그에서 토큰 필드를 마스킹한다.
- **테스트:** MockMvc와 Testcontainers. 정책별 생성(비밀번호 맞음/틀림/없음, open 제한), 역할별 허용·거부 표 전체, 초대 재발급 후 이전 코드 거부, 복구 후 이전 owner 토큰 거부, 복구 잠금, 유휴 종료, 닫힌 방 입장 거부, 로그 마스킹
- **DoD:** 테스트 통과.

### T5.4 WebSocket 수집과 전달

- [ ] 완료
- **선행:** T5.3
- **요구사항:** D§15.3.
  - 첫 메시지 인증: 5초 타임아웃, `auth.ok { role, room, studentId? }` / `auth.error`. 인증 전 다른 메시지는 버리고 연결을 끊는다. URL 쿼리 토큰은 받지 않는다.
  - 검증 → 중복 제거(id unique) → 저장 → ack → 프로젝션 갱신 → 강사 세션에 전달
  - 강사 명령 라우팅(대상: 학생 ID 목록 또는 `*`)
  - 송신 버퍼 상한
  - 연결 수 메트릭
- **테스트:** 통합 테스트(실제 WebSocket 클라이언트): 학생 2명 + 강사 1명. 이벤트가 강사에게 도착하고, 중복은 한 번만 저장되며, 명령이 대상에게만 간다. 잘못된 메시지는 거부되고 연결은 유지된다.
- **DoD:** 테스트 통과, T4.7 실서버 수동 확인.

### T5.5 이벤트 저장과 집계

- [ ] 완료
- **선행:** T5.4
- **요구사항:** D§15.4의 모든 프로젝션(owner와 instructor가 보낸 학생 이벤트는 집계에서 제외), 재시작 후 재생으로 복구, 대시보드 스냅샷과 변경분 API(WS 푸시 + `GET /api/v1/rooms/{code}/state`), 보존 기간 삭제 스케줄러
- **테스트:** 이벤트 시퀀스 → 기대 프로젝션(막힘 감지 경계값, 에러 정규화: 숫자, 따옴표 안 문자열, 줄 번호 제거), 재생 복구
- **DoD:** 테스트 통과.

### T5.6 AI 게이트웨이

- [ ] 완료
- **선행:** T5.3
- **목표:** D§11.7의 얇은 프록시를 만든다.
- **요구사항:**
  1. `POST /api/v1/ai/messages`(학생 토큰). 요청 스키마는 `packages/protocol/schema/ai.schema.json`에 추가하고 TS와 Java 둘 다 생성한다.
  2. 모델 별칭 매핑(`smart`/`fast` → 설정의 실제 모델 ID), 허용되지 않은 별칭은 400
  3. `max_tokens`를 `min(요청, 상한)`으로 자른다. system 크기 8KB, 전체 32KB 상한
  4. 호출 제한: (학생, 과제, 단계) 10분에 3회, 학생당 시간당 20회, 방 전체 일일 상한. 넘으면 429와 `retryAfter`
  5. provider 어댑터 인터페이스 `ChatModel`. 구현 1개(Anthropic Messages API)와 테스트용 가짜를 만든다. 실제 API 형식은 **작업 시점의 공식 문서로 확인**한다.
  6. 타임아웃 20초. provider 오류는 502와 일반 메시지로 바꾼다(키나 내부 정보는 노출하지 않음).
  7. 로그: 요청 메타데이터(학생, 과제, 단계, 프로필, 토큰 수, 지연)와 **응답 텍스트**(승격용)를 남긴다. 요청 본문(학생 코드)은 저장하지 않는다.
- **테스트:** 가짜 provider로 매핑, 상한, 제한, 오류 변환, 로그에 요청 본문이 없는지
- **DoD:** 테스트 통과. 실제 키로 1회 호출하는 건 사람 확인 항목이다.

### T5.7 힌트 뱅크와 내보내기

- [ ] 완료
- **선행:** T5.6
- **요구사항:**
  - `POST /api/v1/hintbank`(강사): AI 응답 로그 ID + 매칭 조건 + 단계 → 항목
  - `GET /api/v1/hintbank?course=&task=`
  - `GET /api/v1/hintbank/export?course=`: 과제별 `edu-live.yaml`의 `hints` 조각(YAML)
  - 텍스트 수정 가능(강사 검수)
  - (스트레치) 수업 중 오버레이 배포는 BACKLOG로
- **테스트:** 승격 → 내보내기 YAML이 CF§5.1 스키마(T3.2 검증기)를 통과하는지
- **DoD:** 테스트 통과.

### T5.8 (선택) Cloudflare Worker 게이트웨이

- [ ] 완료
- **선행:** T5.6
- **목표:** 서버 없이 AI만 쓰는 수업을 위한 같은 계약의 Worker를 만든다.
- **산출물:** `gateway-worker/`
- **요구사항:** T5.6의 1~4, 6을 따른다. 인증은 방 토큰 대신 강사가 만든 수업용 공유 토큰(만료일 포함, HMAC 서명)을 쓴다. 호출 제한은 Durable Object 또는 KV로 한다(선택을 기록). 키는 Worker secret에 둔다.
- **DoD:** T5.6의 계약 테스트 중 인증을 뺀 부분을 Worker에도 돌려 통과한다.

---

# Phase 6: 강사 대시보드

공통: Vite + TS + Preact, `dashboard/`, 빌드 결과를 서버의 static으로 복사(`./gradlew build`가 대시보드 빌드를 포함). 모든 원격 텍스트는 DOMPurify를 거치고, 모든 학생 코드 렌더링은 sandbox iframe(allow-scripts만)에서 한다.

### T6.1 골격과 로그인

- [ ] 완료
- **요구사항:**
  1. 진입 경로 4가지:
     - URL fragment(`#room=…&token=…`): 읽은 뒤 `history.replaceState`로 fragment 삭제 → sessionStorage
     - "새 수업 만들기" 폼(T5.3 생성, 복구 코드 한 번 표시)
     - "공동 강사로 들어가기"(방 코드 + 초대 코드)
     - "복구"(방 코드 + 복구 코드)
  2. `/ws/instructor` 연결과 첫 메시지 인증(D§15.3)
  3. owner 전용 UI: 초대 코드 보기·재발급, 공동 강사 목록·내보내기, 방 닫기. instructor에게는 숨긴다(서버도 거부).
  4. 상태 스냅샷과 변경분을 반영하는 스토어, 연결 상태 표시
- **DoD:** 방을 만들고 학생(가짜 클라이언트)이 들어오면 목록에 보인다.

### T6.2 상황판

- [ ] 완료
- **요구사항:** D§16의 1번. 학생 30명 × 과제 10개에서 2초 갱신이 부드러워야 한다(가상화는 필요할 때만). 막힘 정렬, 학생을 누르면 상세(과제별 시도, 도움 단계, 최근 에러, 스냅샷 보기)
- **DoD:** 부하 스크립트(T7.1의 시뮬레이터 초기 버전)로 30명을 띄워 수동 확인한다.

### T6.3 에러 집계

- [ ] 완료
- **요구사항:** D§16의 2번. 과제 선택 → 실패 테스트 비율 막대, 런타임 에러 그룹 → 학생 목록 → "이 학생들에게 힌트 보내기" 바로가기(T6.5)
- **DoD:** 시뮬레이터 데이터로 확인한다.

### T6.4 손들기 대기열과 코드 보기

- [ ] 완료
- **요구사항:** D§16의 3번. 시간순 대기열, 스냅샷 파일 탭(가벼운 구문 강조, 무거운 에디터는 넣지 않음), sandbox 미리보기, "해결" → `cmd.hand.resolved`
- **DoD:** 실제 확장(T4.8)에서 손들기 → 대시보드에 표시 → 해결까지 수동 확인.

### T6.5 수업 제어

- [ ] 완료
- **요구사항:** D§16의 4번. 대상 선택(전체, 선택한 학생, 에러 그룹), 공지와 힌트는 로케일별 입력(기본 en, 선택해서 추가), follow-me(과제, 파일, 줄)
- **DoD:** 확장에서 각 명령을 받는 것까지 수동 확인.

### T6.6 도움 통계와 승격

- [ ] 완료
- **요구사항:** D§16의 5번. 과제별 단계 사용 막대, AI 응답 로그 목록(필터: 과제, 단계, 검증 실패 여부), 승격 폼(매칭 조건 선택, 텍스트 수정), 내보내기 다운로드
- **DoD:** 승격 → 내보내기 → 강의 팩에 붙여넣기 → validate 통과까지 확인.

### T6.7 갤러리

- [ ] 완료
- **요구사항:** D§16의 6번. `galleryConsent`가 true인 학생만 보여 준다. 썸네일은 축소된 sandbox iframe(`transform: scale`)이고, 크게 띄우기, 익명 토글(이름을 "Student 1…"로)이 있다. 한 화면에 iframe이 너무 많으면 화면에 보이는 것만 로드한다(IntersectionObserver).
- **DoD:** 30개 스냅샷에서 CPU throttle 4x로도 스크롤이 쓸 만하다(QA 기록).

---

# Phase 7: 통합과 현장 준비

### T7.1 시뮬레이터와 E2E

- [ ] 완료
- **요구사항:** `tools/simulate-class.ts`: N명의 가짜 학생이 이벤트를 현실적인 패턴으로 보낸다(채점 실패와 성공, 막힘, 도움 요청, 손들기). 서버와 대시보드를 대상으로 30명, 60분을 압축해 돌린다. 이벤트 도착 지연 p95 < 2초, 서버 메모리, 대시보드 프레임 드롭을 측정해 기록한다.
- **DoD:** 측정 결과가 `docs/PERF.md`에 있다.

### T7.2 LAN 모드와 오프라인 리허설

- [ ] 완료
- **요구사항:** D§15.5의 절차를 문서화하고 실제로 해 본다(강사 노트북 + 학생 PC 2대 이상, 공유기 하나). 인터넷을 끊은 상태에서 채점, 정적 힌트, 따라치기, 대시보드가 동작하고 AI만 실패 안내가 나오는지 확인한다.
- **DoD:** `docs/FIELD_CHECKLIST.md`에 절차와 결과가 있다(사람 확인).

### T7.3 현장 체크리스트와 개인정보 문서

- [ ] 완료
- **요구사항:**
  - `docs/FIELD_CHECKLIST.md`: 사전 설치(오프라인 vsix 포함), 강의 팩 배포, 서버 기동, 방 생성, 프로젝터, 문제 대응표(연결 안 됨, 채점 안 됨, 미리보기 빈 화면)
  - `docs/PRIVACY.md`: 수집 항목, 보존 기간, AI로 나가는 데이터, 사용하는 LLM API의 데이터 정책(작업 시점에 확인한 링크와 날짜), 학생과 보호자 안내문 초안(en, ko)
- **DoD:** 사람 검토를 거친다.
