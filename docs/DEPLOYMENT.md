# Hướng dẫn triển khai

Bản production chạy trên một máy AWS EC2 tại https://luyenthitoeic.click: Docker Compose, Caddy làm reverse proxy HTTPS, image lấy từ GitHub Container Registry, secret trong `.env.production` trên máy. Cách dựng máy ở `docs/AWS_SETUP.md`, cách deploy ở `deploy/README.md`.

Mục 1–5 mô tả cấu hình dùng chung và cách chạy trên một VPS Ubuntu bất kỳ với image build tại chỗ. Bản demo cũ trên Vercel và Render đã ngừng từ 2026-12-01 (mục 6).

Mọi lệnh ở mục 1 và 2 do người quản trị tự chạy trên máy chủ. Cấu hình và script đã được chạy thử với `DOMAIN=localhost` trên máy phát triển (mục 2.6).

## 1. Kiến trúc triển khai
```
Internet ──443/80──▶ caddy ──▶ frontend (Next.js :3002) ──/api──▶ backend (NestJS :3001) ──▶ postgres (:5432)
                                                                        └──HTTPS──▶ API Gemini
```
- Chỉ `caddy` mở cổng ra ngoài (80, 443/tcp, 443/udp cho HTTP/3). `frontend`, `backend`, `postgres` chỉ nằm trong mạng nội bộ của Compose.
- Caddy tự xin và gia hạn chứng chỉ Let's Encrypt cho `DOMAIN`, tự chuyển HTTP sang HTTPS và thêm header `Strict-Transport-Security`. Cấu hình ở `deploy/Caddyfile`.
- Dịch vụ `migrate` chạy `prisma migrate deploy` và seed; `backend` chỉ khởi động khi bước này thành công.
- Image backend và frontend có tên `${IMAGE_REGISTRY}/tp-backend:${IMAGE_TAG}` và `${IMAGE_REGISTRY}/tp-frontend:${IMAGE_TAG}`. Trên EC2, `deploy/remote-deploy.sh` kéo image từ `ghcr.io` rồi `up -d --no-build`; trên VPS hoặc máy phát triển, đặt `IMAGE_REGISTRY=local` và build tại chỗ bằng `--build`.
- Thứ tự khởi động: `postgres` healthy → `migrate` thoát thành công → `backend` healthy → `frontend` healthy → `caddy`. Healthcheck của backend (`/api/health`) và frontend (`/login`) khai báo trong Dockerfile.
- Giới hạn bộ nhớ cho máy 2 GB: postgres 512 MB, backend 384 MB, frontend 384 MB, migrate 384 MB (chạy ngắn), caddy 128 MB. Node đặt `--max-old-space-size=256` để thu gom rác trước khi chạm giới hạn.
- Dữ liệu nằm trong volume `postgres-data`; chứng chỉ nằm trong `caddy-data`, phải giữ lại giữa các lần khởi động để không vượt hạn mức cấp chứng chỉ của Let's Encrypt.

| Tệp | Vai trò |
|---|---|
| `docker-compose.prod.yml` | Năm dịch vụ: postgres, migrate, backend, frontend, caddy |
| `deploy/Caddyfile` | Reverse proxy HTTPS |
| `deploy/.env.production.example` | Mẫu `.env.production`, liệt kê mọi biến |
| `deploy/backup.sh`, `deploy/restore.sh` | Sao lưu trên máy và khôi phục CSDL, kể cả khôi phục thử vào CSDL tạm |
| `deploy/smoke-test.sh` | Kiểm tra nhanh sau deploy |
| `perf/load-test.js`, `backend/scripts/perf-data.ts`, `perf-report.ts` | Đo hiệu năng (mục 2.8) |
| `backend/scripts/export-bank.ts`, `import-bank.ts` | Chuyển ngân hàng câu hỏi và lời giải thích đã duyệt sang CSDL production |

## 2. Các lệnh cần chạy trên máy chủ
Yêu cầu: VPS Ubuntu 24.04 LTS, có tên miền. Dấu `<...>` là chỗ cần thay.

### 2.1. Tên miền và máy chủ
1. Tạo bản ghi DNS loại A trỏ `<ten-mien>` về IP của VPS. Kiểm tra từ máy cá nhân: `nslookup <ten-mien>` trả đúng IP.
2. Đăng nhập máy chủ bằng SSH. Nên tạo người dùng riêng có quyền sudo, đăng nhập bằng khóa SSH và tắt đăng nhập root bằng mật khẩu (`PermitRootLogin prohibit-password` trong `/etc/ssh/sshd_config`).
3. Cập nhật hệ thống và bật tường lửa, chỉ mở SSH, HTTP, HTTPS:
   ```bash
   sudo apt update && sudo apt upgrade -y
   sudo ufw allow OpenSSH
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 443/udp
   sudo ufw enable
   ```
   Lưu ý: cổng Docker mở ra ngoài không đi qua `ufw`. Vì vậy `docker-compose.prod.yml` chỉ mở cổng của Caddy.
4. Cài Docker Engine và Compose plugin từ kho chính thức của Docker (không dùng gói `docker.io` của Ubuntu):
   ```bash
   sudo apt install -y ca-certificates curl git
   sudo install -m 0755 -d /etc/apt/keyrings
   sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
   echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
   sudo apt update
   sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   sudo usermod -aG docker $USER   # đăng xuất rồi đăng nhập lại để có hiệu lực
   docker version && docker compose version
   ```

### 2.2. Lấy mã nguồn và cấu hình
```bash
sudo mkdir -p /opt/luyenthitoeic && sudo chown $USER: /opt/luyenthitoeic
git clone --branch master <địa-chỉ-repo> /opt/luyenthitoeic
cd /opt/luyenthitoeic
cp deploy/.env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 24   # dán vào POSTGRES_PASSWORD và vào phần mật khẩu của DATABASE_URL
openssl rand -hex 32   # dán vào JWT_SECRET
nano .env.production   # điền DOMAIN, DATABASE_URL, hai giá trị trên, SEED_TEACHER_EMAIL, SEED_TEACHER_PASSWORD (>= 12 ký tự), GEMINI_API_KEY nếu có
                       # build tại chỗ trên VPS: IMAGE_REGISTRY=local, IMAGE_TAG=<tên tùy chọn>; trên EC2 giữ ghcr.io (docs/AWS_SETUP.md)
```

### 2.3. Khởi động
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production ps
docker compose -f docker-compose.prod.yml --env-file .env.production logs migrate     # phải kết thúc bằng seed thành công
docker compose -f docker-compose.prod.yml --env-file .env.production logs -f caddy    # chờ dòng "certificate obtained successfully"
```
Lần build đầu mất vài phút. Nếu Caddy không xin được chứng chỉ, kiểm tra bản ghi DNS và cổng 80, 443 đã mở.

Để gõ ngắn hơn ở các lệnh sau: `alias dc='docker compose -f docker-compose.prod.yml --env-file .env.production'`.

### 2.4. Nạp ngân hàng câu hỏi và lời giải thích đã duyệt
Trên máy phát triển (có CSDL nguồn), xuất gói rồi chép lên máy chủ:
```bash
cd backend && npm run export:bank          # ghi data/bank/<ngày>.json, chỉ gồm câu chưa lưu trữ và lời giải thích APPROVED
scp ../data/bank/<ngày>.json <user>@<ten-mien>:/opt/luyenthitoeic/data/bank/
```
Trên máy chủ:
```bash
mkdir -p data/bank   # trước lệnh scp ở trên nếu thư mục chưa có
dc run --rm -v "$PWD/data:/data:ro" backend npm run import:bank -- /data/bank/<ngày>.json
```
- Kiểm tra toàn bộ file trước khi nạp; có lỗi thì không nạp gì. Nạp trong một giao dịch.
- Câu hỏi đã có (cùng nội dung và đoạn văn) và lời giải thích đã có (cùng câu, lựa chọn, phiên bản prompt) được bỏ qua, nên chạy lại không tạo bản trùng.
- Lời giải thích gắn với câu theo nội dung câu và tiêu đề đoạn văn, vì mã `uuid` ở hai CSDL khác nhau. Được nạp với trạng thái APPROVED, giữ thời điểm duyệt; người duyệt để trống vì tài khoản đó không có ở CSDL đích.
- Chỉ nạp câu hỏi từ file JSON theo định dạng của `data/sample-questions.json`: `dc run --rm -v "$PWD/data:/data:ro" backend npm run import:questions -- /data/<file>.json`.

### 2.5. Sao lưu hằng ngày
```bash
sudo mkdir -p /var/backups/luyenthitoeic && sudo chown $USER: /var/backups/luyenthitoeic
deploy/backup.sh                      # chạy thử một lần, in đường dẫn và dung lượng bản sao lưu
crontab -e
```
Thêm dòng sau (02:30 mỗi ngày, giữ 14 ngày, ghi log):
```
30 2 * * * /opt/luyenthitoeic/deploy/backup.sh >> /var/backups/luyenthitoeic/backup.log 2>&1
```
- Script ghi ra file tạm, kiểm tra bằng `pg_restore --list`, rồi mới đổi tên. Lỗi thì thoát mã khác 0 và ghi vào log.
- Đổi thư mục và số ngày giữ bằng `BACKUP_DIR`, `KEEP_DAYS`.
- Bản sao lưu nằm trên cùng máy chủ chưa đủ an toàn. Chép ra nơi khác, ví dụ thêm dòng cron thứ hai: `0 3 * * * rsync -a /var/backups/luyenthitoeic/ <user>@<máy-khác>:backups/luyenthitoeic/`.
- Khôi phục (ghi đè dữ liệu hiện tại, script hỏi xác nhận và dừng backend trong lúc khôi phục):
  ```bash
  deploy/restore.sh /var/backups/luyenthitoeic/toeic-<ngày>_<giờ>.dump
  ```
- Thử khôi phục định kỳ vào một CSDL tạm, không đụng dữ liệu thật: `deploy/restore.sh <file.dump> --target-db toeic_restore_test --drop-after` (in số dòng các bảng chính để đối chiếu). Bản sao lưu chưa từng khôi phục thì chưa thể tin cậy.
- Trên EC2: sao lưu bằng systemd timer, cộng snapshot EBS hằng ngày, xem `docs/AWS_SETUP.md` mục 11.

### 2.6. Kiểm tra sau deploy
Trên EC2, dùng checklist và hai script chỉ đọc ở `docs/PRODUCTION_CHECKLIST.md`: `deploy/check-production.sh` (từ máy cá nhân) và `deploy/check-host.sh` (trên máy chủ).

Trên VPS hoặc môi trường thử, có thể chạy thêm smoke test. Script này **ghi dữ liệu**: tạo học viên và lượt làm bài, nên không chạy trên production đang có người dùng thật.
```bash
BASE_URL=https://<ten-mien> TEACHER_EMAIL=<email> TEACHER_PASSWORD=<mật khẩu> deploy/smoke-test.sh
```
Script kiểm tra: HTTP chuyển sang HTTPS; header HSTS, `X-Frame-Options`, `X-Content-Type-Options`; `/api/health`; API giáo viên trả 401 khi chưa đăng nhập; cookie đăng nhập có `HttpOnly`, `Secure`, `SameSite=Lax`; đăng ký kèm `role: "TEACHER"` bị từ chối; học viên nhận 403 ở API giáo viên; nếu đã có đề xuất bản: làm bài, đề không chứa đáp án, lưu nháp, nộp, nộp lần hai bị từ chối, xem kết quả. Script tạo một học viên thử `smoke-<thời điểm>@example.com`.

Kết quả chạy thử trên máy phát triển với `DOMAIN=localhost`: xem `DEVLOG.md`, mục P3.2.

Checklist làm tay trên trình duyệt:
- [ ] Mở `https://<ten-mien>`, trình duyệt không cảnh báo chứng chỉ.
- [ ] `deploy/smoke-test.sh` báo 0 lỗi.
- [ ] Đăng nhập giáo viên. Nếu mật khẩu seed đã từng dùng ở nơi khác thì đổi.
- [ ] Trang giáo viên: ngân hàng câu hỏi hiện đủ số câu đã nạp; tạo đề, xuất bản; thống kê lớp mở được; hàng đợi duyệt giải thích mở được.
- [ ] Đăng ký học viên mới, làm bài, tự lưu, tải lại trang vẫn còn bài đã chọn, nộp bài, xem kết quả.
- [ ] Ở câu chọn sai, bấm giải thích: hiện lời giải thích đã duyệt, hoặc giải thích soạn sẵn kèm thông báo chưa có giải thích AI.
- [ ] Nhận xét AI trên trang kết quả hiện ra. Có `GEMINI_API_KEY` thì nguồn là AI; không có thì là nhận xét dựng từ thống kê.
- [ ] Mở công cụ nhà phát triển, cookie `access_token` có `HttpOnly`, `Secure`, `SameSite=Lax`.
- [ ] Học viên mở `/teacher/stats` bị chuyển đi.
- [ ] Đăng nhập sai 5 lần với cùng một email: lần thứ 6 nhận thông báo khóa 15 phút; email khác vẫn đăng nhập được.
- [ ] `deploy/backup.sh` chạy được; khôi phục thử một lần (có thể trên một VPS khác hoặc máy phát triển).
- [ ] `git ls-files` không có `.env.production`.

### 2.7. Cập nhật phiên bản mới
```bash
cd /opt/luyenthitoeic
deploy/backup.sh          # sao lưu trước, nhất là khi có migration
git pull
dc up -d --build             # migrate chạy trước, backend khởi động lại sau khi migrate thành công
dc image prune -f            # xóa image cũ
```

### 2.8. Đo hiệu năng
Kịch bản k6 ở `perf/load-test.js`. k6 chạy bằng image Docker `grafana/k6`, không cần cài thêm. Nên chạy k6 từ một máy khác máy chủ để số đo gồm cả độ trễ mạng. Kết quả được ghi vào `docs/perf-results.md` và `report/tables/perf.tex`.

1. Trên máy chủ, tạo dữ liệu test và nới giới hạn theo IP (mọi người dùng ảo đi ra từ một IP):
   ```bash
   deploy/backup.sh
   dc run --rm -T backend npm run -s perf:setup > perf-data.json   # 50 học viên @perf.test, 2 đề [PERF], token hết hạn sau 2 giờ
   chmod 600 perf-data.json
   sed -i 's/^GLOBAL_RATE_LIMIT=.*/GLOBAL_RATE_LIMIT=100000/' .env.production
   dc up -d backend
   ```
2. Trên máy chạy k6, chép file dữ liệu về rồi chạy (khoảng 9 phút):
   ```bash
   scp <user>@<ten-mien>:/opt/luyenthitoeic/perf-data.json perf/
   docker run --rm -v "$PWD/perf:/perf" -e BASE_URL=https://<ten-mien> grafana/k6 run --summary-export /perf/summary.json /perf/load-test.js
   ```
3. Điền cấu hình máy chủ: `cp perf/server.example.json perf/server.json`, sửa các trường. Sau đó xuất bảng:
   ```bash
   cd backend && npm run perf:report -- ../perf/summary.json
   ```
4. Trên máy chủ, dọn dữ liệu test và trả giới hạn về như cũ:
   ```bash
   dc run --rm backend npm run perf:cleanup
   sed -i 's/^GLOBAL_RATE_LIMIT=.*/GLOBAL_RATE_LIMIT=300/' .env.production
   dc up -d backend
   rm perf-data.json
   ```
- `perf-data.json` chứa JWT của tài khoản test, không đưa lên git (đã có trong `.gitignore`) và xóa sau khi đo.
- `perf:setup` từ chối chạy nếu còn dữ liệu test cũ. Mỗi lần đo tiêu hao các lượt nộp bài đã chuẩn bị, nên đo lại thì `perf:cleanup` rồi `perf:setup` từ đầu.
- `perf:cleanup` chỉ xóa tài khoản `@perf.test` (tên miền dành riêng cho thử nghiệm), lượt làm bài và đề `[PERF]` của chúng; không đụng tới câu hỏi.
- Bốn kịch bản: lưu nháp với 20 rồi 50 người đồng thời (mỗi người lưu mỗi 5 giây trong 3 phút), 20 người nộp bài cùng lúc, 20 người gọi bốn API thống kê trong 1 phút. Chi tiết ở đầu `perf/load-test.js` và trong `docs/perf-results.md`.

## 3. Biến môi trường backend
| Biến | Bắt buộc | Ghi chú |
|---|---|---|
| `DATABASE_URL` | Có | Chuỗi kết nối PostgreSQL |
| `JWT_SECRET` | Có | Ít nhất 32 ký tự, nếu ngắn hơn backend không khởi động |
| `JWT_EXPIRES_IN_SECONDS` | Không | Mặc định 7200 |
| `NODE_ENV` | Có | Đặt `production`; image Docker đã đặt sẵn |
| `FRONTEND_ORIGIN` | Có | Địa chỉ công khai của frontend |
| `TRUST_PROXY_HOPS` | Có | Xem bên dưới |
| `AUTH_RATE_LIMIT` | Không | Mặc định 10 lần mỗi phút |
| `LOGIN_MAX_FAILURES`, `LOGIN_FAILURE_WINDOW_MINUTES`, `LOGIN_LOCK_MINUTES` | Không | Khóa tạm một email sau số lần đăng nhập sai trong cửa sổ; mặc định 5 lần, 15 phút, khóa 15 phút |
| `GLOBAL_RATE_LIMIT` | Không | Mặc định 300 lần mỗi phút |
| `SEED_TEACHER_EMAIL`, `SEED_TEACHER_PASSWORD` | Khi seed | Mật khẩu ít nhất 12 ký tự |
| `GEMINI_API_KEY` | Không | Tạo ở Google AI Studio. Backend chỉ gọi AI để sinh nhận xét sau bài; thiếu khóa thì học viên nhận nhận xét dựng từ thống kê. Lời giải thích đáp án được sinh sẵn bằng `npm run generate:explanations` |
| `GEMINI_MODEL` | Không | Model của nhận xét sau bài và của các script khi không có `GEMINI_GENERATION_MODEL` |
| `AI_FEEDBACK_DAILY_LIMIT` | Không | Số lần sinh nhận xét mới mỗi học viên mỗi ngày, mặc định 5 |
| `AI_FEEDBACK_TIMEOUT_MS` | Không | Thời gian chờ AI khi sinh nhận xét, mặc định 15000 |
| `AI_FEEDBACK_PROMPT_VERSION` | Không | Tên tệp prompt nhận xét trong `backend/prompts`, mặc định `attempt-feedback` |
| `AI_EVAL_DELAY_MS` | Không | Chỉ dùng cho `npm run eval:export`, khoảng nghỉ giữa các lần gọi, mặc định 5000 |

**Chọn model:** ngày 2026-11-01, `gemini-3.8-flash` và `gemini-flash-latest` không phản hồi sau 40 đến 75 giây, `gemini-3.7-flash` và `gemini-3.6-flash` trả 503. `gemini-3.5-flash` phản hồi trong vài giây nhưng có lúc trả 503, và gói miễn phí chỉ cho 20 lượt mỗi ngày trên model này. `gemini-3.5-flash-lite` có hạn mức riêng, phản hồi khoảng 2 giây; hạn mức của nó chưa được đo. Học viên không gọi AI để đọc lời giải thích, nên hết hạn mức chỉ làm script sinh sẵn dừng lại và nhận xét sau bài chuyển sang bản dựng từ thống kê; học viên vẫn đọc được các lời giải thích đã duyệt. Đo lại trước khi đổi model.

**`TRUST_PROXY_HOPS`** là số proxy đứng trước backend, dùng để lấy đúng IP cho giới hạn tốc độ:
- VPS hoặc EC2 với `docker-compose.prod.yml`: `2`, đặt cố định trong file compose. Chuỗi là Internet → Caddy → Next.js → NestJS:
  1. Caddy nhận kết nối từ client. Client không nằm trong `trusted_proxies` nên Caddy bỏ `X-Forwarded-For` do client gửi và đặt lại bằng IP thật của client.
  2. Rewrite `/api/*` của Next.js (`frontend/next.config.ts`) chuyển yêu cầu sang backend và nối IP của Caddy vào `X-Forwarded-For`, thành `<IP client>, <IP Caddy>`.
  3. Backend nhận kết nối từ IP của container frontend. `backend/src/configure-app.ts` đặt `app.set('trust proxy', TRUST_PROXY_HOPS)`; Express tin 2 bước tính từ phải (frontend, rồi Caddy) nên `req.ip` là IP client, và giới hạn tốc độ tính theo IP này.
  4. Đặt `1` thì `req.ip` là IP của Caddy, mọi người dùng chung một giới hạn. Đặt `3` thì backend tin thêm một giá trị bên trái; hiện Caddy đã ghi đè nên chưa sao, nhưng đặt thừa là sai cấu hình.
  Kết quả kiểm chứng: `DEVLOG.md`, mục C2.
- Vercel và Render: `2` (Vercel, Render). Giá trị này chỉ ảnh hưởng tới giới hạn theo IP. Đăng nhập được giới hạn và khóa theo email nên không phụ thuộc vào nó.

## 4. Migration khi deploy
- Chỉ dùng `npx prisma migrate deploy`. Không dùng `migrate dev` ở production.
- Migration chạy trước khi bản mới nhận truy cập: dịch vụ `migrate` trên VPS (backend chỉ khởi động khi `migrate` thành công), Pre-Deploy Command hoặc `start:render` trên Render.
- Sao lưu CSDL trước migration có xóa hoặc đổi cột.
- Thay đổi lớn nên chia hai đợt: thêm cột mới, deploy, rồi mới xóa cột cũ.

## 5. Lỗi thường gặp
| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| Caddy báo không xin được chứng chỉ | Bản ghi DNS chưa trỏ đúng hoặc chưa lan truyền; cổng 80 hoặc 443 bị chặn ở tường lửa của nhà cung cấp VPS |
| `migrate` thoát lỗi, backend không chạy | `SEED_TEACHER_PASSWORD` dưới 12 ký tự hoặc là giá trị mẫu; xem `dc logs migrate` |
| Đăng nhập thành công nhưng tải lại trang bị đăng xuất | Truy cập bằng HTTP hoặc bằng IP thay vì tên miền, cookie `Secure` không được gửi |
| Lỗi CORS khi gọi API | `DOMAIN` không khớp địa chỉ đang mở trên trình duyệt |

## 6. Bản demo cũ: Vercel và Render (đã ngừng)
Từ 2026-12-01 backend trên Render không còn trả lời, đúng 30 ngày sau lần deploy ngày 2026-11-01; nguyên nhân nhiều khả năng là CSDL Postgres miễn phí của Render hết hạn. Production đã chuyển sang EC2. Phần dưới giữ lại để tham khảo, không còn dùng.

### Cấu hình cũ
| Thành phần | Địa chỉ | Gói |
|---|---|---|
| Frontend | https://luyenthitoeic-delta.vercel.app | Vercel |
| Backend | https://luyenthitoeic-backend.onrender.com | Render Free, Singapore |
| CSDL | `luyenthitoeic-db` | Render Postgres Free, Singapore |

- Backend tự deploy khi push lên `master`.
- Frontend tự deploy khi push lên `master`, mỗi PR có bản xem trước. Root Directory của dự án Vercel là `frontend`.
- Tên `luyenthitoeic.vercel.app` thuộc về người khác. `FRONTEND_ORIGIN` phải là địa chỉ thật ở bảng trên.
- Mật khẩu giáo viên xem ở biến `SEED_TEACHER_PASSWORD` trên trang Environment của service Render.
- Khi đặt biến trên Vercel bằng PowerShell, dùng `vercel env add TEN production --value "giá trị"`. Không truyền qua pipe vì PowerShell làm sai giá trị.
- Gói miễn phí của Render có giới hạn về ngủ dịch vụ và thời hạn CSDL. Kiểm tra điều khoản hiện tại trước ngày demo.
- Workflow `keep-awake.yml` từng gọi `/api/health` mỗi 10 phút để backend không ngủ; đã xóa khi chuyển sang EC2.


### Backend và CSDL trên Render
1. Tạo PostgreSQL trên Render và lấy Internal Database URL.
2. Tạo Web Service kiểu Docker, Root Directory là `backend`.
3. Gói trả phí: Pre-Deploy Command là `npx prisma migrate deploy && npm run seed`. Gói miễn phí không có bước này, nên đặt Docker Command là `npm run start:render`.
4. Health Check Path: `/api/health`.
5. Đặt biến môi trường theo bảng ở mục 3.

### Frontend trên Vercel
1. Import repo, Root Directory là `frontend`.
2. Đặt `BACKEND_URL` là địa chỉ Render, ví dụ `https://ten-dich-vu.onrender.com`.
3. Mỗi lần đổi `BACKEND_URL` phải build lại vì Next.js ghi rewrite vào bản build.

Trình duyệt chỉ gọi tên miền Vercel, nên cookie đăng nhập là cookie cùng nguồn.

Sao lưu trên Render phụ thuộc gói dịch vụ; kiểm tra trước khi dùng dữ liệu thật.
