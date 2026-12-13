# Hệ thống luyện thi TOEIC Reading có AI giải thích và gợi ý ôn tập

[![CI](https://github.com/NguyenThaiDung2003/luyenthitoeic/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/NguyenThaiDung2003/luyenthitoeic/actions/workflows/ci.yml)

Đồ án tốt nghiệp. Học viên làm đề TOEIC Reading (Part 5, 6, 7) có tính giờ, xem kết quả theo Part và chủ đề, đọc lời giải thích do AI sinh và giáo viên duyệt, nhận nhận xét sau bài và bộ câu ôn tập gợi ý theo chủ đề yếu. Giáo viên quản lý câu hỏi, đề thi, duyệt giải thích và xem thống kê.

| Phần | Công nghệ |
|---|---|
| Frontend | Next.js, TypeScript, Tailwind CSS (`frontend/`) |
| Backend | NestJS, Prisma, PostgreSQL, JWT (`backend/`) |
| AI | Google Gemini qua REST, chỉ gọi từ backend; prompt ở `backend/prompts/` |

## Chạy trên máy phát triển
Yêu cầu: Node.js 26, Docker đang chạy.

```bash
npm run dev
```

Lệnh này (`scripts/dev.mjs`):
1. tạo `backend/.env` và `frontend/.env` từ `.env.example` nếu chưa có, với `JWT_SECRET` sinh ngẫu nhiên;
2. cài gói nếu chưa có `node_modules`;
3. chạy PostgreSQL bằng `docker-compose.yml`;
4. chạy migration, seed, và nạp câu hỏi mẫu từ `data/sample-questions.json`;
5. chạy backend và frontend.

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend | http://localhost:3002 |
| Backend | http://localhost:3001/api |
| PostgreSQL | localhost:5434 (CSDL `toeic`, CSDL test `toeic_test`) |

Tài khoản giáo viên do seed tạo, lấy từ `SEED_TEACHER_EMAIL` và `SEED_TEACHER_PASSWORD` trong `backend/.env`. Học viên tự đăng ký trên giao diện.

Muốn dùng các chức năng AI thì điền `GEMINI_API_KEY` và `GEMINI_MODEL` vào `backend/.env`. Khóa không bao giờ được đưa lên git. Ý nghĩa của từng biến có ghi chú trong [backend/.env.example](backend/.env.example).

## Kiểm thử
Backend cần PostgreSQL đang chạy. Test dùng CSDL riêng `toeic_test`:
- CSDL này do `scripts/init-test-db.sql` tạo khi container khởi động lần đầu;
- `backend/test/global-setup.ts` áp migration vào đó trước khi chạy;
- test không gọi Gemini thật.

```bash
npm test              # test backend (đơn vị + e2e) rồi frontend
npm run lint          # oxlint cho backend, ESLint cho frontend
npm run build         # build backend và frontend

# Trong backend/ hoặc frontend/
npm run test:cov      # test kèm đo độ phủ
npx tsc --noEmit      # kiểm tra kiểu
```

| Loại | Vị trí |
|---|---|
| Test đơn vị backend | `backend/src/**/*.spec.ts` |
| Test e2e backend, gọi API thật trên `toeic_test` | `backend/test/*.e2e-spec.ts` |
| Test thành phần giao diện | `frontend/**/*.test.tsx` |
| Đo tải bằng k6 | [perf/README.md](perf/README.md) |
| Người dùng thử, tính điểm SUS | [docs/user-test/README.md](docs/user-test/README.md) |

Kết quả tại v1.0: backend 387 ca, frontend 32 ca, tất cả đạt. Chi tiết và độ phủ ở `DEVLOG.md`.

## Triển khai
Bản production chạy trên VPS bằng `docker-compose.prod.yml`. Caddy đứng trước, cấp HTTPS và chuyển yêu cầu tới frontend; frontend chuyển tiếp `/api` sang backend. Cron chạy sao lưu CSDL. Các bước, biến môi trường và cách khôi phục ở [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tài liệu
| File | Nội dung |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Yêu cầu |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/openapi.yaml](docs/openapi.yaml) | Dữ liệu, API, quyết định kỹ thuật |
| [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Rà soát bảo mật, lỗi còn mở |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Triển khai, sao lưu |
| [docs/PROMPTS.md](docs/PROMPTS.md) | Các bước thực hiện |
| [report/README.md](report/README.md) | Báo cáo đồ án (LaTeX) |
| `DEVLOG.md` | Nhật ký phát triển |

## Cấu trúc
| Thư mục | Vai trò |
|---|---|
| `frontend/` | Ứng dụng web Next.js |
| `backend/` | API NestJS, Prisma schema, migration, seed, script |
| `deploy/` | Caddyfile, sao lưu và khôi phục CSDL, kiểm tra sau deploy |
| `perf/` | Kịch bản đo tải k6 |
| `data/` | Dữ liệu đề thi, ngân hàng câu hỏi |
| `design/` | Thiết kế giao diện |
| `docs/` | Tài liệu kỹ thuật |
| `report/` | Báo cáo đồ án |

## Lỗi và hạn chế còn lại (v1.0)
Từ v1.0 mã nguồn được đóng băng: chỉ sửa lỗi, không thêm tính năng.

**Cao, chấp nhận.** Gói `prisma` 7.10.1 kéo theo `effect` 3.20.0, có lỗi ReDoS trong `Schema.TemplateLiteral`. Đây là lỗi duy nhất `npm audit --omit=dev` còn báo; npm tính nó thành 3 dòng: `prisma`, `@prisma/config`, `effect`. Chưa có bản Prisma 7.x nào sửa lỗi này. CLI Prisma chỉ chạy lúc deploy, với đầu vào của người phát triển, nên lỗi không bị khai thác qua API.

**Trung bình.**
- Biết email của người khác thì có thể khóa đăng nhập của họ trong 15 phút.
- Giới hạn theo IP không tin cậy khi chạy qua Vercel; hết khi dùng VPS.
- Token đã sao chép vẫn dùng được tới khi hết hạn (2 giờ) dù đã đăng xuất.
- Khi nộp đồng thời 20 bài trên máy phát triển, p50 khoảng 1,1 s; chưa đo trên VPS.
- Các trang trong `frontend/app` chưa có test (độ phủ 0%).

**Thấp.**
- Sáu mục mức thấp trong [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md), gồm việc frontend chưa có Content-Security-Policy.
- Ba cảnh báo oxlint: `no-misused-spread` ở `passages.controller.ts` và `questions.service.ts`, `require-array-sort-compare` ở `exams.e2e-spec.ts`.
- `minimatch` trong công cụ phát triển: qua `eslint` ở frontend (mức trung bình) và qua `@nestjs/cli` ở backend (mức thấp). Gói này không có trong image production.
