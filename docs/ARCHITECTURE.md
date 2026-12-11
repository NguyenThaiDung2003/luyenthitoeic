# Kiến trúc hệ thống

## 1. Tổng quan
```text
Trình duyệt ──> Next.js (cổng 3002) ──/api/* (rewrite)──> NestJS (cổng 3001) ──> PostgreSQL (cổng 5434)
```

- **Frontend:** Next.js App Router, TypeScript, Tailwind CSS. Trình duyệt chỉ gọi `/api/*` cùng nguồn, Next.js chuyển tiếp sang backend.
- **Backend:** NestJS, chia module theo nghiệp vụ. Mọi kiểm tra quyền và chấm điểm nằm ở đây.
- **CSDL:** PostgreSQL chạy bằng Docker Compose, truy cập qua Prisma. Dùng cổng 5434 vì máy phát triển đã có dịch vụ ở 5432 và 5433; frontend dùng 3002 vì 3000 cũng đã bị chiếm.
- **Phiên bản:** dùng bản ổn định mới nhất, gồm Node 26 và Prisma 7.

## 2. Xác thực
- Đăng nhập trả JWT trong cookie `access_token` có `HttpOnly`, `SameSite=Lax`, và `Secure` khi chạy production. JavaScript trên trang không đọc được token.
- Backend cũng nhận header `Authorization: Bearer`, dùng cho test và công cụ dòng lệnh.
- Đăng nhập sai `LOGIN_MAX_FAILURES` lần (mặc định 5) trong 15 phút thì email bị khóa 15 phút, trả 429 kèm `Retry-After`, kể cả khi sau đó nhập đúng mật khẩu. Bộ đếm lưu ở bảng `login_failures` để còn sau khi khởi động lại; ghi một lần sai bằng một câu `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` nên yêu cầu đồng thời không đếm hụt. Kiểm tra khóa chạy trước khi tìm người dùng nên email có thật hay không cho cùng phản hồi.
- `JwtAuthGuard` và `RolesGuard` đăng ký toàn cục: mọi endpoint mặc định cần đăng nhập, endpoint công khai phải khai báo `@Public()` rõ ràng.

## 3. ERD
```mermaid
erDiagram
  users ||--o{ attempts : "làm"
  users ||--o{ exams : "tạo"
  users ||--o{ questions : "tạo"
  users ||--o{ passages : "tạo"
  topics ||--o{ questions : "phân loại"
  passages ||--o{ questions : "chứa"
  exams ||--o{ exam_questions : "gồm"
  questions ||--o{ exam_questions : "thuộc"
  exams ||--o{ attempts : "được làm"
  attempts ||--o{ answers : "có"
  attempts ||--o| attempt_feedback : "được nhận xét"
  users ||--o{ ai_usage : "dùng AI"
  questions ||--o{ answers : "được trả lời"
  questions ||--o{ ai_explanations : "được giải thích"
```

## 4. Giải thích từng bảng
| Bảng | Vai trò | Trường đáng chú ý |
|---|---|---|
| `users` | Tài khoản | `email` duy nhất, `password_hash`, `role` (`STUDENT`, `TEACHER`) |
| `topics` | Chủ đề để lọc và thống kê | `name` duy nhất |
| `passages` | Đoạn văn của Part 6, 7 | `title`, `content`, `source`, `license` |
| `questions` | Ngân hàng câu hỏi | `part`, `content`, `options` (4 lựa chọn), `correct_option`, `difficulty`, `explanation`, `source`, `license`, `audio_url`, `transcript`, `archived_at` |
| `exams` | Đề thi hoặc bộ ôn tập | `kind` (`STANDARD`, `REVIEW`), `status` (`DRAFT`, `PUBLISHED`), `duration_minutes` |
| `exam_questions` | Liên kết đề và câu | Khóa chính (`exam_id`, `question_id`), `position` duy nhất trong đề |
| `attempts` | Một lượt làm bài | `status`, `started_at`, `expires_at`, `submitted_at`, `auto_submitted`, `correct_count`, `total_questions`, `estimated_score` |
| `answers` | Câu trả lời trong một lượt | Khóa chính (`attempt_id`, `question_id`), `selected_option`, `is_flagged`, `is_correct` |
| `ai_explanations` | Lời giải thích AI sinh sẵn | Duy nhất theo (`question_id`, `selected_option`, `prompt_version`), `content`, `model`, `status` (PENDING, APPROVED, REJECTED), `input_tokens`, `output_tokens`, `reviewed_by_id`, `reviewed_at`, `helpful_count`, `not_helpful_count` |
| `ai_batch_jobs` | Job Batch API đã gửi | `name` duy nhất (`batches/...`), `state`, `items` (các cặp câu–đáp án trong job), `finished_at` |
| `ai_usage` | Số lượt gọi AI mỗi ngày của từng người (ngày giờ Việt Nam) | Khóa chính (`user_id`, `date`), `count`; từ P2.1 dùng để giới hạn số lần sinh nhận xét sau bài |
| `attempt_feedback` | Nhận xét của AI cho một lượt đã nộp, dùng làm cache | Khóa chính `attempt_id` (xóa theo lượt), `content`, `model`, `prompt_version`, `input_tokens`, `output_tokens` |
| `ai_explanation_feedback` | Phản hồi hữu ích hay không | Khóa chính (`explanation_id`, `user_id`), `helpful` |
| `login_failures` | Số lần đăng nhập sai theo email để khóa tạm | Khóa chính `email` (chuỗi đã chuẩn hóa, không là khóa ngoại tới `users` để email chưa đăng ký bị xử lý như email có thật), `fail_count`, `window_start`, `locked_until` |

## 5. Quan hệ
- `topics` 1-n `questions`: mỗi câu có đúng một chủ đề, nhờ đó thống kê điểm yếu không bị đếm trùng.
- `passages` 1-n `questions`: `passage_id` để trống với Part 5; một đoạn văn có nhiều câu.
- `exams` n-n `questions` qua `exam_questions`: một câu dùng lại được ở nhiều đề, `position` giữ thứ tự.
- `users` 1-n `attempts`, `exams` 1-n `attempts`: một học viên làm một đề nhiều lần.
- `attempts` 1-n `answers`: `is_correct` chỉ có giá trị sau khi chấm.
- `exams.created_by_id` vừa là giáo viên tạo đề, vừa là học viên sở hữu bộ ôn tập (`kind = REVIEW`).

## 6. Quyết định thiết kế
- **Không xóa cứng câu hỏi đã dùng:** `archived_at` giữ lại câu cũ, để kết quả lịch sử không thay đổi.
- **Một lượt đang làm:** chỉ mục duy nhất một phần trên (`user_id`, `exam_id`) với điều kiện `status = 'IN_PROGRESS'`, tránh tạo trùng khi bấm nhanh.
- **Không tin đồng hồ trình duyệt:** `expires_at` tính ở máy chủ; khi bắt đầu lượt, trình duyệt chỉ nhận số giây còn lại để hiển thị.
- **Hết giờ:** không nhận lưu thêm. Lượt quá hạn được chấm theo câu đã lưu khi có yêu cầu kế tiếp liên quan đến lượt đó, và đánh dấu `auto_submitted`.
- **Nộp một lần:** lưu nháp và chấm bài đều khóa dòng `attempts` bằng `SELECT ... FOR UPDATE` trong giao dịch. Yêu cầu nộp thứ hai chờ khóa, thấy bài đã nộp và nhận 409.
- **Không lộ đáp án:** truy vấn đề thi cho học viên dùng `select` liệt kê từng trường được phép, nên đáp án không được lấy ra khỏi CSDL. Chỉ endpoint kết quả của lượt đã nộp mới đọc đáp án.
- **Phiên làm bài:** phòng thi gọi `POST /auth/refresh` định kỳ, vì đề có thể dài hơn thời hạn token.
- **Điểm ước lượng:** `max(5, round(495 × đúng / tổng ÷ 5) × 5)`. Đây là quy đổi tuyến tính, không phải bảng điểm chính thức của ETS.

- **Giải thích bằng AI (sinh sẵn, duyệt trước):** `npm run generate:explanations` tạo lời giải thích cho mọi cặp (câu chưa lưu trữ, đáp án sai) chưa có bản nào, bằng prompt `backend/prompts/explain-answer.md`; mặc định gửi một job Batch API (chạy lại lần sau để thu kết quả), cờ `--sync` gọi từng cặp khi khóa không dùng được Batch. Kết quả lưu PENDING kèm model, phiên bản prompt, token vào/ra; chạy lại không trùng nhờ bỏ cặp đã có, bỏ cặp trong job chưa xong và ràng buộc unique. Giáo viên sửa, duyệt hoặc loại ở trang Duyệt giải thích AI. Học viên chỉ đọc bản APPROVED và chỉ sau khi nộp bài; chưa có bản duyệt thì thấy giải thích soạn sẵn. Backend không gọi AI khi phục vụ học viên, nên chi phí AI cố định theo ngân hàng câu. Lời gọi Gemini dùng REST bằng `fetch`, đầu ra luôn được kiểm tra lại; lỗi 500, 503 thử lại tối đa 2 lần, 429 dừng ngay.
- **Nhận xét sau bài (gọi AI trực tiếp, có giới hạn):** `GET /attempts/{id}/feedback` tách khỏi API kết quả để trang kết quả không chờ AI. Đầu vào chỉ là số liệu đã tính: điểm, tỷ lệ đúng theo chủ đề của lượt, xu hướng tối đa 5 lượt tính tới lượt này, chủ đề do thuật toán gợi ý chọn; không có tên, email hay id. Prompt `backend/prompts/attempt-feedback.md` (đổi bằng `AI_FEEDBACK_PROMPT_VERSION`). Lượt gọi được giữ chỗ trước bằng một câu `INSERT ... ON CONFLICT DO UPDATE ... RETURNING count` trên `ai_usage`, vượt `AI_FEEDBACK_DAILY_LIMIT` (mặc định 5) thì không gọi. Gọi với `AI_FEEDBACK_TIMEOUT_MS` (mặc định 15000) và không thử lại. Đầu ra bị loại nếu sai định dạng, quá 1200 ký tự hoặc chứa số không có trong dữ liệu đầu vào. Mọi trường hợp không có nhận xét của AI đều trả nhận xét dựng từ thống kê (`source = FALLBACK`) và không lưu, để lần mở sau còn thử lại. Lưu ở bảng riêng `attempt_feedback` thay vì `ai_explanations`, vì nhận xét thuộc một học viên và một lượt, không gắn câu hỏi, không qua duyệt; dùng chung bảng sẽ phải cho khóa câu hỏi nhận null và lọc thêm ở hàng đợi duyệt.
- **Đánh giá lời giải thích AI (chấm mù A/B):** `npm run eval:export -- [số-cặp, mặc định 60] [--model]` chọn các cặp (câu, đáp án sai) xoay vòng theo part rồi theo chủ đề, ưu tiên câu chưa được chọn. Mỗi cặp được sinh bằng hai cấu hình cùng model: A dùng prompt thật `explain-answer` (có chủ đề và giải thích soạn sẵn), B dùng `explain-answer-short` (bỏ hai thông tin này khỏi cả prompt lẫn dữ liệu). Tiến độ ghi vào `data/eval/<ngày>.progress.json` sau mỗi lượt, chạy lại thì đi tiếp; gặp 429 thì dừng. Xong hết thì xáo trộn các dòng, gán mã `R001…`, xuất `data/eval/<ngày>.csv` (cột chấm `dung_noi_dung`, `de_hieu`, `huu_ich` từ 1 đến 5, `ghi_chu`) và file khóa `<ngày>.key.json` (cấu hình, số token của từng mã dòng), rồi xóa file tiến độ. Số token chỉ nằm trong file khóa vì prompt B ngắn hơn sẽ làm lộ cấu hình. Script không ghi gì vào CSDL. `npm run eval:report -- <file-csv> [file-khóa]` tính theo cấu hình: trung bình và độ lệch chuẩn mẫu từng tiêu chí, tỷ lệ có lỗi nội dung (`dung_noi_dung` ≤ 2), token trung bình và chi phí mỗi lượt theo giá trong `data/eval/pricing.json` (người dùng nhập; trống thì ghi "chưa có giá"); ghi `report/tables/eval.tex` (`\label{table:eval}`) và `docs/eval-results.md`.
- **Sinh câu hỏi:** script `npm run generate:questions -- <cấu-hình>` gọi Gemini bằng model riêng `GEMINI_GENERATION_MODEL`, prompt `backend/prompts/generate-question.md`, văn bản nguồn mở ở `data/corpus/`. Kết quả qua validator import, các luật riêng theo part, luật chống chép (không được chép liền 8 từ từ văn bản nguồn) và bước loại câu gần giống (Jaccard trên 3-gram ký tự, ngưỡng 0,7) so với CSDL, câu mẫu và các file đã sinh. Script chỉ đọc CSDL và ghi `data/generated/<ngày>.json`; trước khi nạp, `npm run review:sample -- <file-json> [phần-trăm]` lấy ngẫu nhiên 25% số câu ra `data/review/<ngày>.csv` để người dùng chấm tay ba tiêu chí Y/N (đáp án, ngữ pháp, chủ đề), `npm run review:score -- <file-csv>` tính tỷ lệ lỗi theo tiêu chí và theo part rồi ghi vào `docs/data-quality.md`; sau đó giáo viên sửa hoặc loại câu lỗi và nạp bằng `npm run import:questions`.

## 7. Module backend
| Module | Trách nhiệm |
|---|---|
| `auth` | Đăng ký, đăng nhập, JWT, guard |
| `topics`, `passages`, `questions` | Ngân hàng câu hỏi |
| `exams` | Tạo đề, chọn ngẫu nhiên, xuất bản |
| `attempts` | Làm bài, lưu nháp, nộp, chấm điểm, kết quả |
| `stats` | Thống kê học viên |
| `recommendations` | Gợi ý ôn tập |
| `teacher-stats` | Thống kê giáo viên |
| `ai` | Học viên đọc lời giải thích đã duyệt, phản hồi, nhận xét sau bài; giáo viên duyệt; client Gemini và logic sinh sẵn cho script |

## 8. API theo màn hình
Tiền tố `/api`. Đặc tả đầy đủ trong [`openapi.yaml`](openapi.yaml).

| Màn hình | Endpoint |
|---|---|
| Đăng nhập | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Trang chủ học viên | `GET /stats/me/overview`, `GET /stats/me/topics`, `GET /attempts` |
| Danh sách đề | `GET /exams`, `POST /exams/{id}/attempts` |
| Phòng thi | `GET /attempts/{id}`, `PUT /attempts/{id}/answers`, `POST /attempts/{id}/submit` |
| Kết quả | `GET /attempts/{id}/result`, `GET /attempts/{id}/feedback`, `GET /attempts/{id}/questions/{questionId}/explanation`, `POST /ai-explanations/{id}/feedback` |
| Điểm yếu và gợi ý | `GET /stats/me/topics`, `GET /stats/me/trend`, `GET /recommendations`, `POST /recommendations/review-sets` |
| Ngân hàng câu hỏi | `GET, POST /questions`, `GET, PATCH, DELETE /questions/{id}`, tương tự `/passages`, `GET, POST /topics` |
| Tạo đề | `POST /exams`, `POST /exams/random`, `GET, PATCH, DELETE /exams/{id}`, `POST /exams/{id}/publish` |
| Thống kê giáo viên | `GET /teacher/stats/overview`, `/topics`, `/hardest-questions`, `/students-at-risk` |
| Duyệt giải thích AI | `GET /teacher/ai-explanations?status&topicId&page&pageSize`, `GET, PATCH /teacher/ai-explanations/{id}`, `POST /teacher/ai-explanations/{id}/approve`, `POST /teacher/ai-explanations/{id}/reject` |
| Hệ thống | `GET /health` |
