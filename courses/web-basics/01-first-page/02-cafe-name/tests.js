test('has_one_h1', 'Trang có đúng một tiêu đề lớn (h1)', () => {
  expect(count('h1')).toBe(1);
});

test('h1_not_empty', 'Tiêu đề là tên quán của bạn, không để trống', () => {
  expect(text('h1').trim().length).toBeGreaterThan(0);
});

test('has_p', 'Có một đoạn văn (p) giới thiệu quán', () => {
  expect(count('p')).toBeGreaterThan(0);
  expect(text('p').trim().length).toBeGreaterThan(0);
});

// 01 이론의 "Thử quên thẻ đóng"에서 보여 준 실수를 잡는다.
// </h1>을 빠뜨리면 p가 h1 안으로 들어가는데, 위 세 테스트는 그래도 통과한다.
test('p_outside_h1', 'Đoạn văn nằm riêng, không nằm trong tiêu đề', () => {
  expect(exists('h1 p')).toBe(false);
});
