Quán cà phê nào cũng có thực đơn. Để viết thực đơn trên trang web, chúng ta dùng **danh sách (list)**.

## Danh sách có dấu chấm

```html preview
<ul>
  <li>Cà phê đen</li>
  <li>Cà phê sữa đá</li>
  <li>Bạc xỉu</li>
</ul>
```

Hãy nhìn phần kết quả: mỗi món nằm trên một dòng, có một dấu chấm ở đầu.

- `<ul>` bao quanh cả danh sách.
- Mỗi món là một **mục (list item)**, viết bằng `<li>`.

`<li>` cũng là một phần tử, nên mỗi mục đều có thẻ mở `<li>` và thẻ đóng `</li>`.

## Phần tử nằm trong phần tử

Hãy nhìn lại ví dụ trên. Các phần tử `<li>` nằm bên trong phần tử `<ul>`. Thẻ đóng `</ul>` chỉ đến sau mục cuối cùng.

```html
<ul>
  <li>Cà phê đen</li>
  <li>Bạc xỉu</li>
</ul>
```

Khi một phần tử nằm trong phần tử khác, chúng ta thụt đầu dòng phần tử bên trong (thêm 2 dấu cách ở đầu dòng). Trình duyệt không cần điều này, nhưng người đọc mã sẽ thấy ngay món nào thuộc danh sách nào.

## Thử đổi ul thành ol

Hãy đổi `ul` thành `ol`, ở cả thẻ mở và thẻ đóng:

```html preview
<ol>
  <li>Cà phê đen</li>
  <li>Cà phê sữa đá</li>
  <li>Bạc xỉu</li>
</ol>
```

Dấu chấm biến thành số 1, 2, 3. `ol` là danh sách có số thứ tự. Dùng `ol` khi thứ tự quan trọng, ví dụ các bước pha cà phê. Dùng `ul` khi thứ tự không quan trọng, ví dụ thực đơn.

## Tóm tắt

- `ul` là danh sách có dấu chấm, `ol` là danh sách có số.
- Mỗi mục trong danh sách là một phần tử `li`, nằm bên trong `ul` hoặc `ol`.
- Thụt đầu dòng giúp người đọc thấy phần tử nào nằm trong phần tử nào.
