# 강의 팩 포맷

edu-live 강의 팩의 원본 명세다. 확장의 강의 로더, 서버의 AI 튜터, `edu-live validate`, `edu-live pack`, 이 스킬의 검사 스크립트가 모두 이 문서를 따른다. 포맷을 바꾸려면 이 문서부터 고치고, 확장과 서버도 같이 고쳐야 한다.

목차

1. 공통: 구조, ID, 파생 값, 표기
2. `course.yaml`
3. `glossary.yaml`
4. `lesson.yaml`
5. `instructor.md`
6. `task.yaml`
7. `task.md`
8. `start/`, `solution/`, `carry`
9. `tests.js`
10. `hints.yaml`
11. `polls/<id>.yaml`
12. 학생용 팩과 전체 팩
13. 힌트 규칙 선택
14. 검사와 불변식

---

## 1. 공통

### 1.1 구조

```
courses/<course-id>/
  course.yaml
  glossary.yaml
  polls/<poll-id>.yaml
  <lesson-dir>/
    lesson.yaml
    instructor.md
    <item-dir>/
      task.yaml
      task.md                 # choice에서는 선택
      images/                 # 선택
      start/                  # closed, open
      solution/               # closed, open
      tests.js                # closed, open
      hints.yaml              # closed, open
```

- 파일은 UTF-8, 줄바꿈은 LF.
- 레슨과 항목 폴더 이름은 `NN-slug`(두 자리 번호, 영어 소문자, 하이픈)다. 번호는 사람이 보기 위한 것이고, 순서는 `course.yaml`의 `lessons`와 `lesson.yaml`의 `items`가 정한다.

### 1.2 ID

| ID | 모양 | 쓰이는 곳 |
|---|---|---|
| 항목 ID | `<lesson-dir>/<item-dir>` | 이벤트, 진행 상태, 대시보드 집계 |
| 테스트 ID | `tests.js`의 첫 인자, 영어 snake_case, 항목 안에서 유일 | 채점 결과, `hints.yaml`, 집계 |
| 절 ID | `task.md`의 `##` 제목을 slug로 만든 것 | "어려워요" 버튼과 집계 |
| 퀴즈 ID | `polls/` 파일 이름 = `id` 필드, 강의 안에서 유일 | 대시보드, 이벤트 |
| 용어 | `glossary.yaml`의 `term`, 강의 안에서 유일 | `introduces`, `uses`, AI 튜터 |

`course.yaml`의 `status`가 `live`면 위 ID들을 바꾸지 않는다(불변식 I11).

### 1.3 파생 값

검사와 AI 튜터가 쓰는 값이다. 파일에 적지 않고 계산한다.

- **전체 순서:** `course.yaml`의 `lessons` 순서대로, 각 레슨 안에서 `items` 순서대로 늘어놓은 항목 목록.
- **실습:** `kind`가 `closed`나 `open`인 항목.
- **prev(t):** 전체 순서에서 t 바로 앞에 있는 실습. 사이의 이론과 객관식은 건너뛴다. 레슨 경계도 넘는다.
- **L(t), 배운 개념:** 전체 순서에서 t보다 앞에 있는 모든 항목의 `introduces`를 합친 집합.
- **P(t), 프로젝트 상태:** prev(t)의 `solution/`.
- **정답에만 있는 줄:** 한 실습에서 `solution/` 파일들의 줄 중, 같은 실습의 `start/` 파일 어디에도 없고, 공백을 하나로 줄이고 앞뒤를 자른 모양이 다음 둘 중 하나인 줄. 정답 유출 검사(I7)의 기준이고, 서버도 AI 답을 같은 기준으로 검사한다.
  - 12자 이상인 줄
  - 길이와 상관없이 CSS 선언 한 줄(`property: 값;`, 예: `color: red;`). CSS의 답은 선언 하나라서 짧다.

  대조할 때는 낱말 중간에서 시작하는 일치는 세지 않는다. `color: red;`는 `background-color: red;` 안에 있다고 보지 않는다.

### 1.4 표기

아래 필드 표의 "언어" 칸:

- **학생:** `course.yaml`의 `language`로 쓴다. 학생에게 보인다.
- **작성자:** 한국어로 쓴다. 강사, 작성자, AI 튜터만 읽는다.
- **코드:** 언어와 상관없는 식별자나 값.

## 2. `course.yaml`

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `id` | string | O | 코드 | 영어 소문자, 숫자, 하이픈 |
| `version` | string | O | 코드 | semver. 고치면 올린다. 서버와 학생 팩의 버전 비교에 쓴다 |
| `status` | `draft` \| `live` | O | 코드 | `live`면 ID를 바꾸지 않는다 |
| `title` | string | O | 학생 | |
| `language` | string | O | 코드 | 학생 언어 코드(예: `vi`). 7.1절의 고정 제목 표에 있는 언어여야 한다 |
| `audience` | string | O | 작성자 | 학생 설명: 나이대, 프로그래밍 경험, 언어 능력, 수업 환경. AI 튜터의 페르소나에도 들어간다 |
| `project.title` | string | O | 학생 | 실습이 이어 가는 결과물의 이름 |
| `project.about` | string | O | 작성자 | 결과물이 레슨마다 어떻게 자라는지 |
| `gate.checks_between_levels` | int ≥ 0 | | 코드 | 힌트 단계 사이에 필요한 채점 횟수. 기본 1 |
| `lessons` | string[] | O | 코드 | 쓴 레슨의 폴더 이름, 순서대로. 실제로 있는 폴더만 |
| `outline` | Outline[] | | 작성자 | 강의 전체의 레슨 계획. 아직 쓰지 않은 레슨도 들어간다. `plan-course`가 쓰고 `write-lesson`이 읽는다 |

**Outline**

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `lesson` | string | O | 코드 | 레슨 폴더 이름(쓰기 전이면 쓸 이름) |
| `topic` | string | O | 작성자 | 레슨에서 다룰 것 한 줄 |
| `concepts` | string[] | | 작성자 | 새로 가르칠 개념(용어집 `term`이나, 아직 없으면 영어 용어) |
| `project` | string | | 작성자 | 프로젝트에 더할 것 |
| `minutes` | int | | 코드 | 수업 시간 |

**`version` 올리는 법:** 레슨이나 항목을 더하면 minor, 이미 있는 내용을 고치면 patch, ID를 바꾸거나 포맷이 바뀌면 major를 올린다.

## 3. `glossary.yaml`

항목의 목록이다.

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `term` | string | O | 코드 | 영어 용어. 강의 안에서 유일. `introduces`와 `uses`가 이 값을 가리킨다 |
| `text` | string | O | 학생 | 학생 언어 표현. 강의 전체에서 이 표현만 쓴다 |
| `note` | string | | 작성자 | 뜻과 범위. AI 튜터도 읽는다 |

개념이 아닌 일반 용어(예: 브라우저, 미리보기)도 실을 수 있다. 개념은 모두 실어야 한다.

## 4. `lesson.yaml`

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `title` | string | O | 학생 | |
| `goals` | string[] | O | 학생 | 2~4개. 레슨이 끝나면 학생이 할 수 있게 되는 것. 레슨 시작 화면에 보인다 |
| `items` | string[] | O | 코드 | 항목 폴더 이름, 순서대로 |
| `polls` | {`id`, `after`}[] | | 코드 | `after`는 이 레슨의 항목 폴더 이름. 대시보드가 그 항목 뒤에 띄우라고 알려 준다 |

레슨의 새 개념은 `items`의 `introduces`를 합친 것이다. 따로 적지 않는다.

## 5. `instructor.md`

강사 노트. 작성자 언어. 학생용 팩에는 들어가지 않는다. 다음 절을 둔다.

```markdown
# 레슨 N: 제목 — 강사 노트
(레슨 소개 2~3줄)
## 흐름          (표: 시간, 항목, 할 일)
## 항목 요약      (항목마다 2~3줄: 학생이 읽는 것, 테스트가 보는 것)
## 시연
## 자주 막히는 곳 (표: 증상, 원인, 해 줄 말)
## 퀴즈          (퀴즈마다: 언제, 오답이 많으면 무엇을 짚을지)
## 다음으로 미룬 것 (학생에게 "나중에 배운다"고 한 것과 어디서 그렇게 말했는지. 없으면 "없음")
```

"다음으로 미룬 것"은 다음 레슨을 쓸 때 읽는 인수인계다. 앞 레슨에서 미룬 것을 이 레슨이 다뤘으면 여기서 지우지 말고, 다룬 레슨에서 "앞에서 미룬 것 중 다룬 것"으로 한 줄 적는다.

## 6. `task.yaml`

### 6.1 공통

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `kind` | `theory` \| `closed` \| `open` \| `choice` | O | 코드 | |
| `title` | string | O | 학생 | |
| `introduces` | string[] | `theory`는 O | 코드 | 이 항목이 처음 가르치는 개념(용어집의 `term`). 이론은 핵심 개념과 그 첫 예를 합쳐 3개 이하 |
| `uses` | string[] | `theory` 외에는 O | 코드 | 이 항목이 쓰는 개념. L(t) ∪ `introduces` 안에 있어야 한다(I1) |

### 6.2 `theory`

공통 필드만 있다. 폴더에는 `task.yaml`, `task.md`가 있다. 채점이 없고, 학생이 "다 읽었어요"를 누르면 끝난다.

### 6.3 `closed`, `open`

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `entry` | string | O | 코드 | 미리보기와 채점이 여는 HTML 파일. `files`에 있어야 한다 |
| `files` | string[] | O | 코드 | 학생에게 보이는 파일. 하위 폴더 경로도 된다(`images/cafe.svg`). `start/`와 `solution/`에 모두 있어야 한다 |
| `carry` | `previous` | | 코드 | 8절 |
| `timeout_ms` | int | | 코드 | 채점 전체 시간 제한. 기본 3000 |
| `ai.objectives` | string | O | 작성자 | 이 과제가 가르치는 것. AI 튜터의 근거 |
| `ai.spoilers` | string[] | O | 학생 또는 코드 | L1 힌트에 나오면 답이 되는 말. 비어 있을 수 있다. `references/hints.md` 5절 |

폴더에는 `task.yaml`, `task.md`, `start/`, `solution/`, `tests.js`, `hints.yaml`이 있다.

`open`은 내용을 학생에게 맡기는 과제다. 테스트는 구조 요구사항만 보고, `solution/`은 예시 답 하나다. 그래도 모든 테스트를 통과해야 한다(I2).

### 6.4 `choice`

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `question` | string (Markdown) | O | 학생 | 코드 조각 가능 |
| `options` | string[] | O | 학생 | 2~5개 |
| `answer` | int \| int[] | O | 코드 | 0부터. `multiple`이면 목록 |
| `multiple` | bool | | 코드 | 기본 false |
| `explain` | string | O | 학생 | 답한 뒤 보여 준다. 한두 문장 |

`task.md`는 선택이다(문제 앞에 읽을 짧은 글).

## 7. `task.md`

CommonMark와 GFM 표를 쓴다. 확장이 HTML로 바꿔 Task Panel에 보여 준다.

### 7.1 절

- 제목(`#`)은 쓰지 않는다. 제목은 `task.yaml`의 `title`에서 온다. 본문은 도입 문단으로 시작한다.
- `##`로 절을 나눈다. 절마다 "어려워요" 버튼이 붙는다. `###`는 절 안의 소제목이고 버튼이 붙지 않는다.
- 역할이 정해진 절은 아래 표의 제목을 그대로 쓴다. 확장과 검사기가 이 제목으로 절을 찾는다. 새 언어를 쓰려면 이 표에 열을 더하고, 확장의 화면 문구도 같이 준비해야 한다.

| 역할 | 어디에 | `vi` |
|---|---|---|
| 요구사항 | 실습 (필수) | `Yêu cầu` |
| 기대 결과 | 실습 (필수) | `Kết quả mong đợi` |
| 정리 | 이론 (마지막 절, 필수) | `Tóm tắt` |

- 요구사항 절은 `- ` 목록 하나로만 이루어지고, 항목은 테스트 제목과 같은 문장이며 순서도 같다(I4).

### 7.2 미리보기 블록

코드 블록의 정보 문자열로 정한다.

| 정보 문자열 | 보이는 것 |
|---|---|
| `html preview` | 코드와 그 아래 결과 |
| `html result` | 결과만. 코드는 숨긴다. 실습의 기대 결과에 쓴다 |
| `css preview` | 코드. 같은 절의 바로 앞 `html preview`나 `html result` 블록에 스타일로 붙어 그 결과를 바꾼다 |
| `js preview` | 코드. 같은 절의 바로 앞 HTML 블록에 스크립트로 붙는다. 콘솔 출력이 결과 아래에 보인다 |
| 그 밖 (`html`, `css` 등) | 코드만 |

- 결과는 sandbox iframe에 그린다. 외부 네트워크는 쓸 수 없다.
- HTML 블록은 조각(`<p>…</p>`)이어도 되고 전체 문서(`<!DOCTYPE html>`부터)여도 된다.
- 결과 위에는 탭 모양 막대가 있고 문서의 `<title>`을 보여 준다(없으면 비어 있다). 결과 아래에는 콘솔 출력이 보인다. 학생 작업의 미리보기 패널도 같다. 그래서 탭 이름이나 콘솔 출력도 `html result` 블록으로 기대 결과를 보일 수 있다.
- 상대 경로(그림, `css preview`가 아닌 외부 CSS 등)는 항목 폴더를 기준으로 찾고, 실습에서는 못 찾으면 그 실습의 `start/`에서 찾는다. 그래서 실습 설명의 기대 결과는 시작 파일에 든 그림을 그대로 쓸 수 있고, 같은 그림을 항목 폴더에 또 둘 필요가 없다. 이론의 그림은 항목 폴더의 `images/`에 둔다.

### 7.3 알림 상자

인용문의 첫 단어를 굵게 쓰고 쌍점을 붙인다. 확장이 이 단어로 상자 모양을 고른다.

| 종류 | `vi` |
|---|---|
| 주의 | `> **Lưu ý:** …` |
| 해 보기 | `> **Thử xem:** …` |

### 7.4 실습 설명의 구성

```markdown
(도입: 프로젝트에서 이번에 무엇을 더하는지 1~2문장, 어디에 쓰면 되는지)

## <요구사항 제목>
- (테스트 제목과 같은 문장, 테스트 순서대로)

## <기대 결과 제목>
(html result 블록이나 그림. 학생 내용은 달라도 된다는 한 줄)
```

`html result` 블록의 이름과 문장은 정답과 다르게 쓴다. 정답에만 있는 줄이 설명에 들어가면 안 되기 때문이다(I7).

## 8. `start/`, `solution/`, `carry`

- `start/`는 학생 작업 폴더로 복사되는 시작 파일, `solution/`은 정답이다. 두 폴더의 파일 목록은 같다. 학생이 새로 만들어야 하는 파일은 `start/`에 빈 파일(주석 한 줄)로 둔다.
- 그림 같은 바이너리 파일도 `files`에 넣으면 작업 폴더로 복사되고, 러너가 미리보기와 채점에 쓴다.
- `solution/`은 학생용 팩에 들어가지 않는다.

**`carry: previous`**

- 확장은 prev(t)의 학생 작업 파일을 복사해서 이 과제를 시작한다. 학생이 prev(t)를 통과하지 못했으면 "내 코드로 계속"과 "앞 과제를 끝낸 상태로 시작" 중에서 고르게 하고, 뒤쪽은 이 과제의 `start/`를 쓴다.
- 그래서 `carry` 과제의 `start/`는 P(t)(prev(t)의 `solution/`)와 같은 파일에 대해 내용이 같다. `start/`에만 있는 파일은 새로 더해진다(I8).
- 테스트는 이번에 더한 것만 본다. 앞 과제를 정답과 다르게 풀었어도 이번 과제를 통과할 수 있어야 한다.

## 9. `tests.js`

계약과 API는 `references/tests.md`에 있다. 포맷 쪽 규칙:

- `test(id, title, fn)`. `id`는 1.2절, `title`은 학생 언어이고 요구사항 문장과 같다.
- 실습 하나에 2~4개(I13).

## 10. `hints.yaml`

규칙의 목록이다. 쓰는 법은 `references/hints.md`에 있다.

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `when.failing` | string[] | `when.error`와 둘 중 하나 | 코드 | 테스트 ID |
| `when.error` | string | `when.failing`과 둘 중 하나 | 코드 | 런타임 에러 메시지에 대한 정규식 |
| `mistakes` | (string \| Mistake)[] | O | 작성자 | 흔한 실수. AI 튜터와 강사가 읽는다 |
| `l1` | string | O | 학생 | 방향. AI가 없을 때 학생에게 그대로 보인다 |
| `l2` | string (Markdown) | O | 학생 | 핵심. 코드가 있으면 3줄 이하이고 `___`를 포함한다 |
| `l3.file` | string | | 코드 | 따라치기할 파일. `files`에 있어야 한다 |
| `l3.at` | string | `l3`가 있으면 O | 코드 | 학생 파일에서 이 문자열이 처음 나오는 줄의 다음 줄에서 따라치기를 시작한다. `start/`의 그 파일에 있어야 한다 |
| `l3.code` | string | `l3`가 있으면 O | 코드 + 학생 | 따라 칠 코드. `{{설명}}`은 학생이 아무 내용이나 쓰는 자리이고, 설명은 학생 언어로 쓴다 |

**Mistake**

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `text` | string | O | 작성자 | 학생 코드에서 보이는 모습과 그 결과 |
| `apply` | {`file`, `find`, `replace`}[] | | 코드 | 이 실수를 정답에 재현하는 편집. 앞에서부터 차례로, 각 `find`의 첫 번째 위치를 바꾼다. `find`는 그 시점의 파일에 있어야 한다. 검사기가 I6을 확인하는 데 쓴다 |

AI 튜터가 단계별로 받는 필드:

| 필드 | L1 | L2 | 학생에게 그대로 보이는 경우 |
|---|---|---|---|
| `l1` | O | O | AI가 안 될 때 L1 |
| `l2` | X | O | AI가 안 될 때 L2 |
| `mistakes[].text` | X | O | 보이지 않음 |
| `l3` | X | X | 따라치기 |

## 11. `polls/<id>.yaml`

| 필드 | 타입 | 필수 | 언어 | 제약과 쓰임 |
|---|---|---|---|---|
| `id` | string | O | 코드 | 파일 이름과 같다 |
| `question` | string (Markdown) | O | 학생 | |
| `options` | string[] | O | 학생 | 2~5개. O/X 문제는 학생 언어의 "맞다", "틀리다" 두 개 |
| `answer` | int | O | 코드 | 0부터 |
| `explain` | string | O | 학생 | 마감 후 정답과 같이 보인다 |
| `time_limit_sec` | int | | 코드 | |

## 12. 학생용 팩과 전체 팩

| 팩 | 만드는 법 | 들어가는 것 | 누가 여나 |
|---|---|---|---|
| 전체 | 강의 팩 폴더 그대로 | 전부 | 강사 VS Code, 서버(방을 만들 때 업로드) |
| 학생용 | `edu-live pack courses/<id>` | `solution/`과 `instructor.md`를 뺀 전부 | 학생 VS Code |

## 13. 힌트 규칙 선택

학생 코드의 채점 결과가 나왔을 때 어느 규칙을 쓸지는 다음 순서로 정한다. 확장(AI가 없을 때), 서버(AI 튜터의 근거), 검사기(I6)가 모두 이 순서를 쓴다.

1. 런타임 에러가 있으면, `when.error`가 그 메시지에 맞는 규칙 중 파일에서 가장 위의 것.
2. 그렇지 않으면, 실패한 테스트(결과가 `fail`, `error`, `timeout`인 것) 중 `tests.js`에서 가장 앞에 정의된 테스트 f를 잡고, `when.failing`에 f가 든 규칙 중 파일에서 가장 위의 것.
3. 둘 다 없으면 규칙 없음. 모든 테스트가 어떤 규칙에 들어 있다면(I5) 실패가 있을 때 이 경우는 생기지 않는다.

그래서 테스트 순서가 힌트 우선순위다. 더 기초적인 문제를 보는 테스트를 앞에 둔다.

## 14. 검사와 불변식

불변식(I1~I13)의 정의는 `SKILL.md` 5절에 있다. 각 도구가 기계로 확인하는 범위:

| 도구 | 확인하는 불변식 |
|---|---|
| `scripts/check_pack.py` | 스키마와 참조, I1(`uses`), I4, I5, I7(이론과 같은 레슨 실습의 정답 대조 포함), I8(파일 내용), I9(`introduces`, `uses`), I10(학생 필드의 한글), I13(개수), 강사 노트의 필수 절 |
| `scripts/run_tests.js --browser` | I2, I3, I6(`apply`가 있는 실수). headless Chrome/Edge에서 돌려 SKIP이 없다 |
| `scripts/run_tests.js`(jsdom) | 위와 같다. 그림 로딩은 흉내 내고, `css()`/`rect()`를 부르는 테스트는 SKIP |
| `edu-live validate` (확장 개발 후) | 위 전부. 테스트는 실제 브라우저 러너로 돌린다 |
