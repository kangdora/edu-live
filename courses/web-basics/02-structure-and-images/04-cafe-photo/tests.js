// carry 과제: 이번에 더한 그림만 본다. 가게 이름, 메뉴, 탭 이름은 앞 과제에서 이미 검사했다.
test('has_img', 'Trang có một ảnh (img)', () => {
  expect(count('img')).toBeGreaterThan(0);
});

// src 오타(scr), 폴더 이름 빠뜨림, 확장자 다름, 입력기 때문에 바뀐 파일 이름을 잡는다.
// run_tests.js는 그림 로딩을 흉내 낸다(src가 files의 그림을 가리키면 불러온 것으로 본다).
// cafe.svg에 width, height를 적어 두어서 SVG도 naturalWidth가 0이 아니다.
// 기다리는 시간을 테스트 제한(1초)보다 짧게 두어 timeout이 아니라 fail로 끝나게 한다.
test('img_loads', 'Ảnh hiện ra được trên trang', async () => {
  await waitFor(() => $('img') && $('img').complete && $('img').naturalWidth > 0, 800);
});

test('img_has_alt', 'Có mô tả ảnh (alt), không để trống', () => {
  expect((attr('img', 'alt') || '').trim().length).toBeGreaterThan(0);
});
