Ở bài trước, file `index.html` đã có sẵn vài dòng như `<!DOCTYPE html>`, `<head>`, `<body>`. Chúng ta chỉ viết ở chỗ có dòng chú thích. Bây giờ hãy cùng xem các dòng đó dùng để làm gì.

## Bộ khung của một trang

Đây là một trang HTML đầy đủ. Hãy nhìn mã và phần kết quả.

```html preview
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Quán Cà Phê Gió</title>
</head>
<body>
  <h1>Quán Cà Phê Gió</h1>
  <p>Cà phê sữa đá ngon nhất phố.</p>
</body>
</html>
```

Mã khá dài, nhưng phần kết quả chỉ có tiêu đề và đoạn văn. Các dòng còn lại không hiện ra, nhưng trang nào cũng cần chúng. Đó là **cấu trúc trang (page structure)**, bộ khung mà trang HTML nào cũng có:

- `<!DOCTYPE html>` ở dòng đầu cho trình duyệt biết đây là trang HTML.
- Phần tử `html` bao quanh cả trang. Mọi thứ khác đều nằm bên trong nó. Phần `lang="vi"` cho biết trang viết bằng tiếng Việt. Bạn sẽ học cách viết này trong bài “Thêm ảnh vào trang”.
- Bên trong `html` có hai phần: **phần head** và **phần body**.

## Phần head và phần body

```html
<head>
  <meta charset="UTF-8">
  <title>Quán Cà Phê Gió</title>
</head>
<body>
  <h1>Quán Cà Phê Gió</h1>
  <p>Cà phê sữa đá ngon nhất phố.</p>
</body>
```

- **Phần head** chứa thông tin về trang. Người xem không thấy phần này trên trang. Ví dụ, dòng `<meta charset="UTF-8">` giúp trình duyệt hiện đúng chữ tiếng Việt có dấu.
- **Phần body** chứa những gì người xem nhìn thấy: tiêu đề, đoạn văn, danh sách.

Vì vậy, ở bài trước bạn viết tên quán, câu giới thiệu và thực đơn trong phần body.

## Tên trang trên tab

Trong phần head có phần tử `title`:

```html
<title>Quán Cà Phê Gió</title>
```

Đây là **tên trang (title)**. Người xem không thấy tên trang trên trang. Họ thấy nó trên tab trình duyệt.

![Tab trình duyệt hiện tên trang “Quán Cà Phê Gió”. Bên dưới, trên trang là tiêu đề lớn và đoạn văn.](images/tab.svg)

Tên trang và tiêu đề lớn là hai thứ khác nhau:

| | Viết ở đâu | Hiện ở đâu |
|---|---|---|
| Tên trang (`title`) | Phần head | Trên tab trình duyệt |
| Tiêu đề lớn (`h1`) | Phần body | Trên trang |

Thường thì tên trang giống tên quán. Nhìn tab, người xem biết ngay đây là trang của quán nào.

## Thử viết tên quán vào head

Điều gì xảy ra nếu tên quán chỉ nằm trong `title`, còn phần body không có `h1`?

```html preview
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Quán Cà Phê Gió</title>
</head>
<body>
  <p>Cà phê sữa đá ngon nhất phố.</p>
</body>
</html>
```

Trên trang chỉ còn câu giới thiệu. Tên quán vẫn có trên tab, nhưng người xem không thấy nó trên trang. Cũng giống các lỗi HTML khác, không có thông báo lỗi nào.

> **Lưu ý:** Nếu một dòng chữ không hiện trên trang, hãy kiểm tra xem nó có nằm trong phần body không.

## Tóm tắt

- Trang HTML nào cũng có cấu trúc trang: `<!DOCTYPE html>`, rồi phần tử `html` chứa phần head và phần body.
- Phần head chứa thông tin về trang. Tên trang (`title`) nằm ở đây và hiện trên tab trình duyệt.
- Phần body chứa những gì hiện trên trang. Muốn người xem thấy chữ nào, hãy viết chữ đó trong phần body.
