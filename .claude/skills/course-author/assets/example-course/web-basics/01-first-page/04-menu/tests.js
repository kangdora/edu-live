// carry 과제: 이번에 더한 목록만 본다. 가게 이름과 소개 문장은 02에서 이미 검사했다.
test('has_ul', 'Trang có một danh sách (ul)', () => {
  expect(count('ul')).toBeGreaterThan(0);
});

test('three_items', 'Danh sách có ít nhất 3 món (li)', () => {
  expect(count('ul li')).toBeGreaterThan(2);   // 3개 이상
});

test('items_not_empty', 'Món nào cũng có tên, không để trống', () => {
  const items = $$('li');
  expect(items.length).toBeGreaterThan(0);
  expect(items.every(li => li.textContent.trim().length > 0)).toBe(true);
});
