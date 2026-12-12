# Ánh xạ bản nháp Markdown sang template LaTeX

Bản nháp: `report/bao-cao-do-an.md` (bản tổng hợp). Các tệp `chuong-1-*.md` đến `chuong-6-*.md` và `tai-lieu-tham-khao.md` trùng khớp từng dòng với các phần tương ứng của bản tổng hợp (đã so bằng `diff` ngày 2026-12-09) nên đã được xóa ngày 2026-12-10; xem lại trong lịch sử git nếu cần.

Đích: các file trong `report/Chuong/` (`1_Gioi_thieu.tex` đến `6_Ket_luan.tex`, `Phu_luc_B.tex`), ký hiệu `C4 §4.2.3` là Chương 4, mục 4.2.3 trong khung mới.

Tệp này chỉ ánh xạ, không viết lại nội dung.

## 1. Bảng ánh xạ

| Mục bản nháp | Nội dung tóm tắt | Đích trong template | Ghi chú |
|---|---|---|---|
| Trang tiêu đề (dòng 1–12) | Đề tài, ô sinh viên, GVHD, trường, năm | `Bia.tex`, `Bia_lot.tex` | Các ô `[CẦN BỔ SUNG]` đã thành `\todo` trên bìa |
| Việc còn thiếu (dòng 14–25) | Bảng đếm nhãn theo chương | Không chuyển | Thay bằng `\listoftodos` và bộ đếm `\todo` trong `DoAn.tex` |
| Mục lục (dòng 27–34) | Liên kết các chương | Không chuyển | LaTeX sinh mục lục tự động |
| 1.1 Lý do chọn đề tài | Vai trò TOEIC; ba khó khăn của người tự học; hệ thống làm gì | C1 §1.1 Đặt vấn đề | Đã viết ngày 2026-12-12 (P4.3): bốn khó khăn của học viên và khó khăn của giáo viên; đoạn "hệ thống làm gì" chuyển sang §1.3; còn `\todo` trích dẫn và số liệu khảo sát |
| 1.2 Mục tiêu | Bảng mục tiêu và trạng thái | C1 §1.2 Mục tiêu và phạm vi | Đã viết ngày 2026-12-12 (P4.3) thành văn xuôi; cột "Trạng thái" để dành cho C6 §6.1; hạn chế sản phẩm hiện có chờ mục 2.1 |
| 1.3 Đối tượng sử dụng | Học viên, giáo viên | C1 §1.2 | Đã viết ngày 2026-12-12 (P4.3), gộp vào đoạn chức năng chính |
| 1.4 Phạm vi | Trong và ngoài phạm vi | C1 §1.2 | Đã viết ngày 2026-12-12 (P4.3), ngoài phạm vi theo PRD §5 |
| 1.5 Phương pháp thực hiện | Quy trình theo bước, nhánh git, DEVLOG | C1 §1.3 Định hướng giải pháp | Đã viết ngày 2026-12-12 (P4.3): hướng tiếp cận, giải pháp, bốn đóng góp khớp C5, kết quả khớp C4; bỏ phần quy trình git |
| 1.6 Cấu trúc báo cáo | Giới thiệu 6 chương cũ | C1 §1.4 Bố cục đồ án | Đã viết lại ngày 2026-12-12 (P4.3) theo tên chương mới |
| 2.1 Bài thi TOEIC Reading | Cấu trúc Part 5–7, thang điểm, quy đổi | C2 §2.1 Khảo sát hiện trạng (phần bối cảnh) hoặc C3 | Đã chuyển ngày 2026-12-10 (P2.4) vào C3 §3.1 |
| 2.2 Luyện tập có phản hồi | Chưa có nội dung, chỉ có nhãn trích dẫn | C3 | Cần nguồn trước khi viết |
| 2.3 Mô hình ngôn ngữ lớn | LLM, thiết kế prompt, đầu ra có cấu trúc, rủi ro | C3 | Đã chuyển ngày 2026-12-10 (P2.4) vào C3 §3.4 |
| 2.4 Công nghệ sử dụng (bảng) | Bảng công nghệ và phiên bản | C4 §4.3.1 Thư viện và công cụ sử dụng | Đã viết ngày 2026-12-12 (P3.5): Bảng 4.4 với phiên bản đã cài thật |
| 2.4 (đoạn lý do chọn phiên bản) | TS 6, Prisma 7 | C4 §4.3.1 | Chưa đưa vào; lý do chọn TS 6, Prisma 7 vẫn chỉ có trong CLAUDE.md |
| 2.4.1 JSON Web Token | JWT, cookie HttpOnly | C3 | Đã chuyển ngày 2026-12-10 (P2.4) vào C3 §3.3.1 |
| 2.4.2 bcrypt | Hàm băm chậm có muối, chi phí 12 | C3 | Đã chuyển ngày 2026-12-10 (P2.4) vào C3 §3.3.2 |
| 2.4.3 Khóa dòng PostgreSQL | `SELECT ... FOR UPDATE` | C3 | Đã chuyển ngày 2026-12-10 (P2.4) vào C3 §3.2.3; ứng dụng cụ thể vẫn để cho C5 |
| 3.1 Yêu cầu chức năng (F1–F10) | Bảng yêu cầu | C2 §2.2 Tổng quan chức năng; C2 §2.3 Đặc tả chức năng | Đã chuyển ngày 2026-12-10 (P1.5): use case ở C2 §2.2, đặc tả ở C2 §2.3, viết lại theo mã nguồn hiện tại |
| 3.2 Yêu cầu phi chức năng | Bảo mật, tin cậy, công bằng, giao diện | C2 §2.4 Yêu cầu phi chức năng | Đã chuyển ngày 2026-12-10 (P1.5), thêm chi phí vận hành AI |
| 3.3 Quy tắc nghiệp vụ | 6 quy tắc | C2 §2.2.3 Quy trình nghiệp vụ hoặc C2 §2.3 | Đã chuyển ngày 2026-12-10 (P1.5) vào luồng phát sinh và tiền điều kiện của các đặc tả ở C2 §2.3 |
| 3.4 Kiến trúc tổng thể (sơ đồ + đoạn) | Trình duyệt → Next.js → NestJS → PostgreSQL | C4 §4.1.1 Lựa chọn kiến trúc phần mềm | Đã chuyển ngày 2026-12-10 (P2.5) vào C4 §4.1.1, sơ đồ vẽ lại thành `goi_kien_truc_tang` |
| 3.4 Bảng module backend | 8 module | C4 §4.1.2 Thiết kế tổng quan; C4 §4.1.3 Thiết kế chi tiết gói | Đã chuyển ngày 2026-12-10 (P2.5) vào C4 §4.1.2–4.1.3 (biểu đồ gói, bảng 4.1) |
| 3.5 Thiết kế cơ sở dữ liệu | ERD, 11 bảng, ràng buộc CHECK và chỉ mục một phần | C4 §4.2.3 Thiết kế cơ sở dữ liệu | Đã chuyển ngày 2026-12-10 (P2.5) vào C4 §4.2.3, cập nhật thành 13 bảng |
| 3.6 Thiết kế API | 42 endpoint theo nhóm | C4 §4.2 (thêm mục con hoặc đưa vào §4.2.2) | Template không có mục API riêng; cần quyết định vị trí |
| 3.7 Thiết kế giao diện | 11 màn hình, phần lược bỏ | C4 §4.2.1 Thiết kế giao diện | Đã chuyển ngày 2026-12-10 (P2.5) vào C4 §4.2.1; §4.3.3 đã viết ngày 2026-12-12 (P3.5), ảnh thật chờ chụp vào `Hinhve/screens/` |
| 4.1 Tổ chức mã nguồn | Bảng quy mô mã; `npm run dev` | C4 §4.3.2 Kết quả đạt được | Đã viết ngày 2026-12-12 (P3.5): Bảng 4.5, số đo lại |
| 4.2 Xác thực và phân quyền | Guard toàn cục, `@Public()`, chống dò email | C4 §4.3 (tóm lược) + C5 | Ứng viên C5: mặc định khóa mọi endpoint |
| 4.3 Nạp dữ liệu câu hỏi | Kiểm tra toàn bộ, báo số dòng, giao dịch | C4 §4.3.3 Minh họa các chức năng chính | Chưa đưa vào §4.3.3 (§4.3.3 chọn bảy màn hình chính); quy trình nạp được tóm tắt ở §4.5.2 |
| 4.4.1 Đếm giờ phía máy chủ | `expires_at`, `performance.now()` | C5 §5.1 | Đã viết ngày 2026-12-12 (P4.2): cơ chế đồng hồ máy chủ ở `section:chong_nop_trung` |
| 4.4.2 Tự lưu | Lưu mỗi 5 giây, giữ câu chưa lưu khi mất mạng | C5 §5.1 | Đã viết ngày 2026-12-12 (P4.2): gộp vào §5.1 |
| 4.4.3 Không lộ đáp án | `select` liệt kê trường | C5 §5.2 | Đã viết ngày 2026-12-12 (P4.2): Bảng 5.2 so sánh hai cách lọc trường |
| 4.4.4 Chấm một lần | Sơ đồ tuần tự, khóa dòng | C5 | Sơ đồ đã vẽ lại thành `trinh_tu_nop_bai` (C4 §4.2.2); C4 chỉ tóm lược và trỏ tới khung C5 §`section:chong_nop_trung` |
| 4.4.5 Gia hạn phiên | Refresh mỗi 15 phút | C5 §5.1 | Đã viết ngày 2026-12-12 (P4.2): cơ chế thứ năm ở §5.1 |
| 4.5 Chấm điểm | `gradeAnswers`, công thức điểm ước lượng | C4 §4.3.3 | Đã viết ngày 2026-12-12 (P3.5): công thức `eq:diem_uoc_luong` ở §4.4.1 |
| 4.6 Thống kê | SQL `GROUP BY`, `FILTER`, CTE | C4 §4.3.3 | Chỉ mô tả giao diện ở §4.3.3 (`fig:man_hinh_thong_ke`); chưa trình bày SQL |
| 4.7 Thuật toán gợi ý ôn tập | 5 bước, ví dụ phần dư lớn nhất | C5 §5.3 | Đã viết ngày 2026-12-12 (P4.2): công thức `eq:chia_cau`, Bảng 5.3; viết bằng văn xuôi, không dùng `algorithm2e` |
| 4.8 Giải thích bằng AI | Luồng 5 bước, cache, giới hạn lượt, chọn model | C5 §5.4 | Đã viết ngày 2026-12-12 (P4.2): `section:quy_trinh_ai`, công thức chi phí `eq:chi_phi`; còn thiếu giá token và kết quả chấm |
| 4.9 Triển khai | Docker, Vercel, Render | C4 §4.5 Triển khai | Đã viết ngày 2026-12-12 (P3.5) theo VPS + Caddy; Vercel, Render là phương án cũ ở DEPLOYMENT.md mục 6, không đưa vào báo cáo |
| 5 (đoạn mở đầu) | Ngày đo 2026-11-01 | C4 §4.4 Kiểm thử | Thay bằng số đo mới ngày 2026-12-12 (P3.5) |
| 5.1 Phương pháp | Bảng loại test, công cụ | C4 §4.4 | Đã viết ngày 2026-12-12 (P3.5): đoạn ba lớp test và ba kỹ thuật ở đầu §4.4 |
| 5.2 Kết quả tự động | Số test, độ phủ, `npm audit`, phân bổ test | C4 §4.4 | Đã viết ngày 2026-12-12 (P3.5): Bảng 4.9, số đo lại; chưa đưa `npm audit` |
| 5.3 Ca kiểm thử nghiệp vụ | Bảng 14 ca | C4 §4.4 | Đã viết ngày 2026-12-12 (P3.5): Bảng 4.6–4.8 (134 ca), 285 ca còn lại ở phụ lục B sinh tự động |
| 5.4 Kiểm thử toàn luồng | Luồng 6 bước, hai lỗi tìm được | C4 §4.4 | Xem mâu thuẫn ở mục 3 |
| 5.5 Đánh giá bảo mật | Lỗi đã sửa và còn mở | C4 §4.4 | Lỗi giới hạn đăng nhập qua Vercel là ứng viên C5 |
| 5.6 Đánh giá giải thích AI | Phương pháp, trạng thái 11/60 | C5 §5.4 | Thiếu số liệu; §5.4 tự nạp `tables/eval.tex` khi có |
| 5.7 Đánh giá với người dùng | Chưa thực hiện | C4 §4.4 | Thiếu số liệu |
| 5.8 Đánh giá hiệu năng | Chưa đo | C4 §4.4 | Thiếu số liệu |
| 5.9 Giới hạn của kiểm thử | 4 giới hạn | C4 §4.4 (cuối mục) và C6 §6.1 | |
| 6.1 Kết quả đạt được | Danh sách chức năng, 235 test | C6 §6.1 Kết luận | Đã viết ngày 2026-12-12 (P4.4) với số liệu mới (419 ca); so sánh cụ thể chờ Bảng 2.1 |
| 6.2 Đóng góp | Phòng thi, thuật toán gợi ý | C6 §6.1 (tóm lược) + C5 (chi tiết) | Đã viết ngày 2026-12-12 (P4.4), bốn đóng góp khớp C5 |
| 6.3 Hạn chế | 9 hạn chế | C6 §6.1 | Đã viết ngày 2026-12-12 (P4.4) theo danh sách lỗi còn mở của v1.0 |
| 6.4 Hướng phát triển | 6 hướng | C6 §6.2 Hướng phát triển | Đã viết ngày 2026-12-12 (P4.4): hoàn thiện (bảo mật, ngân hàng câu hỏi, lớp học) rồi hướng mới (Listening với TTS, RAG, quy đổi điểm) |
| Tài liệu tham khảo | Bảng loại nguồn cần tìm | `Danh_sach_tai_lieu_tham_khao.bib` (rỗng) | Các dòng trở thành `\todo{CẦN TRÍCH DẪN: ...}` tại chỗ dùng |

## 2. Mục của template mà bản nháp chưa có

| Mục template | Tình trạng trong bản nháp |
|---|---|
| Lời cảm ơn | Bản nháp viết ngày 2026-12-12 (P4.4), còn `\todo` tên người cần cảm ơn |
| Tóm tắt nội dung đồ án (200–350 từ) | Đã viết ngày 2026-12-12 (P4.4), 333 từ |
| Abstract tiếng Anh (không bắt buộc) | Không có |
| Danh mục thuật ngữ và từ viết tắt | Không có |
| Đoạn tổng quan đầu chương và kết chương | Không chương nào có |
| C2 §2.1 Khảo sát hiện trạng (so sánh sản phẩm tương tự, nhu cầu người dùng) | Không có; 1.1 chỉ nêu khó khăn, chưa có nguồn hay khảo sát |
| C2 §2.2.1 Biểu đồ use case tổng quát | Không có (chỉ có bảng F1–F10) |
| C2 §2.2.2 Biểu đồ use case phân rã | Không có |
| C2 §2.2.3 Quy trình nghiệp vụ (biểu đồ hoạt động) | Không có (chỉ có danh sách quy tắc ở 3.3) |
| C2 §2.3 Đặc tả use case (luồng chính, luồng phụ, điều kiện) | Không có |
| C3 Lựa chọn thay thế cho từng công nghệ và lý do chọn | Không có |
| C4 §4.1.2 Biểu đồ gói UML | Không có (chỉ có bảng module) |
| C4 §4.1.3 Thiết kế chi tiết gói (biểu đồ lớp theo gói) | Không có |
| C4 §4.2.1 Ảnh giao diện | Không có (có nhãn `[CẦN BỔ SUNG]`) |
| C4 §4.2.2 Thiết kế lớp (thuộc tính, phương thức, biểu đồ trình tự) | Không có; chỉ có một sơ đồ tuần tự ở 4.4.4 |
| C4 §4.2.3 Thiết kế chi tiết từng bảng (cột, kiểu, khóa) | Chỉ có ERD và vai trò bảng |
| C4 §4.3.3 Ảnh minh họa chức năng chính | Không có |
| C5 Cấu trúc mỗi giải pháp gồm vấn đề, giải pháp, kết quả | Đã viết ngày 2026-12-12 (P4.2) theo đúng cấu trúc |
| C6 §6.1 So sánh với sản phẩm tương tự và bài học kinh nghiệm | Đã viết ngày 2026-12-12 (P4.4); bốn bài học từ sự cố có thật trong DEVLOG; so sánh cụ thể chờ Bảng 2.1 |
| Phụ lục đặc tả use case | Không có |
| Việc mới sau ngày 2026-11-01: CI GitHub Actions (lint, test, build), workflow `keep-awake.yml`, `AuthProvider` thử lại khi máy chủ khởi động nguội | Không có trong bản nháp; có trong `DEVLOG.md` và git log |

## 3. Mâu thuẫn và điểm lệch

| # | Vị trí | Mâu thuẫn | Đối chiếu với repo |
|---|---|---|---|
| 1 | 5.1, 5.4, 5.9 | 5.1 ghi test toàn luồng bằng Playwright "chạy thủ công, không nằm trong bộ test tự động"; 5.4 ghi luồng "được chạy tự động trên Chromium"; 5.9 ghi "luồng trình duyệt chưa đưa vào bộ test tự động". | `DEVLOG.md` (B11) ghi: "Chạy luồng người dùng trên Chromium bằng Playwright đặt ngoài repo". Repo không có cấu hình hay tệp test Playwright, Playwright chỉ xuất hiện trong `package-lock.json`. Cách diễn đạt đúng: kịch bản Playwright tự điều khiển trình duyệt nhưng nằm ngoài repo và được chạy thủ công, không thuộc `npm test` hay CI. 5.4 cần sửa chữ "tự động". |
| 2 | Dòng 12 và 1.2, 4.8, 6.1 | Ghi chú đầu tệp nói "Tính năng AI giải thích đáp án chưa triển khai", trong khi 1.2 ghi "Đã hoàn thành", 4.8 mô tả cài đặt và 6.1 liệt kê là kết quả. | Module `backend/src/ai` và `backend/prompts` tồn tại; ghi chú dòng 12 đã lỗi thời. |
| 3 | Dòng 12 và README | Dòng 12 ghi "Chưa có mẫu của trường". | Template đã có trong `report/template/`. |
| 4 | 5.6 | Phương pháp nói "lấy ngẫu nhiên 50 đến 100 mẫu", nhưng tổng số lời giải thích cần sinh chỉ là 60 (cùng mục ghi "11 trên 60"). | Với 10 câu mẫu, 3 đáp án sai mỗi câu và 2 phiên bản prompt thì tổng là 60, nên không thể lấy 100 mẫu; cần sửa phương pháp hoặc ghi rõ cỡ mẫu theo ngân hàng hiện có. |
| 5 | 2.4 | Bảng ghi Vitest "4.1.12 và 5.0.5" mà không nói bản nào ở phía nào; không ghi phiên bản Supertest và Testing Library. | Đã kiểm tra: backend dùng Vitest 4.1.12, frontend dùng Vitest 5.0.5; `package.json` khai báo Supertest `^7.0.0`, `@testing-library/react` `^16.3.3`. NestJS 12.3.2, Prisma 7.10.1, Node 26.13.0, PostgreSQL 18 khớp với repo. |
| 6 | 1.6 | Bố cục báo cáo mô tả 6 chương cũ (Cơ sở lý thuyết, Cài đặt, Kiểm thử...). | Không khớp với 6 chương của template mới. |
| 7 | Tài liệu tham khảo, dòng 2.3 | Ghi "viết khi làm B7". | B7 (AI) đã làm xong ngày 2026-11-01. |
| 8 | 5.2, 6.1, 4.1 | Số test (215 + 20 = 235), độ phủ, số dòng mã đo ngày 2026-11-01. | Sau đó có thêm hai commit sửa mã (khởi động nguội, CI), nên các số này có thể đã lệch. Cần đo lại trước khi đưa vào báo cáo. Đã kiểm tra lại: 13 tệp test backend, 11 model Prisma, 42 thao tác trong `openapi.yaml` vẫn khớp. |
| 9 | 4.9 và 6.3 | 4.9 không nhắc tình trạng backend ngủ; 6.3 nói "backend có thể ngủ và khởi động chậm dù đã có lịch gọi định kỳ". | Lịch gọi định kỳ (`keep-awake.yml`) được thêm ngày 2026-11-02, sau ngày viết chương 4; nên mô tả ở C4 §4.5. |

Ngoài các điểm trên, bảng "Việc còn thiếu" của bản nháp khớp với số nhãn thực tế trong từng chương (7 CẦN SỐ LIỆU, 10 CẦN TRÍCH DẪN, 3 CẦN BỔ SUNG), và tổng số test trong bảng phân bổ (215) khớp với dòng tổng.
