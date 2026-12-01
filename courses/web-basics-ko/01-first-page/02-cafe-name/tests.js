test('has_one_h1', '큰 제목(h1)이 하나만 있다', () => {
  expect(count('h1')).toBe(1);
});

test('h1_not_empty', '제목은 내 카페 이름이고, 비어 있지 않다', () => {
  expect(text('h1').trim().length).toBeGreaterThan(0);
});

test('has_p', '카페를 소개하는 문단(p)이 있다', () => {
  expect(count('p')).toBeGreaterThan(0);
  expect(text('p').trim().length).toBeGreaterThan(0);
});

// 01 이론의 "닫는 태그를 빠뜨려 보면"에서 보여 준 실수를 잡는다.
// </h1>을 빠뜨리면 p가 h1 안으로 들어가는데, 위 세 테스트는 그래도 통과한다.
test('p_outside_h1', '문단은 제목 안이 아니라 따로 있다', () => {
  expect(exists('h1 p')).toBe(false);
});
