# Nhật ký phát triển

## 2026-12-15: Thêm Đề luyện tập 4–6 từ ba nguồn

**Đã làm**
- `data/corpus/` có thêm 5 văn bản công khai (`PUBLIC-DOMAIN`) của cơ quan liên bang Hoa Kỳ: NPS (vé vào công viên quốc gia), OPM (nghỉ phép năm), SBA (tuyển dụng), Ready.gov (chuẩn bị cho sự cố), IRS (lưu giữ hồ sơ). Văn bản tải bằng curl, lấy phần nội dung chính, dòng đầu ghi nguồn và giấy phép. Các trang OSHA, FTC và travel.state.gov chặn tải tự động.
- Nguồn Gemini: `generate:questions` sinh 38 câu (10 lô) vào `data/generated/2026-12-15.json`. Claude rà từng câu: không câu nào sai đáp án; một phương án nhiễu là từ không có thật (`preclusively`) nên được thay bằng `reluctantly`. Mẫu 25% để chấm tay ở `data/review/2026-12-15.csv`, chưa chấm.
- Nguồn văn bản công khai: `data/authored/2026-12-15-b.json` có 40 câu (3 đoạn Part 6, 7 đoạn Part 7). Claude viết đoạn văn phỏng theo nội dung các trang NPS, OPM, SBA, Ready.gov, IRS, và hai trang OSHA, FTC (hai trang này chỉ đọc được qua công cụ tóm tắt). `source` ghi "phỏng theo" kèm URL, giấy phép `PUBLIC-DOMAIN`.
- Bộ 3 tự soạn: `data/authored/2026-12-15-c.json` có 38 câu (30 câu Part 5, 2 đoạn Part 6), giấy phép CC0-1.0.
- Production: sao lưu trước, rồi nạp 116 câu (tổng 223), rồi tạo 3 đề đã xuất bản bằng SQL trong giao dịch, cùng cách với Đề 1–3. Mỗi đề trộn cả ba nguồn:

  | Đề | Số câu | Thời gian |
  |---|---|---|
  | Đề luyện tập 4 | 39 | 30 phút |
  | Đề luyện tập 5 | 40 | 30 phút |
  | Đề luyện tập 6 | 37 | 30 phút |

  Đề 6 chỉ có câu Part 6 từ nguồn văn bản công khai.

**Kiểm tra**
- Máy phát triển: nạp ba file không lỗi, nạp lần hai bỏ qua toàn bộ. SQL chạy hai lần, lần hai bỏ qua. Đếm câu theo đề, Part và nguồn đúng như bảng phân bổ.
- Production: `check-host.sh` 18 đạt, `questions` 223, `exams` 6. `/api/health` đạt.

**Còn lại**
- Chấm tay `data/review/2026-12-15.csv` nếu báo cáo cần tỷ lệ lỗi của câu Gemini sinh.

## 2026-12-15: Thêm câu hỏi và đề thi cho production

**Đã làm**
- `data/authored/2026-12-15.json`: 80 câu do Claude Opus 5.5 soạn theo dạng TOEIC Reading, không chép từ đề thật hay sách. Gồm:
  - Part 5: 40 câu;
  - Part 6: 4 đoạn văn, mỗi đoạn 4 chỗ trống;
  - Part 7: 8 đoạn văn, mỗi đoạn 3 câu.

  `source` ghi "Biên soạn bởi Claude Opus 5.5 (bộ 1)" hoặc "(bộ 2)", giấy phép CC0-1.0. Đáp án đúng chia đều 20 câu cho mỗi lựa chọn A, B, C, D; độ khó gồm 30 câu dễ, 39 câu trung bình, 11 câu khó.
- Nạp lên production bằng `import:questions` trong container backend:
  - 10 câu mẫu;
  - 17 câu Gemini sinh ngày 2026-12-10;
  - 80 câu mới.

  Tổng cộng 107 câu. Trước khi nạp có sao lưu CSDL bằng `toeic-backup.service`.
- Tạo 3 đề đã xuất bản bằng một khối SQL chạy trong giao dịch. SQL làm theo `ExamsService.saveNew` và `orderQuestions`: câu xếp theo Part, câu cùng đoạn văn đứng liền nhau, `position` bắt đầu từ 1. Đề đã có cùng tên thì bỏ qua.
  - Đề luyện tập 1: bộ 1, 40 câu, 30 phút.
  - Đề luyện tập 2: bộ 2, 40 câu, 30 phút.
  - Đề luyện tập 3: 27 câu có sẵn, 20 phút.

**Quyết định**
- Tự soạn thay vì gọi Gemini: gói miễn phí chỉ có 20 lượt mỗi ngày, còn câu tự soạn thì kiểm tra được đáp án ngay khi viết.
- Tạo đề bằng SQL qua SSH, vì không có mật khẩu giáo viên để gọi API.
- Script sinh file JSON và file SQL chỉ dùng một lần nên không đưa vào repo.

**Kiểm tra**
- Trên CSDL máy phát triển: nạp file mới không lỗi; nạp lần hai báo bỏ qua 80 câu. SQL chạy hai lần, lần hai bỏ qua cả 3 đề. Thứ tự chỗ trống [1]..[4] của Part 6 đúng.
- Trên production: `check-host.sh` báo 18 đạt, `questions` 107, `exams` 3. `/api/health` đạt.

**Còn lại**
- 17 câu Gemini sinh trong Đề 3 chưa được chấm tay.
- Chưa làm thử một đề trên production bằng tài khoản học viên.

## 2026-12-14: Deploy v1.1 lên EC2 tại luyenthitoeic.click

**Đã làm**
- PR #4 được merge vào `master` (`3f1ec9c`) sau khi CI đạt. Tag `v1.1` đẩy hai image lên GHCR; hai package được chuyển sang public.
- Người quản trị điền `/opt/toeic/.env.production` bằng một script dùng một lần (không đưa vào repo). Script tự sinh `POSTGRES_PASSWORD` và `JWT_SECRET`, rồi hỏi email, mật khẩu giáo viên và khóa Gemini mà không in ra màn hình.
- Chạy `sudo deploy/remote-deploy.sh v1.1`, lần thứ hai thì thành công; health đạt ngay lần kiểm tra đầu.
- Cài `toeic-backup.timer`, chạy thử `backup.sh` (bản dump 33 KB), rồi khôi phục thử vào CSDL tạm bằng `restore.sh --target-db`: số dòng khớp.
- Người quản trị tạo policy snapshot EBS trên Lifecycle Manager (AWS_SETUP mục 11.2).
- `CLAUDE.md`: đổi đường dẫn production sang https://luyenthitoeic.click.

**Sự cố**
- Lần deploy đầu dừng ở bước seed vì `SEED_TEACHER_PASSWORD` trùng giá trị mẫu `change-me-teacher`. Seed chặn đúng như thiết kế. Migration khi đó đã chạy xong, chưa có dữ liệu thật nên không cần khôi phục. Đổi mật khẩu rồi deploy lại thì đạt.
- Security group chưa mở cổng 80 và 443, nên Let's Encrypt không kết nối tới được. Sau khi mở cổng, khởi động lại Caddy để không phải chờ hết 20 phút lùi lại, và Caddy lấy được chứng chỉ ngay.

**Kiểm tra**
- `check-production.sh` với `DOMAIN=luyenthitoeic.click EXPECTED_IP=3.25.1.109`: 32 đạt, 0 lỗi, 1 bỏ qua. Mục bỏ qua là đăng nhập giáo viên, vì không truyền mật khẩu cho script.
- `check-host.sh`: 18 đạt, 0 lỗi.
- Workflow `uptime.yml` chạy tay: đạt.
- Chứng chỉ do Let's Encrypt (YE1) cấp, hết hạn 2027-03-14.

**Còn lại**
- Sau một ngày, xem EC2, mục Snapshots, đã có snapshot do Lifecycle Manager tạo chưa.
- CSDL production mới có tài khoản giáo viên; chưa có câu hỏi và đề thi.

## 2026-12-14: Chỉ dùng EC2 (bỏ ECR, SSM, S3, CloudWatch, OIDC)

**Bối cảnh**
- Người quản trị muốn hạ tầng AWS chỉ có EC2. Thiết kế C1–C7 dùng thêm ECR, SSM (Parameter Store, Run Command), OIDC cùng IAM role, S3 và CloudWatch.

**Quyết định**
- Image: build trên GitHub Actions, đẩy lên GitHub Container Registry bằng `GITHUB_TOKEN`. Repo public nên chuyển package sang public, máy kéo image không cần đăng nhập.
- Deploy: người quản trị chạy `sudo deploy/remote-deploy.sh <tag>` qua SSH. Không mở cổng 22 cho GitHub Actions, vì runner không có IP cố định.
- Secret: `/opt/toeic/.env.production` do người quản trị tạo một lần, quyền 600, chủ sở hữu root.
- Sao lưu: `pg_dump` hằng ngày giữ 14 ngày trên máy, cộng snapshot EBS hằng ngày bằng Data Lifecycle Manager (21:00 UTC, giữ 7 bản).
- Giám sát: `uptime.yml` gọi `/api/health` mỗi 30 phút; lỗi thì GitHub gửi email. Thêm vào đó là tự phục hồi mặc định của EC2 và log trên máy.
- Máy không gắn IAM role.

**Đã làm**
- `deploy.yml`: job `ci` cộng job `image` (quyền `packages: write`, đẩy `ghcr.io/<owner>/tp-*` với tag git và SHA, nhãn `org.opencontainers.image.source`). Summary in sẵn lệnh deploy. Bỏ OIDC, ECR, SSM, smoke test và environment `production`.
- Xóa `keep-awake.yml`, thêm `uptime.yml`.
- `remote-deploy.sh`:
  - tự `git fetch` và checkout tag (hoặc commit của `sha-<7>`);
  - ghi `IMAGE_TAG` vào `.env.production`, giữ quyền 600;
  - kéo image từ `IMAGE_REGISTRY`;
  - báo lỗi rõ khi thiếu `.env.production`, thiếu `IMAGE_REGISTRY` hoặc tag không có trên origin;
  - có `SKIP_CHECKOUT=1` để thử local.
- `docker-compose.prod.yml`: `ECR_REGISTRY` đổi thành `IMAGE_REGISTRY`.
- `backup.sh`, `restore.sh`, `toeic-backup.service`: bỏ phần S3.
- `user-data.sh`: bỏ AWS CLI và SSM Agent.
- Xóa `fetch-env.sh` và các policy JSON trong `deploy/aws/`.
- `.env.production.example`: hướng dẫn điền tay.
- Viết lại `docs/AWS_SETUP.md` (13 mục) và `deploy/README.md`. Sửa `DEPLOYMENT.md`: mô tả production trên EC2, ghi bản demo Render đã ngừng. Sửa `PRODUCTION_CHECKLIST.md` và `check-host.sh`.
- Báo cáo:
  - §4.5.1 bỏ IAM role, nêu hạ tầng chỉ gồm EC2;
  - §4.5.2 luồng GHCR, lệnh deploy qua SSH và lý do có bước thủ công; bảng 4.11 thay smoke test bằng kiểm tra định kỳ;
  - §4.5.3 secret trong tệp, pg_dump cùng snapshot EBS, `uptime.yml`;
  - §4.5.4 thêm ba đánh đổi vận hành;
  - kết chương 4 và chương 6 sửa theo;
  - vẽ lại `trien_khai.puml` và `ci_cd.puml`.

**Kiểm tra**
- `remote-deploy.sh` chạy trong "máy EC2 giả" (`docker:dind`, repo origin cục bộ có tag, `IMAGE_REGISTRY=local`): 23/23 đạt. Gồm:
  - thiếu env;
  - tag lạ không sửa env;
  - deploy t1 checkout đúng commit, env 600 và giữ các dòng khác;
  - t2 hỏng tự quay về t1 và commit cũ;
  - dọn image còn t3 t4 t5;
  - tag `sha-<7>`;
  - khóa flock;
  - tag không hợp lệ.
- Shellcheck đạt cho các script đã sửa; `smoke-test.sh` không sửa và còn cảnh báo cũ. actionlint đạt.
- `docker compose config` với env mẫu báo đúng các biến bắt buộc còn trống.
- `npm test`: backend 387/387, frontend 32/32; `npm run lint` đạt.
- `latexmk` không lỗi, không ref hỏng; còn 60 `\todo`.
- Chưa push tag, chưa deploy thật.

## 2026-12-14: Dựng máy EC2 `toeic-prod` (ap-southeast-2)

**Đã làm**
- Claude vào máy bằng một khóa SSH riêng (`claude-code@toeic`, nằm ngoài repo), chỉ để vận hành. Thu hồi bằng cách xóa dòng đó trong `~ubuntu/.ssh/authorized_keys`. Vân tay khóa máy chủ đã đối chiếu với kết quả người quản trị chạy trong Termius.
- Máy được tạo mà không có user data và chưa gắn IAM role. Đã chạy tay `deploy/aws/user-data.sh` (exit 0). Kết quả: Docker 29.10.2, Compose v5.8.1, AWS CLI 2.43.7, swap 2 GB, `/opt/toeic` ở commit `d2fc4c8`, log Docker xoay vòng 10 MB × 3.

**Kiểm tra (checklist §4.6)**
- Ubuntu 26.04.1 LTS, x86_64, `t3.small`, region ap-southeast-2 (theo IMDS).
- IMDSv1 trả 401, tức là đã bắt buộc IMDSv2.
- `sshd -T`: `passwordauthentication no`, `kbdinteractiveauthentication no`, `permitrootlogin prohibit-password`.
- SSM Agent đang chạy.
- Ổ gốc 30 GB (tài liệu ghi 25 GB, chấp nhận được).
- Còn thiếu: chưa gắn IAM role, nên `aws sts get-caller-identity` báo `NoCredentials`. Mã hóa ổ đĩa và `CpuCredits` không xem được từ trong máy.

## 2026-12-14: Đổi region sang ap-southeast-2 (Sydney)

**Bối cảnh**
- Máy EC2 và Elastic IP `3.25.1.109` đã tạo ở ap-southeast-2. Đối chiếu với `ip-ranges.json` của AWS: dải `3.24.0.0/14` là EC2 ap-southeast-2.
- Quyết định giữ Sydney thay vì làm lại ở Singapore.

**Đã làm**
- Đổi `ap-southeast-1` thành `ap-southeast-2` ở:
  - mặc định `AWS_REGION` của `deploy.yml`, `fetch-env.sh`, `backup.sh`, `restore.sh`, `toeic-backup.service`;
  - ARN trong `ec2-policy.json`, `github-deploy-policy.json`, `docker-daemon-awslogs.json`;
  - ví dụ trong `.env.production.example`, `deploy/README.md`, `AWS_SETUP.md`, `PRODUCTION_CHECKLIST.md`.
- `perf/server.example.json`: `serverLocation` thành Sydney.
- Báo cáo §4.5.1, bảng 4.10 và hình triển khai ghi region ap-southeast-2 (Sydney).
- Không đổi test fixture `perf-report.spec.ts` (dữ liệu giả của test) và phần bản demo Render trong `DEPLOYMENT.md`.

**Kiểm tra**
- Các file JSON trong `deploy/aws/` parse được; `bash -n` cho các script trong `deploy/` đạt.
- Render lại `trien_khai.png`; `latexmk` không lỗi.
- Không còn `ap-southeast-1` trong repo ngoài DEVLOG.

## 2026-12-14: Chuyển sang EC2, quản trị bằng SSH qua Termius

**Bối cảnh**
- Backend demo trên Render không trả lời từ 2026-12-01, đúng 30 ngày sau lần deploy ngày 2026-11-01. `keep-awake.yml` thất bại liên tục từ đó. Khả năng cao là CSDL Postgres miễn phí của Render đã hết hạn (chưa xác nhận trên dashboard).
- Quyết định chuyển production sang EC2 theo `docs/AWS_SETUP.md` và deploy bằng tag `v1.1`. Người quản trị muốn vào máy bằng Termius, nên thiết kế đổi từ "không SSH" sang "SSH chỉ từ IP quản trị".

**Đã làm (giai đoạn 1, chỉ sửa tài liệu, script kiểm tra và báo cáo)**
- `docs/AWS_SETUP.md`:
  - mục mới 4.0: tạo khóa ED25519 trong Termius, import khóa công khai thành key pair `toeic-termius`;
  - 4.1: security group thêm TCP 22 từ `<IP quản trị>/32`;
  - 4.3: máy gắn key pair;
  - 4.6: vào máy bằng Termius (user `ubuntu`, so vân tay qua system log), lệnh đổi rule khi IP nhà mạng đổi, Session Manager làm dự phòng;
  - checklist 4.6 và 9: rule 22 chỉ một /32, `KeyName`, `sshd -T` tắt đăng nhập mật khẩu, cổng 22 bị chặn khi thử từ mạng khác;
  - mục Dọn dẹp: xóa key pair.
- `deploy/check-production.sh`: mặc định `CLOSED_PORTS` thành `3001 3002 5432`, vì chạy từ IP quản trị thì cổng 22 mở là đúng.
- `docs/PRODUCTION_CHECKLIST.md`: dòng (iv); phần C thêm bước kiểm tra cổng 22 từ mạng khác với `CLOSED_PORTS="22 3001 3002 5432"`; vào máy bằng Termius.
- `deploy/README.md`: vào máy bằng Termius; deploy vẫn qua SSM Run Command.
- Báo cáo §4.5: biện pháp (i), (ii) mô tả SSH giới hạn IP, chỉ dùng khóa, Session Manager dự phòng; deploy không đi qua SSH; thêm đánh đổi về việc cập nhật rule khi IP đổi.
- `trien_khai.puml` và `.png`: thêm quản trị viên (Termius) → EC2 qua SSH 22; nhãn security group và chú thích sửa theo.

**Quyết định**
- Chỉ mở 22 cho một /32 thay vì mọi địa chỉ, để tránh bot dò SSH. Đổi lại phải sửa rule khi IP nhà mạng đổi; Session Manager là đường vào thay thế.
- Deploy vẫn qua SSM Run Command, không qua SSH, nên GitHub Actions không cần khóa SSH và không phụ thuộc IP quản trị.
- Khóa riêng tạo và giữ trong Termius; AWS chỉ có khóa công khai.

**Kiểm tra**
- `bash -n` và shellcheck cho `check-production.sh` đạt; mặc định mới đọc ra `3001 3002 5432`.
- Render lại `trien_khai.png`, xem bằng mắt.
- `latexmk -pdf DoAn.tex` không lỗi, không ref hỏng; còn 60 `\todo`.
- Chưa dựng gì trên AWS; chưa push tag.

## 2026-12-13: C7. Sơ đồ triển khai, CI/CD và mục 4.5 của báo cáo

**Đã làm**
- `report/Hinhve/trien_khai.puml` vẽ lại cho AWS:
  - trình duyệt, DNS tới Elastic IP;
  - máy EC2 `t3.small` (security group chỉ mở 80, 443) chạy Compose gồm caddy, frontend, backend, postgres, migrate; systemd timer sao lưu; script deploy;
  - ECR, SSM Parameter Store, S3, CloudWatch; Gemini; GitHub Actions.
  
  Ghi chú `TRUST_PROXY_HOPS=2` và Session Manager đặt ở chú thích (legend).
- `report/Hinhve/ci_cd.puml` mới: activity diagram 4 làn (Lập trình viên, GitHub Actions, AWS, Máy EC2), đi từ push qua CI bốn job, tag `v*`, OIDC, ECR, SSM Run Command, `remote-deploy.sh` (health check, rollback) tới smoke test.
- Viết lại mục 4.5 trong `4_Ket_qua_thuc_nghiem.tex`:
  - 4.5.1 Mô hình triển khai: Bảng 4.10 điền cấu hình từ `docs/AWS_SETUP.md`;
  - 4.5.2 CI/CD: Bảng 4.11 các bước kiểm tra tự động;
  - 4.5.3 Quản lý secret, sao lưu và giám sát: có bảy nhóm kiểm tra của C6;
  - 4.5.4 Lựa chọn kiến trúc triển khai: Bảng 4.12 so sánh định tính với ECS Fargate kèm RDS, nêu đánh đổi và hướng mở rộng.
  
  Phần đo hiệu năng và người dùng thử giữ nguyên, thành 4.5.5 và 4.5.6. Sửa kết chương.
- Nhãn `subsection:4.5.3` và `4.5.4` đổi thành `subsection:hieu_nang` và `subsection:nguoi_dung_thu`, sửa `\ref` ở chương 5 và 6. Chương 1 và 6 cập nhật câu về triển khai; chương 6.2 thêm hướng chuyển sang ECS Fargate và RDS.

**Quyết định**
- Không ghi giá AWS nào, giống `AWS_SETUP.md`. Chi phí thực tế, thời gian deploy và rollback để `\todo{CẦN SỐ LIỆU}`. Nguồn về Fargate, RDS và bảng giá để `\todo{CẦN TRÍCH DẪN}`.
- Bảng 4.10 ghi cấu hình do tài liệu dựng hạ tầng quy định, kèm `\todo` xác nhận khi đã dựng máy thật, vì máy chưa được tạo.
- Hướng mở rộng nêu rõ hai việc phải làm khi chạy nhiều task:
  - bộ đếm rate limit đang nằm trong bộ nhớ từng tiến trình, phải chuyển sang kho dùng chung;
  - `TRUST_PROXY_HOPS` phải đặt lại theo load balancer.

**Kiểm tra**
- Render hai PNG bằng `plantuml/plantuml`, xem bằng mắt: chữ tiếng Việt đúng, không có đường cắt ngang hình.
- Đối chiếu nội dung với repo: lint backend là oxlint, frontend là ESLint; test bằng Vitest; giới hạn bộ nhớ 512/384/384/384/128 MB; health check 10 lần cách nhau 6 giây; giữ 3 image; `SEED_TEACHER_EMAIL` là String.
- `latexmk -pdf DoAn.tex`: không lỗi, không có tham chiếu chưa định nghĩa hay nhãn trùng. Một overfull hbox nằm ở danh sách `\todo` tự sinh.
- `\todo` của chương 4 tăng từ 7 lên 11: thời gian deploy, chi phí, hai trích dẫn AWS. Cả báo cáo còn 60 mục.

## 2026-12-13: C6. Kiểm tra môi trường production

**Đã làm**
- `deploy/check-production.sh`, chạy từ máy cá nhân, chỉ đọc:
  - (i) DNS so với `EXPECTED_IP`, chứng chỉ được tin cậy và còn hạn trên 14 ngày, TLS 1.1 bị từ chối, HTTP chuyển sang HTTPS;
  - (iii) sáu header trên cả `/login` và `/api/health`;
  - (iv) cổng 80, 443 mở; 22, 3001, 3002, 5432 đóng;
  - (vi) các trang công khai, `/api/health`, API trả 401 khi chưa đăng nhập;
  - (ii) và (vi) khi có tài khoản giáo viên: cờ cookie khi đăng nhập và đăng xuất, `/api/auth/me`, bốn API thống kê, ngân hàng câu hỏi, đề, đoạn văn;
  - (v) gửi `AUTH_RATE_LIMIT + 3` lượt đăng nhập rỗng kèm `X-Forwarded-For` giả, phải có 429;
  - `--login-probe`: gửi một lượt từ mạng khác để xác nhận bộ đếm tách theo IP.
- `deploy/check-host.sh`, chạy trên EC2:
  - `docker.service`, `toeic-backup.timer` ở trạng thái enabled và active;
  - container đang chạy và healthy, restart policy `unless-stopped`, chỉ caddy publish cổng, `migrate` thoát với mã 0;
  - số dòng 7 bảng đọc bằng phiên `psql` chỉ đọc; `--save` và `--compare` dùng cho lần khởi động lại.
- `docs/PRODUCTION_CHECKLIST.md`: A chạy script, B luồng chính trên trình duyệt, C rate limit từ hai mạng, D reboot và stop/start EC2, kèm bảng ghi kết quả.
- Sửa lỗi phát hiện khi chạy script: trang Next.js gửi `X-Powered-By: Next.js`. Thêm `-X-Powered-By` vào `deploy/Caddyfile`.
- Liên kết tới checklist từ `docs/DEPLOYMENT.md` mục 2.6, `docs/AWS_SETUP.md` mục 9, `deploy/README.md` và `CLAUDE.md`. Ghi rõ `smoke-test.sh` ghi dữ liệu nên không chạy trên production có người dùng thật.

**Quyết định**
- Kiểm tra rate limit bằng thân `{}`: guard đếm lượt trước khi ValidationPipe trả 400, nên không có truy vấn CSDL. Cái giá là IP của người chạy script bị chặn ở `/api/auth` 1 phút.
- Kiểm tra `X-Forwarded-For` giả không phát hiện được trường hợp mọi người dùng chung một bộ đếm (`TRUST_PROXY_HOPS` sai), nên giữ bước kiểm tra từ hai mạng thành bước làm tay, kèm `--login-probe` để làm nhanh.
- Xóa `X-Powered-By` ở Caddy thay vì đặt `poweredByHeader: false` trong `next.config.ts`, để không sửa mã nguồn đã đóng băng và cùng chỗ với các header bảo mật khác.
- Đăng ký, làm bài, giải thích, nhận xét AI và reboot đều ghi dữ liệu hoặc gây gián đoạn, nên để làm tay.

**Kiểm tra**
- `shellcheck` hai script: sạch. Tắt SC2016 và SC2034 cho cả file vì điều kiện của `check()` là chuỗi để `eval`, giống `smoke-test.sh`.
- **Stack production build tại chỗ** (project `toeic-c6`, `DOMAIN=localhost`, `INSECURE=1`, nạp `data/sample-questions.json`):
  - Lần đầu: 43 đạt, 3 lỗi.
    - `localhost` trả `::1`: sửa bằng cách tra IP chỉ qua IPv4.
    - Chứng chỉ nội bộ của Caddy có hạn 12 giờ: chuyển thành BỎ QUA khi `INSECURE=1`.
    - `X-Powered-By` trên `/login`: sửa ở Caddyfile.
  - Lần chạy lại: 45 đạt, 0 lỗi, 2 bỏ qua (chứng chỉ nội bộ).
  - Bước (v) trả `400 400 400 400 429 …`. Ngay sau đó, `--login-probe` từ một container khác trong mạng compose (một IP khác) nhận 400, còn máy vừa chạy nhận 429.
  - Cổng 5432 trên máy phát triển bị PostgreSQL cài sẵn của Windows chiếm, nên lần chạy đạt dùng `CLOSED_PORTS="22 3001 3002"`.
- **Cố ý cấu hình sai** (mở cổng 3001, bỏ HSTS, Caddy `trusted_proxies private_ranges` cùng `TRUST_PROXY_HOPS=3`):
  - script báo 4 lỗi: HSTS trên `/login`, TCP 3001, TCP 5432, và không có 429 vì XFF giả lách được, bước (v) trả 13 lần 400;
  - `check-host.sh` báo backend publish cổng.
- **`TRUST_PROXY_HOPS=0`**: script vẫn 0 lỗi, nhưng `--login-probe` từ IP khác nhận 429. Điều này xác nhận mục C phải làm tay.
- **`check-host.sh`:**
  - `--save` trước khi chạy script;
  - sau năm lần chạy `check-production.sh`, một lần tạo lại container và một lần `SIGKILL` tiến trình backend (Docker tự bật lại, restarts=1), `--compare` khớp, `users` vẫn là 1 và `login_failures` vẫn 0;
  - lệnh `DELETE` trong phiên chỉ đọc bị từ chối; `--compare` với file sai báo lỗi; tham số sai thoát mã 2.
- Đã dọn project thử và image `:c6`. Chưa chạy trên EC2 hay tên miền thật; chưa thử reboot thật.

## 2026-12-13: C5. Sao lưu và giám sát trên EC2

**Đã làm**
- `deploy/backup-db.sh` đổi thành `deploy/backup.sh`:
  - `pg_dump` định dạng custom, nén gzip mức 6; kiểm tra bằng `pg_restore --list`;
  - nếu có `BACKUP_BUCKET` thì đẩy lên `s3://<bucket>/db/` (SSE-S3), rồi `head-object` so kích thước, khác thì báo lỗi;
  - bản trên máy giữ `KEEP_DAYS` ngày.
- `deploy/restore-db.sh` đổi thành `deploy/restore.sh`:
  - nhận file trên máy hoặc `s3://...`;
  - `--target-db` khôi phục vào CSDL tạm, không đụng backend và CSDL thật, rồi in số dòng 5 bảng chính bên cạnh số dòng của CSDL thật; `--drop-after` xóa CSDL tạm sau đó; từ chối nếu CSDL tạm đã tồn tại;
  - không có `--target-db` thì giữ luồng ghi đè cũ.
- `deploy/systemd/toeic-backup.service` (oneshot, `KEEP_DAYS=3`) và `toeic-backup.timer` (02:30 giờ Việt Nam, `Persistent=true`, lùi ngẫu nhiên tối đa 10 phút).
- `deploy/aws/`:
  - `s3-lifecycle.json`: xóa `db/` sau 14 ngày, huỷ multipart dở dang sau 1 ngày;
  - `s3-bucket-policy.json`: từ chối kết nối không dùng TLS;
  - `docker-daemon-awslogs.json`: log driver `awslogs`, group `/toeic/prod`, stream theo tên container, chế độ `non-blocking`;
  - `ec2-policy.json` thêm `logs:CreateLogStream`, `logs:PutLogEvents` trên `/toeic/prod`.
- `docs/AWS_SETUP.md`:
  - mục 10: tạo bucket, chạy thử, systemd timer, thử khôi phục vào CSDL tạm;
  - mục 11: log group giữ 7 ngày, chuyển Docker sang awslogs;
  - mục 12: SNS `toeic-alerts`, alarm CPU trên 80% trong 10 phút, alarm kiểm tra trạng thái thất bại kèm `ec2:recover`.
  
  Mỗi mục có Console, CLI và checklist. Cũng cập nhật bảng file, mục 3, Chi phí, Dọn dẹp, và đồng bộ lại cả 8 khối JSON với file nguồn.
- `docs/DEPLOYMENT.md`: đổi tên script; thêm cách khôi phục thử vào CSDL tạm.

**Quyết định**
- Đặt `awslogs` làm log driver mặc định của Docker daemon trên EC2, thay vì khai trong compose: máy phát triển và CI không cần AWS, file compose giữ nguyên. Log group tạo sẵn nên role không cần quyền tạo log group.
- Alarm CPU dùng chu kỳ 300 giây vì giám sát cơ bản miễn phí chỉ có số liệu 5 phút một lần.
- Alarm trạng thái tính dữ liệu thiếu là lỗi, để phát hiện cả khi máy dừng hẳn. Hệ quả: dừng máy có kế hoạch cũng có email.
- Không bật versioning cho bucket: khi có versioning, lifecycle chỉ đặt delete marker.
- Dùng systemd timer thay cho cron: xem được trạng thái lần chạy gần nhất và có chạy bù.
- Báo cáo §4.5 còn nhắc `backup-db.sh`; để C7 viết lại cả mục.

**Kiểm tra**
- shellcheck không báo lỗi `backup.sh`, `restore.sh`; 8 file JSON trong `deploy/aws/` và 8 khối JSON trong tài liệu hợp lệ; mọi lệnh `aws` (trừ IAM, Budgets, Route 53) có `--region`.
- `systemd-analyze verify` cho hai unit trong `ubuntu:26.04` không có lỗi nào ngoài hai cảnh báo do môi trường thử: quyền thực thi do mount từ Windows, và container không có `docker.service`. `systemd-analyze calendar` cho 19:30 UTC, tức 02:30 giờ Việt Nam.
- Chạy thật trên máy local (project `toeic`: postgres, migrate, backend; nạp 10 câu mẫu; lệnh `aws` giả lưu "S3" vào thư mục):
  - `backup.sh` tạo bản 35.886 byte và đẩy lên, kích thước khớp;
  - `head-object` trả sai kích thước thì thoát 1;
  - `restore.sh s3://... --target-db toeic_restore_test --drop-after`: số dòng 5 bảng khớp (users 1, questions 10, ...), CSDL tạm bị xóa;
  - CSDL tạm đã tồn tại thì từ chối;
  - xóa 3 câu hỏi (còn 7) rồi `restore.sh s3://... --yes`: trở lại 10 câu, backend healthy;
  - tham số sai thoát 2.
- Đã dọn project thử, xóa image thử và file môi trường thử.
- Chưa chạy trên AWS thật: S3 thật, awslogs, SNS và alarm chỉ được kiểm tra cú pháp.

## 2026-12-13: C4. CD tự động deploy lên EC2

**Đã làm**
- `.github/workflows/deploy.yml`: chạy khi push tag `v*` hoặc chạy tay. Các job:
  - Job `ci` gọi lại `ci.yml` qua `workflow_call` trên đúng commit sẽ deploy; job `deploy` chỉ chạy khi job này đạt.
  - Job `deploy`:
    - chạy trong environment `production` (để bật duyệt tay), quyền `id-token: write`, `contents: read`;
    - đăng nhập AWS bằng OIDC (`configure-aws-credentials@v6`, role trong secret `AWS_DEPLOY_ROLE_ARN`);
    - build cho `linux/$ARCH` (QEMU khi `arm64`), đẩy lên ECR với hai tag (tag git hoặc `sha-<7 ký tự>`, và commit SHA), có cache `gha`;
    - `ssm send-command` (`AWS-RunShellScript`) tới `EC2_INSTANCE_ID`: đưa `/opt/toeic` về đúng commit rồi chạy `remote-deploy.sh`;
    - chờ kết quả bằng `get-command-invocation`, in stdout và stderr của máy, đánh dấu thất bại nếu trạng thái khác `Success`;
    - smoke test HTTPS: trang chủ 200, `/api/health` 200, đăng nhập tài khoản thử nghiệm;
    - ghi tóm tắt.
  - `concurrency` `deploy-production`, không huỷ lần đang chạy.
- `.github/workflows/ci.yml`: thêm trigger `workflow_call`.
- `deploy/remote-deploy.sh`: các bước (i)–(viii) theo spec, thêm khóa `flock`, log ở `/var/log/toeic-deploy.log`, trạng thái ở `/var/lib/toeic/`.
  - Kiểm tra sức khỏe gọi `/api/health` từ trong container frontend, đi qua Next.js, backend và CSDL, không phụ thuộc DNS hay chứng chỉ.
  - Khi lỗi: in log, quay về tag và commit cũ, kiểm tra lại, trả lỗi.
  - Thân script nằm trong hàm `main`, nên việc `git checkout` đổi chính file script lúc quay lại không làm script chạy sai.
- `deploy/README.md`: environment, secret, biến (kèm lệnh `gh`), tài khoản smoke test, cách deploy, ba cách quay lại bản cũ, rủi ro còn lại (migration không quay lại được, gián đoạn ngắn, kiểm tra sức khỏe còn nông, smoke test lỗi không tự quay lại, phụ thuộc SSM, ...).
- `docs/AWS_SETUP.md` mục 7.3 trỏ sang `deploy/README.md`.

**Quyết định**
- Gọi lại CI bằng `workflow_call` thay vì dò kết quả CI cũ, vì một tag có thể trỏ vào commit chưa từng chạy CI.
- Dọn image theo lịch sử deploy trên máy, không theo `CreatedAt`. Lần chạy thử thứ hai cho thấy image build lại từ cùng nội dung mang cùng thời điểm tạo, nên sắp theo thời gian không phân biệt được bản nào mới hơn.
- `ECR_REGISTRY=local` bỏ qua đăng nhập và kéo image. Chế độ này chỉ để chạy thử, và script ghi rõ ra log.
- Giữ `keep-awake.yml` cho bản demo cũ trên Render; README ghi chú xóa sau khi chuyển hẳn sang EC2.

**Kiểm tra**
- actionlint không báo lỗi `ci.yml` và `deploy.yml`; shellcheck không báo lỗi `remote-deploy.sh`.
- Logic chọn tag image và JSON `send-command` chạy riêng bằng bash và jq trong `ubuntu:26.04`:
  - `v1.1.0` cho ra `v1.1.0`;
  - nhánh `master` cho ra `sha-3d9f912`;
  - `v1/bad` bị từ chối.
- `remote-deploy.sh` chạy thật trong "máy EC2 giả" (container `docker:dind`, Compose v5.8.1, lệnh `aws` giả, `ECR_REGISTRY=local`): 19/19 kiểm tra đạt.
  - (a) Deploy đầu `t1`: thoát 0, health đạt, container `migrate run` được dọn.
  - (b) `t2` có backend thoát ngay: health thử đủ 10 lần (khoảng 55 giây), tự quay về `t1` và commit cũ, ứng dụng healthy lại, thoát 1. Từ lúc bắt đầu tới khi quay về xong mất khoảng 1 phút 36 giây.
  - (c) Deploy `t3`, `t4`, `t5`: mỗi repository chỉ còn `t3 t4 t5`.
  - (d) Hai lần deploy chạy cùng lúc: lần sau bị khóa `flock` từ chối.
  - (e) Tag không hợp lệ bị từ chối.
- Lần chạy thử đầu phát hiện `docker compose run` không có cờ `--no-build`; đã sửa. Các lỗi khác ở lần chạy thử thứ hai và thứ ba nằm ở kịch bản thử, đã sửa kịch bản.
- Đã xóa container, volume và image dùng để thử.
- Chưa chạy workflow thật vì chưa có hạ tầng AWS và secret; không push tag nào.

## 2026-12-13: C3. Hướng dẫn dựng hạ tầng AWS

**Đã làm**
- `docs/AWS_SETUP.md`: hướng dẫn từng bước, mỗi bước có cả cách làm trên Console lẫn lệnh AWS CLI, kèm checklist sau mỗi bước. Nội dung:
  - tài khoản: MFA cho root, nhóm `Admins` và user `toeic-admin`, hai Budgets 5 và 10 USD (cảnh báo cả chi phí thực tế lẫn dự báo);
  - ECR `tp-backend`, `tp-frontend`: `scanOnPush`, lifecycle giữ 10 image;
  - role EC2 kèm instance profile;
  - EC2 `t3.small` chạy Ubuntu 26.04 LTS: security group chỉ mở TCP 80, 443; Elastic IP; Session Manager;
  - secret trong SSM Parameter Store;
  - OIDC cho GitHub Actions và environment `production`;
  - DNS, kiểm tra tổng thể, chi phí dự kiến (không ghi giá), thứ tự dọn dẹp.
  
  Các mục S3 và CloudWatch để chỗ cho C5.
- `deploy/aws/`: `ecr-lifecycle.json`, `ec2-trust.json`, `ec2-policy.json`, `github-trust.json`, `github-deploy-policy.json`, `user-data.sh`. JSON in trong tài liệu được chèn tự động từ các file này nên hai nơi luôn khớp nhau.
- `deploy/fetch-env.sh`: đọc `/toeic/prod/*` (giải mã SecureString), ghi `.env.production` với quyền 600:
  - ghi ra file tạm trước, kiểm tra đủ biến bắt buộc, rồi mới thay file cũ;
  - bọc giá trị trong nháy đơn; từ chối giá trị có nháy đơn hoặc nhiều dòng;
  - giữ hoặc nhận `IMAGE_TAG`;
  - không in giá trị nào ra màn hình.
- `.gitignore` thêm `deploy/aws/filled/`, nơi chứa policy đã điền số tài khoản. `DEPLOYMENT.md` thêm dòng trỏ sang `AWS_SETUP.md`.

**Quyết định**
- Quyền tối thiểu:
  - Role EC2 chỉ kéo image từ hai repository, chỉ đọc `/toeic/prod`, và trên S3 chỉ được ghi, đọc, liệt kê trong tiền tố `db/`, không có quyền xóa. Bản cũ do lifecycle của bucket xóa, nên máy bị chiếm quyền cũng không xóa được bản sao lưu.
  - `GitHubDeployRole` chỉ đẩy image lên hai repository và chỉ gửi `AWS-RunShellScript` tới đúng một máy.
  - `ecr:GetAuthorizationToken`, `ssm:GetCommandInvocation`, `ssm:ListCommandInvocations` dùng resource `*`, vì các API này không hỗ trợ giới hạn theo resource.
- Trust policy OIDC nhận ba dạng `sub`: nhánh `master`, tag `v*`, environment `production`. Khi job có environment, GitHub ghi `sub` theo environment chứ không theo ref. Vì vậy giới hạn "chỉ master hoặc tag `v*`" đặt thêm ở rule của environment trên GitHub (có lệnh `gh api` tương đương).
- File đích của `fetch-env.sh` là `.env.production`, không phải `.env` như spec, cho khớp với C2 và các script sao lưu.
- `CpuCredits=standard` để t3 không phát sinh phí CPU vượt mức; bắt buộc IMDSv2; không gắn key pair.
- User data tạo swap 2 GB và giới hạn kích thước log của Docker.
- Tag ECR để MUTABLE để chạy lại deploy cho cùng một tag vẫn đẩy được image.
- Ubuntu 26.04 LTS: đã kiểm tra `download.docker.com` có kho `resolute` và danh sách LTS của Ubuntu.
- Không viết Terraform: spec để tùy chọn và chưa được yêu cầu.

**Kiểm tra**
- Không chạy lệnh AWS nào.
- Năm file JSON và năm khối JSON trong tài liệu hợp lệ. Mọi lệnh `aws ec2/ecr/ssm` trong tài liệu đều có `--region`. Hàm `fill` điền đủ chỗ trống, không còn `<...>`.
- shellcheck (Docker `koalaman/shellcheck:stable`) không báo lỗi `fetch-env.sh` và `user-data.sh`, sau khi sửa một cảnh báo SC2337.
- `fetch-env.sh` với lệnh `aws` giả trong container `ubuntu:26.04`: 14/14 kịch bản đạt, gồm quyền 600, giữ IMAGE_TAG, giữ nguyên ký tự đặc biệt, báo thiếu biến, file cũ không đổi khi lỗi, không còn file tạm, từ chối giá trị nhiều dòng, nháy đơn và IMAGE_TAG không hợp lệ, không in secret. `docker compose config` đọc file sinh ra đúng, kể cả mật khẩu chứa `$`, dấu cách, `#`, `&`.
- `user-data.sh` chạy thật trong container `ubuntu:26.04`; các lệnh `systemctl`, `swapon`, `mkswap`, `fallocate` được thay bằng lệnh giả. Kết quả: cài được Docker 29.10.2, Compose v5.8.1, aws-cli 2.43.7, clone được repo, ghi `daemon.json`; chạy lần hai thành công, không thêm dòng swap trùng vào `/etc/fstab`. Chưa chạy trên một máy EC2 thật.

## 2026-12-13: C2. Cấu hình production cho EC2 chạy docker compose

**Đã làm**
- `backend/Dockerfile`, `frontend/Dockerfile`: thêm `HEALTHCHECK` bằng `fetch` của Node (image slim không có curl). Backend gọi `/api/health`, có kiểm tra CSDL; frontend gọi `/login`, không phụ thuộc backend. Vẫn multi-stage, chạy bằng người dùng `node`.
- `.dockerignore` của hai phía: thêm `coverage`, `.git`, `*.md`, `Dockerfile`; frontend loại thêm file test và `vitest.config.*` (vì dùng `COPY . .`).
- `docker-compose.prod.yml`:
  - `name: toeic`;
  - image `${ECR_REGISTRY}/tp-backend:${IMAGE_TAG}` và `tp-frontend`, khối `build` chỉ giữ để chạy local;
  - thứ tự khởi động: postgres healthy → migrate thoát 0 → backend healthy → frontend healthy → caddy;
  - `restart: unless-stopped` cho mọi service trừ `migrate`;
  - giới hạn bộ nhớ: 512/384/384/384/128 MB;
  - `NODE_OPTIONS=--max-old-space-size=256`;
  - `DATABASE_URL` lấy từ biến;
  - chỉ caddy mở 80, 443.
- `deploy/Caddyfile`: thêm `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` bên cạnh HSTS; nén gzip; bỏ header `Server`.
- `deploy/env.prod.example` → `deploy/.env.production.example`: liệt kê mọi biến kể cả `ECR_REGISTRY`, `IMAGE_TAG`, `DATABASE_URL`. `.gitignore` thêm ngoại lệ cho file mẫu này.
- `backup-db.sh`, `restore-db.sh`, `docs/DEPLOYMENT.md`, `docs/user-test/README.md`: đổi tên file môi trường thành `.env.production`. DEPLOYMENT.md thêm nguồn image, thứ tự khởi động, giới hạn bộ nhớ và giải thích chi tiết `TRUST_PROXY_HOPS`.

**Quyết định**
- `TRUST_PROXY_HOPS=2`, đối chiếu với code. Chuỗi proxy:
  1. Caddy ghi đè `X-Forwarded-For` bằng IP client.
  2. Rewrite của Next.js nối IP của Caddy vào.
  3. Backend nhận kết nối từ IP của container frontend.

  `configure-app.ts` đặt `trust proxy` theo biến này, nên Express bỏ 2 bước bên phải và lấy được IP client.
- Giữ seed trong `migrate` để tạo tài khoản giáo viên đầu tiên; seed không đổi mật khẩu của tài khoản đã có.
- Giữ cổng 443/udp cho HTTP/3. Nếu tường lửa chỉ mở TCP thì trình duyệt tự dùng HTTP/2.

**Kiểm tra** (máy phát triển, `DOMAIN=localhost`, `ECR_REGISTRY=local`; file môi trường thử dùng mật khẩu ngẫu nhiên, đã xóa sau khi chạy)
- `docker compose config` hợp lệ; build hai image thành công.
- Image chạy bằng user `node`, có healthcheck, không chứa `.env`, `coverage`, file test hay `*.md`.
- `up -d --no-build`: migrate thoát 0; backend và frontend healthy; chỉ caddy có cổng ra ngoài. `docker stats` cho thấy giới hạn đúng: caddy 17/128 MiB, frontend 53/384, backend 99/384, postgres 69/512.
- HTTP trả 308 sang HTTPS; đủ 5 header bảo mật, không có header `Server`; trang và file JS nén gzip.
- `deploy/smoke-test.sh`: 20 đạt, 0 lỗi. Trước đó đã nạp `data/sample-questions.json` và tạo, xuất bản một đề qua API giáo viên.
- Giới hạn tốc độ theo IP:
  - 14 lần đăng nhập sai, mỗi lần một `X-Forwarded-For` giả khác nhau: từ lần thứ 9 nhận 429 (tính cả 2 lần đăng nhập trước đó, đủ hạn mức 10/phút), nên header giả không qua mặt được giới hạn;
  - cùng lúc đó, một client khác (container trong mạng compose) vẫn nhận 401 bình thường, nên giới hạn tính theo IP thật của client chứ không theo IP của Caddy.
- Dọn dẹp: `down -v` cho project `toeic`, xóa image thử. Volume dev `luyenthitoeic_postgres-data` không bị đụng tới.
- Mã ứng dụng không đổi nên không chạy lại test; kết quả test ở mục C1 vẫn đúng.

## 2026-12-12: C1. CI chạy mỗi khi đẩy code

**Đã làm**
- Viết lại `.github/workflows/ci.yml` thành bốn job, chạy khi có pull request và khi push lên `master`:
  - `backend`: lint, typecheck (`tsc --noEmit`), `prisma migrate deploy` lên CSDL test `toeic_test` (service container `postgres:18-alpine`), `npm run test:cov`, tải `coverage/` lên làm artifact.
  - `frontend`: lint, typecheck (`next typegen` rồi `tsc --noEmit`), `npm run test:cov`, tải lên độ phủ.
  - `docker`: build image backend và frontend bằng buildx, có cache `gha`, `push: false`; lưu image ra file tar cho job sau.
  - `security` (chạy sau `docker`): `npm audit --omit=dev --audit-level=high` cho hai phía; Trivy quét hai image, chỉ lỗi mức CRITICAL làm job thất bại, bỏ qua lỗi chưa có bản vá.
- Có `concurrency` huỷ lần chạy cũ trên cùng nhánh, mỗi job có `timeout-minutes`, `permissions: contents: read`, không dùng secret.
- `backend/package.json`: thêm `overrides` để `effect` lên `^3.22.1` (cài được 3.22.6). `prisma@7.10.1` → `@prisma/config` ghim `effect@3.20.0`, bản có lỗi ReDoS mức high, làm `npm audit` thất bại. Lockfile chỉ đổi đúng gói này.
- `README.md`: thêm badge trạng thái CI.

**Quyết định**
- Dùng nhánh `master` vì repo không có `main`.
- Postgres dùng `18-alpine`, giống production.
- Image truyền sang job `security` qua artifact để không phải build lại.
- Chưa sửa Dockerfile (healthcheck, `.dockerignore`) và `keep-awake.yml`, để lại cho C2 và C4.

**Kiểm tra**
- `npm audit --omit=dev --audit-level=high`: backend 0 lỗi (trước đó 3 lỗi high), frontend 0 lỗi. Audit chạy được chỉ với lockfile, không cần `node_modules`.
- `prisma generate`, `prisma validate`, lint, `tsc --noEmit` ở cả hai phía đều đạt. `tsc` ở frontend vẫn đạt khi không có `next-env.d.ts`.
- Backend `npm run test:cov`: 27/27 tệp, 387/387 ca, độ phủ dòng 96,18%. Frontend: độ phủ dòng 40,02%.
- actionlint (qua Docker) không báo lỗi.
- Build image ở máy local thất bại: Docker daemon ngắt kết nối khi ổ C hết chỗ. Lần chạy test đầu tiên cũng báo ENOSPC vì lý do này; chạy lại với `TEMP` trỏ sang ổ D thì đạt. Việc build image được kiểm tra bằng lần chạy CI thật.

## 2026-12-12: P5.2. Chuẩn bị bảo vệ

**Đã làm**
- `report/bao-ve/dan-y-slide.md`: 17 slide, khoảng 15 phút (12 phút trình bày, 3 phút demo). Mỗi slide ghi ý chính, hình hoặc bảng của báo cáo kèm số hiệu, lời nói gợi ý và thời lượng. Có kịch bản demo và phương án dự phòng.
- `report/bao-ve/cau-hoi-hoi-dong.md`: 20 câu chia 7 nhóm (nghiệp vụ, kiến trúc, phòng thi, bảo mật, gợi ý ôn tập, AI, kiểm thử và quy trình). Mỗi câu có gợi ý trả lời, bằng chứng trong repo (file, hàm, hằng số, tên ca test) và lưu ý. Câu 14–18 về giới hạn của AI, câu 20 về việc dùng công cụ hỗ trợ.

**Kiểm tra**
- Script xác nhận mọi đường dẫn được nhắc tới đều tồn tại; đủ 17 slide và 20 câu.
- Đã đối chiếu bằng grep: `lockAttempt`, `attempts_one_in_progress`, `estimateScore`, `targetDifficulty` (50/75), `numbersAreGrounded`, `COPY_WORDS = 8`, `DUPLICATE_THRESHOLD = 0.7`, `AI_FEEDBACK_DAILY_LIMIT` (5), thời gian chờ 15 giây, `temperature` 0,3, xử lý 429, câu chống prompt injection trong `backend/prompts/`, chuỗi "Mất kết nối, sẽ thử lưu lại", tên ca test đồng thời và ca test bảo mật.

**Còn thiếu**
- Slide 3 (Bảng 2.1), slide 9 (ảnh chụp màn hình dự phòng), slide 15 (hiệu năng, SUS, A/B): đánh dấu `[CẦN SỐ LIỆU]` hoặc `[CẦN BỔ SUNG]`.
- Câu 15, 16: cập nhật khi có kết quả chấm và bảng giá token.

## 2026-12-12: P5.1. Rà soát tự động báo cáo

**Kết quả rà soát** (chỉ đọc, bằng script Python/grep trên `report/`, `DoAn.toc`, `DoAn.log`)
- (i) 56 `\todo`: bìa 5, bìa lót 5, lời cảm ơn 3, tóm tắt 1, abstract 1, C1 5, C2 4, C3 13, C4 7, C5 7, C6 1, phụ lục B 1.
- (ii) Không có itemize, enumerate hay dòng gạch đầu dòng. Có một chỗ đánh số (1)…(6) ở C5.
- (iii) Mọi hình, bảng, công thức có nhãn đều được `\ref`. Bốn `\ref` tới `table:perf`, `table:eval`, `table:user_test_*` nằm trong nhánh `\IfFileExists`, chỉ được biên dịch khi đã có bảng sinh tự động.
- (iv), (v) Chưa có `\cite`, file bib trống; các nguồn còn ở dạng `\todo` CẦN TRÍCH DẪN.
- (vi) Các số 419 (387 + 32), 96,18%, 40,02%, 48 endpoint, 14 bảng, 14 trang, 45 + 3 route khớp giữa các chương. **Lệch:** Bảng 4.5 ghi 26 tệp test và 2 tệp hỗ trợ (28 tệp); Bảng 4.9 và `git ls-files` cho 27 tệp test (29 tệp tính cả tệp hỗ trợ). Chưa sửa.
- (vii) C2, C3 có đoạn kết nhưng thiếu tiêu đề `Kết chương` và ghi số chương cứng.
- (viii) Sáu cụm văn nói hoặc nhấn mạnh ở C3, C5, C6.
- (ix) C1 khoảng 4,5 trang (3–6), C2 khoảng 13 (9–11, dài hơn), C3 khoảng 6 (≤10), mục 4.2.2 khoảng 6 (3–4, dài hơn), C5 khoảng 10 (≥5).
- (x) Tên đề tài trên bìa và bìa lót đúng với tên quy định; repo không có phiếu giao nhiệm vụ để đối chiếu.

**Đã sửa** (mỗi chương một commit)
- C2: thêm `\section*{Kết chương}`, dùng `\ref` thay cho số chương.
- C3: thêm `\section*{Kết chương}`, dùng `\ref` thay cho số chương; sửa "rất nhiều" thành "một số lượng lớn".
- C5: đánh số (i)…(vi); thay "mất mạng thì", "dùng nhầm thì", "còn chặt hơn", "khó hơn vẻ ngoài".
- C6: thay "tưởng như thành công" bằng "được báo là thành công".

**Chưa sửa, chờ quyết định**
- Số tệp và số dòng test ở Bảng 4.5.
- Độ dài của C2 và mục 4.2.2.
- Cụm "mất mạng" trong tên mục 5.1.
- Đối chiếu tên đề tài với phiếu giao nhiệm vụ.

**Kiểm tra**
- Biên dịch sau mỗi chương: 0 lỗi, không có tham chiếu treo, không có dòng tràn lề mới, số `\todo` giữ 56.
- Chạy lại các kiểm tra (ii), (vii), (viii): các chỗ trên đã hết.

## 2026-12-12: P4.4. Viết Chương 6, Tóm tắt, Lời cảm ơn

**Đã làm**
- `report/Chuong/6_Ket_luan.tex` (trang 64–66):
  - §6.1: so sánh theo tiêu chí của Bảng 2.1; đã làm được; chưa làm được (hiệu năng trên VPS, người dùng thử, chấm A/B và tỷ lệ lỗi, ngân hàng 10 câu, trang giao diện chưa có test, lỗi bảo mật mức trung bình); bốn đóng góp; bốn bài học kinh nghiệm.
  - §6.2: hoàn thiện (bảo mật còn mở theo `SECURITY_REVIEW.md` §3, mở rộng ngân hàng câu hỏi, lớp học, kiểm thử giao diện đầu cuối) rồi hướng mới (Listening với TTS, hỏi đáp ngữ pháp bằng RAG, quy đổi điểm theo dữ liệu thật).
- `report/Chuong/0_3_Tom_tat_noi_dung.tex`: một đoạn 333 từ theo bốn ý của template.
- `report/Chuong/0_2_Loi_cam_on.tex`: bản nháp 137 từ, chưa tính các `\todo` tên người.
- Không viết Abstract; giữ `\todo` cũ.

**Nguồn**
- Bài học kinh nghiệm từ các sự cố trong DEVLOG:
  - giới hạn theo IP qua Vercel (2026-11-01, Deploy production);
  - hết hạn mức Gemini do chạy sinh dữ liệu đánh giá (B7, B10);
  - các bản Gemini mới hơn không dùng được (B7, B10);
  - image dùng lại lớp cache khi `next build` lỗi (P4.1).
- Số liệu lấy lại từ Chương 4: 48 endpoint, 14 bảng, 14 trang, 419 ca, độ phủ dòng 96,18% và 40,02%.

**Còn thiếu (để `\todo`)**
- So sánh cụ thể với các sản phẩm, chờ Bảng 2.1.
- Câu kết quả bổ sung cho Tóm tắt khi có số liệu hiệu năng, người dùng thử và eval.
- Tên giảng viên hướng dẫn, khoa và trường, người cần cảm ơn.

**Kiểm tra**
- `latexmk -pdf DoAn.tex`: 0 lỗi, không có tham chiếu treo, không có dòng tràn lề mới; còn 56 `\todo` (thêm 5, bỏ 3 của khung cũ).
- Đếm từ bằng script (tách theo khoảng trắng, bỏ lệnh LaTeX và `\todo`).
- Đã xuất ảnh các trang Lời cảm ơn, Tóm tắt và Chương 6 để kiểm tra trình bày.

## 2026-12-12: P4.3. Viết Chương 1

**Đã làm**
- `report/Chuong/1_Gioi_thieu.tex`: đoạn tổng quan, §1.1–1.4 và kết chương. Chương dài khoảng 4,3 trang (trang 1–5).
  - §1.1 chỉ nêu vấn đề: vai trò của TOEIC, áp lực thời gian của phần Reading (45 giây mỗi câu), bốn khó khăn của người tự học, khó khăn của giáo viên, ý nghĩa của việc giải quyết.
  - §1.2: tiêu chí so sánh của Bảng 2.1, mục tiêu, chức năng chính của hai vai trò, phạm vi; phần ngoài phạm vi lấy theo `docs/PRD.md` §5.
  - §1.3: hướng tiếp cận (ba tầng; luật tất định cho phần cần chính xác, LLM có người duyệt cho phần sinh văn bản), giải pháp tóm tắt, bốn đóng góp có `\ref` sang §5.1–5.4, kết quả lấy từ Chương 4.
  - §1.4: mỗi chương 2–6 một đoạn văn.
- `report/MAPPING.md`: trạng thái các mục của Chương 1.

**Nguồn số liệu**
- 48 endpoint, 14 bảng, 14 trang: Bảng 4.5. 419/419 ca đạt, độ phủ dòng backend 96,18%: Bảng 4.9. NB10, PQ01–PQ03 (45 route), PQ06 (7 endpoint): mục 4.4.
- Tiêu chí tạo đề ngẫu nhiên (phần, chủ đề, mức độ) theo `RandomCriterionDto`.

**Còn thiếu (để `\todo`)**
- Trích dẫn về chuẩn đầu ra TOEIC tại Việt Nam; số lượt dự thi.
- Kết quả khảo sát người học (`docs/survey-notes.md` chưa có).
- Hạn chế chung của các sản phẩm đã khảo sát, chờ mục 2.1.
- Câu kết quả về hiệu năng, người dùng thử, đánh giá AI.

**Kiểm tra**
- `latexmk -pdf DoAn.tex`: 0 lỗi, không có tham chiếu treo, không có dòng tràn lề mới; còn 54 `\todo` (thêm 5, bỏ 2 của khung cũ).
- Đã xuất ảnh các trang Chương 1 để kiểm tra trình bày.

## 2026-12-12: P4.2. Viết Chương 5

**Đã làm**
- `report/Chuong/5_Giai_phap_dong_gop.tex`: bốn mục, mỗi mục gồm giới thiệu vấn đề, giải pháp, kết quả. Chương dài từ trang 50 đến 59.
  - §5.1 `section:chong_nop_trung`: khóa dòng, chỉ mục duy nhất một phần, đồng hồ máy chủ, tự lưu chỉ phần thay đổi, gia hạn phiên. Bảng 5.1 ghép tình huống lỗi, cơ chế và ca kiểm thử.
  - §5.2 `section:chong_lo_dap_an`: Bảng 5.2 so sánh "đọc cả dòng rồi xóa trường" với "chỉ đọc trường được phép".
  - §5.3 `section:goi_y_on_tap`: công thức phần dư lớn nhất `eq:chia_cau`, Bảng 5.3 (ví dụ 5/4/1), ví dụ đối chứng 65/65/70% khi làm tròn thông thường cho 11 câu, năm lý do không dùng AI.
  - §5.4 `section:quy_trinh_ai`: sinh sẵn bằng Batch API, duyệt, nhận xét có lưu và giới hạn, dự phòng, lọc câu hỏi sinh tự động, đánh giá mù A/B, công thức chi phí `eq:chi_phi`.
- Rút gọn chỗ lặp, thêm `\ref` sang Chương 5:
  - Chương 2: 2.4.1, 2.4.2, 2.4.5, bước 4 của use case gợi ý. Hai `\todo` về chi phí và giá Batch API chuyển sang §5.4.
  - Chương 4: đoạn chỉ mục duy nhất một phần ở §4.2, §4.4.3, đoạn kết chương.
  - Chương 3 giữ nguyên.
- `report/MAPPING.md`: trạng thái các mục của Chương 5.

**Nguồn số liệu**
- Kết quả test lần chạy ngày 2026-12-12: NB01–NB14, PQ01–PQ11 (94 ca), OT01–OT16, 6 ca `ExamRoom`, 19 ca `ai.e2e-spec.ts`, 8 ca `attempt-feedback.e2e-spec.ts`.
- Hằng số lấy từ code:
  - `AUTOSAVE_INTERVAL_MS` = 5000;
  - `SESSION_REFRESH_INTERVAL_MS` = 15 phút;
  - `DEFAULT_SYNC_LIMIT` = 15;
  - `MAX_FEEDBACK_CHARS` = 1200;
  - `COPY_WORDS` = 8;
  - `DUPLICATE_THRESHOLD` = 0,7.
- Số token minh họa đọc từ CSDL phát triển bằng `psql`: 4 lời giải thích PENDING ngày 2026-12-09, `gemini-3.5-flash`, trung bình 657 token vào và 986 token ra. Mẫu nhỏ, chỉ dùng để minh họa.

**Còn thiếu (để `\todo`)**
- Kết quả chấm A/B (`tables/eval.tex`).
- Tỷ lệ lỗi câu sinh tự động: `data/review/2026-12-10.csv` chưa chấm, nên chưa có `docs/data-quality.md`.
- Giá token: `data/eval/pricing.json` còn trống.
- Số câu thực tế của ngân hàng, token của một lần nhận xét, bảng chi phí theo số học viên.
- Số đo tải cho thao tác nộp bài.
- Nguồn giá Batch API.

**Kiểm tra**
- `latexmk -pdf DoAn.tex`: không lỗi, không tham chiếu treo, 91 trang, 51 todo. Còn một dòng tràn lề cũ ở Chương 2.
- Đã xem ảnh các trang của Chương 5.

## 2026-12-12: P4.1. Đóng băng code

**Kiểm tra ban đầu (commit `54a9390`)**
- Đạt:
  - `npm run lint`, còn 3 cảnh báo cũ của oxlint;
  - `tsc --noEmit` ở backend và frontend;
  - `npm test`: backend 387/387 ca, frontend 32/32 ca.
- Lỗi ở `npm run build`: `next build` dừng với `SecurityFatalError` vì Next.js 16.4.3 nằm trong dải có 7 advisory (16.0.0–16.4.4).
  - Image prod vẫn build được, nhưng chỉ vì bước `next build` lấy từ cache cũ.
  - Build mới trên VPS sẽ hỏng.
  - Thông báo lỗi có kèm chỉ dẫn cho agent (chạy lại để vượt qua kiểm tra, chạy `next upgrade --agent=security`). Không làm theo; nâng phiên bản theo cách thông thường.
- `npm audit --omit=dev`:
  - backend có 1 critical (`cross-spawn` 7.0.6) và 3 high (`effect` 3.20.0 qua `prisma`);
  - frontend có 1 moderate (`next`).

**Đã làm**
- Nâng phiên bản:
  - `frontend/package.json`: `next` và `eslint-config-next` lên 16.5.1, giữ phiên bản cố định;
  - `npm audit fix` không dùng `--force` ở hai thư mục, chỉ đổi lock file trong dải semver: `cross-spawn` 7.1.2, `minimatch` 11.0.9, `@nestjs/cli` 12.0.15, `typescript-eslint` 8.75.0, `sharp` 0.35.6.
- `README.md` mới ở thư mục gốc gồm:
  - cách chạy và địa chỉ các dịch vụ;
  - cách kiểm thử, kể cả CSDL `toeic_test`;
  - triển khai, tài liệu, cấu trúc;
  - lỗi còn lại theo mức độ.
- `backend/README.md` và `frontend/README.md`: thay bản mẫu của Nest và create-next-app (bản frontend ghi sai cổng 3000).
- `docs/SECURITY_REVIEW.md`:
  - thêm dòng lỗi Next.js và `cross-spawn` vào bảng đã sửa;
  - thêm `effect` qua Prisma (chấp nhận, vì chưa có bản 7.x vá) và `minimatch` trong công cụ dev vào bảng còn mở.
- `CLAUDE.md`: thêm quy tắc từ v1.0 chỉ sửa lỗi.
- Báo cáo: Chương 3 (hai chỗ) và Bảng 4.4 sửa Next.js thành 16.5.1; Bảng 4.5 sửa image frontend thành 405 MB.
- Cache npm chuyển sang `D:\npm-cache`, vì ổ C: chỉ còn khoảng 2 GB.

**Kiểm tra sau khi sửa**
- Đạt:
  - `npm run lint`, còn 3 cảnh báo cũ;
  - `tsc --noEmit` ở hai phía;
  - `npm run build`;
  - `npm test`: backend 387/387 ca (165 s), frontend 32/32 ca (40 s).
- Image prod: build frontend với `--no-cache`, `next build` chạy thật và đạt. Backend 1,24 GB, frontend 405 MB. Đã xóa image thử.
- Chạy `node dist/main.js` và `next start -p 3002`:
  - `/` và `/login` trả 200;
  - `/api/health` qua cổng 3002 trả `{"status":"ok","database":"up"}`;
  - `/api/auth/me` trả 401 khi chưa đăng nhập.
- `npm audit --omit=dev`:
  - frontend không còn lỗi;
  - backend còn `effect` qua Prisma (npm tính thành 3 dòng high).

**Lỗi còn lại**
- Cao, chấp nhận: `effect` qua Prisma.
- Trung bình:
  - khóa đăng nhập của người khác khi biết email;
  - giới hạn theo IP qua Vercel;
  - token không thu hồi được khi đăng xuất;
  - p50 nộp bài khoảng 1,1 s khi 20 người nộp đồng thời trên máy phát triển;
  - các trang `frontend/app` chưa có test.
- Thấp:
  - 6 mục trong SECURITY_REVIEW;
  - 3 cảnh báo lint;
  - `minimatch` trong công cụ dev.

**Còn chờ**
- Gắn tag `v1.0` sau khi người dùng duyệt và commit.
- `docs/data-quality.md` và `docs/survey-notes.md` mà P4.2 và P4.3 cần chưa có trong repo.

## 2026-12-12: P3.5. Viết mục 4.3, 4.4, 4.5 của Chương 4

**Đã làm**
- `report/Chuong/4_Ket_qua_thuc_nghiem.tex`:
  - 4.3.1 bảng công cụ (`table:4.4`) với phiên bản đã cài thật;
  - 4.3.2 số liệu sản phẩm (`table:4.5`);
  - 4.3.3 bảy hình giao diện (`fig:man_hinh_*`), mỗi hình một đoạn mô tả theo code;
  - 4.4 chiến lược kiểm thử, ba bảng ca kiểm thử (`table:4.6`–`4.8`, 134 ca, tên lấy từ test thật), công thức điểm `eq:diem_uoc_luong`, bảng tổng kết và độ phủ (`table:4.9`);
  - 4.5 hình triển khai (`fig:trien_khai`), cấu hình máy chủ (`table:4.10`, để trống chờ VPS), quy trình triển khai và sao lưu, đo hiệu năng và người dùng thử nạp `tables/perf.tex`, `tables/user-test.tex` bằng `\IfFileExists` (chưa có file thì in todo);
  - đoạn kết chương. Sửa Bảng 4.2 và ERD lên 14 bảng (thêm `login_failures`).
- `report/DoAn.tex`: macro `\anhmanhinh` (có ảnh thì chèn, chưa có thì khung "CẦN ẢNH CHỤP" và tăng bộ đếm todo), `\usepackage{longtable}`.
- Phụ lục B "Danh sách ca kiểm thử" trong `Phu_luc_B.tex`, bảng `tables/test-cases.tex` (285 ca) sinh bằng `npm run report:tests` từ JSON của Vitest. `backend/src/report/test-catalog.ts` (6 test) loại các ca đã trình bày ở 4.4 theo `SECTION_4_4_CASES` và báo lỗi nếu một ca trong danh sách không còn khớp test nào.
- Độ phủ: cấu hình `coverage` ở `backend/vitest.config.ts` và `frontend/vitest.config.mts`; frontend thêm `@vitest/coverage-v8@5.0.5` (devDependency, đã duyệt) và lệnh `test:cov`.
- `report/Hinhve/trien_khai.puml`, `report/Hinhve/screens/README.md` (bảy ảnh cần chụp), cập nhật `report/README.md`, `report/MAPPING.md`.
- Script `user-test:report` và `report:tests` ghi ngày theo giờ máy thay vì UTC.

**Lệnh thu số liệu (ngày 2026-12-12)**
- Phiên bản: `npm ls --depth=0` ở `backend/`, `frontend/`; `node --version`; `docker run --rm <image> ... version` cho k6 2.4.0, PlantUML 1.2026.10, Caddy 2.11.9, PostgreSQL 18.7.
- Quy mô mã: `git ls-files` + `wc -l`. Backend 77 tệp, 6 802 dòng; frontend 35 tệp, 3 278 dòng; test backend 28 tệp, 4 236 dòng; test frontend 7 tệp, 537 dòng. 10 module, 48 endpoint (`docs/openapi.yaml`), 14 trang, 5 migration, 6 prompt.
- Image: `docker compose -f docker-compose.prod.yml build backend frontend` rồi `docker image ls`: backend 1,24 GB, frontend 410 MB (đã xóa image sau khi đo); postgres 449 MB, caddy 92 MB.
- Test: `npx vitest run --coverage --reporter=default --reporter=json --outputFile.json=<file>`. Backend 27 tệp, 387/387 ca, 177 giây, độ phủ câu lệnh 95,16%, nhánh 82,05%, hàm 95,74%, dòng 96,18%. Frontend 7 tệp, 32/32 ca, 23 giây, 39,58%, 29,47%, 32,09%, 40,02% (`components` 63,7%, `lib` 88,9%, `app` 0%).

**Kiểm tra**
- `latexmk -pdf DoAn.tex`: không lỗi, không tham chiếu treo, 82 trang, 56 todo; còn một dòng tràn lề cũ ở Chương 2. Đã xem ảnh các trang mới.
- `npm run lint`: 3 cảnh báo cũ.
- Lúc làm, ổ C: hết chỗ; người dùng tự dọn. Docker Desktop đã đặt dữ liệu ở `D:\DockerDesktopWSL`.

## 2026-12-11: P3.4. Bộ tài liệu người dùng thử và script tính SUS

**Đã làm**
- `docs/user-test/`: `README.md` (chuẩn bị, tổ chức, tính kết quả, xóa tài khoản thử bằng SQL trong một giao dịch), `huong-dan-nguoi-tham-gia.md`, `kich-ban-nhiem-vu.md` (5 nhiệm vụ dùng đúng nhãn trên giao diện, kèm bước dự kiến và phiếu quan sát), `bang-hoi.md` (10 câu SUS tiếng Việt giữ thứ tự và chiều câu của bản gốc, 4 câu về AI, 2 câu mở, cách cài Google Form).
- `src/user-test/user-test-report.ts` và `scripts/user-test-report.ts` (`npm run user-test:report -- <csv>`): nhận cột theo mã đầu tiêu đề (`S1.`...`M2.`), tính SUS từng phiếu, thống kê trung bình, độ lệch chuẩn mẫu, trung vị, khoảng tin cậy 95% theo t, tỷ lệ chọn 4–5; ghi `docs/user-test/ket-qua.md` và `report/tables/user-test.tex` (`table:user_test_sus`, `table:user_test_ai`). Dùng lại `parseCsv` và `escapeLatex` có sẵn.
- 13 test cho `user-test-report.spec.ts` (điểm SUS 0, 50, 100 và một bộ tính tay, S1 không nhầm S10, loại phiếu thiếu câu SUS, CSV có BOM và ngoặc kép, khoảng tin cậy, xuất Markdown/LaTeX).
- `.gitignore` bỏ qua `docs/user-test/*.csv`.

**Quyết định**
- Dữ liệu cá nhân duy nhất là email đăng ký tài khoản thử; người tham gia điền tên tự đặt, form tắt thu email, phiếu không ghép với tài khoản, phiếu quan sát chỉ ghi mã P01...
- Chỉ phiếu đủ 10 câu SUS được tính, cho cả điểm tổng và điểm từng câu SUS, để hai phần cùng một mẫu; câu AI tính trên mọi phiếu có trả lời câu đó.
- Bậc tự do không có trong bảng t dùng mốc nhỏ hơn gần nhất (khoảng tin cậy rộng hơn một chút, thận trọng).
- Script không gán nhãn xếp loại SUS; mốc so sánh cần trích dẫn nên để ở báo cáo.
- Câu trả lời mở chỉ có trong `ket-qua.md`, không đưa vào bảng LaTeX.

**Kiểm tra**
- Chạy script trên CSV giả 12 phiếu ở thư mục tạm, biên dịch hai bảng với preamble của báo cáo: không lỗi, không tràn lề; đã xóa kết quả giả. `ket-qua.md` và `user-test.tex` chỉ sinh khi có dữ liệu thật.
- `npm test`: backend 381, frontend 32. `npm run lint`: 3 cảnh báo cũ.

## 2026-12-11: P3.3. Kịch bản đo hiệu năng

**Đã làm**
- `perf/load-test.js` (k6, chạy bằng image `grafana/k6`, không thêm gói npm): bốn kịch bản nối tiếp khoảng 9 phút. Lưu nháp với 20 rồi 50 người (mỗi người lưu mỗi 5 giây, 3 phút), 20 người nộp bài cùng lúc, 20 người gọi bốn API thống kê trong 1 phút. Mỗi yêu cầu gắn tag `op`, ngưỡng khai báo theo từng cặp kịch bản và thao tác để có p50, p95, p99, tỷ lệ lỗi riêng.
- `src/perf/perf-data.ts` và `scripts/perf-data.ts` (`perf:setup`, `perf:cleanup`): 50 học viên `@perf.test`, 2 đề `[PERF]`, 5 lượt lịch sử mỗi học viên (chấm bằng `gradeAnswers`), 20 lượt đang làm để đo nộp bài, JWT ký sẵn để không vướng giới hạn đăng nhập theo IP. Cleanup xóa theo thứ tự ràng buộc, chỉ dữ liệu test.
- `src/perf/perf-report.ts` và `scripts/perf-report.ts` (`perf:report`): từ JSON của k6 và `perf/server.json` ghi `docs/perf-results.md`, `report/tables/perf.tex` (`table:perf`).
- Test: `perf-data.spec.ts` (4), `perf-report.spec.ts` (5), `test/perf-data.e2e-spec.ts` (3, gồm dùng token ký sẵn gọi API thật và cleanup giữ nguyên dữ liệu thật).
- `docs/DEPLOYMENT.md` mục 2.8 "Đo hiệu năng", `perf/README.md`, `perf/server.example.json`; `.gitignore` bỏ qua `perf/perf-data.json` (chứa token); Dockerfile chép thêm `scoring.ts`, `perf-data.ts`.
- **Sửa lỗi phát hiện khi đo:** 2/326 yêu cầu `GET /stats/me/trend` trả 500. Log Next.js báo `ECONNRESET` khi chuyển tiếp sang backend: Node đóng kết nối rảnh sau 5 giây (mặc định), đúng nhịp lưu nháp, Next.js dùng lại kết nối vừa bị đóng. `configureApp` đặt `keepAliveTimeout` 65 giây và `headersTimeout` 66 giây; thêm test trong `app.e2e-spec.ts`. Chạy lại đủ 9 phút: 0 lỗi trên 6451 yêu cầu.

**Quyết định**
- Đo trong lúc nới `GLOBAL_RATE_LIMIT`, vì mọi người dùng ảo đi ra từ một IP; điều kiện này được ghi vào kết quả.
- Số đo chạy thử trên máy phát triển không được giữ lại; `docs/perf-results.md` và `report/tables/perf.tex` chỉ sinh khi đo trên VPS.
- `perf-data.json` sinh trên máy chủ để `JWT_SECRET` không rời máy chủ; dùng `run -T` và `npm run -s` để stdout chỉ có JSON.

**Kiểm tra**
- Stack production chạy trên máy phát triển: setup, k6 đủ thời lượng, report ra thư mục tạm, cleanup (xóa 320 lượt, 2 đề, 51 tài khoản; sau đó còn 0 dòng `perf.test`).
- Bảng LaTeX biên dịch không tràn lề sau khi thu hẹp cột và cho ngắt dòng sau dấu `/`.
- Nhận xét từ lần chạy thử (không dùng làm số liệu báo cáo): nộp bài có p50 khoảng 1,1 giây khi 20 người nộp cùng lúc, chậm hơn hẳn các thao tác khác (dưới 60 ms); cần xem lại khi có số đo trên VPS.
- `npm test`: backend 368, frontend 32. `npm run lint`: 3 cảnh báo cũ.

## 2026-12-11: P3.2. Deploy lên VPS Ubuntu với Caddy

**Đã làm**
- `docker-compose.prod.yml`: thêm dịch vụ `caddy` (cổng 80, 443/tcp, 443/udp), frontend không còn mở cổng ra máy chủ; `FRONTEND_ORIGIN` lấy từ `https://${DOMAIN}` thay cho `PUBLIC_URL`; thêm biến AI, giới hạn tốc độ, khóa đăng nhập với giá trị mặc định.
- `deploy/Caddyfile` (HTTPS tự động, HSTS, nén, ẩn header Server), `deploy/env.prod.example`.
- `deploy/backup-db.sh` (pg_dump ra file tạm, kiểm tra bằng `pg_restore --list`, giữ 14 ngày), `deploy/restore-db.sh` (hỏi xác nhận, dừng backend trong lúc khôi phục, chờ health), `deploy/smoke-test.sh` (20 kiểm tra bằng curl).
- Chuyển ngân hàng câu hỏi và lời giải thích đã duyệt:
  - `src/questions/question-bank.ts`: `parseBankFile`, `importQuestions` (tách từ `import-questions.ts`), `importExplanations`;
  - `scripts/export-bank.ts` (`npm run export:bank`), `scripts/import-bank.ts` (`npm run import:bank`);
  - Dockerfile chép thêm `question-bank.ts`, `explanation.schema.ts` để chạy script trong container.
- Test: `question-bank.spec.ts` (6 ca), `test/question-bank.e2e-spec.ts` (3 ca).
- `.gitattributes`: `*.sh` và Caddyfile giữ LF.
- Viết lại `docs/DEPLOYMENT.md`: kiến trúc, từng lệnh chạy trên máy chủ, nạp dữ liệu, cron sao lưu, checklist sau deploy, cập nhật bản mới, lỗi thường gặp; phương án Vercel/Render chuyển xuống mục "Bản demo cũ". Cập nhật dòng giới hạn theo IP trong `SECURITY_REVIEW.md`.

**Quyết định**
- Không chạy lệnh nào trên máy chủ thật; mọi thứ chạy thử trên máy phát triển với `DOMAIN=localhost` (Caddy dùng chứng chỉ nội bộ).
- Lời giải thích gắn với câu theo nội dung câu và tiêu đề đoạn văn vì `uuid` khác nhau giữa hai CSDL; nạp với trạng thái APPROVED, `reviewed_by_id` rỗng.
- Không đưa `data/bank/*.json` vào git: CSDL dev hiện chỉ có 10 câu và 0 lời giải thích đã duyệt, gói thật sẽ xuất khi ngân hàng hoàn chỉnh.
- `CLAUDE.md` giữ địa chỉ Vercel cho tới khi có tên miền VPS thật.

**Kiểm tra trên máy phát triển**
- Stack production build và chạy được; `smoke-test.sh` 20 đạt, 0 lỗi (sau khi tạo một đề xuất bản qua API).
- `import:bank` lần đầu nạp 10 câu, các lần sau bỏ qua 10 câu, không tạo bản trùng. Phần lời giải thích chỉ được kiểm bằng test e2e vì CSDL dev chưa có bản APPROVED.
- `TRUST_PROXY_HOPS=2`: 10 yêu cầu đăng ký với `X-Forwarded-For` giả khác nhau vẫn bị đếm chung và nhận 429; yêu cầu từ một container khác (IP nguồn khác) không bị chặn. Nghĩa là backend đếm theo IP thật và không giả mạo được qua header.
- Sao lưu 36 KB; xóa bảng câu hỏi rồi khôi phục trả lại đủ 10 câu và 1 lượt làm bài; backend phản hồi sau khôi phục.
- Image: backend 1,24 GB, frontend 410 MB (số liệu cho mục 4.3.2).
- `npm test`: backend 355, frontend 32. Lần chạy toàn bộ đầu tiên, 7 file frontend lại lỗi khi nạp (`reading 'config'`), chạy lại thì qua; lỗi chập chờn này đã gặp ở P3.1, chưa rõ nguyên nhân. `npm run lint`: 3 cảnh báo cũ.

## 2026-12-11: P3.1. Khóa tạm đăng nhập theo tài khoản khi sai nhiều lần

**Đã làm**
- Bảng mới `login_failures` (model `LoginFailure`, migration `20261211082937_login_failures`): `email` (khóa chính), `fail_count`, `window_start`, `locked_until`.
- `AuthService.login`:
  - kiểm tra khóa trước khi tìm người dùng;
  - sai thì ghi một lần sai bằng `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, đủ ngưỡng thì đặt `locked_until` và đếm lại từ 0;
  - đúng thì xóa bộ đếm;
  - dọn dòng quá 1 ngày đã hết khóa.
- Email đang bị khóa trả 429 "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau N phút." (`LoginLockedException`); controller đặt header `Retry-After`.
- `src/auth/login-lockout.ts`: đọc `LOGIN_MAX_FAILURES`, `LOGIN_FAILURE_WINDOW_MINUTES`, `LOGIN_LOCK_MINUTES` (mặc định 5, 15, 15), tính số giây còn khóa, dựng thông báo.
- Test: `login-lockout.spec.ts` (6 ca), `auth.e2e-spec.ts` thêm nhóm 8 ca; `resetDatabase` xóa thêm `login_failures`.
- Tài liệu: `SECURITY_REVIEW.md` (lỗi đã sửa, đánh đổi khóa 15 phút, lý do chưa sửa hai vấn đề mức Trung bình còn lại), `ARCHITECTURE.md`, `openapi.yaml`, `DEPLOYMENT.md`, `.env.example`.

**Quyết định**
- Bộ đếm gắn với chuỗi email, không phải khóa ngoại tới `users`, để email chưa đăng ký đi đúng cùng đường và nhận cùng phản hồi.
- Lưu trong PostgreSQL thay vì bộ nhớ vì backend trên Render khởi động lại khi deploy hoặc ngủ.
- Giữ giới hạn 10 lần mỗi phút theo email và giới hạn theo IP; chúng chặn các yêu cầu song song cùng vượt bước kiểm tra khóa trước khi lần sai đầu được ghi.
- Chương 4 vẫn ghi 13 bảng; ERD và Bảng 4.2 sẽ cập nhật thành 14 bảng ở P3.5.

**Kiểm tra**
- `npm test`: backend 346, frontend 32, đều qua.
- Lần chạy toàn bộ đầu tiên, cả 7 file test frontend lỗi khi nạp (`Cannot read properties of undefined (reading 'config')`). Không sửa gì, chạy lại 4 lần đều qua; P3.1 không đụng tới frontend.
- `npm run lint`: chỉ còn 3 cảnh báo cũ.

## 2026-12-10: P2.5. Chương 4 mục 4.1 "Thiết kế kiến trúc" và 4.2 "Thiết kế chi tiết"

**Đã làm**
- Viết vào `report/Chuong/4_Ket_qua_thuc_nghiem.tex`:
  - đoạn tổng quan đầu chương;
  - 4.1.1 kiến trúc client–server, Next.js chuyển tiếp `/api`, backend chia module theo nghiệp vụ và tầng, hai phương án không chọn;
  - 4.1.2 biểu đồ gói theo tầng, nêu hai chỗ lệch tầng;
  - 4.1.3 bảng `table:4.1` cho gói `attempts` và `ai`;
  - 4.2.1 quy ước giao diện từ `design/DESIGN.md`, bốn ảnh thiết kế, ghi rõ là bản thiết kế;
  - 4.2.2 biểu đồ lớp, ba biểu đồ trình tự;
  - 4.2.3 ERD, `table:4.2` (13 bảng), `table:4.3` (cột của `questions`, `attempts`, `answers`, `ai_explanations`), bốn nhóm ràng buộc đặt ở CSDL và lý do.
- Chép bốn ảnh `design/*/screen.png` sang `report/Hinhve/thiet_ke_*.png`.
- Chương 5: thêm khung hai mục `section:chong_nop_trung`, `section:chong_lo_dap_an` (mỗi mục ba mục con theo template, nội dung là `\todo`) để Chương 4 trỏ tới.
- Cập nhật `report/README.md` và `report/MAPPING.md`.

**Quyết định**
- Tên mã trong văn bản dùng `\path` (gói `xurl`) để ngắt dòng được; trong bảng dùng `\texttt` với `\allowbreak` ở chỗ hợp lý để không ngắt giữa chữ.
- `lop_chi_tiet` và `trinh_tu_dang_nhap` đặt trang ngang vì tỉ lệ 1,75; hai biểu đồ trình tự còn lại để trang dọc, xoay ngang chỉ rộng thêm khoảng 15%.
- `DESIGN.md` không quy định vị trí thông báo; văn bản mô tả theo code (`ErrorBanner` ở đầu vùng nội dung, trạng thái lưu trong thanh đầu phòng thi).
- Đoạn kết chương để `\todo` tới khi viết xong 4.3–4.5.

**Kiểm tra**
- `latexmk -pdf DoAn.tex` chạy được, không có `\ref` chưa định nghĩa, không còn tràn lề ở Chương 4.
- Số trang: 4.1 khoảng 4 trang (21–25), 4.2.1 khoảng 3 (25–28), 4.2.2 khoảng 6 (28–34, gồm năm trang hình), 4.2.3 khoảng 3 (34–37).

## 2026-12-10: P2.4. Chương 3 "Nền tảng lý thuyết và công nghệ sử dụng"

**Đã làm**
- Viết `report/Chuong/3_Cong_nghe.tex`:
  - đoạn tổng quan, kèm bảng tóm tắt `table:3.1`;
  - 3.1 cấu trúc bài thi TOEIC Reading;
  - 3.2 Next.js, NestJS, PostgreSQL, Prisma;
  - 3.3 JWT trong cookie HttpOnly, bcrypt;
  - 3.4 LLM qua API, sinh sẵn và duyệt;
  - đoạn kết chương.
- Mỗi lựa chọn nêu yêu cầu ở Chương 2 (có `\ref`), các lựa chọn thay thế và lý do chọn.
- Chương 2: tách mục 2.4 thành năm mục con có nhãn `subsection:2.4.1`–`2.4.5` để Chương 3 trỏ tới được. Sửa đoạn chi phí AI cho đúng với P2.1 (nhận xét sau bài có gọi AI, có giới hạn).
- `report/MAPPING.md`: đánh dấu các mục 2.1, 2.3, 2.4.1–2.4.3 của bản nháp đã chuyển sang C3.

**Quyết định**
- Viết vào `report/Chuong/3_Cong_nghe.tex` theo template, không tạo `chuong3.tex`.
- Phiên bản đọc từ `node_modules/*/package.json` để có số chính xác: Next.js 16.4.3, React 19.3.1, NestJS 12.3.2, Prisma 7.10.1, bcrypt 6.0.0, class-validator 0.15.1. PostgreSQL 18 lấy theo `docker-compose.yml`.
- Nêu đúng hiện trạng và các đánh đổi:
  - hầu hết trang là client component, chưa tận dụng kết xuất phía máy chủ;
  - JWT không thu hồi được trước khi hết hạn;
  - OWASP ưu tiên Argon2id hơn bcrypt;
  - CHECK và chỉ mục một phần viết bằng SQL trong migration, ngoài lược đồ Prisma.
- Mục 2.2 "Luyện tập có phản hồi" của bản nháp chưa chuyển vì chưa có nguồn.
- Có 13 `\todo{CẦN TRÍCH DẪN}`, chờ người dùng thêm nguồn vào `Danh_sach_tai_lieu_tham_khao.bib`.

**Kiểm tra**
- `latexmk -pdf DoAn.tex` chạy được, không có `\ref` chưa định nghĩa; chỉ còn cảnh báo tràn lề cũ ở Chương 1. Biên dịch riêng chương 3 cũng chạy được; ở chế độ này các nhãn của Chương 2 chưa định nghĩa là bình thường.
- Chương 3 dài 6 trang (15–20), dưới giới hạn 10 trang.
- Các cột của bảng 3.1 căn trái để không giãn chữ.

## 2026-12-10: P2.3. Sơ đồ thiết kế cho Chương 4

**Đã làm**
- Sáu sơ đồ PlantUML trong `report/Hinhve/`, mỗi hình có `.puml` và `.png`, xuất bằng Docker `plantuml/plantuml` như P1.4:
  - `goi_kien_truc_tang`: gói theo năm tầng;
  - `lop_chi_tiet`: lớp `AttemptsService`, `RecommendationsService`, `AiService`, `AuthService`;
  - `trinh_tu_nop_bai`, `trinh_tu_xem_giai_thich`, `trinh_tu_dang_nhap`;
  - `erd`: đủ 13 bảng.
- `report/README.md`: thêm sáu hình vào bảng.

**Phụ thuộc lệch tầng có trong code (đã báo người dùng)**
- `PassagesController`, `TopicsController`, `HealthController` gọi thẳng `PrismaService`, bỏ qua tầng nghiệp vụ. Vẽ thành mũi tên từ tầng API xuống tầng dữ liệu.
- `ExamsService` có `import type { AuthUser } from '../auth/decorators.js'`, tức tầng nghiệp vụ tham chiếu file của tầng API. Import kiểu bị xóa khi biên dịch nên chỉ ghi chú, không vẽ mũi tên.
- Không có phụ thuộc ngược tầng nào khác. Chỉ `AttemptFeedbackService` gọi Gemini, qua `GeminiClient`.

**Quyết định**
- "Dịch vụ giải thích AI" trong biểu đồ lớp là `AiService`, lớp học viên gọi để đọc giải thích. Lớp này không gọi Gemini, có ghi chú trên hình.
- Biểu đồ trình tự xem giải thích không có bước gọi AI, đúng như code từ P1.3.
- ERD lấy ràng buộc từ cả schema lẫn migration: CHECK 4 lựa chọn, CHECK thời gian > 0, chỉ mục duy nhất một phần `attempts_one_in_progress`. Nhãn quan hệ ghi hành vi ON DELETE.
- Không vẽ các script dòng lệnh vì không thuộc ứng dụng.

**Kiểm tra**
- Mở từng PNG: dấu tiếng Việt đúng, nhãn không bị cắt.
- Biên dịch thử sáu hình trong khung báo cáo ở `width=\linewidth`: không lỗi, không tràn lề. Biểu đồ trình tự đăng nhập và ERD rộng nên chữ nhỏ khi thu về 15 cm; khi chèn ở P2.5 cần cân nhắc xoay ngang trang hoặc tách hình.

## 2026-12-10: P2.2. Bộ đánh giá mù lời giải thích AI

**Đã làm**
- `npm run eval:export -- [số-cặp=60] [--model <tên>]` (`backend/scripts/eval-export.ts`):
  - chọn cặp (câu, đáp án sai) cân bằng theo part và chủ đề;
  - sinh lời giải thích bằng cấu hình A (`explain-answer`) và B (`explain-answer-short`, prompt mới);
  - xuất `data/eval/<ngày>.csv` đã xáo trộn, ẩn cấu hình, kèm file khóa `<ngày>.key.json`.
- `npm run eval:report -- <file-csv> [file-khóa]` (`backend/scripts/eval-report.ts`): tính trung bình, độ lệch chuẩn, tỷ lệ lỗi nội dung, token và chi phí theo cấu hình; ghi `report/tables/eval.tex` và `docs/eval-results.md`.
- Hàm thuần ở `backend/src/ai/eval-ab.ts`, vòng sinh có lưu tiến độ ở `eval-ab.runner.ts`.
- Bảng giá để trống ở `data/eval/pricing.json` cho người dùng nhập.
- Xóa bộ đánh giá cũ `ai-eval:generate/export/score` cùng hàm `scoreEvaluation`. Giữ `toCsv`, `parseCsv`.
- Bỏ biến `AI_PROMPT_VERSION` và hàm `defaultPromptVersion` vì không còn nơi dùng. Thêm `AI_EVAL_DELAY_MS` vào `.env.example`.
- Sửa `docs/DEPLOYMENT.md`: bỏ câu "Backend production không gọi AI" (sai từ P2.1), thêm các biến `AI_FEEDBACK_*`.

**Quyết định**
- Prompt B chép từ A, chỉ bỏ phần mô tả `topic`, `preparedExplanation` và hai quy tắc nhắc tới giải thích soạn sẵn; dữ liệu JSON cũng bỏ hai trường này. Hai cấu hình dùng cùng model và cùng schema đầu ra, nên khác biệt chỉ nằm ở hai thông tin được so sánh.
- Bộ cũ bị thay vì nó ghi lời giải thích đánh giá vào `ai_explanations` ở trạng thái PENDING, làm lẫn vào hàng đợi duyệt của giáo viên. Bộ mới không ghi gì vào CSDL.
- 120 lời gọi vượt hạn mức một ngày của gói miễn phí, nên tiến độ được ghi sau mỗi lượt. Chạy lại thì đi tiếp; gặp 429 thì dừng.
- Số token chỉ để trong file khóa: prompt B ngắn hơn, đưa token vào CSV sẽ làm lộ cấu hình. Sau khi xuất, file tiến độ bị xóa vì ghi rõ cấu hình của từng lời giải thích.
- Độ lệch chuẩn là độ lệch chuẩn mẫu, chia n−1. Lỗi nội dung là `dung_noi_dung` ≤ 2.
- LaTeX đổi `±`, `≤` sang `$\pm$`, `$\le$` vì pdflatex không có sẵn ký tự `≤`.
- Kế hoạch có một test tích hợp với CSDL test. Vì vòng sinh nhận câu hỏi đã nạp sẵn và không đụng tới CSDL, phần này được kiểm tra bằng test đơn vị với client giả.

**Kiểm tra**
- Test đơn vị `eval-ab.spec.ts`:
  - chia cặp theo part và chủ đề;
  - prompt B không có chủ đề và giải thích soạn sẵn;
  - chạy tiếp sau 429;
  - CSV không lộ cấu hình;
  - số liệu thống kê khớp tính tay;
  - dòng lỗi bị loại;
  - thoát ký tự LaTeX.
- Chạy thử trọn quy trình bằng kết quả giả, không gọi Gemini: chọn 30 cặp từ CSDL dev (chỉ có 10 câu), xuất CSV, điền điểm ngẫu nhiên lưu bằng dấu `;`, chạy `eval:report`, biên dịch `eval.tex` trong khung báo cáo. Không lỗi, không tràn lề. Đã xóa mọi file có số liệu giả.
- Chưa chạy `eval:export` với khóa Gemini thật.
- `npm test`: backend 332 test, frontend 32 test đều qua. Bỏ dòng `import { describe, expect, it } from 'vitest'` trong `attempt-feedback.spec.ts` (P2.1): chạy chung cả bộ thì file này lỗi khi nạp, các file test khác đều dùng globals.
- `npm run lint`: chỉ còn 3 cảnh báo cũ.

## 2026-12-10: P2.1. Nhận xét cá nhân hóa của AI sau bài

**Đã làm**
- Endpoint `GET /api/attempts/:id/feedback` (học viên): trả nhận xét 3–5 câu cho lượt đã nộp. Trang kết quả có thẻ "Nhận xét của AI" tải riêng (`frontend/components/attempt-feedback.tsx`).
- Prompt `backend/prompts/attempt-feedback.md`. Hàm thuần trong `backend/src/ai/attempt-feedback.ts` (dựng dữ liệu, kiểm tra đầu ra, kiểm tra số, nhận xét dự phòng), luồng trong `attempt-feedback.service.ts`.
- Bảng mới `attempt_feedback` (migration `20261210103149_attempt_feedback`). Dùng lại bảng `ai_usage` để đếm lượt gọi mỗi ngày.
- `GeminiClient.generateJsonWithUsage` có thêm tùy chọn `retry: false`. Script giữ hành vi cũ.
- Biến môi trường `AI_FEEDBACK_DAILY_LIMIT=5`, `AI_FEEDBACK_TIMEOUT_MS=15000`, `AI_FEEDBACK_PROMPT_VERSION=attempt-feedback`.
- Cập nhật `docs/openapi.yaml`, `docs/ARCHITECTURE.md`, `docs/PRD.md`, bảng quyền trong `test/security.e2e-spec.ts`.

**Quyết định**
- Lưu ở bảng riêng thay vì `ai_explanations`: nhận xét thuộc một lượt của một học viên, không gắn câu hỏi, không qua duyệt. `attempt_id` là khóa chính nên CSDL bảo đảm mỗi lượt một bản; xóa lượt thì nhận xét xóa theo.
- Dữ liệu gửi AI chỉ gồm số liệu: điểm, tỷ lệ đúng theo chủ đề của lượt, xu hướng tối đa 5 lượt tính tới lượt này (để kết quả không phụ thuộc thời điểm mở), chủ đề do `selectWeakTopics` chọn.
- Giữ chỗ lượt gọi trước khi gọi bằng một câu `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, nên nhiều tab mở cùng lúc không vượt giới hạn. Lượt gọi lỗi vẫn bị tính.
- Nhận xét dự phòng không lưu, để lần mở sau còn thử gọi AI.
- Chốt chặn "không bịa số": mọi số trong nhận xét phải có trong dữ liệu đầu vào (cho phép làm tròn) hoặc là số đếm nhỏ, thang 495, 10, 100; trượt thì dùng nhận xét dự phòng.
- Hai yêu cầu đầu tiên đến cùng lúc có thể tốn hai lượt gọi; bản ghi trước được giữ nhờ `skipDuplicates`. Chấp nhận rủi ro này thay vì giữ khóa dòng trong 15 giây chờ AI.

**Kiểm tra**
- `npm test`: backend và frontend đều qua (thêm 9 test đơn vị, 8 test e2e, 3 test component; backend 322 test, frontend 32 test).
- `npm run lint`: chỉ còn 3 cảnh báo cũ.
- `npm run build`: backend build được; frontend biên dịch xong nhưng `next build` dừng ở bước kiểm tra bảo mật vì Next.js 16.4.3 có cảnh báo lỗ hổng, không liên quan tới thay đổi này.
- Chưa chạy thử với khóa Gemini thật.

## 2026-12-10: P1.5. Chương 2 "Khảo sát và phân tích yêu cầu"

**Đã làm**
- Viết `report/Chuong/2_Khao_sat.tex`: đoạn tổng quan, mục 2.2 (use case tổng quát, ba phân rã, quy trình nghiệp vụ, chèn 5 hình của P1.4), mục 2.3 (đặc tả 5 use case: Làm bài thi, Nộp bài và chấm điểm, Xem giải thích đáp án, Nhận bộ ôn tập gợi ý, Tạo đề thi), mục 2.4 (bảo mật, độ tin cậy, công bằng thời gian, giao diện, chi phí vận hành AI) và đoạn kết chương.
- Mục 2.1 chỉ có khung: bảng so sánh với cột Prep, Duolingo, Azota, web luyện TOEIC để trống, cột hệ thống điền theo code; các `\todo{CẦN SỐ LIỆU}` chờ `docs/survey-notes.md`.
- `report/MAPPING.md`: đánh dấu mục 3.1–3.3 của bản nháp đã chuyển sang C2.

**Quyết định**
- Viết vào `report/Chuong/2_Khao_sat.tex` theo template, không tạo `report/chapters/chuong2.tex` như đề bài ghi.
- Luồng sự kiện và các con số (5 giây, 15 phút, 495, bước 5, 10 câu, 3 chủ đề, ngưỡng 50%/75%, 1,5 phút/câu, 120/1000 ký tự, 1–300 phút, 1–200 câu, bcrypt 12, giới hạn 10 và 300 lần/phút) lấy từ mã nguồn, không lấy từ PRD vì PRD đã cũ.
- Hình và bảng dùng `[htbp]` thay cho `[H]` để không để trống nửa trang.

**Kiểm tra**
- `latexmk -pdf DoAn.tex` và biên dịch riêng chương 2 đều chạy được, không có lỗi, không có `\ref` chưa định nghĩa (khi biên dịch riêng thì `section:1.2` chưa định nghĩa là bình thường), không có bảng tràn lề trong chương 2.
- Chương 2 dài 13 trang (trang 2–14), vượt mức 9–11 trang của template dù mục 2.1 chưa có nội dung; cần rút gọn khi viết xong 2.1.

## 2026-12-10: P1.4. Sơ đồ use case và hoạt động cho Chương 2

**Đã làm**
- Năm sơ đồ PlantUML trong `report/Hinhve/`, mỗi hình có `.puml` và `.png`: use case tổng quát; ba phân rã "Làm bài thi", "Quản lý câu hỏi và đề thi", "Xem kết quả và ôn tập"; biểu đồ hoạt động "luyện đề – xem lỗi – nhận giải thích – ôn tập" với hai làn Học viên và Hệ thống.
- Xuất PNG bằng image Docker `plantuml/plantuml`, không cài thêm gì lên máy và không thêm gói vào repo. Lệnh ghi ở `report/README.md`.
- Xóa `report/Hinhve/.gitkeep` vì thư mục đã có nội dung.

**Quyết định**
- Nội dung lấy theo controller và trang frontend hiện tại, không theo `docs/PRD.md` vì PRD còn ghi giải thích AI là "Hoãn".
- Chỉ vẽ chức năng dùng được trên giao diện. Không vẽ: `PATCH /exams/:id` và `POST /topics` (có API nhưng giao diện không gọi); các script dòng lệnh (sinh câu hỏi, nạp câu hỏi, sinh giải thích, lấy mẫu rà soát) vì đó là việc của người vận hành, không thuộc hai tác nhân; `/health`, `/auth/refresh` vì là endpoint kỹ thuật.
- Tên ba use case trong biểu đồ tổng quát trùng với tiêu đề ba biểu đồ phân rã.
- Hình đen trắng, `dpi 150` cho bản in.

**Kiểm tra**
- Đã xem từng PNG: dấu tiếng Việt đúng, không có hình báo lỗi cú pháp; đã chỉnh chiều mũi tên extend và vị trí ghi chú để đường nối không cắt ngang hình.
- Chèn thử hai PNG vào một file `.tex` nháp ngoài repo, pdflatex (MiKTeX) biên dịch được.
- Chưa chèn hình vào Chương 2; việc này làm ở P1.5.

## 2026-12-10: P1.3. Sinh sẵn lời giải thích AI, giáo viên duyệt trước

**Đã làm**
- Migration `ai_explanation_review`: enum `ExplanationStatus` (PENDING, APPROVED, REJECTED); `ai_explanations` thêm `status` (bản cũ nhận PENDING), `input_tokens`, `output_tokens`, `reviewed_by_id`, `reviewed_at`, `updated_at`; bảng mới `ai_batch_jobs` lưu job Batch đã gửi.
- Prompt `backend/prompts/explain-answer.md`: đầu vào gồm đoạn văn, câu hỏi, 4 lựa chọn, đáp án đúng, lựa chọn sai, chủ đề, giải thích soạn sẵn; đầu ra JSON `vi_sao_dung`, `vi_sao_sai`, `diem_kien_thuc`, `vi_du_tuong_tu`, khoảng 150 từ, không bịa quy tắc ngữ pháp. `parseExplainAnswer` kiểm tra rồi đổi sang dạng lưu chung `whyCorrect`, `whyWrong`, `keyPoint`, `similarExample`.
- Script `npm run generate:explanations -- [--sync] [--limit N] [--dry-run]`, logic ở `backend/src/ai/explanation-generation.ts`. Mặc định Batch API: mỗi lần chạy thu kết quả job cũ rồi gửi job mới cho cặp còn thiếu. `--sync` gọi từng cặp, giãn cách `EXPLANATION_GEN_DELAY_MS`, dừng khi 429.
- `GeminiClient.createBatch`, `getBatch` và hàm thuần `readBatchResult` đọc được các dạng kết quả mà tài liệu Batch ghi không thống nhất.
- API giáo viên `teacher/ai-explanations`: liệt kê (lọc trạng thái, chủ đề, phân trang), xem, sửa, duyệt, loại.
- API học viên đổi thành `GET /attempts/{id}/questions/{questionId}/explanation`: chỉ trả bản APPROVED, chỉ sau khi nộp; chưa có bản duyệt thì `explanation: null` kèm giải thích soạn sẵn. Phản hồi Hữu ích/Chưa hữu ích chỉ nhận cho bản đã duyệt.
- Frontend: trang `/teacher/ai-explanations` (mục "Duyệt giải thích AI"), panel giải thích trên trang kết quả hiện giải thích soạn sẵn kèm "Chưa có giải thích AI cho lựa chọn này" khi chưa có bản duyệt.
- Bỏ việc học viên gọi Gemini trực tiếp, bỏ giới hạn lượt và biến `AI_DAILY_LIMIT`; bảng `ai_usage` giữ lại, không còn dùng.

**Quyết định**
- "Câu đã xuất bản" là câu chưa lưu trữ, vì ngân hàng không có trạng thái nháp và bộ ôn tập lấy câu từ toàn bộ ngân hàng.
- Cặp đã có lời giải thích ở bất kỳ trạng thái hay phiên bản prompt nào thì không sinh lại; bản bị loại thì giáo viên sửa thay vì sinh lại.
- Chống trùng ba lớp: bỏ cặp đã có, bỏ cặp đang nằm trong job chưa xong, và ràng buộc unique (câu, đáp án, phiên bản prompt) với `createMany({ skipDuplicates: true })`.
- `output_tokens` gồm cả token suy nghĩ vì Gemini tính phí như token ra.
- Lưu nội dung theo khóa cũ để bản cũ, bản mới, frontend và bộ đánh giá `ai-eval` dùng chung một dạng.
- Giáo viên sửa nội dung không đổi trạng thái; nội dung sửa phải qua cùng luật với đầu ra mô hình (đủ 4 trường, không quá 200 từ).

**Kiểm tra**
- Backend 303/303 test đạt (e2e viết lại cho luồng duyệt, thêm test script chạy hai lần không trùng ở cả hai chế độ, unit test cho parser, `readBatchResult`, `findMissing`, client Batch); bảng quyền trong `security.e2e-spec.ts` thêm 5 endpoint giáo viên. Lint không có cảnh báo mới, typecheck và build đạt.
- Frontend 29/29 test đạt, lint sạch. `next build` biên dịch và kiểm tra kiểu xong (có route `/teacher/ai-explanations`) nhưng lệnh kết thúc mã lỗi vì Next.js 16.4.3 báo có lỗ hổng bảo mật đã công bố; chưa nâng cấp.
- Chạy test frontend phải đứng ở `D:\...` (chữ hoa): từ `d:\...` vitest nạp hai bản module và mọi file test báo lỗi "reading 'config'".
- Chạy thật: Batch API trả `HTTP 400: Precondition check failed.` với khóa gói miễn phí, không tạo job nào. `--sync --limit 4` trên CSDL dev: 4 bản PENDING, 0 lỗi, token vào 2.628, ra 3.945 (gồm suy nghĩ); một lần gọi hết 60 giây và lần thử lại thành công. Còn 26 cặp chưa sinh.
- Chưa thử tay trên giao diện.

## 2026-12-10: P1.2. Rà soát mẫu câu sinh và tỷ lệ lỗi

**Đã làm**
- `backend/scripts/sample-review.ts` (`npm run review:sample -- <file-json> [phần-trăm]`, mặc định 25%): lấy ngẫu nhiên câu trong file sinh ra, ghi `data/review/<ngày>.csv` với các cột chấm `dap_an_dung`, `ngu_phap_dung`, `chu_de_dung` (Y/N) và `ghi_chu` để trống.
- `backend/scripts/score-review.ts` (`npm run review:score -- <file-csv>`): đọc CSV đã chấm, in tỷ lệ lỗi theo từng tiêu chí, tỷ lệ câu có ít nhất một lỗi, tách theo part, và ghi mục của file đó vào `docs/data-quality.md`.
- Logic thuần ở `backend/src/questions/sample-review.ts`, dùng lại `toCsv`, `parseCsv` (`src/ai/evaluation.ts`) và `pickRandom`.
- Chạy thử: `data/review/2026-12-10.csv` có 5/17 câu (Part 5: 2, Part 6: 3), cột chấm còn trống chờ người dùng chấm.

**Quyết định**
- Thêm cột `doan_van` ngoài các cột được yêu cầu vì câu Part 6, 7 không chấm được nếu thiếu đoạn văn.
- `id` là `<tên file>#<thứ tự trong file>` vì câu sinh ra chưa có id trong CSDL; nên chấm và tra câu trước khi sửa hoặc xóa câu trong file JSON, vì xóa câu làm lệch thứ tự.
- Lấy mẫu làm tròn lên, ít nhất 1 câu. Không ghi đè CSV đã có cùng ngày để không mất bảng đã chấm.
- Tỷ lệ luôn ghi dạng `số lỗi/số câu (phần trăm)` vì mẫu nhỏ. Dòng chưa chấm hoặc khác Y/N bị loại và báo theo `id`.
- Chấm lại cùng file CSV thì thay mục cũ trong `docs/data-quality.md`, không tạo mục trùng.
- Claude không chấm thay; `docs/data-quality.md` chưa được tạo vì chưa có file đã chấm.

**Kiểm tra**
- Backend 268/268 test đạt (thêm 14 test), lint không có cảnh báo mới, typecheck và build đạt.
- Chạy `review:score` trên một bản sao điền điểm giả đặt ở thư mục tạm (không phải trong repo): in đúng bảng, ghi đúng tài liệu, báo dòng chưa chấm.
- Lần chạy thử đầu đặt tên file theo ngày UTC (2026-12-09); đã sửa sang ngày giờ máy như `generate:questions` và xóa file sai tên.

## 2026-12-10: P1.1. Script sinh câu hỏi

**Đã làm**
- `backend/scripts/generate-questions.ts` (`npm run generate:questions -- <cấu-hình>`): sinh câu Part 5, 6, 7 theo lô bằng Gemini, ghi `data/generated/<ngày>.json`, không ghi CSDL.
- Logic thuần ở `backend/src/questions/question-generation.ts`: đọc văn bản nguồn và giấy phép, đọc cấu hình, chia lô, ghép prompt, kiểm tra kết quả, loại trùng, cộng token.
- Prompt `backend/prompts/generate-question.md`.
- `GeminiClient.generateJsonWithUsage` trả số token và cho ghi đè model, thời gian chờ, nhiệt độ; `generateJson` giữ nguyên.
- `data/generation-config.example.json`, `data/corpus/README.md`, biến `GEMINI_GENERATION_MODEL`, `QUESTION_GEN_DELAY_MS` trong `.env.example`.
- `data/corpus/`: 6 đoạn trích (mỗi đoạn dưới 4.000 ký tự) từ hai trang của cơ quan liên bang Mỹ, thuộc phạm vi công cộng: OPM "Telework Basics" và SBA "Plan your business". Tải HTML gốc rồi tách chữ để giữ nguyên văn.
- Chạy thật: `data/generated/2026-12-10.json` có 17 câu (Part 5: 10, Part 6: 4, Part 7: 3).

**Quyết định**
- Model riêng cho script vì lần trước script đánh giá dùng chung model đã làm hết hạn mức của production.
- `source`, `license`, `part` do script tự điền từ văn bản nguồn, không để mô hình tự khai.
- Kiểm tra bằng `parseImportFile` hiện có, cộng luật riêng: Part 5 đúng một `_____`; Part 6 đoạn văn có `[1]`–`[4]`; Part 7 có 2–4 câu; topic trong bảng `topics`; đúng độ khó; giải thích bằng tiếng Việt; lựa chọn không có nhãn "A."; không chép liền 8 từ từ văn bản nguồn. Lô sai thử lại một lần rồi bỏ cả lô.
- Loại trùng bằng Jaccard trên 3-gram ký tự, ngưỡng 0,7 theo số đo: đổi một từ được 0,85, câu khác nhau không quá 0,22. Câu có đoạn văn chỉ trùng khi cả đoạn văn và câu hỏi đều gần giống; một câu trùng thì loại cả đoạn văn.
- Không thêm thư viện.
- Bỏ nguồn FTC "Protecting Personal Information" dù đã được duyệt: ftc.gov chặn tải tự động (trả 404), WebFetch chỉ trả bản tóm tắt chứ không trả nguyên văn, nên không lưu được văn bản đúng của FTC.

**Kiểm tra**
- Backend 254/254 test đạt (thêm 36 test cho phần sinh câu hỏi và 3 test cho `GeminiClient`), lint không có cảnh báo mới, typecheck và build đạt.
- Lần chạy đầu: 17/17 câu qua kiểm tra nhưng đọc lại thấy một lô Part 5 có lựa chọn kèm nhãn "A. regular" và đoạn văn Part 6 mất xuống dòng. Thêm luật chặn nhãn, sửa prompt, xóa file và chạy lại.
- Lần chạy lại với `gemini-3.5-flash`: 4 lô, 17 câu, 0 lỗi, 0 trùng; token vào 6.927, ra 2.453, suy nghĩ 6.291, tổng 15.671. File qua `parseImportFile`. Chưa nạp vào CSDL.
- Đo chép từ nguồn trên lần chạy đầu: không có cụm 8 từ nào trùng; cụm dài nhất là "a seat on the board of directors" (6 từ).
- Để chạy test, đã khởi động Docker Desktop và tạo lại CSDL dev (migration, seed, nạp 10 câu mẫu) vì container trước đó không còn.

## 2026-12-10: P0. Chuẩn bị báo cáo LaTeX

**Đã làm**
- Thêm mục "Quy tắc viết báo cáo" vào `CLAUDE.md`; thêm quy tắc mọi lời gọi AI chỉ ở backend, prompt ở `backend/prompts/`.
- Dời template gốc của trường vào `report/template/` để tham chiếu.
- Dựng khung theo đúng cấu trúc file của template để dán được vào project Overleaf của trường: `report/DoAn.tex` (chép từ template), `Bia.tex`, `Bia_lot.tex`, `Chuong/0_2` đến `0_4`, `Chuong/1_Gioi_thieu.tex` đến `6_Ket_luan.tex`, `Chuong/Phu_luc_B.tex`, `Tu_viet_tat.tex`, `Danh_sach_tai_lieu_tham_khao.bib` rỗng, `report/.gitignore`. Chưa viết nội dung, chỉ có tiêu đề mục theo template và `\todo`.
- Bản đầu dùng `main.tex`, `chapters/chuongN.tex` và `\input` theo đề bài P0.2; sau đó đổi lại tên file và `\subfile` như template theo yêu cầu.
- Thêm todonotes và bộ đếm `\todo`: số còn lại in ở trang đầu bản PDF và cuối log.
- Viết `report/MAPPING.md`: ánh xạ bản nháp Markdown sang template, mục còn thiếu, 9 điểm mâu thuẫn.
- Xóa các tệp `report/chuong-*.md` và `tai-lieu-tham-khao.md` vì trùng từng dòng với `bao-cao-do-an.md`. Giữ `bao-cao-do-an.md` làm nguồn chuyển nội dung và `report/template/` làm bản gốc đối chiếu.

**Quyết định**
- Tắt (comment, không xóa) chương mẫu "Lưu ý về tài liệu tham khảo" và Phụ lục A "Hướng dẫn viết ĐATN" trong `DoAn.tex` vì chỉ là hướng dẫn của trường.
- Bọc `\todo` bằng `\NewCommandCopy`; dùng `\let` làm pdflatex lặp vô hạn.
- Giữ `\include{lstlisting}` của template dù tệp không tồn tại, vì chỉ sinh cảnh báo.

**Kiểm tra**
- Cài MiKTeX 25.12. `latexmk -pdf DoAn.tex` biên dịch được, 0 lỗi, đếm 25 `\todo`, khớp với số lệnh trong nguồn. Biên dịch riêng `Chuong/1_Gioi_thieu.tex` cũng được.
- Không đổi mã ứng dụng nên không chạy `npm test`.

## 2026-11-02: Xử lý khởi động chậm trên production

**Đã làm**
- Thêm workflow `keep-awake.yml` gọi health mỗi 10 phút để backend Render không ngủ.
- `AuthProvider` thử lại `/auth/me` khi lỗi mạng hoặc 5xx, và báo máy chủ đang khởi động sau 4 giây.

**Quyết định**
- Backend đang thức dậy không được coi là chưa đăng nhập, nên chỉ 401 mới kết thúc phiên ngay.
- Không đổi lệnh khởi động vì chưa đo được phần migrate và seed chiếm bao lâu.
- Đặt Root Directory của Vercel thành `frontend`, vì trước đó mọi bản tự deploy từ GitHub đều lỗi khi build backend. Từ giờ không deploy thủ công từ thư mục `frontend/` nữa.

## 2026-11-01: B7, B10. AI giải thích đáp án và bộ đánh giá

**Đã làm**
- Module `ai` gọi Gemini bằng REST, không thêm thư viện. Prompt tách ra `backend/prompts`.
- Cache theo câu hỏi, đáp án chọn và phiên bản prompt; giới hạn lượt mỗi ngày; phản hồi hữu ích.
- Thêm hai bảng `ai_usage`, `ai_explanation_feedback`.
- Nút giải thích trên trang kết quả.
- Script sinh, xuất CSV và tính điểm cho chương thực nghiệm.

**Quyết định**
- Không dùng bản mới nhất vì đo thực tế các bản 3.6 đến 3.8 không dùng được.
- Production dùng `gemini-3.5-flash-lite`, bộ đánh giá dùng `gemini-3.5-flash` để không tranh hạn mức.
- Thử lại lỗi 500, 503 vì đo thực tế 2/3 lần gọi đầu bị 503.
- Lỗi 429 dừng ngay và báo riêng.
- Migration sinh bằng `prisma migrate diff`, vì `migrate dev` đòi reset CSDL dev do checksum `init` lệch theo ký tự xuống dòng.

**Sự cố**
- Chạy sinh dữ liệu đánh giá làm hết 20 lượt mỗi ngày của `gemini-3.5-flash`, cùng khóa với production, nên nút AI lỗi cho tới khi đổi model. Script nay dừng ngay khi hết hạn mức.
- Mới có 11/60 lời giải thích cho B10. Chạy lại `npm run ai-eval:generate -- <phiên-bản>` sau khi hạn mức được cấp lại; script bỏ qua các tổ hợp đã có.

## 2026-11-01: Deploy production

**Đã làm**
- Frontend trên Vercel, backend và PostgreSQL 18 trên gói miễn phí của Render.
- Nạp 10 câu mẫu qua API giáo viên. Chạy luồng trình duyệt trên địa chỉ thật, tạo ra một đề "Đề thử" và tài khoản thử nghiệm trong CSDL production.
- Thêm `npm run start:render` vì gói miễn phí không có pre-deploy.

**Lỗi gặp khi deploy**
- Render chạy nguyên chuỗi sau `sh -c` như một lệnh, nên chuyển sang script npm.
- `BACKEND_URL` bị sai vì truyền qua pipe của PowerShell, đặt lại bằng `--value`.
- `FRONTEND_ORIGIN` ban đầu đặt nhầm `luyenthitoeic.vercel.app`, tên này của người khác; đã đổi sang địa chỉ thật.
- Kết nối ngoài tới PostgreSQL gói miễn phí bị ngắt khi chạy script nạp, nên nạp qua API.

**Lỗi bảo mật phát hiện trên production**
- Giới hạn đăng nhập theo IP không có tác dụng qua Vercel. Thêm `LoginThrottleGuard` tính theo email.

## 2026-11-01: Tổng hợp báo cáo

**Đã làm**
- Gộp 6 chương và phần tài liệu tham khảo thành `report/bao-cao-do-an.md`, thêm trang tiêu đề, mục lục và bảng việc còn thiếu.
- Nội dung chương giữ nguyên, các tệp chương vẫn còn.

**Kiểm tra**
- Đối chiếu tự động với tệp nguồn: đủ nội dung, đúng thứ tự, đủ sơ đồ Mermaid.

## 2026-11-01: B13. Báo cáo

**Đã làm**
- Viết bản nháp 6 chương trong `report/` và danh sách nguồn cần tìm.

**Quyết định**
- Dùng cấu trúc đồ án phổ biến vì `report/` chưa có mẫu của trường.
- Số liệu kiểm thử lấy từ lần chạy thật: 167 test backend, 16 test frontend, độ phủ dòng lệnh backend 93,05%.
- Không tự tạo tài liệu tham khảo; phần chưa có dùng các nhãn `[CẦN SỐ LIỆU]`, `[CHƯA TRIỂN KHAI]`, `[CẦN TRÍCH DẪN]`, `[CẦN BỔ SUNG]`.

## 2026-11-01: B12. Triển khai

**Đã làm**
- Dockerfile backend và frontend, `docker-compose.prod.yml`, `docs/DEPLOYMENT.md`.
- `prisma` và `tsx` chuyển sang dependencies vì migration và seed chạy ở production.
- Bật `output: "standalone"` cho Next.js.

**Kiểm tra**
- Build image thật và chạy stack production cô lập ở cổng 8091, luồng trình duyệt đạt toàn bộ.
- Cookie có `HttpOnly; Secure; SameSite=Lax`.
- Backend từ chối khởi động khi `JWT_SECRET` ngắn; seed từ chối mật khẩu mẫu ở production.
- Chưa deploy thật lên Vercel, Render hay VPS.

**Lỗi tự phát hiện**
- Dockerfile ban đầu sao chép `src/generated` đã bị gitignore, sẽ thất bại trên bản clone sạch. Đã bỏ vì postinstall tự sinh lại.

## 2026-11-01: B11. Kiểm thử và bảo mật

**Đã làm**
- Rà soát toàn bộ API, kết quả trong `docs/SECURITY_REVIEW.md`.
- Sửa 3 lỗi mức cao, 2 mức trung bình, 1 mức thấp. Còn 3 lỗi mức trung bình và 6 lỗi mức thấp được ghi lại.
- Test bảo mật tự liệt kê endpoint thật từ router, nên endpoint mới quên khai báo quyền sẽ làm test thất bại.
- Chạy luồng người dùng trên Chromium bằng Playwright đặt ngoài repo, có cả khổ điện thoại.

**Lỗi phát hiện nhờ chạy trình duyệt**
- Nút hiện mật khẩu nằm trong `label` làm sai tên của ô mật khẩu.
- Trang gợi ý hiện nút ôn tập dù đã hết câu chưa làm.

## 2026-11-01: B9. Thống kê giáo viên

**Đã làm**
- Bốn endpoint thống kê bằng SQL và trang `/teacher/stats`.

**Quyết định**
- Điểm theo chủ đề là tỷ lệ đúng quy đổi tuyến tính sang thang 495.
- Học viên cần hỗ trợ: tỷ lệ đúng dưới 50% trong 5 lần nộp gần nhất.
- Không có bảng lớp học nên thống kê trên toàn bộ học viên.

## 2026-11-01: B8. Gợi ý ôn tập

**Thuật toán** (`backend/src/recommendations/recommend.ts`)
1. Chọn tối đa 3 chủ đề có tỷ lệ đúng thấp nhất, bỏ chủ đề đã đúng hết.
2. Chọn mức độ theo năng lực: dưới 50% là Dễ, dưới 75% là Trung bình, còn lại là Nâng cao.
3. Chia 10 câu theo tỷ lệ sai bằng phương pháp phần dư lớn nhất.
4. Chọn câu chưa làm theo mức phù hợp, thiếu thì lấy mức gần nhất.
5. Vẫn thiếu thì lấy từ chủ đề yếu khác, sau đó từ các chủ đề còn lại.

Thuật toán tách riêng thành hàm thuần để test với dữ liệu giả. Không gọi mô hình ngôn ngữ.

## 2026-11-01: B6. Chấm điểm, kết quả và thống kê

**Đã làm**
- Trang kết quả, trang lịch sử, trang chủ học viên.
- Thống kê bằng SQL: tỷ lệ đúng theo chủ đề, xu hướng 5 lần gần nhất.

**Quyết định**
- Điểm ước lượng tuyến tính, làm tròn theo bước 5, tối thiểu 5. Ghi rõ không phải điểm chính thức.
- Câu bỏ trống tính là sai.

## 2026-11-01: B5. Tạo đề và làm bài

**Đã làm**
- Tạo đề chọn tay hoặc ngẫu nhiên, xuất bản đề, phòng thi.
- Tự lưu mỗi 5 giây, chỉ gửi câu đã đổi; mất mạng thì giữ lại và gửi lại.

**Quyết định**
- Lưu nháp và chấm bài cùng khóa dòng `attempts`, nên nộp đồng thời chỉ một yêu cầu thành công.
- Tắt `cacheComponents` của Next.js vì ứng dụng tải dữ liệu phía client, tính năng này không có lợi và bắt bọc `Suspense` cho route động.

## 2026-11-01: B4. Ngân hàng câu hỏi

**Đã làm**
- CRUD câu hỏi, đoạn văn, lọc theo part, chủ đề, mức độ, từ khóa.
- Script `npm run import:questions`: báo số dòng lỗi, nạp trong một giao dịch, chạy lại không tạo bản trùng.
- 10 câu mẫu tự soạn trong `data/sample-questions.json`.

**Quyết định**
- Schema nạp có thêm `part` và `passage` vì hệ thống cần để phân loại câu Part 6, 7.
- Thêm `@nestjs/mapped-types` để dùng `PartialType` cho DTO sửa.

## 2026-11-01: B3. Xác thực và phân quyền

**Đã làm**
- Đăng ký, đăng nhập, đăng xuất, guard toàn cục theo vai trò, trang đăng nhập.
- Test đăng nhập sai, sai quyền, token hết hạn, token giả mạo, `alg: none`, giới hạn thử.

**Quyết định**
- Dùng bcrypt cost 12.
- Bỏ chọn vai trò ở màn hình đăng nhập vì vai trò lấy từ tài khoản.
- Tự viết guard JWT bằng `@nestjs/jwt`, không dùng Passport vì không cần nhiều chiến lược đăng nhập.

## 2026-11-01: B2. Dựng khung

**Đã làm**
- Scaffold frontend (Next.js 16) và backend (NestJS 12, ESM, Vitest, oxlint).
- Docker Compose chạy PostgreSQL 18, kèm CSDL `toeic_test` riêng cho test.
- Prisma schema 9 bảng, migration đầu tiên có thêm ràng buộc 4 lựa chọn và chỉ mục một lượt đang làm.
- `npm run dev` ở thư mục gốc chạy toàn bộ dự án, `.env` tự sinh `JWT_SECRET` ngẫu nhiên.
- Endpoint `GET /api/health`, test đơn vị và e2e với CSDL thật, test mẫu frontend.

**Thư viện thêm**
- `tsx`: chạy script TypeScript (seed, nạp dữ liệu).
- `@prisma/adapter-pg`, `pg`: Prisma 7 bắt buộc dùng driver adapter.
- Frontend test dùng Vitest và Testing Library để thống nhất với backend.

**Ngoại lệ phiên bản**
- TypeScript 6.0.3 thay vì 7.0.2: Nest CLI báo TS 7.0 chưa có compiler API; typescript-eslint cũng chưa hỗ trợ.
- npm 12 chặn script cài đặt, nên `bcrypt`, `prisma`, `@prisma/engines` được cho phép rõ ràng.

**Sửa lỗi của bước trước**
- `docs/openapi.yaml` có lỗi cú pháp dấu phẩy đã lọt vào merge B1 vì chuỗi lệnh không dừng khi lint lỗi.
- Cổng 5433 và 3000 đang được container dự án `shopfast` dùng, nên chuyển sang 5434 và 3002.

## 2026-11-01: B1a, B1. PRD, kiến trúc và API

**Đã làm**
- Lưu bộ prompt đã điều chỉnh vào `docs/PROMPTS.md`.
- Viết `docs/PRD.md` suy ra từ 11 màn hình vì repo chưa có PRD.
- Viết `docs/ARCHITECTURE.md` (ERD 9 bảng, giải thích bảng và quan hệ, API theo màn hình) và `docs/openapi.yaml`.

**Quyết định**
- Nâng Node từ 20.20.2 lên 26.13.0 và npm lên 12 theo yêu cầu dùng bản mới nhất. Không dùng `v27.0.0-alpha`.
- Dùng Prisma 7.10.1 vì tag `latest` của gói `prisma` đang trỏ vào `8.0.0-rc.29`, chưa phải bản ổn định.
- Đăng ký công khai chỉ tạo học viên, tránh tự cấp quyền giáo viên.
- PostgreSQL trong Docker dùng cổng 5434, frontend dùng 3002, vì 5432, 5433 và 3000 đã có dịch vụ khác trên máy.
- JWT đặt trong cookie `HttpOnly`, trình duyệt gọi API cùng nguồn qua rewrite của Next.js.
- Không có bảng lớp học vì danh sách bảng không có; thống kê giáo viên tính trên toàn bộ học viên.

**Kiểm tra**
- Bước này chỉ có tài liệu nên chưa có test.

## 2026-11-01: B0. Khởi tạo repo và CLAUDE.md

**Đã làm**
- Chạy `git init`, chưa commit.
- Tạo các thư mục `frontend`, `backend`, `design`, `docs`, `data`, `report`, mỗi thư mục có `.gitkeep`.
- Viết `CLAUDE.md`: mô tả dự án, stack, cấu trúc repo, quy tắc làm việc, quy ước đặt tên, cách chạy dự án.
- Tạo `.gitignore` và `DEVLOG.md`.

**Quyết định**
- Backend dùng cổng 3001 vì Next.js và NestJS đều mặc định cổng 3000.
- Mục "Cách chạy dự án" chỉ là dự kiến, cần cập nhật sau khi scaffold.
- Nhà cung cấp AI chưa chốt.

**Kiểm tra**
- Chưa có test vì chưa có code.
- Đã xác nhận bằng git rằng `.gitignore` chặn `.env` và `frontend/node_modules`, không chặn `.env.example`.


