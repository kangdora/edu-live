# 도메인: 웹 (HTML, CSS, JavaScript)

확장의 러너가 지원하는 도메인이다. 실습과 틀려 보기, `mistakes`, 테스트를 쓸 때 본다.

목차

1. 러너 환경
2. 실패 양상
3. 흔한 실수
4. 주제별 테스트 모양
5. 브라우저가 필요한 테스트
6. CSS를 처음 가르칠 때

---

## 1. 러너 환경

- 학생 파일은 sandbox iframe(`allow-scripts`만) 안에서 실행된다. 외부 네트워크는 쓸 수 없다. CDN, 웹 폰트, 외부 이미지 URL을 과제에 쓰지 않는다.
- `entry` HTML이 가리키는 작업 파일(`<link rel="stylesheet">`, `<script src>`, `<img src>`)은 러너가 문서 안에 넣어 준다. 그래서 그림은 `files`에 넣은 파일이면 보이고, 경로가 한 글자라도 다르면 안 보인다. 바이너리 대신 SVG를 쓰면 강의 팩을 텍스트로 관리할 수 있다. SVG에는 `width`와 `height`를 적는다. 없으면 브라우저에 따라 그림의 원래 크기(`naturalWidth`)가 0이 되어 로딩 테스트가 틀어진다.
- 미리보기 위에는 탭 모양 막대가 있어서 문서의 `<title>`이 보인다. 콘솔 출력은 결과 아래에 보인다(`format.md` 7.2절).
- `console.log`, 에러, 경고는 패널의 Console에 보이고, 에러는 `파일:줄`을 누르면 그 줄로 간다.
- 반복문에는 무한루프 방지 장치가 들어간다. 반복 10만 번이나 1초를 넘으면 "무한루프인가요?" 에러가 난다.
- 테스트는 학생 코드가 다 실행된 뒤 `<body>` 끝에서 돈다.

## 2. 실패 양상

웹의 세 언어는 틀렸을 때 보이는 모습이 다르다. 틀려 보기에서 이 차이를 가르친다.

| 언어 | 틀리면 | 가르칠 것 |
|---|---|---|
| HTML | 에러 없이 이상하게 보인다. 닫는 태그가 빠지면 아래 내용까지 영향을 받는다 | 결과가 이상하면 태그의 짝과 위치부터 본다 |
| CSS | 틀린 선언은 조용히 무시된다(오타, 빠진 `;`, 없는 값) | 스타일이 안 먹으면 선택자, 속성 이름 철자, `;`를 본다 |
| JavaScript | 콘솔에 빨간 에러가 뜨고, 그 뒤의 코드는 실행되지 않는다 | 에러 메시지와 줄 번호를 읽는다 |

## 3. 흔한 실수

`mistakes`를 쓸 때 고르는 목록이다. 실수마다 `apply`(정답에 재현하는 편집)를 달 수 있으면 단다.

| 주제 | 실수 | 보이는 결과 |
|---|---|---|
| 태그 짝 | 닫는 태그를 빠뜨림 | 아래 내용이 그 요소 안으로 들어간다(제목이면 아래 문장도 커진다) |
| 태그 짝 | `</h1>` 대신 `<h1>` (슬래시 빠짐) | 같은 요소가 하나 더 생긴다 |
| 태그 짝 | 여는 태그와 닫는 태그 이름이 다름 | 닫는 태그가 무시되어 닫는 태그를 빠뜨린 것과 같아진다 |
| 문서 구조 | 내용을 `<head>`나 `<title>` 안에 씀 | 화면에 안 보이고 탭에만 보이거나 아예 안 보인다 |
| 문서 구조 | `</body>`나 `</html>` 뒤에 씀 | 대개 보이긴 하지만 구조가 틀린다 |
| 속성 | 속성을 닫는 태그에 씀, 따옴표를 하나만 씀 | 속성이 무시되거나 뒤 내용이 사라진다 |
| 속성 | 속성 이름 오타(`herf`, `scr`, `atl`) | 링크가 안 되거나 그림이 안 보인다 |
| 그림 | 파일 이름이나 경로가 다름, 확장자 다름 | 깨진 그림 아이콘이나 `alt` 글만 보인다 |
| 목록 | `ul` 없이 `li`만 씀 | 점은 보일 수 있지만 들여쓰기가 없다 |
| CSS 문법 | `;` 빠짐, `:` 대신 `=` | 그 선언(때로 다음 선언까지)이 무시된다 |
| CSS 문법 | 입력기 오타(`pađing`), 속성 이름 오타(`colour`) | 그 선언이 무시된다 |
| 선택자 | `.menu`와 `#menu` 혼동, 클래스 이름 오타 | 스타일이 아무 데도 안 먹는다 |
| CSS 대상 | 바꾸려는 요소가 아니라 그 안이나 밖 요소에 줌(목록을 가로로 놓으려고 `li`에 `display: flex`) | 변화가 없거나 엉뚱한 곳이 바뀐다 |
| JS 문법 | 괄호, 따옴표 짝이 안 맞음 | `SyntaxError`, 스크립트 전체가 실행되지 않는다 |
| JS 이름 | 대소문자 다름(`getElementByID`), 선언 전 사용 | `is not a function`, `is not defined` |
| DOM | `getElementById('#btn')`처럼 `#`을 붙임 | `null` → `Cannot read properties of null` |
| DOM | 스크립트가 요소보다 먼저 실행됨(`<head>`에 둠) | 같은 `null` 에러 |
| 이벤트 | `onclick = f()`처럼 함수를 바로 호출 | 페이지가 열리자마자 한 번 실행되고 클릭에는 반응 없음 |
| 타입 | 입력값(문자열)을 숫자로 바꾸지 않고 더함 | `2 + 3`이 `"23"` |

## 4. 주제별 테스트 모양

API는 `tests.md` 2절에 있다.

### 4.1 HTML 구조

```js
test('has_one_h1', 'Trang có đúng một tiêu đề lớn (h1)', () => {
  expect(count('h1')).toBe(1);
});

test('p_outside_h1', 'Đoạn văn nằm riêng, không nằm trong tiêu đề', () => {
  expect(exists('h1 p')).toBe(false);   // 닫는 태그를 빠뜨린 실수를 잡는다
});

test('three_items', 'Danh sách có ít nhất 3 món (li)', () => {
  expect(count('ul li')).toBeGreaterThan(2);   // 3개 이상
});
```

### 4.2 문서와 속성

```js
test('title_is_cafe_name', 'Tên trên tab trình duyệt giống tên quán', () => {
  expect(text('title').trim()).toBe(text('h1').trim());
});

test('link_has_href', 'Liên kết có địa chỉ (href), không để trống', () => {
  expect((attr('a', 'href') || '').trim().length).toBeGreaterThan(0);
});

test('img_has_alt', 'Ảnh có mô tả (alt), không để trống', () => {
  expect((attr('img', 'alt') || '').trim().length).toBeGreaterThan(0);
});
```

### 4.3 CSS 값

```js
test('title_is_brown', 'Tên quán có màu nâu', () => {
  expect(css('h1', 'color')).toBeColor('brown');
});

test('title_is_bigger', 'Tên quán to hơn chữ thường', () => {
  expect(parseFloat(css('h1', 'font-size'))).toBeGreaterThan(parseFloat(css('p', 'font-size')));
});
```

값 하나를 못 박을 이유가 없으면 범위나 비교로 본다. 색을 학생이 고르면 "기본값이 아니다"를 본다. 기본값은 글자색 검정, 배경색 투명이다(`tests.md` 2절).

```js
test('name_has_color', 'Tên quán có màu chữ, không phải màu đen', () => {
  expect(css('h1', 'color')).not.toBeColor('black');
});

test('name_has_background', 'Tên quán có màu nền', () => {
  expect(css('h1', 'background-color')).not.toBeColor('transparent');
});
```

CSS를 `style` 요소 밖에 쓰면 브라우저는 그 글을 페이지 내용으로 보여 준다. 이 실수는 색 테스트도 함께 실패시키므로, 이걸 보는 테스트를 CSS 테스트들 앞에 둔다(`tests.md` 3절). 시작 파일에서도 통과하는 지키는 테스트다.

```js
test('css_not_on_page', 'Mã CSS không hiện ra trên trang', () => {
  const body = $('body').cloneNode(true);
  body.querySelectorAll('style, script').forEach((el) => el.remove()); // body 안의 style은 브라우저가 적용한다
  expect(body.textContent.includes('{')).toBe(false);
});
```

### 4.4 레이아웃은 위치로

```js
test('nav_is_horizontal', 'Các mục menu nằm trên cùng một hàng', () => {
  const tops = $$('nav li').map(li => rect(li).y);
  expect(tops.length).toBeGreaterThan(1);
  expect(tops.every(y => Math.abs(y - tops[0]) < 5)).toBe(true);
});
```

`display: flex`인지 보지 않는다. 다른 방법으로 맞춘 학생을 떨어뜨릴 이유가 없다.

### 4.5 그림이 실제로 보이는가

```js
test('img_loads', 'Ảnh hiện ra được', async () => {
  await waitFor(() => $('img') && $('img').complete && $('img').naturalWidth > 0);
});
```

경로 오타, 폴더 빠뜨림, 확장자 다름은 모두 이 테스트로 잡는다. "그림이 있다"(`count('img')`) 테스트를 앞에 두어, 태그 자체를 잘못 쓴 실수와 경로를 잘못 쓴 실수가 다른 힌트 규칙으로 가게 한다.

### 4.6 JavaScript

```js
test('has_function', 'Có hàm tên là tinhTong', () => {
  expect(typeof fn('tinhTong')).toBe('function');
});

test('sum_works', 'Hàm tinhTong(2, 3) trả về 5', () => {
  expect(fn('tinhTong')(2, 3)).toBe(5);
});

test('click_shows_message', 'Bấm nút thì hiện lời chào', async () => {
  click('#btn');
  await waitFor(() => text('#out').trim().length > 0);
});

test('logs_menu', 'In tên các món ra Console', () => {
  expect(logs().some(l => l.text.includes('Bạc xỉu'))).toBe(true);
});
```

함수가 없을 때 바로 부르면 테스트가 `error`가 된다. 함수가 있는지 보는 테스트를 앞에 따로 두면 학생에게 더 분명하고, 힌트 규칙 선택(`format.md` 13절)에서도 그 테스트가 먼저 잡힌다.

## 5. 브라우저가 필요한 테스트

다음을 쓰는 테스트는 진짜 브라우저에서만 의미가 있다.

- `css(…)`, `getComputedStyle`: 계산된 스타일
- `rect(…)`, `getBoundingClientRect`: 위치와 크기

`scripts/run_tests.js --browser`는 headless Chrome이나 Edge에서 돌리므로 이런 테스트도 그대로 확인한다. CSS나 레이아웃을 다루는 레슨은 이 모드로 검사한다. 판단만으로는 캐스케이드, `;`를 빠뜨렸을 때 함께 무시되는 범위, 파서가 틀린 마크업을 고치는 방식을 확신할 수 없다.

`--browser` 없이(jsdom) 돌리면 이런 테스트는 SKIP된다. 테스트를 돌리는 중에 `css()`나 `rect()`를 부르면 SKIP으로 바뀌므로, 테스트 밖에서 정의한 도우미 함수가 불러도 잡힌다. 그림 로딩(`complete`, `naturalWidth`)은 흉내 낸다. `src`가 `files`에 있는 그림을 가리키면 불러온 것으로, 아니면 못 불러온 것으로 본다. SKIP이 남으면 보고에 적고, 통과했다고 쓰지 않는다.

## 6. CSS를 처음 가르칠 때

**어디에 쓰는가.** 첫 CSS는 `head`의 `<style>` 요소에 쓰게 한다.

- 파일이 하나라서 경로 실수가 없고, 앞에서 배운 `head`를 다시 쓴다.
- 외부 CSS 파일(`<link rel="stylesheet">`)은 여러 페이지가 같은 스타일을 나눠 써야 할 때 가르친다. 그때 `link`의 학생 언어 표현은 `a` 요소의 "liên kết"(링크)과 겹치지 않게 정한다(`language-vi.md` 2절).
- `style` 속성(`<h1 style="…">`)은 가르치지 않거나 한참 뒤로 미룬다. 규칙과 선택자를 배우기 전에 보면 학생이 모든 스타일을 그렇게 쓴다.

**개념 나누기.** CSS 입문에서 `introduces`로 셀 것과 일반 용어로 둘 것:

| 개념(`introduces`) | 묶이는 일반 용어 | 이유 |
|---|---|---|
| CSS rule | selector, property, value, `{ }`, `:`, `;` | 규칙의 부분은 따로 떼어 설명할 수 없다. 한 개념으로 가르치고 부분의 이름은 용어집에 일반 용어로 싣는다 |
| style element | | 학생이 직접 쓰는 자리는, 내용을 담는 그릇이라도 개념으로 센다. `script` 요소도 같다 |
| 첫 property 두세 개(text color, background color) | | 결과가 화면에 바로 보이는 것부터. 이론 하나에 property 하나 |

- 선택자는 요소 이름(`h1`, `body`)만 쓴다. `class`와 `id`는 같은 요소 여러 개를 서로 다르게 꾸밀 필요가 생기는 레슨에서 가르친다.
- 색은 영어 이름만 쓴다. 16진수(`#…`)와 `rgb()`는 이름으로 못 쓰는 색이 필요할 때 가르친다.
- 틀려 보기 후보: `style` 없이 쓰기(CSS가 글로 보인다), 색 이름을 학생 언어로 쓰기(무시된다), `;` 빠뜨리기(다음 줄까지 무시된다). 모두 에러 없이 조용히 실패한다는 점이 CSS 입문의 핵심이다(2절).
- 어떻게 정했는지는 강사 노트의 "다음 작성자에게" 절에 적어, 다음 레슨이 같은 선을 지키게 한다.
