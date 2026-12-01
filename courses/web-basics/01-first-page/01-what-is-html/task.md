Mọi trang web bạn từng xem đều được viết bằng HTML. Trong bài này, chúng ta sẽ đọc vài dòng HTML đầu tiên và xem trình duyệt hiện chúng ra như thế nào.

## Thẻ là gì

Hãy nhìn đoạn mã dưới đây và phần kết quả của nó.

```html preview
<h1>Quán Cà Phê Gió</h1>
<p>Cà phê sữa đá ngon nhất phố.</p>
```

`<h1>` và `<p>` gọi là **thẻ (tag)**. Thẻ cho trình duyệt biết nội dung bên trong là loại gì:

- `<h1>`: tiêu đề lớn
- `<p>`: đoạn văn

Trong phần kết quả, bạn chỉ thấy chữ, không thấy `<h1>` hay `<p>`. Trình duyệt không hiện thẻ ra. Nó chỉ đọc thẻ để biết phải trình bày chữ như thế nào: tiêu đề thì to và đậm, đoạn văn thì chữ thường.

## Thẻ mở, thẻ đóng và phần tử

Hầu hết các thẻ đi thành cặp:

```html
<p>Cà phê sữa đá ngon nhất phố.</p>
```

- `<p>` là **thẻ mở (opening tag)**.
- `</p>` là **thẻ đóng (closing tag)**. Thẻ đóng giống thẻ mở, chỉ thêm dấu `/` trước tên thẻ.
- Cả dòng, từ thẻ mở đến thẻ đóng, gọi là một **phần tử (element)**.

Chữ nằm giữa thẻ mở và thẻ đóng là phần người xem nhìn thấy.

## Thử quên thẻ đóng

Điều gì sẽ xảy ra nếu chúng ta quên `</h1>`? Hãy so sánh với ví dụ đầu tiên.

```html preview
<h1>Quán Cà Phê Gió
<p>Cà phê sữa đá ngon nhất phố.</p>
```

Câu giới thiệu cũng to và đậm như tiêu đề! Trình duyệt không biết tiêu đề kết thúc ở đâu, nên nó coi cả câu bên dưới là một phần của tiêu đề.

Bạn có thấy thông báo lỗi nào không? Không có. HTML gần như không bao giờ báo lỗi. Khi viết sai, trang chỉ trông lạ đi.

> **Lưu ý:** Khi kết quả trông lạ, hãy kiểm tra trước tiên: mỗi thẻ mở đã có thẻ đóng của nó chưa?

## Tóm tắt

- Thẻ cho trình duyệt biết nội dung là loại gì: `<h1>` là tiêu đề lớn, `<p>` là đoạn văn.
- Một phần tử gồm thẻ mở, nội dung và thẻ đóng. Thẻ đóng có thêm dấu `/`.
- HTML không báo lỗi. Nếu trang trông lạ, hãy kiểm tra thẻ đóng.
