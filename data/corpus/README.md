# Văn bản nguồn cho script sinh câu hỏi

Script `npm run generate:questions` (trong `backend/`) đọc mọi tệp `.txt` trong thư mục này. Mô hình chỉ lấy văn bản nguồn làm gợi ý về bối cảnh và từ vựng, không chép nguyên câu.

## Định dạng
Dòng đầu ghi nguồn và giấy phép, các dòng sau là nội dung:

```text
Nguồn: <tên tài liệu, đơn vị phát hành, URL> | Giấy phép: <mã>
<nội dung văn bản>
```

Mã giấy phép được chấp nhận: `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `PUBLIC-DOMAIN`. Tệp có dòng đầu sai hoặc giấy phép khác bị bỏ qua và báo trong log.

Câu hỏi sinh ra mang `source` là "Sinh bởi <model> từ: <nguồn>" và `license` là giấy phép của văn bản nguồn. Với `CC-BY-SA-4.0`, câu hỏi sinh ra phải giữ cùng giấy phép.

## Không dùng
Đề TOEIC thật, sách luyện thi, bài báo hay trang web có bản quyền, Wikipedia (giấy phép CC-BY-SA cho phép dùng nhưng nội dung không theo bối cảnh văn phòng TOEIC).

## Cấu hình
Xem `data/generation-config.example.json`. Mỗi mục gồm `part`, `difficulty`, `count` (số câu hỏi) và `topic` (không bắt buộc; bỏ trống thì mô hình chọn trong bảng `topics`). Part 6 cần `count` là bội của 4; Part 7 được chia thành các đoạn văn 2–4 câu.
