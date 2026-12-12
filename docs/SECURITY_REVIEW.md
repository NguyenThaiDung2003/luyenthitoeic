# Rà soát bảo mật

Ngày rà soát: 2026-11-01, cập nhật 2026-12-11 (khóa tạm đăng nhập theo tài khoản). Phạm vi: toàn bộ API backend, cấu hình frontend, dependency, tệp theo dõi trong git.

## 1. Cách rà soát
- Đọc mã từng controller, service, guard và DTO.
- Test tự động `backend/test/security.e2e-spec.ts` liệt kê endpoint thật từ router, nên endpoint mới chưa khai báo quyền sẽ làm test thất bại.
- Tìm `queryRawUnsafe`, `dangerouslySetInnerHTML`, `localStorage`, chuỗi giống khóa bí mật trong tệp được git theo dõi: không có kết quả trong mã chạy thật.
- `npm audit --omit=dev`: 0 lỗ hổng ở cả backend và frontend. `npm audit` đầy đủ còn cảnh báo trong công cụ phát triển, không nằm trong gói chạy production.

## 2. Lỗi đã sửa
| Mức | Lỗi | Cách sửa |
|---|---|---|
| Cao | Đề cho phép tới 300 phút nhưng token sống 2 giờ, học viên bị mất khả năng lưu bài giữa chừng | Thêm `POST /auth/refresh`, phòng thi gia hạn mỗi 15 phút và báo rõ khi phiên hết hạn |
| Cao | Seed tạo tài khoản giáo viên với mật khẩu mẫu kể cả ở production | Seed từ chối mật khẩu mẫu hoặc dưới 12 ký tự khi `NODE_ENV=production` |
| Cao | Backend chấp nhận `JWT_SECRET` ngắn | Không khởi động nếu khóa dưới 32 ký tự |
| Trung bình | Mỗi lần bấm tạo bộ ôn tập sinh thêm đề, làm phình CSDL | Mở lại bộ chưa hoàn thành thay vì tạo mới |
| Trung bình | Frontend thiếu header chống nhúng trang và đoán kiểu nội dung | Thêm `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` |
| Thấp | `@nestjs/mau` không dùng nhưng kéo theo gói có cảnh báo cao | Gỡ khỏi dependency |
| Cao | Kiểm tra sau deploy cho thấy 12 lần đăng nhập sai qua Vercel không bị chặn, vì Vercel ra Internet bằng nhiều IP nên giới hạn theo IP không có tác dụng | Thêm giới hạn theo email cho `POST /auth/login` |
| Trung bình | Chưa khóa theo tài khoản khi đăng nhập sai nhiều lần: giới hạn theo email đếm mọi yêu cầu chứ không riêng lần sai, tự mở sau 1 phút (khoảng 14.400 lần thử mỗi ngày cho một tài khoản) và nằm trong bộ nhớ nên mất khi backend khởi động lại | Sai 5 lần trong 15 phút thì email bị khóa 15 phút, trả 429 kèm `Retry-After`, kể cả khi sau đó nhập đúng mật khẩu (ngưỡng đổi bằng `LOGIN_MAX_FAILURES`, `LOGIN_FAILURE_WINDOW_MINUTES`, `LOGIN_LOCK_MINUTES`). Bộ đếm lưu ở bảng `login_failures` theo chuỗi email, không theo `users.id`, và được kiểm tra trước khi tìm người dùng, nên email chưa đăng ký nhận đúng cùng chuỗi phản hồi; ghi lần sai bằng một câu SQL nguyên tử. Test: `backend/test/auth.e2e-spec.ts`, nhóm "khóa tạm theo tài khoản" (8 ca, gồm ca so sánh email có thật và không có thật, ca gửi song song) |
| Cao | Next.js 16.4.3 nằm trong dải có 7 advisory (16.0.0–16.4.4), `next build` từ chối build; `cross-spawn` 7.0.6 (critical, chèn lệnh trên Windows) trong cây phụ thuộc của backend và frontend (P4.1, 2026-12-12) | Nâng `next` và `eslint-config-next` lên 16.5.1; `npm audit fix` không dùng `--force` nâng `cross-spawn` lên 7.1.2. Sau khi sửa, `npm audit --omit=dev` của frontend không còn lỗi |

## 3. Lỗi còn mở
| Mức | Vấn đề | Đề xuất |
|---|---|---|
| Trung bình | Biết email của người khác thì có thể cố ý sai 5 lần để khóa đăng nhập của họ 15 phút (trước P3.1 là tối đa 1 phút) | Chấp nhận: đây là đánh đổi của mọi cơ chế khóa theo tài khoản, thời gian khóa có hạn và thông báo ghi rõ thời gian chờ. Cách giảm triệt để hơn là CAPTCHA sau vài lần sai hoặc mở khóa qua email, cả hai cần thêm thư viện hoặc dịch vụ gửi thư nên chưa làm |
| Trung bình | Giới hạn theo IP cho đăng ký và API chung không tin cậy được khi đi qua Vercel | Chưa sửa vì nguyên nhân nằm ở hạ tầng: Vercel chuyển tiếp từ nhiều IP nên backend không thấy IP thật của người dùng, sửa trong mã không khắc phục được. Phần đăng nhập đã được bù bằng khóa theo tài khoản. Khi chuyển sang VPS (P3.2, `docs/DEPLOYMENT.md`), vấn đề này hết: Caddy ghi đè `X-Forwarded-For` bằng IP thật của client và `TRUST_PROXY_HOPS=2` khớp chuỗi Caddy → Next.js → backend. Mục này đóng khi bản VPS thay bản Vercel |
| Trung bình | Đăng xuất chỉ xóa cookie; token đã bị sao chép vẫn dùng được tới khi hết hạn (2 giờ) | Chưa sửa vì thu hồi token cần một danh sách thu hồi được tra ở mọi yêu cầu, tức thêm một truy vấn CSDL cho mỗi lần gọi API và bỏ mất ưu điểm không lưu phiên của JWT. Rủi ro đã bị giới hạn: token nằm trong cookie `HttpOnly` nên script trên trang không đọc được, và chỉ sống 2 giờ. Hướng sửa nếu cần: thêm cột `token_version` vào `users`, tăng khi đăng xuất và so trong `JwtAuthGuard` |
| Thấp | Vai trò trong token cũ có hiệu lực tới khi hết hạn nếu bị đổi | Thời hạn token ngắn đã giới hạn rủi ro |
| Thấp | Sửa đáp án đúng của câu hỏi ảnh hưởng tới lượt đang làm chưa chấm | Khóa sửa đáp án nếu câu thuộc đề đã xuất bản |
| Thấp | Mọi giáo viên quản lý được mọi đề và câu hỏi | Phù hợp với một đơn vị đào tạo; cần phân quyền nếu nhiều đơn vị |
| Thấp | Đáp án của đề hiện ra sau khi nộp, học viên có thể làm lại với đáp án đã biết | Chấp nhận vì mục đích là luyện tập, không phải thi chính thức |
| Thấp | `POST /auth/register` trả 409 làm lộ email đã đăng ký | Chấp nhận để thông báo rõ cho người dùng |
| Thấp | Frontend chưa có Content-Security-Policy | Cần cấu hình cho Google Fonts và script của Next.js |
| Cao (phụ thuộc) | `npm audit --omit=dev` ở backend (2026-12-12): gói `prisma` 7.10.1 kéo theo `effect` 3.20.0, có lỗi ReDoS trong `Schema.TemplateLiteral` | Chấp nhận tới khi Prisma 7.x có bản vá: chưa có bản 7.x nào sửa, tag `latest` là bản rc của Prisma 8. CLI Prisma chỉ chạy lúc deploy (`migrate deploy`, `seed`) với đầu vào của người phát triển, không nhận dữ liệu từ người dùng, nên không khai thác được qua API. Không dùng `overrides` vì mã đã đóng băng ở v1.0 |
| Thấp (phụ thuộc dev) | `npm audit` toàn bộ: `minimatch` qua `eslint` 10.14.0 (frontend, trung bình) và qua `@nestjs/cli` (backend, thấp) | Chỉ nằm trong công cụ lint và CLI lúc phát triển, không có trong image production |

## 3a. Phần AI
- Khóa Gemini chỉ đọc từ biến môi trường, gửi qua header, không nằm trong URL hay log.
- Không gửi thông tin học viên. Có test xác nhận prompt không chứa email và tên.
- Nội dung câu hỏi được đặt trong khối dữ liệu để giảm rủi ro chèn lệnh vào prompt. Câu hỏi do giáo viên soạn nên rủi ro thấp, và rủi ro này không loại bỏ hoàn toàn được.
- Đáp án chỉ được giải thích sau khi nộp bài, và chỉ qua lượt của chính học viên.
- Chi phí bị chặn bởi cache và giới hạn lượt mỗi ngày. Gọi đồng thời không vượt được giới hạn.
- Nội dung AI có thể sai, nên giao diện ghi rõ và có nút phản hồi.

## 4. Kết quả theo hạng mục
| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Quyền từng endpoint | Đạt | 37 endpoint cần đăng nhập đều trả 401 khi chưa đăng nhập; endpoint theo vai trò đều trả 403 khi sai vai trò |
| Lộ đáp án | Đạt | Đề thi dùng `select` liệt kê trường được phép; test đọc mọi endpoint trước khi nộp |
| Injection | Đạt | Prisma và `$queryRaw` dạng template đều tham số hóa; id kiểm tra UUID; có test chuỗi tấn công SQL |
| Giới hạn tốc độ | Đạt một phần | Đăng nhập: 10 lần mỗi phút theo email, khóa 15 phút sau 5 lần sai trong 15 phút; đăng ký: 10 lần mỗi phút theo IP; toàn cục: 300 lần mỗi phút theo IP; xem mục 3 |
| Lộ khóa | Đạt | `.env` không được theo dõi; khóa chỉ đọc từ biến môi trường |
| CORS | Đạt | Chỉ `FRONTEND_ORIGIN`; có test nguồn lạ |
| CSRF | Đạt | Cookie `SameSite=Lax`, thao tác ghi không dùng GET |
| Validate đầu vào | Đạt | `ValidationPipe` với `whitelist` và `forbidNonWhitelisted`; body quá lớn trả 413 |
| Mật khẩu | Đạt | bcrypt cost 12; thông báo sai email và sai mật khẩu giống nhau |
