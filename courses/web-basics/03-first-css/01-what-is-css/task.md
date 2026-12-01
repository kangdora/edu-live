Trang của quán bạn đã có tên, ảnh và thực đơn. Nhưng chữ nào cũng màu đen trên nền trắng, giống trang của mọi quán khác. Để trang có màu riêng của quán, chúng ta dùng CSS.

## Thêm màu cho tên quán

Hãy nhìn đoạn mã dưới đây và phần kết quả.

```html preview
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Quán Cà Phê Gió</title>
  <style>
    h1 {
      color: brown;
    }
  </style>
</head>
<body>
  <h1>Quán Cà Phê Gió</h1>
  <p>Cà phê sữa đá ngon nhất phố.</p>
</body>
</html>
```

Tên quán bây giờ có màu nâu. Đoạn văn vẫn màu đen như cũ.

Mã HTML cho trình duyệt biết nội dung là gì: tiêu đề, đoạn văn, ảnh. Mã CSS cho trình duyệt biết nội dung trông như thế nào, ví dụ màu gì. Trong ví dụ trên, mã CSS là mấy dòng nằm giữa `<style>` và `</style>`.

## Một quy tắc CSS

Đây là phần CSS trong ví dụ trên:

```css
h1 {
  color: brown;
}
```

Cả đoạn này là một **quy tắc CSS (CSS rule)**. Nó có ba phần:

- `h1` là **bộ chọn (selector)**. Bộ chọn cho biết quy tắc này dành cho phần tử nào. Ở đây là tiêu đề lớn `h1`.
- `color` là **property**: thứ chúng ta muốn đổi. Property `color` là **màu chữ (text color)**.
- `brown` là **giá trị**: màu nâu.

Property và giá trị nằm trong cặp dấu ngoặc nhọn `{ }`. Giữa chúng là dấu hai chấm `:`. Cuối dòng là dấu chấm phẩy `;`.

> **Lưu ý:** CSS viết khác thuộc tính trong HTML. Thuộc tính viết trong thẻ mở theo mẫu `tên="giá trị"`. CSS viết trong quy tắc theo mẫu `property: giá trị;`, không có dấu `=` và dấu ngoặc kép.

## CSS viết ở đâu

Quy tắc CSS nằm trong **phần tử style**. Phần tử style nằm trong phần head, ngay dưới tên trang:

```html
<head>
  <meta charset="UTF-8">
  <title>Quán Cà Phê Gió</title>
  <style>
    h1 {
      color: brown;
    }
  </style>
</head>
```

Phần head chứa thông tin về trang. CSS cũng là thông tin về trang: trang trông như thế nào. Vì vậy người xem không thấy mã CSS trên trang. Họ chỉ thấy kết quả: tên quán màu nâu.

Điều gì xảy ra nếu chúng ta quên phần tử style?

```html preview
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Quán Cà Phê Gió</title>
  h1 {
    color: brown;
  }
</head>
<body>
  <h1>Quán Cà Phê Gió</h1>
  <p>Cà phê sữa đá ngon nhất phố.</p>
</body>
</html>
```

Mã CSS hiện ra trên trang như chữ bình thường, và tên quán vẫn màu đen. Không có phần tử style, trình duyệt không biết đây là CSS. Nó coi mấy dòng này là nội dung của trang.

## Thử viết tên màu bằng tiếng Việt

Điều gì xảy ra nếu chúng ta viết `nâu` thay cho `brown`?

```html preview
<style>
  h1 {
    color: nâu;
  }
</style>
<h1>Quán Cà Phê Gió</h1>
<p>Cà phê sữa đá ngon nhất phố.</p>
```

Tên quán vẫn màu đen! Trình duyệt chỉ biết tên màu bằng tiếng Anh, ví dụ `red` (đỏ), `green` (xanh lá), `blue` (xanh dương), `orange` (cam), `brown` (nâu). Nó không hiểu `nâu`, nên bỏ qua cả dòng đó.

Bạn có thấy thông báo lỗi nào không? Không có. Giống HTML, CSS cũng không báo lỗi. Chỉ cần sai một ký tự, như `colr` thay cho `color` hay thiếu dấu `:`, trình duyệt sẽ lặng lẽ bỏ qua dòng đó.

> **Lưu ý:** Khi màu không đổi, hãy so sánh quy tắc của bạn với ví dụ, từng ký tự một: bộ chọn, property, tên màu, dấu `:` và dấu `;`.

> **Lưu ý:** Khi gõ mã CSS, hãy chuyển bộ gõ sang chế độ tiếng Anh (E). Ở chế độ tiếng Việt (V), bộ gõ có thể tự thêm dấu vào những từ như `color`, và trình duyệt sẽ bỏ qua dòng đó.

## Tóm tắt

- Mã CSS cho trình duyệt biết trang trông như thế nào. Quy tắc CSS viết trong phần tử style, trong phần head.
- Một quy tắc CSS gồm bộ chọn, rồi trong `{ }` là `property: giá trị;`. Ví dụ, `color` là màu chữ.
- CSS không báo lỗi. Viết sai một ký tự hay viết tên màu bằng tiếng Việt thì trình duyệt bỏ qua cả dòng.
