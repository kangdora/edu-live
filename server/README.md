# edu-live 수업 서버 (M2)

방, 학생 입장, 수업 이벤트(WebSocket), 강사 대시보드, AI 튜터를 맡는 Spring Boot 서버다. 설계는 `DESIGN.md` 15절,
`DESIGN-v0.2-proposal.md` 5절·7절, 접속과 권한은 `DESIGN-M2-access.md`, 주고받는 모양은 `protocol/README.md`에 있다.

## 띄우기

### docker compose (수업 현장, 권장)

```powershell
copy .env.example .env      # 저장소 루트에서. ANTHROPIC_API_KEY, ROOM_CREATE_PASSCODE, POSTGRES_PASSWORD를 채운다
docker compose up --build -d
```

서버와 대시보드는 `http://<이 PC의 IP>:8080`, 대시보드는 `/dashboard/`다. PostgreSQL 데이터와 올린 강의 팩은 compose 볼륨에 남는다.

### 개발 (서버만 따로)

```powershell
docker compose up -d db                        # PostgreSQL만 (호스트 포트 5433)
cd dashboard; npm install; npm run build; cd .. # 대시보드를 server/src/main/resources/static/dashboard 로
cd server; .\gradlew bootRun
```

설정은 환경 변수나 저장소 루트의 `.env`에서 읽는다(`application.yml`이 `../.env`를 가져온다). 환경 변수가 `.env`보다 앞선다.

## 테스트

```powershell
cd server; .\gradlew test
```

- `PackLoaderTest`, `PromptBuilderTest`, `OutputValidatorTest`: 실제 강의 팩(`courses/web-basics`)으로 팩 읽기, 정답 줄 규칙,
  모드별 프롬프트 자료(v0.2 5.5), 출력 검증(5.9)을 본다.
- `ServerIntegrationTest`: Docker로 PostgreSQL 17을 띄워 수업 하나를 처음부터 끝까지 돌린다. 팩 올리기, 방, 입장, 이벤트와
  ack(같은 id는 한 번), 상황판 상태, 튜터(순서 409, 검증 실패 422, 호출 제한 429, 모드 끄기 503), 공지, 손들기, 코드 보기,
  신호 CSV, 방 닫기. AI는 각본대로 답하는 가짜 모델이다. Docker가 켜져 있어야 한다.
- 실제 서버와 확장 코드로 하는 종단 확인은 `packages/extension`의 `npm run test:e2e`다(서버를 먼저 띄운다).

## 구조

| 패키지 | 하는 일 |
|---|---|
| `room` | 방 만들기, 입장, 공동 강사, 복구, 닫기. 토큰은 SHA-256 해시만 저장한다. 오래 쉰 방을 닫는 청소부 |
| `pack` | 전체 강의 팩(정답 포함) 업로드와 읽기. 정답에만 있는 줄, 절 ID, 테스트 순서를 확장·검사기와 같은 규칙으로 계산한다 |
| `event` | 학생 이벤트 검증, 한 번만 저장(id), 서버가 만드는 이벤트(`ai.answered`, `hand.resolved`, `hand.replied`) |
| `state` | 방마다 대시보드 상태를 메모리에 두고, 처음 쓸 때 이벤트를 다시 재생해 만든다. 바뀌면 초당 한 번 강사에게 보낸다. 신호 CSV |
| `ws` | `/ws/student`, `/ws/instructor`. 첫 메시지가 토큰이다 |
| `tutor` | `POST /api/v1/tutor`: 모드 스위치, 단계 순서, 호출 제한, 프롬프트 조립, Claude 호출(구조화 출력, 거절 시 서버 쪽 대체 모델), 출력 검증과 한 번 재시도, `ai.answered` 기록 |

## AI 튜터

- 모델은 `.env`의 `TUTOR_MODEL_SMART`(기본 `claude-sonnet-5-5`)다. 설계(v0.2 5.10)대로 모든 모드를 smart로 시작한다.
  `TUTOR_EFFORT`(기본 `low`)는 응답 시간을 15초 안에 두려는 값이다.
- 키는 `ANTHROPIC_API_KEY`이고, 비어 있으면 `ant auth login` 로그인을 찾는다. 둘 다 없으면 `/api/v1/health`의 `ai`가
  false이고 튜터는 503 `ai_off`로 답한다. 학생에게는 강의 팩의 정적 힌트가 나간다.
- 거절(refusal)되면 Claude API의 서버 쪽 대체(`fallbacks: "default"`)가 거절 종류에 맞는 모델로 다시 답한다. 그래도
  거절이면 검증 실패로 친다.
- 서버는 AI 요청 본문(학생 코드)을 저장하지 않는다. 답, 강사용 한국어 요약, 검증 실패 사유, 토큰 수, 걸린 시간만
  `ai.answered`로 남는다.
