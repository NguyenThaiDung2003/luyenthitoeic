# Dàn ý slide bảo vệ

Đề tài: Hệ thống luyện thi TOEIC Reading có AI giải thích và gợi ý ôn tập.

17 slide, khoảng 15 phút: 12 phút trình bày, 3 phút demo. Số hình và số bảng theo bản PDF hiện tại của báo cáo; ảnh lấy ở `report/Hinhve/`.

Các slide còn thiếu số liệu được đánh dấu `[CẦN SỐ LIỆU]` hoặc `[CẦN BỔ SUNG]`. Cần cập nhật trước buổi bảo vệ: slide 3 (Bảng 2.1), slide 9 (ảnh chụp màn hình dự phòng), slide 15 (hiệu năng, người dùng thử, đánh giá A/B).

---

## 1. Bìa (0,3 phút)
- Tên đề tài, họ tên sinh viên, giảng viên hướng dẫn, khoa, ngày bảo vệ.

## 2. Vấn đề (1 phút)
- Phần Reading có 100 câu trong 75 phút, trung bình 45 giây mỗi câu.
- Người tự học: (i) không biết mình yếu ở dạng kiến thức nào; (ii) không có điều kiện làm bài như phòng thi; (iii) không biết nên ôn gì tiếp theo; (iv) không có giải thích cho phương án sai.
- Giáo viên: khó theo dõi chủ đề mà cả lớp còn yếu.
- *Lời nói:* chỉ nêu vấn đề, chưa nêu giải pháp. Nguồn: §1.1.

## 3. Khảo sát sản phẩm hiện có (0,7 phút)
- Bảng 2.1: Prep, Duolingo, Azota, một trang web luyện TOEIC, so sánh theo 7 tiêu chí.
- `[CẦN SỐ LIỆU]`: điền bảng và nêu khoảng trống mà đồ án nhắm tới.

## 4. Mục tiêu và phạm vi (0,7 phút)
- Ứng dụng web cho hai vai trò: học viên và giáo viên.
- Trong phạm vi: Part 5, 6, 7; giao diện tiếng Việt; câu hỏi tự soạn hoặc do AI sinh rồi được duyệt.
- Ngoài phạm vi: Listening, lớp học, đăng nhập Google, xuất PDF, quy đổi điểm chính thức.
- Nguồn: §1.2.

## 5. Chức năng (0,7 phút)
- Hình 2.1, biểu đồ use case tổng quát (`usecase_tong_quat.png`).
- Học viên: làm đề có giới hạn thời gian, xem kết quả, xem giải thích, nhận nhận xét, làm bộ ôn tập.
- Giáo viên: quản lý ngân hàng câu hỏi, tạo đề, duyệt giải thích AI, xem thống kê lớp.

## 6. Hướng tiếp cận (0,7 phút)
- Quyết định cần chính xác (chấm điểm, chọn câu ôn tập) dùng **luật tất định**.
- Sinh văn bản (lời giải thích, nhận xét) dùng **Gemini, có giáo viên duyệt**.
- AI không bao giờ quyết định đáp án đúng.
- Nguồn: §1.3.

## 7. Kiến trúc và công nghệ (1 phút)
- Hình 4.1, biểu đồ gói theo tầng (`goi_kien_truc_tang.png`).
- Next.js 16.5.1, NestJS 12.3.2, PostgreSQL 18, Prisma 7.10.1, JWT trong cookie HttpOnly, bcrypt.
- Bảng 3.1: mỗi công nghệ gắn với yêu cầu mà nó đáp ứng và lựa chọn thay thế đã cân nhắc.
- *Lời nói:* trình duyệt chỉ gọi Next.js, mọi lời gọi AI đều nằm ở backend.

## 8. Cơ sở dữ liệu (0,5 phút)
- Hình 4.9, ERD (`erd.png`), gồm 14 bảng.
- Bốn bảng trung tâm (Bảng 4.3): `questions`, `attempts`, `answers`, `ai_explanations`.

## 9. Demo (3 phút)
Kịch bản:
1. Học viên đăng nhập và làm một đề ngắn. Chỉ ra đồng hồ đếm theo máy chủ và trạng thái "Đã lưu".
2. Nộp bài. Xem kết quả theo Part và chủ đề, mở giải thích của một câu sai, xem nhận xét của AI.
3. Mở trang "Điểm yếu", bấm "Bắt đầu ôn tập" để nhận bộ 10 câu.
4. Giáo viên đăng nhập, duyệt một lời giải thích, mở trang thống kê lớp.

Dự phòng: nếu mạng hoặc dịch vụ AI lỗi, dùng ảnh chụp ở Hình 4.10–4.16. `[CẦN BỔ SUNG]`: các ảnh này chưa được chụp (`report/Hinhve/screens/` mới chỉ có README), cần chụp trước buổi bảo vệ. Nhân tiện nói rằng khi AI lỗi, hệ thống vẫn trả nhận xét dự phòng.

## 10. Đóng góp 1: phòng thi chịu được nộp đồng thời, hết giờ, mất kết nối (1 phút)
- Bảng 5.1 và Hình 4.6, trình tự nộp bài (`trinh_tu_nop_bai.png`).
- Năm cơ chế: khóa dòng (`SELECT … FOR UPDATE`), chỉ mục duy nhất một phần, đồng hồ máy chủ (`expiresAt`), tự lưu chỉ phần thay đổi sau mỗi 5 giây, gia hạn phiên mỗi 15 phút.
- Kết quả: 5 yêu cầu bắt đầu cùng lúc chỉ tạo 1 lượt (NB04); 5 yêu cầu nộp cùng lúc cho 1 lần 200 và 4 lần 409 (NB10).

## 11. Đóng góp 2: không lộ đáp án trước khi nộp (0,8 phút)
- Bảng 5.2: so sánh "đọc cả dòng rồi xóa trường" với "`select` chỉ đọc các trường được phép".
- Lý do chọn cách thứ hai: nếu quên một bước thì chỉ thiếu dữ liệu chứ không lộ, và kiểu dữ liệu do Prisma suy ra không có trường đáp án.
- Kết quả: 94 ca phân quyền đạt; PQ06 đọc nội dung phản hồi thô của 7 endpoint trước khi nộp.

## 12. Đóng góp 3: gợi ý ôn tập dựa trên luật (1 phút)
- Công thức (5.1): trọng số w = 100 − độ chính xác, chia theo phương pháp phần dư lớn nhất.
- Bảng 5.3: độ chính xác 20/40/80% cho trọng số 80/60/20, phần chia 5,00/3,75/1,25, kết quả 5/4/1.
- Đối chứng: với 65/65/70%, làm tròn thông thường cho tổng 11 câu.
- Mức độ: dưới 50% là Dễ, dưới 75% là Trung bình, còn lại là Khó. Kết quả: OT01–OT16 đạt.

## 13. Đóng góp 4: quy trình AI sinh, người duyệt, đánh giá (1 phút)
- Hình 4.7, trình tự xem giải thích (`trinh_tu_xem_giai_thich.png`).
- Sinh sẵn qua Batch API, lưu ở trạng thái PENDING, giáo viên duyệt, học viên chỉ thấy bản APPROVED.
- Nhận xét sau bài: được lưu lại, tối đa 5 lượt gọi mới mỗi ngày, chờ tối đa 15 giây, loại đầu ra chứa số không có trong dữ liệu vào, có nhận xét dự phòng.
- Công thức chi phí (5.2): chi phí giải thích phụ thuộc kích thước ngân hàng câu hỏi, không phụ thuộc số lượt xem.

## 14. Kết quả kiểm thử (0,8 phút)
- Bảng 4.9: 419/419 ca đạt (backend 387, frontend 32).
- Độ phủ dòng: backend 96,18%, frontend 40,02%.
- Bảng 4.5: 48 endpoint, 14 bảng, 14 trang, 10 module.

## 15. Đánh giá (0,7 phút)
- Hiệu năng với k6 (§4.5.3): `[CẦN SỐ LIỆU]`
- Người dùng thử, thang SUS (§4.5.4): `[CẦN SỐ LIỆU]`
- Đánh giá mù A/B lời giải thích (§5.4): `[CẦN SỐ LIỆU]`
- *Lời nói khi chưa có số:* nói rõ là đã có kịch bản và công cụ tính nhưng chưa đo. Không trình bày như đã có kết quả.

## 16. Hạn chế và bài học (0,7 phút)
- Hạn chế:
  - ngân hàng câu hỏi còn nhỏ, 10 câu mẫu;
  - chất lượng nội dung AI chưa được định lượng;
  - các trang giao diện chưa có test tự động;
  - còn lỗi bảo mật mức trung bình.
- Bài học:
  - kiểm tra trên hạ tầng thật (giới hạn theo IP không có tác dụng khi đi qua Vercel);
  - tách hạn mức AI giữa môi trường thử nghiệm và hệ thống đang chạy;
  - đo thực tế trước khi chọn mô hình.

## 17. Hướng phát triển và cảm ơn (0,5 phút)
- Hoàn thiện: các lỗi bảo mật còn mở, mở rộng ngân hàng câu hỏi, quản lý lớp học.
- Hướng mới: phần Listening với chuyển văn bản thành giọng nói (TTS), hỏi đáp ngữ pháp bằng RAG, quy đổi điểm theo dữ liệu thật.
- Lời cảm ơn.
