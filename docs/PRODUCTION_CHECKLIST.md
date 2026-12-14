# Kiểm tra môi trường production

Checklist cho `https://<DOMAIN>` (ví dụ `toeic.example.com`) sau khi dựng hạ tầng theo `docs/AWS_SETUP.md` và deploy theo `deploy/README.md`. Có bảy nhóm kiểm tra:

| Nhóm | Nội dung | Script | Làm tay |
|---|---|---|---|
| (i) | HTTPS hợp lệ, HTTP chuyển sang HTTPS | `check-production.sh` | |
| (ii) | Cookie có `Secure`, `HttpOnly`, `SameSite` | `check-production.sh` | mục B |
| (iii) | Header bảo mật | `check-production.sh` | |
| (iv) | Cổng 5432 và cổng backend không truy cập được từ ngoài; cổng 22 chỉ mở cho IP quản trị | `check-production.sh`, `check-host.sh`, phần C | |
| (v) | Giới hạn tốc độ đăng nhập theo IP thật qua Caddy | `check-production.sh` | mục C |
| (vi) | Luồng chính: đăng ký, làm bài, nộp, giải thích, nhận xét AI, trang giáo viên | phần chỉ đọc | mục B |
| (vii) | Khởi động lại EC2, service tự lên, dữ liệu còn nguyên | `check-host.sh` | mục D |

Hai script chỉ đọc. Mọi kiểm tra làm thay đổi dữ liệu thật (tạo tài khoản, làm bài, gọi AI, khởi động lại máy) đều nằm ở phần làm tay.

## A. Chạy script

### A.1. `deploy/check-production.sh` (từ máy cá nhân)
Chạy bằng bash: Linux, macOS, hoặc Git Bash trên Windows. Cần `curl`, `openssl`, `timeout`.

```bash
export DOMAIN=toeic.example.com EXPECTED_IP=<Elastic IP>
export TEACHER_EMAIL=<email giáo viên>
read -rsp 'Mật khẩu giáo viên: ' TEACHER_PASSWORD && export TEACHER_PASSWORD && echo
deploy/check-production.sh
```

`read -s` giữ mật khẩu ngoài lịch sử shell. Thiếu tài khoản giáo viên thì script bỏ qua phần cookie và trang giáo viên (BỎ QUA).

Mỗi dòng in một trong ba trạng thái: `ĐẠT`, `LỖI` hoặc `BỎ QUA`. Script thoát với mã 0 chỉ khi không có `LỖI`.

| Nhóm | Script kiểm tra |
|---|---|
| (i) | DNS trỏ đúng `EXPECTED_IP` (IPv4). Chứng chỉ được tin cậy (curl không có `-k`) và còn hạn trên 14 ngày. TLS 1.1 trở xuống không bắt tay được. `http://DOMAIN/` và `http://DOMAIN/api/health` chuyển sang đúng địa chỉ `https://` tương ứng. |
| (iii) | Trên cả `/login` (Next.js) và `/api/health` (NestJS): HSTS `max-age` ≥ 1 năm, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, có `Referrer-Policy`, `Permissions-Policy`, không có `Server` và `X-Powered-By`. |
| (iv) | Tới `EXPECTED_IP`: TCP 80, 443 mở; TCP 3001, 3002, 5432 không kết nối được (đổi bằng `OPEN_PORTS`, `CLOSED_PORTS`). Cổng 22 mở cho IP quản trị nên mặc định không kiểm tra; phần C kiểm tra nó từ mạng khác. |
| (vi) | `/`, `/login`, `/teacher/stats` trả 200; `/api/health` báo CSDL `up`; API giáo viên và danh sách đề trả 401 khi chưa đăng nhập. |
| (ii), (vi) | Đăng nhập giáo viên. Cookie `access_token` có `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, có thời hạn. `/api/auth/me` trả role `TEACHER`. Bốn API thống kê lớp trả 200. Ngân hàng câu hỏi có ít nhất 1 câu. Danh sách đề và đoạn văn trả 200. Đăng xuất xóa cookie với cùng các cờ. |
| (v) | Gửi `AUTH_RATE_LIMIT + 3` lượt `POST /api/auth/login` với thân `{}`, mỗi lượt kèm một `X-Forwarded-For` giả khác nhau. Kỳ vọng: lượt đầu trả 400, trong đợt có lượt 429, không có 5xx. |

Script chạm vào hệ thống ở ba chỗ, không chỗ nào ghi bảng nghiệp vụ:
- **Đăng nhập rồi đăng xuất giáo viên một lần.** Nếu email đó đang có bộ đếm đăng nhập sai thì bộ đếm bị xóa.
- **Đăng nhập với thân rỗng.** Throttler (guard) đếm lượt trước khi ValidationPipe trả 400, nên không có truy vấn CSDL nào.
- **Bước (v).** IP của máy chạy script bị chặn ở `/api/auth/login` và `/api/auth/register` khoảng 1 phút. Người dùng khác không bị ảnh hưởng. Muốn bỏ bước này thì đặt `SKIP_RATE_LIMIT=1`.

Đi qua CDN hoặc proxy thì IP kết nối không phải máy chủ. Khi đó bắt buộc đặt `EXPECTED_IP` để dò đúng cổng của EC2.

### A.2. `deploy/check-host.sh` (trên EC2)
Vào máy bằng Termius (hoặc Session Manager nếu không SSH được, `docs/AWS_SETUP.md` mục 4.6), rồi chạy:
```bash
cd /opt/toeic && sudo deploy/check-host.sh
```

Script kiểm tra:
- `docker.service` và `toeic-backup.timer` ở trạng thái `enabled` và `active`;
- postgres, backend, frontend và caddy đang chạy; những service có healthcheck đều `healthy`; restart policy là `unless-stopped`;
- chỉ caddy publish cổng (80, 443); `migrate` đã thoát với mã 0.

Script cũng in số dòng của 7 bảng chính, đọc bằng một phiên `psql` có `default_transaction_read_only=on`, nên mọi lệnh ghi đều bị từ chối. Thêm `--save FILE` để ghi kết quả đếm ra file, `--compare FILE` để so với lần đếm trước.

## B. Luồng chính trên trình duyệt (làm tay)
Thao tác trong mục này ghi dữ liệu: tài khoản học viên, lượt làm bài, lời giải thích và nhận xét AI, lượt dùng AI trong ngày. Nên dùng một tài khoản thử riêng, ví dụ `qa-<ngày>@<DOMAIN>`, rồi dọn đi như ghi chú ở cuối mục.

- [ ] Mở `https://<DOMAIN>` bằng trình duyệt, không có cảnh báo chứng chỉ. Thanh địa chỉ hiển thị kết nối an toàn.
- [ ] **Đăng ký** học viên mới: vào trang tổng quan, cookie `access_token` có trong DevTools → Application → Cookies, với `HttpOnly`, `Secure` và `SameSite` là `Lax`.
- [ ] DevTools → Console gõ `document.cookie`: không thấy `access_token` (do `HttpOnly`).
- [ ] **Làm bài:**
  - mở một đề, chọn vài đáp án và đánh dấu một câu;
  - tải lại trang: các lựa chọn vẫn còn, tức là tự lưu hoạt động;
  - đề đang làm không lộ đáp án: tab Network, phản hồi của `/api/attempts/<id>` không có `correctOption`.
- [ ] **Nộp bài:** thấy trang kết quả, có điểm và số câu đúng. Bấm nộp lần nữa (hoặc gọi lại API) thì bị từ chối.
- [ ] **Giải thích:**
  - ở một câu chọn sai, bấm xem giải thích;
  - hiện lời giải thích đã duyệt; nếu câu chưa có giải thích được duyệt thì hiện giải thích AI, hoặc giải thích soạn sẵn kèm thông báo chưa có giải thích AI;
  - bấm hữu ích hoặc không hữu ích được.
- [ ] **Nhận xét AI** trên trang kết quả hiện ra trong vài giây:
  - có `GEMINI_API_KEY` thì nguồn là AI;
  - quá giới hạn trong ngày hoặc Gemini lỗi thì là nhận xét dựng từ thống kê, trang không báo lỗi.
- [ ] Học viên mở `https://<DOMAIN>/teacher/stats` bị chuyển đi. Gọi `/api/teacher/stats/overview` trả 403.
- [ ] **Trang giáo viên** (đăng nhập giáo viên ở cửa sổ ẩn danh khác):
  - ngân hàng câu hỏi hiện đủ số câu đã nạp, lọc theo phần và chủ đề được;
  - danh sách đề mở được, xem chi tiết một đề;
  - thống kê lớp có lượt làm bài vừa tạo;
  - hàng đợi duyệt giải thích AI mở được.

  Không tạo hay xuất bản đề trên production chỉ để thử, trừ khi đó là đề thật.
- [ ] Đăng xuất: cookie biến mất, vào `/dashboard` bị chuyển về `/login`.

Dọn dữ liệu thử nếu muốn. Đây là lệnh ghi; chỉ chạy khi chắc chắn email là tài khoản thử. Lượt làm bài, câu trả lời, nhận xét AI, lượt dùng AI và đánh giá giải thích của học viên được xóa theo (`onDelete: Cascade` trong `backend/prisma/schema.prisma`).
```bash
sudo docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
  psql -U toeic -d toeic -c "DELETE FROM users WHERE email = 'qa-<ngày>@<DOMAIN>' AND role = 'STUDENT'"
```

## C. Giới hạn tốc độ theo IP thật (làm tay)
Bước (v) của script chỉ chứng minh `X-Forwarded-For` giả không lách được giới hạn. Nó không phát hiện được trường hợp backend lấy nhầm IP của proxy. Khi đó mọi người dùng chung một bộ đếm, ví dụ khi `TRUST_PROXY_HOPS` sai. Chạy thử ở máy phát triển với `TRUST_PROXY_HOPS=0` cho thấy script vẫn báo đạt. Chỉ phép thử từ hai mạng khác nhau mới phát hiện được.

- [ ] Máy A (mạng nhà) chạy `deploy/check-production.sh`. Đến bước (v), IP của A bị chặn.
- [ ] **Trong vòng 60 giây**, máy B ở một mạng khác (điện thoại phát 4G, hoặc ngay trên EC2) chạy:
  ```bash
  DOMAIN=<DOMAIN> deploy/check-production.sh --login-probe
  ```
  Phải nhận 400 (chưa bị chặn). Nếu nhận 429 thì giới hạn đang dùng chung cho mọi người: kiểm tra `TRUST_PROXY_HOPS=2` trong `docker-compose.prod.yml` và Caddyfile không có `trusted_proxies`.
- [ ] Cùng lúc, chạy `--login-probe` trên máy A phải nhận 429.
- [ ] **Cổng SSH:** trên máy B (mạng khác, không phải EC2), cổng 22 phải bị chặn với IP lạ:
  ```bash
  DOMAIN=<DOMAIN> EXPECTED_IP=<EIP> CLOSED_PORTS="22 3001 3002 5432" SKIP_RATE_LIMIT=1 deploy/check-production.sh
  ```
  Nhóm (iv) phải báo `TCP 22 không truy cập được` đạt. Nếu cổng 22 mở thì security group đang cho phép quá rộng (`docs/AWS_SETUP.md` mục 4.1).
- [ ] **Khóa theo email:** đăng nhập sai 5 lần với email của tài khoản thử.
  - Lần thứ 6 nhận thông báo khóa 15 phút, kể cả khi nhập đúng mật khẩu.
  - Một email khác trên cùng máy vẫn đăng nhập được, sau khi hết 1 phút giới hạn theo IP.

  Bước này ghi bảng `login_failures`, nên không dùng email giáo viên.

## D. Khởi động lại EC2 (vii, làm tay)
Máy ngừng phục vụ khoảng 1–2 phút. Báo trước cho người dùng thử, chọn giờ ít người dùng. Không chạy trong lúc sao lưu (02:30–02:45 giờ Việt Nam).

1. Trên EC2, lưu trạng thái trước:
   ```bash
   cd /opt/toeic && sudo deploy/check-host.sh --save /var/lib/toeic/rowcounts-before-reboot.txt
   ```
   Phải 0 lỗi. Ghi lại Elastic IP và hạn chứng chỉ từ `check-production.sh`.
2. Khởi động lại từ máy cá nhân, hoặc dùng Console → EC2 → Instance state → **Reboot**:
   ```bash
   aws ec2 reboot-instances --region ap-southeast-1 --instance-ids <INSTANCE_ID>
   aws ec2 wait instance-status-ok --region ap-southeast-1 --instance-ids <INSTANCE_ID>
   ```
3. Không thao tác gì trên máy, chờ các service tự lên. `https://<DOMAIN>` trả lời lại sau khoảng 1–2 phút.
4. Vào lại máy bằng Termius:
   ```bash
   cd /opt/toeic && sudo deploy/check-host.sh --compare /var/lib/toeic/rowcounts-before-reboot.txt
   ```
   Kỳ vọng:
   - 0 lỗi;
   - dòng đầu in thời điểm khởi động mới;
   - container có thời gian chạy mới;
   - số dòng các bảng khớp. Nếu có người làm bài trong lúc máy khởi động lại thì `attempts` và `answers` có thể tăng; giảm thì là lỗi.
5. Từ máy cá nhân chạy lại `deploy/check-production.sh`, phải 0 lỗi. Chứng chỉ phải có cùng ngày hết hạn như trước: Caddy giữ chứng chỉ trong volume `caddy-data`, không xin lại từ Let's Encrypt.
6. Trên Console, Elastic IP vẫn gắn với máy. CloudWatch Logs `/toeic/prod` có log mới của các container.
7. **Tùy chọn: stop rồi start** (Instance state → Stop, chờ `stopped`, rồi Start). Khác với reboot, máy được chuyển sang phần cứng khác. Ổ EBS và Elastic IP được giữ lại, nhưng IP công khai tự cấp (nếu không có Elastic IP) sẽ đổi. Lặp lại bước 4–6.

Nếu một service không lên:
- xem `sudo docker compose -f docker-compose.prod.yml --env-file .env.production ps -a` và `logs <service>`;
- `systemctl status docker`;
- chạy lại thủ công: `sudo docker compose ... up -d --no-build`.

## Ghi kết quả
| Ngày | Người kiểm | Phiên bản (`IMAGE_TAG`) | A.1 | A.2 | B | C | D | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |
