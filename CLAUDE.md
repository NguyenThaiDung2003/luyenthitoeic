# Luyện thi TOEIC Reading

## Mô tả dự án
Hệ thống luyện thi TOEIC Reading có AI giải thích và gợi ý ôn tập. Đây là đồ án tốt nghiệp.

## Stack
- **Frontend**: Next.js, TypeScript, Tailwind CSS
- **Backend**: NestJS
- **Cơ sở dữ liệu**: PostgreSQL, Prisma
- **Xác thực**: JWT
- **AI**: Google Gemini qua REST, prompt ở `backend/prompts`, cấu hình bằng `GEMINI_API_KEY`, `GEMINI_MODEL`

## Tài liệu
| File | Nội dung |
|---|---|
| `docs/PROMPTS.md` | Bộ prompt theo thứ tự thực hiện, gồm phần hoãn |
| `docs/PRD.md` | Yêu cầu, suy ra từ thiết kế |
| `docs/ARCHITECTURE.md`, `docs/openapi.yaml` | Dữ liệu, API, quyết định kỹ thuật |
| `docs/SECURITY_REVIEW.md` | Kết quả rà soát và lỗi còn mở |
| `docs/DEPLOYMENT.md` | Triển khai, sao lưu, checklist |
| `docs/AWS_SETUP.md`, `docs/PRODUCTION_CHECKLIST.md` | Dựng hạ tầng AWS, kiểm tra production |

## Cấu trúc repo
| Thư mục | Vai trò |
|---|---|
| `frontend/` | Ứng dụng web Next.js |
| `backend/` | API NestJS và Prisma schema |
| `design/` | Thiết kế giao diện, wireframe |
| `docs/` | Tài liệu kỹ thuật, đặc tả |
| `data/` | Dữ liệu đề thi, dữ liệu mẫu |
| `report/` | Báo cáo đồ án |

File `.gitkeep` chỉ để giữ thư mục rỗng trong git; xóa khi thư mục đã có nội dung.

## Quy tắc làm việc

### Trước khi viết code
- Dùng Plan mode, liệt kê file sẽ tạo hoặc sửa và lý do, rồi chờ duyệt.

### Sau khi xong
- Chạy test.
- Tóm tắt đã thay đổi gì.
- Giải thích các đoạn quan trọng bằng tiếng Việt.
- Ghi vào `DEVLOG.md`.

### Luôn tuân thủ
- Comment trong code viết bằng tiếng Việt.
- Viết test cho logic quan trọng.
- Không đưa khóa API vào code. Dùng biến môi trường; `.env` không được đưa lên git.
- Mọi lời gọi AI chỉ nằm ở backend; frontend không gọi AI trực tiếp.
- Prompt cho AI để trong `backend/prompts/`, không viết cứng trong code.
- Không tự thêm thư viện hay đổi kiến trúc khi chưa hỏi.
- Mã nguồn đã đóng băng từ v1.0: chỉ sửa lỗi, không thêm tính năng.

## Quy ước đặt tên
| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| Component React | `PascalCase` | `QuestionCard.tsx` |
| Route Next.js, thư mục | `kebab-case` | `practice-test/` |
| File NestJS | `kebab-case.<loại>.ts` | `auth.service.ts` |
| Biến, hàm | `camelCase` | `calculateScore` |
| Class, type, interface | `PascalCase` | `ExamResult` |
| Hằng số | `UPPER_SNAKE_CASE` | `MAX_ATTEMPTS` |
| Prisma model | `PascalCase` số ít | `Question` |
| Prisma field | `camelCase` | `createdAt` |
| Bảng, cột trong DB | `snake_case` qua `@@map`/`@map` | `created_at` |
| Commit | Conventional Commits | `feat: thêm đăng nhập` |

## Cách chạy dự án
Yêu cầu: Node.js 26, Docker đang chạy.

```bash
npm run dev    # Tạo .env, cài gói, chạy PostgreSQL, migration, seed, backend và frontend
npm test       # Test backend và frontend; backend cần PostgreSQL đang chạy
npm run lint
npm run build
```

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend | http://localhost:3002 |
| Backend | http://localhost:3001/api |
| PostgreSQL | localhost:5434 |

Tài khoản giáo viên lấy từ `SEED_TEACHER_EMAIL` và `SEED_TEACHER_PASSWORD` trong `backend/.env`.

Bản production: https://luyenthitoeic.click (một máy EC2, deploy bằng tag `v*` rồi chạy `sudo deploy/remote-deploy.sh <tag>` qua SSH). Chi tiết ở `docs/DEPLOYMENT.md` và `docs/AWS_SETUP.md`.

## Phiên bản
Dùng bản ổn định mới nhất. Các ngoại lệ hiện tại:
- TypeScript 6: Nest CLI và typescript-eslint chưa hỗ trợ TS 7.
- Prisma 7: tag `latest` của gói `prisma` đang là bản rc của Prisma 8.
- Gemini 3.5 Flash-Lite: các bản mới hơn không phản hồi hoặc quá tải khi đo ngày 2026-11-01; gói miễn phí giới hạn 20 lượt mỗi ngày trên `gemini-3.5-flash`.

## Quy tắc viết báo cáo
- Báo cáo nằm ở `report/`, viết bằng LaTeX theo template của trường (bản gốc giữ ở `report/template/`, không sửa). Giữ đúng cấu trúc file của template để dùng được trên Overleaf: file gốc `report/DoAn.tex`, mỗi chương một file trong `report/Chuong/` theo tên của template (`1_Gioi_thieu.tex` đến `6_Ket_luan.tex`, `Phu_luc_B.tex`), nạp bằng `\subfile`; hình ở `report/Hinhve/`, tài liệu tham khảo ở `report/Danh_sach_tai_lieu_tham_khao.bib`.
- Biên dịch: `cd report && latexmk -pdf DoAn.tex`; từng chương biên dịch riêng được nhờ `subfiles` (MiKTeX). Số `\todo` còn lại in ở trang đầu bản PDF và ở cuối log.
- Viết văn xuôi tiếng Việt theo văn phong khoa học. Không dùng gạch đầu dòng; khi cần liệt kê thì dùng (i), (ii), (iii) trong câu. Không dùng từ cảm xúc hay phóng đại.
- Mỗi chương có đoạn tổng quan ở đầu (liên kết với chương trước) và đoạn kết chương ở cuối (dẫn sang chương sau).
- Mọi hình, bảng, công thức có `\label` và được nhắc tới bằng `\ref` ít nhất một lần trong bài.
- Chỉ mô tả những gì có thật trong code và tài liệu của repo. Không bịa số liệu: chỗ thiếu ghi `\todo{CẦN SỐ LIỆU: mô tả}`.
- Không tự tạo `\cite` hay mục trong `Danh_sach_tai_lieu_tham_khao.bib`. Chỗ cần nguồn ghi `\todo{CẦN TRÍCH DẪN: loại nguồn cần tìm}`.
- Không đưa Wikipedia, slide bài giảng hay blog thông thường làm tài liệu tham khảo.
- Sau mỗi lần viết: biên dịch thử, báo lỗi LaTeX, và liệt kê các câu cần người dùng kiểm tra lại.
- Tên đề tài dùng thống nhất: "Hệ thống luyện thi TOEIC Reading có AI giải thích và gợi ý ôn tập".
