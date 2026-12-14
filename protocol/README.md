# edu-live 수업 프로토콜 (M2)

확장(학생 VS Code), 서버(`server/`), 강사 대시보드(`dashboard/`)가 같이 지키는 계약이다. 설계는 `DESIGN.md` v0.1 8절·15절과
`DESIGN-v0.2-proposal.md` 5절·7절을 따르고, 이 문서가 실제로 구현한 모양이다. 바꾸면 세 곳과 `samples/`를 같이 고친다.

- 모든 본문은 JSON(UTF-8)이다. 시각은 ISO-8601 UTC 문자열이다.
- 과제 ID는 `<레슨 폴더>/<항목 폴더>`(예: `01-first-page/02-cafe-name`), 테스트 ID와 절 ID는 강의 팩 포맷 1.2절을 따른다.
- 토큰은 무작위 32바이트(base64url)이고 서버에는 SHA-256 해시만 남는다. 토큰은 URL 쿼리에 넣지 않는다.

## 1. REST

인증이 필요한 요청은 `Authorization: Bearer <토큰>`을 붙인다. 오류 본문은 `{ "reason": "<코드>", "detail"?: "…" }`이다.

| 메서드와 경로 | 누가 | 요청 | 응답 |
|---|---|---|---|
| `GET /api/v1/health` | 누구나 | | `{ ok, ai, policy }`. `ai`는 서버에 Claude 키가 있는지 |
| `GET /api/v1/packs/{courseId}/{version}` | 누구나 | | 200 `{ courseId, version }` 또는 404 |
| `POST /api/v1/packs` | 팀 | multipart: `pack`(전체 강의 팩 zip), `passcode` | 201 새로 저장, 200 이미 있음: `{ courseId, version, created }` |
| `POST /api/v1/rooms` | 팀 | `{ title, courseId, courseVersion, ownerName, passcode }` | 201 `{ code, ownerToken, recoveryCode, instructorInviteCode, aiEnabled }` |
| `POST /api/v1/rooms/{code}/join` | 학생 | `{ displayName, seat, clientVersion, courseId, courseVersion }` | `{ studentId, token, title, courseMatches, aiModes }` |
| `POST /api/v1/rooms/{code}/instructors` | 공동 강사 | `{ inviteCode, name }` | `{ token }` |
| `POST /api/v1/rooms/{code}/recover` | 강사 | `{ recoveryCode }` | `{ ownerToken }` |
| `POST /api/v1/rooms/{code}/invite` | owner | | `{ instructorInviteCode }` (이전 코드는 무효) |
| `POST /api/v1/rooms/{code}/close` | owner | | 204 |
| `GET /api/v1/rooms/{code}/signals.csv` | 강사 | | CSV `course,version,item,target,signal,value` (확장의 신호 CSV와 같은 열) |
| `GET /api/v1/rooms/{code}/students/{studentId}/code` | 강사 | | 최근 코드 스냅샷 `{ taskId, files: [{ path, content }], reason, at }` 또는 404 |
| `POST /api/v1/tutor` | 학생 | 3절 | 3절 |

- 팀 권한: `ROOM_CREATE_POLICY=passcode`면 `passcode`가 `ROOM_CREATE_PASSCODE`와 같아야 한다(아니면 401 `passcode`). `open`이면 받지 않고 IP당 시간당 5개로 제한한다(429 `rate`).
- 강의 팩 zip: 강의 폴더의 내용(`course.yaml`이 있는 폴더)을 그대로 담는다. 맨 위에 폴더 하나로 감싸도 된다. 정답(`solution/`)이 들어 있어야 한다.
- 방 코드는 `23456789ABCDEFGHJKMNPQRSTUVWXYZ` 중 6자다. 방 오류: 404 `room_not_found`, 410 `room_closed`.
- 코드 오류: 복구 코드가 틀리면 401 `recovery`, 초대 코드가 틀리면 401 `invite`, 토큰이 없거나 죽었으면 401 `unauthorized`,
  다른 방이거나 권한이 모자라면 403 `forbidden`.
- 학생 입장: `courseMatches`가 false면 학생이 연 강의 팩의 id나 version이 방과 다르다. 확장은 경고를 띄운다.

## 2. WebSocket

엔드포인트는 `/ws/student`, `/ws/instructor`다. 연결한 뒤 첫 메시지로 `{ "type": "auth", "token": "…" }`를 보낸다.
서버는 `{ "type": "auth.ok", "role": "student"|"owner"|"instructor", "room": "K7PQ2M", "studentId"?: "s_…" }`나
`{ "type": "auth.error", "reason": "…" }`로 답한다. 5초 안에 인증하지 않으면 끊는다.

### 2.1 학생 → 서버: 이벤트

```jsonc
{ "v": 1, "id": "uuid", "type": "check.completed", "ts": "2026-12-14T08:00:00.000Z", "payload": { } }
```

- 방과 학생은 인증에서 정해지므로 envelope에 넣지 않는다.
- 서버는 저장한 뒤 `{ "type": "ack", "id": "…" }`를 보낸다. 같은 `id`는 한 번만 저장한다. 확장은 ack를 받은 것만 큐에서 지운다.

| type | payload | 언제 |
|---|---|---|
| `session.joined` | `clientVersion` | 연결(재연결 포함)할 때마다 |
| `task.opened` | `taskId` | 과제를 열 때 |
| `task.status` | `taskId`, `status`(`new`\|`passed`\|`failed`\|`done`), `attempts` | 항목 상태가 바뀔 때(이론 읽음 포함) |
| `check.completed` | `taskId`, `attempt`, `passed`, `results`[{`id`,`status`}], `runtimeErrors`[{`message`,`line`?}] | 채점이 끝날 때 |
| `snapshot.code` | `taskId`, `files`[{`path`,`content`}](합계 200KB 이하), `reason`(`check`\|`hand`\|`request`) | 채점, 손들기, 강사 요청 |
| `hint.shown` | `taskId`, `level`, `source`(`static`\|`ai`\|`instructor`) | 학생이 힌트를 볼 때 |
| `section.reexplain` | `taskId`, `sectionId` | "어려워요"를 누를 때 (AI가 꺼져 있어도 보낸다) |
| `reaction.sent` | `kind`(`lost`\|`done`\|`too_fast`\|`too_slow`) | 리액션 |
| `hand.raised` | `taskId`?, `text`? | 손들기 (한 줄 질문 선택) |
| `hand.lowered` | | 손 내리기 |
| `heartbeat` | `taskId`? | 30초마다 |

### 2.2 서버 → 학생: 명령

`{ "type": "cmd.announce", "payload": { … } }` 모양이다.

| type | payload |
|---|---|
| `cmd.announce` | `text` |
| `cmd.hint.push` | `taskId`?, `text` |
| `cmd.unlock` | `taskId`(`*`면 전체), `levels`[1..3] |
| `cmd.hand.reply` | `text` |
| `cmd.hand.resolved` | |
| `cmd.ai.modes` | `enabled`: { `hint`, `error`, `reexplain`, `concept`, `review` } |
| `cmd.snapshot.request` | `taskId` |
| `cmd.follow` | `taskId` |

방이 닫히면(강사가 닫거나 `ROOM_IDLE_HOURS`) 서버는 학생과 강사 모두에게 `{ "type": "room.closed" }`를 보내고 연결을 끊는다.
토큰도 함께 죽으므로 확장은 저장한 학생 토큰을 지우고 혼자 하는 모드로 돌아간다.

### 2.3 강사 → 서버

서버는 받은 메시지가 틀렸으면 `{ "type": "error", "reason": "…" }`로 답한다(학생 쪽도 같다. 학생 이벤트의 오류에는 그 `id`가 붙는다).
제대로 받은 명령에는 따로 답하지 않는다. 연결이 없는 학생에게 보낸 명령은 버려진다(손들기 답장만 상태의 `lastReply`로 남는다).

| type | 필드 | 하는 일 |
|---|---|---|
| `send` | `target`: `{ "all": true }` 또는 `{ "students": ["s_…"] }`, `cmd`: 2.2의 명령 하나(`{ type, payload }`) | 학생에게 명령을 보낸다 |
| `hand.resolve` | `studentId` | 손들기를 해결로 바꾸고 그 학생에게 `cmd.hand.resolved` |
| `ai.modes` | `enabled`: { 모드: bool } | 방의 AI 모드 스위치를 바꾸고 학생 모두에게 `cmd.ai.modes` |

### 2.4 서버 → 강사: 상태

인증 직후와, 그 뒤 상태가 바뀔 때마다(초당 1번까지) 전체 상태를 보낸다. `samples/state.json`이 예다.

```jsonc
{ "type": "state", "state": {
  "serverTime": "2026-12-14T08:01:12Z",                             // 기다린 시간은 이 시각으로 잰다
  "room": { "code", "title", "courseId", "courseVersion", "aiEnabled", "aiModes": { … }, "closed" },
  "course": { "title", "language", "lessons": [ { "id", "title", "items": [ {
      "id", "title", "kind", "sections": [ { "id", "title" } ], "tests": [ { "id", "title" } ] } ] } ] },
  "students": [ {
    "id", "name", "seat", "online", "currentTask", "lastSeen",
    "hand": { "raisedAt", "taskId", "text" } | null,
    "lastReply": "강사가 마지막으로 보낸 답장" | null,
    "tasks": { "<taskId>": { "status", "attempts", "failing": [testId], "hintLevel", "hard", "stuck", "updatedAt" } }
  } ],
  "reactions": { "lost", "done", "too_fast", "too_slow" },          // 최근 2분
  "hard": { "<taskId>": { "<sectionId>": 횟수 } },
  "failures": { "<taskId>": { "<testId>": { "fails": 횟수, "students": 학생 수 } } },
  "aiLog": [ { "at", "studentId", "name", "taskId", "mode", "level", "ok", "note", "question", "sectionId", "text",
              "followupQuestion", "summaryKo", "validatorFailures": [] } ],
  "aiUsage": { "today", "limit" }
} }
```

- `stuck`: 같은 테스트가 3번 연속 실패했다.
- `hintLevel`: 그 과제에서 본 가장 높은 힌트 단계(정적, AI, 강사 힌트 모두).
- `aiLog`는 최근 100개, 새것이 앞이다. `question`은 개념 질문(concept), `sectionId`는 다시 설명(reexplain)일 때만 있다.
- `lastReply`는 학생이 다시 손을 들면 비워진다.

## 3. AI 튜터: `POST /api/v1/tutor`

```jsonc
{
  "requestId": "uuid",
  "taskId": "01-first-page/02-cafe-name",
  "mode": "hint",              // hint | error | reexplain | concept | review
  "level": 1,                  // hint일 때 1이나 2
  "sectionId": null,           // reexplain일 때
  "question": null,            // concept일 때 학생 질문
  "note": null,                // 선택: "어디서 막혔나요?" 한 줄
  "files": [ { "path": "index.html", "content": "…" } ],
  "check": { "failing": ["has_p"], "errors": [ { "message": "…", "line": 3 } ] },
  "console": ["…"]
}
```

| 상태 | 본문 | 확장이 할 일 |
|---|---|---|
| 200 | `{ "text", "followupQuestion": string \| null }` | 보여 주고 받은 힌트 기록에 넣는다 |
| 409 | `{ "reason": "order" }` | 앞 단계를 먼저 |
| 429 | `{ "reason": "rate", "retryAfterSec" }` | 기다리는 동안 정적 힌트 |
| 503 | `{ "reason": "ai_off" \| "ai_error", "mode" }` | 정적 힌트 |
| 422 | `{ "reason": "validation_failed" }` | 정적 힌트 |

- 서버는 강의 팩(정답 포함)에서 과제 자료, 힌트 가이드, 용어집을 골라 프롬프트를 만들고(v0.2 5.5절), Claude의 답을 검증한다(5.9절).
  실패하면 사유를 넣어 한 번 다시 부르고, 또 실패하면 422다.
- 처리 결과는 `ai.answered` 이벤트로 서버가 직접 저장하고 대시보드의 `aiLog`에 보낸다.
- 제한: 학생당 10초 쿨다운, 학생 × 과제 × 모드(× 단계) 10분에 3회, 방 하루 600회, 응답 15초(.env로 바꾼다).
