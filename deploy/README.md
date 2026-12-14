# Deploy tự động lên EC2

Workflow `.github/workflows/deploy.yml` deploy bản production lên máy EC2 đã dựng theo `docs/AWS_SETUP.md`. Luồng chạy:

1. **Kích hoạt:** push một tag dạng `v*` (ví dụ `v1.1.0`), hoặc bấm **Run workflow** trên trang Actions.
2. **Job `ci`:** chạy lại toàn bộ `ci.yml` trên đúng commit sẽ deploy (lint, typecheck, test, build image, `npm audit`, Trivy). Job này không đạt thì không deploy.
3. **Job `deploy`** chạy trong environment `production`, nên phải chờ người duyệt bấm **Approve** nếu đã bật Required reviewers. Các bước:
   1. đăng nhập AWS bằng OIDC với role `GitHubDeployRole` (không có access key nào lưu trên GitHub);
   2. build image backend và frontend cho đúng kiến trúc của máy (`ARCH`), đẩy lên ECR với hai tag: tên tag git và commit SHA;
   3. gửi lệnh qua SSM Run Command tới máy EC2. Máy đưa `/opt/toeic` về đúng commit đó rồi chạy `deploy/remote-deploy.sh <tag>`;
   4. chờ lệnh chạy xong và in log của máy ra trang Actions;
   5. smoke test qua HTTPS thật: trang chủ trả 200, `/api/health` trả 200, đăng nhập bằng tài khoản thử nghiệm thành công.

`deploy/remote-deploy.sh` chạy trên máy và làm lần lượt các bước:
- (i) ghi lại tag và commit đang chạy vào `/var/lib/toeic/previous`;
- (ii) chạy `fetch-env.sh` để đọc secret từ SSM với `IMAGE_TAG` mới;
- (iii) đăng nhập ECR và kéo image;
- (iv) chạy migration;
- (v) `docker compose up -d`;
- (vi) kiểm tra `/api/health` (đi qua Next.js, backend và CSDL) tối đa 10 lần, mỗi lần cách 6 giây;
- (vii) không đạt thì in log, quay về tag và commit cũ, kiểm tra lại, rồi trả lỗi để workflow báo thất bại;
- (viii) đạt thì dọn image: mỗi repository chỉ giữ 3 bản gần nhất, gồm bản đang chạy và các bản deploy thành công gần đây theo `deploy-history.log` (không theo thời điểm tạo image).

Log đầy đủ nằm ở `/var/log/toeic-deploy.log`, lịch sử ở `/var/lib/toeic/deploy-history.log`.

## 1. Cấu hình một lần trên GitHub
Làm sau khi xong `docs/AWS_SETUP.md` (cần ARN của `GitHubDeployRole`, ID máy EC2 và tên miền đã trỏ về Elastic IP).

### 1.1. Environment `production`
Repo → **Settings** → **Environments** → `production` (đã tạo ở AWS_SETUP mục 7.3):
- **Required reviewers**: thêm chính bạn. Mỗi lần deploy sẽ dừng lại chờ bấm **Review deployments** → **Approve**.
- **Deployment branches and tags**: chỉ `master` (nhánh) và `v*` (tag). Trust policy của `GitHubDeployRole` tin mọi job chạy trong environment này, nên giới hạn ở đây là lớp chặn các nhánh khác.
- Tùy chọn: **Prevent self-review** nếu có người duyệt khác.

### 1.2. Secret và biến
| Tên | Loại | Đặt ở | Giá trị |
|---|---|---|---|
| `AWS_DEPLOY_ROLE_ARN` | Secret | Environment `production` | `arn:aws:iam::<ACCOUNT_ID>:role/GitHubDeployRole` |
| `EC2_INSTANCE_ID` | Secret | Environment `production` | `i-...` của máy `toeic-prod` |
| `SMOKE_EMAIL` | Secret | Environment `production` | Email tài khoản thử nghiệm |
| `SMOKE_PASSWORD` | Secret | Environment `production` | Mật khẩu tài khoản thử nghiệm |
| `DOMAIN` | Biến | Repository | Tên miền, không có `https://`, ví dụ `toeic.example.com` |
| `AWS_REGION` | Biến | Repository | Tùy chọn, mặc định `ap-southeast-1` |
| `ARCH` | Biến | Repository | Tùy chọn: `amd64` (mặc định, máy t3) hoặc `arm64` (máy t4g) |

ARN của role và ID máy không thật sự là bí mật, nhưng để ở dạng secret thì không hiện trong log. Lệnh tương đương bằng `gh`, gõ giá trị khi được hỏi để không lưu vào lịch sử shell:
```bash
gh secret set AWS_DEPLOY_ROLE_ARN --env production
gh secret set EC2_INSTANCE_ID --env production
gh secret set SMOKE_EMAIL --env production
gh secret set SMOKE_PASSWORD --env production
gh variable set DOMAIN --body toeic.example.com
gh variable set ARCH --body amd64            # chỉ khi cần đổi
```

### 1.3. Tài khoản thử nghiệm cho smoke test
Dùng một tài khoản học viên riêng, không dùng tài khoản giáo viên: sau lần deploy đầu, mở `https://<tên miền>/login`, đăng ký với email dành riêng (ví dụ `smoke@<tên miền>`) và mật khẩu ngẫu nhiên, rồi lưu vào hai secret ở trên. Smoke test chỉ đăng nhập, không làm bài và không ghi dữ liệu. Vì vậy lần deploy đầu tiên sẽ thất bại ở bước đăng nhập (tài khoản chưa có) dù ứng dụng đã chạy; tạo tài khoản rồi chạy lại workflow.

## 2. Cách deploy
**Từ tag** (cách chính, tag là phiên bản có tên):
```bash
git checkout master && git pull
git tag -a v1.1.0 -m "v1.1.0"
git push origin v1.1.0
```
Sau đó vào tab **Actions** → lần chạy **Deploy** → **Review deployments** → **Approve**.

**Chạy tay:** **Actions** → **Deploy** → **Run workflow** → chọn nhánh `master` hoặc một tag → **Run workflow**. Khi chạy từ nhánh, tag image là `sha-<7 ký tự đầu của commit>`.

Trước khi deploy một bản có migration xóa hoặc đổi cột, sao lưu CSDL trước (xem mục 4).

## 3. Quay lại phiên bản trước
**Tự động:** nếu bước (vi) không đạt, `remote-deploy.sh` tự quay về tag và commit trước đó. Workflow vẫn báo thất bại để bạn biết.

**Bằng workflow:** **Actions** → **Deploy** → **Run workflow** → chọn tag cũ (ví dụ `v1.0.0`) ở ô "Use workflow from". Image tag cũ vẫn còn trên ECR nếu nằm trong 10 bản gần nhất; nếu đã bị lifecycle xóa thì workflow build lại từ mã nguồn của tag đó.

**Bằng tay trên máy** (khi GitHub Actions không dùng được). Vào máy bằng Termius (hoặc Session Manager):
```bash
sudo -i
cd /opt/toeic
cat /var/lib/toeic/previous                 # IMAGE_TAG và COMMIT của bản trước
tail -n 20 /var/lib/toeic/deploy-history.log
git checkout --force <COMMIT>
PREV_COMMIT=$(git rev-parse HEAD) deploy/remote-deploy.sh <IMAGE_TAG>
```
Muốn quay về một tag bất kỳ, xem các tag còn trên máy bằng `docker image ls '*/tp-backend'`. Nếu image không còn trên máy, script tự kéo lại từ ECR.

## 4. Rủi ro còn lại
- **Migration không quay lại được.** Bước (iv) chạy migration trên CSDL thật trước khi kiểm tra sức khỏe. Nếu bản mới lỗi, script quay về image cũ, nhưng lược đồ CSDL vẫn ở trạng thái mới. Migration chỉ thêm bảng hoặc cột thì image cũ thường vẫn chạy được. Migration xóa, đổi tên hoặc đổi kiểu cột thì quay lại image cũ không đủ: phải khôi phục từ bản sao lưu, và mất dữ liệu ghi sau thời điểm sao lưu. Cách giảm rủi ro:
  - sao lưu ngay trước khi deploy bản có migration;
  - chia thay đổi thành hai đợt (đợt đầu thêm cột mới và ghi cả hai cột, đợt sau mới xóa cột cũ);
  - thử migration trên bản sao của CSDL trước.
- **Gián đoạn ngắn khi deploy.** Chỉ có một máy và compose tạo lại container, nên có vài giây đến vài chục giây người dùng gặp lỗi 502. Nên deploy vào giờ ít người dùng.
- **Kiểm tra sức khỏe còn nông.** `/api/health` và smoke test chỉ xác nhận ứng dụng trả lời, CSDL kết nối được và đăng nhập được, không phát hiện lỗi nghiệp vụ. Sau deploy vẫn nên chạy `docs/PRODUCTION_CHECKLIST.md`: `deploy/check-production.sh` kiểm tra HTTPS, cookie, header, cổng và rate limit mà không ghi dữ liệu; luồng làm bài và AI vẫn kiểm tra tay.
- **Smoke test lỗi không tự quay lại.** Smoke test chạy từ GitHub sau khi máy đã báo đạt. Nếu nó lỗi (ví dụ chứng chỉ HTTPS, DNS, Caddy), workflow báo thất bại nhưng bản mới vẫn đang chạy; quay lại theo mục 3.
- **Phụ thuộc SSM.** Deploy qua SSM Run Command, không qua SSH. Nếu SSM Agent trên máy ngừng hoặc mất kết nối, không deploy hay quay lại qua workflow được. Khi đó vào máy bằng Termius (SSH từ IP quản trị, `docs/AWS_SETUP.md` mục 4.6) để deploy bằng tay theo mục 3, hoặc khởi động lại agent bằng `sudo snap restart amazon-ssm-agent`.
- **Huỷ workflow không huỷ lệnh trên máy.** Lệnh SSM đã gửi vẫn chạy tiếp. Khóa `flock` bảo đảm không có hai lần deploy chạy chồng nhau trên máy.
- **Tag image ghi đè được (MUTABLE).** Chạy lại workflow cho cùng một tag git sẽ ghi đè image của tag đó trên ECR. Tag theo commit SHA thì không đổi nội dung.
- **Log SSM bị cắt.** GitHub Actions chỉ hiện tối đa 24.000 ký tự log; log đầy đủ ở `/var/log/toeic-deploy.log` trên máy.
- **Tài khoản thử nghiệm nằm trong CSDL thật** và được tính trong thống kê của giáo viên như một học viên.

## 5. Bản demo cũ trên Render
`.github/workflows/keep-awake.yml` gọi bản demo cũ trên Render mỗi 10 phút để nó không ngủ. Xóa file này sau khi chuyển hẳn sang EC2 và tắt bản demo cũ (`docs/DEPLOYMENT.md` mục 6).
