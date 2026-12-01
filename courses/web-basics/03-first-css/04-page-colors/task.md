Tên quán đã có màu. Bây giờ hãy thêm màu nền: một màu nền cho cả trang, và một màu nền riêng cho tên quán, giống như biển hiệu của quán.

Bài này tiếp tục từ bài “Màu của tên quán”: file `index.html` chính là bài bạn đã làm. Viết thêm CSS trong phần tử style, nơi bạn đã tô màu cho tên quán.

Hãy chọn màu sao cho chữ vẫn dễ đọc. Màu nền của trang thường là một màu nhạt, ví dụ `lightyellow`, `lightblue`, `lightpink`, `lavender`.

## Yêu cầu

- Mã CSS không hiện ra trên trang
- Trang có màu nền, không phải màu trắng
- Tên quán (h1) có màu nền

## Kết quả mong đợi

Tên quán, màu và các món của bạn sẽ khác, nhưng trang sẽ trông giống thế này:

```html result
<style>
  h1 {
    color: teal;
    background-color: lightcyan;
  }
  body {
    background-color: lavender;
  }
</style>
<h1>Quán Cà Phê Mây</h1>
<p>Nơi uống cà phê và ngắm mưa.</p>
<img src="images/cafe.svg" alt="Ly cà phê nóng">
<ul>
  <li>Cà phê muối</li>
  <li>Trà đào</li>
  <li>Bánh mì trứng</li>
</ul>
```

Viết xong, bấm **Kiểm tra** để chấm bài.
