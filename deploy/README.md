# Deploy lên EC2

Bản production chạy trên một máy EC2 dựng theo `docs/AWS_SETUP.md`. Một lần deploy có hai phần:

1. **GitHub Actions** (`.github/workflows/deploy.yml`) chạy khi push một tag dạng `v*` (ví dụ `v1.1`), hoặc khi bấm **Run workflow** trên trang Actions:
   1. job `ci` chạy lại toàn bộ `ci.yml` trên đúng commit đó (lint, typecheck, test, build image, `npm audit`, Trivy). Job này không đạt thì không có image nào được đẩy;
   2. job `image` build image backend và frontend cho đúng kiến trúc của máy (`ARCH`), đẩy lên `ghcr.io/<chủ repo>/tp-backend` và `tp-frontend` với hai tag: tên tag git và commit SHA. Đăng nhập bằng `GITHUB_TOKEN`, không có secret nào khác. Trang tóm tắt của lần chạy in sẵn lệnh deploy.
2. **Người quản trị** vào máy qua SSH (Termius) và chạy một lệnh:
   ```bash
   sudo /opt/toeic/deploy/remote-deploy.sh v1.1
   ```

`deploy/remote-deploy.sh` làm lần lượt các bước:
- (i) ghi lại tag và commit đang chạy vào `/var/lib/toeic/previous`, rồi `git fetch` và đưa `/opt/toeic` về đúng tag git (hoặc commit, với tag dạng `sha-<7 ký tự>`), để compose file và script khớp với image;
- (ii) ghi `IMAGE_TAG` mới vào `.env.production`, giữ nguyên các dòng khác và quyền 600;
- (iii) kéo image từ `IMAGE_REGISTRY`;
- (iv) chạy migration;
- (v) `docker compose up -d`;
- (vi) kiểm tra `/api/health` (đi qua Next.js, backend và CSDL) tối đa 10 lần, mỗi lần cách 6 giây;
- (vii) không đạt thì in log, quay về tag và commit cũ, kiểm tra lại, rồi trả lỗi;
- (viii) đạt thì dọn image: mỗi repository chỉ giữ 3 bản gần nhất trên máy, gồm bản đang chạy và các bản deploy thành công gần đây theo `deploy-history.log`.

Log đầy đủ nằm ở `/var/log/toeic-deploy.log`, lịch sử ở `/var/lib/toeic/deploy-history.log`. Khóa `flock` không cho hai lần deploy chạy chồng nhau.

## 1. Cấu hình một lần
- `/opt/toeic/.env.production` trên máy: `docs/AWS_SETUP.md` mục 8.
- Hai package `tp-backend` và `tp-frontend` trên GitHub chuyển sang **Public** sau lần đẩy đầu tiên: `docs/AWS_SETUP.md` mục 9. Nếu không, bước (iii) báo `denied`.
- Biến repo (tùy chọn), đặt ở **Settings** → **Secrets and variables** → **Actions** → **Variables**:

| Tên | Giá trị |
|---|---|
| `DOMAIN` | Tên miền cho `uptime.yml`, mặc định `luyenthitoeic.click` |
| `ARCH` | `amd64` (mặc định, máy t3) hoặc `arm64` (máy t4g) |

## 2. Cách deploy
```bash
# Trên máy phát triển
git checkout master && git pull
git tag -a v1.1 -m "v1.1"
git push origin v1.1
```
Chờ lần chạy **Deploy** trên trang Actions xanh, rồi trên máy:
```bash
sudo /opt/toeic/deploy/remote-deploy.sh v1.1
```
Sau đó kiểm tra theo `docs/PRODUCTION_CHECKLIST.md`, tối thiểu là `deploy/check-production.sh` từ máy cá nhân.

**Chạy tay từ nhánh:** **Actions** → **Deploy** → **Run workflow** → chọn nhánh. Tag image là `sha-<7 ký tự đầu của commit>`; trên máy chạy `sudo /opt/toeic/deploy/remote-deploy.sh sha-<7 ký tự>`.

Trước khi deploy một bản có migration xóa hoặc đổi cột, sao lưu CSDL trước: `sudo systemctl start toeic-backup.service`.

## 3. Quay lại phiên bản trước
**Tự động:** nếu bước (vi) không đạt, `remote-deploy.sh` tự quay về tag và commit trước đó và báo thất bại.

**Bằng tay:** chạy lại script với tag cũ. Script đưa mã nguồn về tag đó và kéo image cũ từ ghcr.io (image trên ghcr.io không bị xóa tự động):
```bash
cat /var/lib/toeic/previous                 # IMAGE_TAG và COMMIT của bản trước
tail -n 20 /var/lib/toeic/deploy-history.log
sudo /opt/toeic/deploy/remote-deploy.sh <IMAGE_TAG cũ>
```

## 4. Lỗi thường gặp
- **`denied` khi kéo image:** package trên ghcr.io còn private (mục 1), hoặc workflow chưa đẩy xong.
- **`không có tag hoặc commit ... trên origin`:** tag chưa được push, hoặc gõ sai tên.
- **`chưa có .../.env.production`** hoặc compose báo `Thiếu <biến>`: tạo hoặc bổ sung file theo `docs/AWS_SETUP.md` mục 8.
- **Health không đạt:** xem 50 dòng log mà script in ra, hoặc `sudo docker compose -f docker-compose.prod.yml --env-file .env.production logs --tail 100 backend`.
- **SSH hết thời gian chờ:** IP nhà mạng đã đổi; sửa rule cổng 22 (`docs/AWS_SETUP.md` mục 6).

## 5. Rủi ro còn lại
- **Migration không quay lại được.** Bước (iv) chạy migration trên CSDL thật trước khi kiểm tra sức khỏe. Nếu bản mới lỗi, script quay về image cũ, nhưng lược đồ CSDL vẫn ở trạng thái mới. Migration chỉ thêm bảng hoặc cột thì image cũ thường vẫn chạy được. Migration xóa, đổi tên hoặc đổi kiểu cột thì quay lại image cũ không đủ: phải khôi phục từ bản sao lưu, và mất dữ liệu ghi sau thời điểm sao lưu. Cách giảm rủi ro:
  - sao lưu ngay trước khi deploy bản có migration;
  - chia thay đổi thành hai đợt (đợt đầu thêm cột mới và ghi cả hai cột, đợt sau mới xóa cột cũ);
  - thử migration trên bản sao của CSDL trước.
- **Gián đoạn ngắn khi deploy.** Chỉ có một máy và compose tạo lại container, nên có vài giây đến vài chục giây người dùng gặp lỗi 502. Nên deploy vào giờ ít người dùng.
- **Deploy cần một thao tác tay.** Workflow xanh không có nghĩa là máy đã chạy bản mới; phải chạy lệnh ở mục 2.
- **Kiểm tra sức khỏe còn nông.** `/api/health` chỉ xác nhận ứng dụng trả lời và CSDL kết nối được, không phát hiện lỗi nghiệp vụ. Luồng làm bài và AI vẫn kiểm tra tay theo `docs/PRODUCTION_CHECKLIST.md`.
- **Tag image ghi đè được.** Chạy lại workflow cho cùng một tag git sẽ ghi đè image của tag đó trên ghcr.io. Tag theo commit SHA thì không đổi nội dung.
