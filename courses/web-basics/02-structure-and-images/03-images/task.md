Một trang quán cà phê sẽ hấp dẫn hơn nhiều khi có ảnh. Trong bài này, chúng ta sẽ thêm ảnh vào trang và học một cách viết mới bên trong thẻ mở.

## Phần tử img

```html preview
<p>Món mới của quán:</p>
<img src="images/banh-mi.svg" alt="Một ổ bánh mì">
```

Dòng thứ hai hiện ra một **ảnh (image)**. Phần tử `img` dùng để đặt ảnh lên trang.

`img` khác các phần tử bạn đã học: nó không có thẻ đóng. Các phần tử khác có nội dung nằm giữa thẻ mở và thẻ đóng. Ảnh không có nội dung như vậy, nên chỉ cần một thẻ mở `<img ...>`.

## Thuộc tính

Hãy nhìn kỹ thẻ `img` này:

```html
<img src="images/banh-mi.svg" alt="Một ổ bánh mì">
```

Trong thẻ có hai phần `src="..."` và `alt="..."`. Chúng gọi là **thuộc tính (attribute)**. Thuộc tính cho trình duyệt thêm thông tin về phần tử.

- Thuộc tính viết trong thẻ mở, theo mẫu `tên="giá trị"`.
- Giữa các thuộc tính có một dấu cách.

Ảnh cần hai thuộc tính:

- `src`: file ảnh cần hiện. `images/banh-mi.svg` nghĩa là file `banh-mi.svg` nằm trong thư mục `images`.
- `alt`: **mô tả ảnh (alt text)**, một câu ngắn nói ảnh có gì. Khi ảnh không hiện được, trình duyệt hiện câu này thay cho ảnh.

Bạn đã gặp một thuộc tính rồi: trong `<html lang="vi">`, thuộc tính `lang` cho biết trang viết bằng tiếng Việt.

## Thử viết sai tên file

Điều gì xảy ra nếu `src` ghi sai tên file? Trong ví dụ dưới đây, `src` ghi `banh-mi.png`, nhưng thư mục `images` chỉ có file `banh-mi.svg`.

```html preview
<p>Món mới của quán:</p>
<img src="images/banh-mi.png" alt="Một ổ bánh mì">
```

Ảnh không hiện ra. Thay vào đó là một biểu tượng ảnh vỡ và mô tả ảnh “Một ổ bánh mì”. Trình duyệt không tìm thấy file, nên nó hiện mô tả ảnh. Và vẫn không có thông báo lỗi nào.

Chỉ cần sai một ký tự là ảnh không hiện: `scr` thay cho `src`, `banh_mi` thay cho `banh-mi`, hay thiếu `images/` ở đầu.

> **Lưu ý:** Khi gõ mã và tên file, hãy chuyển bộ gõ sang chế độ tiếng Anh (E). Ở chế độ tiếng Việt (V), bộ gõ có thể tự thêm dấu vào tên file, và ảnh sẽ không hiện.

## Tóm tắt

- Phần tử `img` đặt một ảnh lên trang. Nó không có thẻ đóng.
- Thuộc tính viết trong thẻ mở theo mẫu `tên="giá trị"`. Với ảnh, `src` là file ảnh, `alt` là mô tả ảnh.
- Nếu ảnh không hiện, hãy so sánh `src` với tên thư mục và tên file thật, từng ký tự một.
