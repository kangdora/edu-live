Tên quán đã có màu riêng. Bây giờ hãy tô màu cho phần phía sau chữ, để cả trang mang màu của quán.

## Tô màu nền cho cả trang

```html preview
<style>
  body {
    background-color: lightyellow;
  }
</style>
<h1>Quán Cà Phê Gió</h1>
<p>Cà phê sữa đá ngon nhất phố.</p>
```

Cả trang bây giờ có nền màu vàng nhạt.

- `background-color` là **màu nền (background color)**: màu ở phía sau chữ. Nó khác với `color`, là màu của chính chữ.
- Bộ chọn ở đây là `body`. Phần body chứa mọi thứ hiện trên trang, nên quy tắc cho `body` tô màu nền cho cả trang.

## Nhiều dòng trong một quy tắc

```html preview
<style>
  body {
    background-color: lightyellow;
  }
  h1 {
    color: white;
    background-color: brown;
  }
</style>
<h1>Quán Cà Phê Gió</h1>
<p>Cà phê sữa đá ngon nhất phố.</p>
```

Tên quán bây giờ là chữ trắng trên một dải nền nâu, kéo dài hết chiều ngang trang.

- Một phần tử style có thể chứa nhiều quy tắc. Ở đây có hai quy tắc: một cho `body`, một cho `h1`.
- Một quy tắc có thể có nhiều dòng `property: giá trị;`. Quy tắc cho `h1` có hai dòng: màu chữ và màu nền.
- Mỗi dòng kết thúc bằng dấu chấm phẩy `;`. Dấu `;` cho trình duyệt biết một dòng kết thúc ở đâu.

## Thử quên dấu chấm phẩy

Điều gì xảy ra nếu chúng ta quên dấu `;` sau `white`?

```html preview
<style>
  h1 {
    color: white
    background-color: brown;
  }
</style>
<h1>Quán Cà Phê Gió</h1>
<p>Cà phê sữa đá ngon nhất phố.</p>
```

Tên quán trở lại chữ đen, và dải nền nâu cũng biến mất! Không có dấu `;`, trình duyệt đọc hai dòng thành một: `color: white background-color: brown;`. Đó không phải một màu, nên trình duyệt bỏ qua cả hai dòng. Và cũng không có thông báo lỗi nào.

> **Lưu ý:** Nếu cả hai dòng trong một quy tắc đều không có tác dụng, hãy xem dòng phía trên đã có dấu `;` ở cuối chưa.

## Tóm tắt

- `background-color` là màu nền. Quy tắc cho `body` tô màu nền cho cả trang.
- Một phần tử style có thể chứa nhiều quy tắc, và một quy tắc có thể có nhiều dòng `property: giá trị;`.
- Mỗi dòng kết thúc bằng `;`. Thiếu `;` thì trình duyệt bỏ qua cả dòng đó và dòng sau nó.
