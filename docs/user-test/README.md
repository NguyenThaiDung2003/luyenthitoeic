# Người dùng thử

Bộ tài liệu để tổ chức buổi dùng thử trên bản đã deploy và tổng hợp kết quả cho mục 4.5 của báo cáo.

| File | Dành cho | Nội dung |
|---|---|---|
| [huong-dan-nguoi-tham-gia.md](huong-dan-nguoi-tham-gia.md) | Người tham gia | Mục đích, thời gian, việc cần làm, dữ liệu được thu |
| [kich-ban-nhiem-vu.md](kich-ban-nhiem-vu.md) | Người tham gia (phần nhiệm vụ), người tổ chức (bước dự kiến, phiếu quan sát) | 5 nhiệm vụ |
| [bang-hoi.md](bang-hoi.md) | Người tổ chức | 10 câu SUS, 4 câu về AI, 2 câu mở, cách cài Google Form |
| `ket-qua.md` | Báo cáo | Sinh tự động bởi `npm run user-test:report` |

## Dữ liệu cá nhân

- **Không thu thập dữ liệu cá nhân nào ngoài email đăng ký tài khoản thử.** Người tham gia được khuyên dùng email phụ và điền tên tự đặt ở ô "Họ và tên".
- Google Form tắt thu thập email và không hỏi tên, tuổi, trường hay số điện thoại. Phiếu trả lời không ghép với tài khoản đăng ký; phiếu quan sát chỉ ghi mã P01, P02...
- File CSV thô (có câu trả lời mở) không đưa lên git: `.gitignore` bỏ qua `docs/user-test/*.csv`. Chỉ số liệu tổng hợp được commit.
- Xóa tài khoản thử sau đợt thử (mục "Sau buổi thử").

## Trước buổi thử

1. Bản deploy chạy ổn và đã qua `deploy/smoke-test.sh` (xem [DEPLOYMENT.md](../DEPLOYMENT.md)).
2. Giáo viên tạo đề **"Đề thử nghiệm"** 20 câu ở mục "Tạo đề & Đề thi" và công bố đề.
3. Ngân hàng có đủ câu **ngoài** đề thử nghiệm ở các chủ đề của đề (nên ít nhất 20 câu mỗi chủ đề), để nhiệm vụ 4 tạo được bộ ôn tập.
4. Lời giải thích AI của 20 câu trong đề đã được tạo và duyệt ở mục "Duyệt giải thích AI" (hoặc nạp bằng `import:bank`), để nhiệm vụ 3 không phải chờ AI sinh và không phụ thuộc hạn mức Gemini. Kiểm tra `GEMINI_API_KEY` còn hạn mức cho phần "Nhận xét của AI": mỗi lượt nộp (đề thử nghiệm và bộ ôn tập) gọi AI một lần. Khi lỗi hoặc hết hạn mức, trang kết quả hiện "Nhận xét tự động từ thống kê" thay vì nhận xét AI; ghi lại trường hợp này vì nó ảnh hưởng câu A3, A4.
5. Nới giới hạn đăng nhập/đăng ký theo IP nếu nhiều người dùng chung một mạng Wi-Fi (cùng IP công khai): trong `.env.production` tăng `AUTH_RATE_LIMIT` và `GLOBAL_RATE_LIMIT` trong buổi thử, rồi trả lại sau. Các biến này được mô tả ở DEPLOYMENT.md.
6. Tạo Google Form theo [bang-hoi.md](bang-hoi.md); tự điền thử một phiếu, xuất CSV và chạy script (bên dưới) để chắc các cột được nhận đúng, rồi xóa phiếu thử trong form.
7. In hoặc chuẩn bị bản gửi: hướng dẫn cho người tham gia, phần nhiệm vụ, phiếu quan sát.
8. Ghi lại thời điểm bắt đầu đợt thử (để xóa tài khoản thử sau này).

## Trong buổi thử

1. Gửi hướng dẫn và địa chỉ trang, trả lời câu hỏi về mục đích và dữ liệu.
2. Người tham gia làm lần lượt 5 nhiệm vụ. Người tổ chức quan sát, ghi phiếu quan sát, không hướng dẫn trừ khi bí quá 2 phút.
3. Người tham gia điền Google Form ngay sau nhiệm vụ 5.

## Sau buổi thử: tính kết quả

1. Trong Google Form, mục "Câu trả lời" → "Tải câu trả lời xuống (.csv)". Lưu vào `docs/user-test/` (file này không lên git).
2. Trên máy phát triển, từ thư mục `backend/`:

   ```bash
   npm run user-test:report -- "../docs/user-test/<tên file>.csv"
   ```

   Script:
   - nhận cột theo mã đầu tiêu đề (`S1.`...`S10.`, `A1.`...`A4.`, `M1.`, `M2.`), báo lỗi nếu thiếu mã nào;
   - tính điểm SUS mỗi phiếu: 2,5 × [tổng (điểm − 1) của câu lẻ + tổng (5 − điểm) của câu chẵn], thang 0–100; phiếu thiếu câu SUS bị loại khỏi phần SUS và được in cảnh báo kèm số dòng;
   - thống kê điểm SUS (trung bình, độ lệch chuẩn, trung vị, thấp nhất, cao nhất, khoảng tin cậy 95% theo phân phối t) và từng câu SUS, câu AI (trung bình, độ lệch chuẩn, tỷ lệ chọn 4–5);
   - ghi `docs/user-test/ket-qua.md` (kèm câu trả lời mở) và `report/tables/user-test.tex` (hai bảng `table:user_test_sus`, `table:user_test_ai`).
3. Đọc lại câu trả lời mở trong `ket-qua.md`; nếu có thông tin nhận dạng thì xóa trong CSV và chạy lại.
4. Tổng hợp phiếu quan sát (tỷ lệ hoàn thành, thời gian từng nhiệm vụ) bằng tay vào báo cáo.
5. Commit `ket-qua.md` và `report/tables/user-test.tex`.

Script không gán nhãn xếp loại cho điểm SUS ("tốt", "chấp nhận được"...). Nếu báo cáo so sánh với mốc tham chiếu thì cần trích dẫn nguồn của mốc đó.

## Sau buổi thử: xóa tài khoản thử

Chạy trên máy chủ (lệnh `dc` như trong DEPLOYMENT.md), thay thời điểm bắt đầu đợt thử. Đầu tiên chỉ **liệt kê** để kiểm tra:

```bash
dc exec postgres psql -U toeic -d toeic -c "SELECT email, created_at FROM users WHERE role = 'STUDENT' AND created_at >= '2026-12-20 08:00+07' ORDER BY created_at;"
```

Nếu danh sách đúng là tài khoản thử (không lẫn học viên thật), xóa trong một giao dịch. Bộ ôn tập là đề do học viên sở hữu nên phải xóa các lượt làm bài và đề đó trước tài khoản; câu trả lời, nhận xét AI, đánh giá giải thích và lượt dùng AI tự xóa theo tài khoản hoặc lượt làm bài:

```bash
dc exec postgres psql -U toeic -d toeic -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
CREATE TEMP TABLE test_users AS
  SELECT id, email FROM users WHERE role = 'STUDENT' AND created_at >= '2026-12-20 08:00+07';
DELETE FROM attempts WHERE user_id IN (SELECT id FROM test_users)
  OR exam_id IN (SELECT id FROM exams WHERE created_by_id IN (SELECT id FROM test_users));
DELETE FROM exams WHERE created_by_id IN (SELECT id FROM test_users);
DELETE FROM login_failures WHERE email IN (SELECT email FROM test_users);
DELETE FROM users WHERE id IN (SELECT id FROM test_users);
COMMIT;
SQL
```

Kết quả tổng hợp đã nằm trong `ket-qua.md`, nên xóa tài khoản không ảnh hưởng báo cáo. Bản sao lưu hằng ngày vẫn chứa các tài khoản này tới khi hết hạn lưu giữ (`KEEP_DAYS`).
