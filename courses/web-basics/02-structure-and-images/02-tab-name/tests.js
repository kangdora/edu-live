// carry 과제: 이번에 바꾼 title만 본다. h1, p, 메뉴는 레슨 1에서 이미 검사했다.
// title을 지우거나 body로 옮긴 실수를 잡는다. 시작 파일도 통과하지만, 아래 테스트보다 기초라서 앞에 둔다.
test('title_in_head', 'Tên trang (title) nằm trong phần head', () => {
  expect(exists('head title')).toBe(true);
});

// 학생마다 가게 이름이 다르므로 h1과 같은지만 본다.
// 공백 차이와 유니코드 조합 방식(입력기 설정에 따라 다름)은 무시하고, 성조 기호와 대소문자는 구분한다.
test('title_is_cafe_name', 'Tên trang giống hệt tên quán ở tiêu đề lớn (h1)', () => {
  const clean = (s) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
  const name = clean(text('h1'));
  expect(name.length).toBeGreaterThan(0);
  expect(clean(text('title'))).toBe(name);
});
