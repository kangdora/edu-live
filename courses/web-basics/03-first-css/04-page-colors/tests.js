// carry 과제: 이번에 더한 배경색만 본다. 가게 이름의 글자색은 02에서 이미 검사했다.

// 새 규칙을 </style> 아래에 쓰면 CSS 글이 페이지에 그대로 보인다. 그때는 아래 두 테스트도 실패하므로 앞에 둔다.
// 시작 파일에서도 통과한다. style 요소 안의 글은 빼고 본다.
test('css_not_on_page', 'Mã CSS không hiện ra trên trang', () => {
  const body = $('body').cloneNode(true);
  body.querySelectorAll('style, script').forEach((el) => el.remove());
  expect(body.textContent.includes('{')).toBe(false);
});

// 처음 상태의 배경은 투명(rgba(0, 0, 0, 0))이라 흰 종이처럼 보인다. 투명도, 흰색도 아니면 된다.
// body 대신 html에 줘도 화면은 같으므로 둘 중 하나면 통과한다.
test('page_has_background', 'Trang có màu nền, không phải màu trắng', () => {
  const colored = (c) => !!c && c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c) && !/^rgb\(255,\s*255,\s*255\)$/.test(c);
  expect(colored(css('body', 'background-color')) || colored(css('html', 'background-color'))).toBe(true);
});

// h1의 배경도 처음에는 투명이다. color 줄 끝의 ; 를 빠뜨리면 두 줄이 함께 무시되어 투명으로 남는다(03 이론의 틀려 보기).
test('name_has_background', 'Tên quán (h1) có màu nền', () => {
  const bg = css('h1', 'background-color');
  expect(bg).toBeTruthy();
  expect(bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)).toBe(true);
});
