// carry 과제: 이번에 더한 CSS만 본다. 가게 이름, 사진, 메뉴, 탭 이름은 앞 과제에서 이미 검사했다.

// style 요소 없이 CSS를 쓰면 CSS 글이 페이지에 그대로 보인다(01 이론의 "CSS viết ở đâu").
// 그때는 아래 색 테스트도 실패하므로, 이 실수의 힌트가 먼저 잡히도록 앞에 둔다. 시작 파일에서도 통과한다.
// style 요소는 body 안에 있어도 브라우저가 적용하므로, 그 안의 글은 빼고 본다.
test('css_not_on_page', 'Mã CSS không hiện ra trên trang', () => {
  const body = $('body').cloneNode(true);
  body.querySelectorAll('style, script').forEach((el) => el.remove());
  expect(body.textContent.includes('{')).toBe(false);
});

// 색은 학생이 고른다. 기본 글자색(검정)만 아니면 된다.
// 베트남어 색 이름, property 오타, : 대신 = 같은 실수는 그 줄이 무시되어 검정으로 남는다.
// </style>을 빠뜨리면 h1까지 CSS로 읽혀 사라지고 css()가 null이 되므로, 값이 있는지 먼저 본다.
test('name_has_color', 'Tên quán (h1) có màu chữ, không phải màu đen', () => {
  const color = css('h1', 'color');
  expect(color).toBeTruthy();
  expect(color).not.toBeColor('black');
});
