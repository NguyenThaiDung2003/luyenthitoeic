# Hướng dẫn dựng hạ tầng AWS

Bản production chỉ dùng một dịch vụ AWS là EC2, gồm cả các phần đi kèm EC2: security group, key pair, Elastic IP, ổ EBS và snapshot EBS. Máy chạy `docker-compose.prod.yml`, kéo image từ GitHub Container Registry (ghcr.io). Secret nằm trong một file trên máy. Mỗi bước có cách làm trên giao diện web (Console) và lệnh AWS CLI tương đương; chọn một trong hai. Mọi lệnh AWS do người quản trị tự chạy. Quy trình deploy và quay lại bản cũ ở `deploy/README.md`.

```
Lập trình viên ──push tag v*──▶ GitHub Actions: CI ──▶ build image ──▶ ghcr.io/<chủ repo>/tp-backend, tp-frontend
Quản trị viên (Termius) ──SSH :22, chỉ từ IP quản trị──▶ EC2 t3.small (Ubuntu 26.04, Elastic IP)
                                                          ├─ sudo deploy/remote-deploy.sh <tag>: kéo image từ ghcr.io
                                                          ├─ .env.production (quyền 600): secret
                                                          ├─ docker compose: caddy :80/:443 → frontend → backend → postgres
                                                          └─ toeic-backup.timer: pg_dump hằng ngày; snapshot EBS hằng ngày
Người dùng ──DNS A──▶ Elastic IP
GitHub Actions (uptime.yml, 30 phút) ──HTTPS──▶ /api/health; lỗi thì GitHub gửi email
```

| File | Vai trò |
|---|---|
| `deploy/aws/user-data.sh` | Cài Docker, compose plugin, swap, lấy mã nguồn |
| `deploy/.env.production.example` | Mẫu `.env.production` |
| `deploy/remote-deploy.sh` | Chuyển máy sang một tag: kéo image, migrate, khởi động, kiểm tra sức khỏe, tự quay lại |
| `deploy/backup.sh`, `deploy/restore.sh` | Sao lưu trên máy; khôi phục (vào CSDL tạm để thử, hoặc ghi đè CSDL thật) |
| `deploy/systemd/toeic-backup.service`, `.timer` | Chạy sao lưu hằng ngày lúc 02:30 giờ Việt Nam |
| `.github/workflows/deploy.yml` | CI rồi build và đẩy image lên ghcr.io khi push tag `v*` |
| `.github/workflows/uptime.yml` | Gọi `/api/health` mỗi 30 phút |

## 0. Quy ước
- Region: `ap-southeast-2` (Sydney). Mọi lệnh CLI dưới đây ghi rõ `--region`, trừ IAM (dịch vụ toàn cục) và Budgets (chỉ chạy ở `us-east-1`).
- Chỗ `<...>` là giá trị cần thay. Các lệnh CLI chạy trong bash (Linux, macOS, Git Bash hoặc WSL) từ thư mục gốc repo, sau khi đặt các biến sau:
  ```bash
  export AWS_PROFILE=toeic-admin
  export REGION=ap-southeast-2
  export ACCOUNT_ID=<12 chữ số>          # sau bước 1: aws sts get-caller-identity --query Account --output text
  export DOMAIN=luyenthitoeic.click
  export ALERT_EMAIL=<email nhận cảnh báo chi phí>
  ```
- AWS CLI v2 trên máy cá nhân chỉ cần nếu muốn làm bằng CLI. Vào máy chủ bằng Termius qua SSH (mục 2 và 6).
- "Trên máy" nghĩa là trong phiên SSH tới `toeic-prod`.

## 1. Tài khoản
### 1.1. Bật MFA cho root
Chỉ làm được trên Console: đăng nhập bằng email root → tên tài khoản ở góc phải → **Security credentials** → **Multi-factor authentication (MFA)** → **Assign MFA device** → chọn Authenticator app hoặc passkey/security key → làm theo hướng dẫn. Không tạo access key cho root. Sau bước này chỉ dùng root khi bắt buộc (đóng tài khoản, đổi gói hỗ trợ).

### 1.2. Người dùng IAM để quản trị
**Console:** IAM → **User groups** → **Create group** tên `Admins`, gắn policy `AdministratorAccess`. IAM → **Users** → **Create user** tên `toeic-admin`, chọn **Provide user access to the AWS Management Console**, đặt mật khẩu, thêm vào nhóm `Admins`. Đăng nhập bằng `toeic-admin` rồi tự gán MFA cho chính user này (**Security credentials** → **Assign MFA device**).

**CLI** (chạy một lần bằng quyền quản trị, ví dụ CloudShell khi đang đăng nhập root; MFA vẫn gán trên Console):
```bash
aws iam create-group --group-name Admins
aws iam attach-group-policy --group-name Admins --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
aws iam create-user --user-name toeic-admin
aws iam add-user-to-group --group-name Admins --user-name toeic-admin
aws iam create-login-profile --user-name toeic-admin --password '<mật khẩu tạm>' --password-reset-required
```
Cho AWS CLI trên máy cá nhân: dùng `aws login --profile toeic-admin` (đăng nhập bằng trình duyệt, không cần khóa dài hạn). Nếu bản CLI chưa có lệnh này, tạo access key cho `toeic-admin` (**Security credentials** → **Create access key** → Command Line Interface) rồi `aws configure --profile toeic-admin`; không đưa khóa vào repo và xóa khóa khi không dùng.

### 1.3. Cảnh báo chi phí bằng AWS Budgets
Hai ngân sách theo tháng, 5 USD và 10 USD. Mỗi ngân sách gửi email khi chi phí thực tế vượt mức và khi chi phí dự báo cuối tháng vượt mức. Budgets chỉ cảnh báo, không tự dừng tài nguyên. Budgets thuộc phần thanh toán của tài khoản, không phải hạ tầng chạy ứng dụng.

**Console:** Billing and Cost Management → **Budgets** → **Create budget** → **Customize (advanced)** → **Cost budget** → Period Monthly, Recurring, Fixed, Budgeted amount `5` → tên `toeic-5usd` → **Add an alert threshold**: 100% of budgeted amount, Trigger **Actual**, email; thêm ngưỡng thứ hai 100%, Trigger **Forecasted**. Lặp lại với `10` và tên `toeic-10usd`.

**CLI:**
```bash
for amount in 5 10; do
  aws budgets create-budget --region us-east-1 --account-id "$ACCOUNT_ID" \
    --budget "{\"BudgetName\":\"toeic-${amount}usd\",\"BudgetLimit\":{\"Amount\":\"$amount\",\"Unit\":\"USD\"},\"TimeUnit\":\"MONTHLY\",\"BudgetType\":\"COST\"}" \
    --notifications-with-subscribers "[
      {\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},
       \"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$ALERT_EMAIL\"}]},
      {\"Notification\":{\"NotificationType\":\"FORECASTED\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},
       \"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$ALERT_EMAIL\"}]}]"
done
```

**Checklist**
- [ ] Root có MFA: IAM → Dashboard không còn cảnh báo "Add MFA for root user".
- [ ] `toeic-admin` đã có MFA.
- [ ] Budgets có `toeic-5usd` và `toeic-10usd`.

## 2. Khóa SSH bằng Termius
Máy chủ được quản trị bằng Termius qua SSH, đăng nhập chỉ bằng khóa. Khóa riêng được tạo trong Termius và không rời khỏi Termius; AWS chỉ giữ khóa công khai.

1. Termius → **Keychain** → **Keys** → **Generate key**: tên `toeic-termius`, kiểu **ED25519**, đặt passphrase → **Save**.
2. Mở khóa vừa tạo → **Copy public key** (dòng bắt đầu bằng `ssh-ed25519`).
3. **Console:** EC2 → **Key pairs** → **Actions** → **Import key pair** → Name `toeic-termius`, dán khóa công khai → **Import key pair**.

   **CLI:** lưu khóa công khai vào `toeic-termius.pub` (không đưa lên git), rồi:
   ```bash
   aws ec2 import-key-pair --region "$REGION" --key-name toeic-termius --public-key-material fileb://toeic-termius.pub
   rm toeic-termius.pub
   ```

## 3. Security group
Mở TCP 80 (để Caddy xin chứng chỉ và chuyển sang HTTPS) và TCP 443 cho mọi địa chỉ. TCP 22 chỉ mở cho một địa chỉ IPv4 của người quản trị (`/32`): mở cho mọi địa chỉ thì bot dò mật khẩu và lỗ hổng SSH liên tục. Chiều ra giữ mặc định (cho phép tất cả) vì máy cần tới ghcr.io, Let's Encrypt, GitHub, kho gói Ubuntu, Docker và API Gemini. Muốn dùng HTTP/3 thì mở thêm UDP 443; không mở thì trình duyệt dùng HTTP/2.

**Console:** EC2 → **Security Groups** → **Create security group** → tên `toeic-web`, VPC mặc định → Inbound rules: **HTTP** từ `0.0.0.0/0` và `::/0`; **HTTPS** từ `0.0.0.0/0` và `::/0`; **SSH** với Source **My IP** (Console tự điền `<IP của bạn>/32`) → **Create**.

**CLI:**
```bash
VPC_ID=$(aws ec2 describe-vpcs --region "$REGION" --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
SG_ID=$(aws ec2 create-security-group --region "$REGION" --vpc-id "$VPC_ID" \
  --group-name toeic-web --description "TOEIC web: 80 va 443, SSH chi tu IP quan tri" --query GroupId --output text)
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" --ip-permissions \
  'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
  'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]'
MY_IP=$(curl -s https://checkip.amazonaws.com)   # IPv4 công khai hiện tại của máy bạn
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
  --ip-permissions "IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=$MY_IP/32,Description=admin-ssh}]"
echo "$SG_ID $MY_IP"
```

## 4. Máy EC2
- Loại máy: `t3.small` (2 vCPU, 2 GB RAM, x86_64). Image do GitHub Actions build cho `linux/amd64`, cùng kiến trúc. Nếu chọn `t4g.small` (Graviton, ARM) thì dùng AMI `arm64` và đặt biến GitHub `ARCH=arm64` để build image cho `linux/arm64`.
- AMI: Ubuntu Server 26.04 LTS của Canonical.
- Ổ gốc gp3 25 GB, mã hóa, xóa cùng máy.
- Bắt buộc IMDSv2 (`HttpTokens=required`): máy không có IAM role, nhưng IMDSv2 vẫn chặn việc đọc metadata qua lỗi SSRF đơn giản.
- Key pair `toeic-termius`. Ảnh Ubuntu trên AWS mặc định tắt đăng nhập bằng mật khẩu.
- `CpuCredits=standard`: mặc định t3 là `unlimited`, khi CPU cao kéo dài sẽ phát sinh phí; `standard` thì máy chậm lại thay vì tính thêm tiền.
- Không gắn IAM role: máy không gọi dịch vụ AWS nào.
- User data là `deploy/aws/user-data.sh`: cài Docker Engine và compose plugin từ kho của Docker, cấu hình xoay vòng log của Docker, tạo swap 2 GB, `git clone` repo vào `/opt/toeic`. Log ở `/var/log/user-data.log`. Nếu quên dán user data lúc tạo máy, chép file lên máy rồi chạy `sudo bash user-data.sh`; script chạy lại nhiều lần không hỏng gì.

**Console:** EC2 → **Launch instances**:
1. Name `toeic-prod`; AMI **Ubuntu Server 26.04 LTS**, kiến trúc 64-bit (x86); Instance type `t3.small`.
2. Key pair: `toeic-termius`.
3. Network settings → **Edit** → VPC mặc định, Auto-assign public IP **Enable**, **Select existing security group** → `toeic-web`.
4. Configure storage: `25` GiB, **gp3**; **Advanced** → Encrypted **Yes**, Delete on termination **Yes**.
5. Advanced details: Metadata version **V2 only (token required)**; Credit specification **Standard**; User data: dán toàn bộ nội dung `deploy/aws/user-data.sh`.
6. **Launch instance**.

**CLI:**
```bash
# ID của AMI Ubuntu mới nhất lấy qua tham số công khai của Canonical (chỉ đọc, không tạo tài nguyên)
AMI_ID=$(aws ssm get-parameter --region "$REGION" \
  --name /aws/service/canonical/ubuntu/server/26.04/stable/current/amd64/hvm/ebs-gp3/ami-id \
  --query Parameter.Value --output text)
INSTANCE_ID=$(aws ec2 run-instances --region "$REGION" \
  --image-id "$AMI_ID" --instance-type t3.small \
  --key-name toeic-termius \
  --security-group-ids "$SG_ID" \
  --metadata-options HttpTokens=required,HttpEndpoint=enabled \
  --credit-specification CpuCredits=standard \
  --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=25,VolumeType=gp3,Encrypted=true,DeleteOnTermination=true}' \
  --user-data file://deploy/aws/user-data.sh \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=toeic-prod}]' 'ResourceType=volume,Tags=[{Key=Name,Value=toeic-prod}]' \
  --query 'Instances[0].InstanceId' --output text)
echo "$INSTANCE_ID"
aws ec2 wait instance-status-ok --region "$REGION" --instance-ids "$INSTANCE_ID"
```

## 5. Elastic IP
Địa chỉ IP cố định, không đổi khi dừng và bật lại máy, để bản ghi DNS không phải sửa.

**Console:** EC2 → **Elastic IPs** → **Allocate Elastic IP address** → **Allocate** → chọn địa chỉ vừa tạo → **Actions** → **Associate Elastic IP address** → Instance `toeic-prod` → **Associate**.

**CLI:**
```bash
ALLOC_ID=$(aws ec2 allocate-address --region "$REGION" --domain vpc \
  --tag-specifications 'ResourceType=elastic-ip,Tags=[{Key=Name,Value=toeic-prod}]' --query AllocationId --output text)
aws ec2 associate-address --region "$REGION" --instance-id "$INSTANCE_ID" --allocation-id "$ALLOC_ID"
EIP=$(aws ec2 describe-addresses --region "$REGION" --allocation-ids "$ALLOC_ID" --query 'Addresses[0].PublicIp' --output text)
echo "$EIP"
```
Ghi lại `INSTANCE_ID`, `SG_ID`, `ALLOC_ID`, `EIP`, `MY_IP`.

## 6. Vào máy bằng Termius
Termius → **Hosts** → **New host**: Address là `EIP` (hoặc tên miền sau mục 7), Label `toeic-prod`, Port `22`, Username `ubuntu`, Key `toeic-termius` → **Save** → mở host. Lần đầu Termius hỏi xác nhận vân tay khóa của máy chủ; vân tay thật in ở EC2 → `toeic-prod` → **Actions** → **Monitor and troubleshoot** → **Get system log** (các dòng `ec2: ... ED25519`), so khớp rồi mới chấp nhận.

User `ubuntu` có quyền `sudo` không cần mật khẩu; mã nguồn ở `/opt/toeic` thuộc root.

**Khi IP nhà mạng đổi** (Termius báo hết thời gian chờ ở cổng 22): Console → Security Groups → `toeic-web` → **Edit inbound rules** → rule SSH → Source **My IP** → **Save rules**. Bằng CLI:
```bash
OLD_IP=<IP cũ>
MY_IP=$(curl -s https://checkip.amazonaws.com)
aws ec2 revoke-security-group-ingress --region "$REGION" --group-id "$SG_ID" --protocol tcp --port 22 --cidr "$OLD_IP/32"
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
  --ip-permissions "IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=$MY_IP/32,Description=admin-ssh}]"
```
Máy không có đường quản trị nào khác ngoài SSH: luôn sửa rule trước khi vào máy từ mạng mới.

**Checklist**
- [ ] Security group `toeic-web` chỉ có cổng 80 và 443 (với `0.0.0.0/0`, `::/0`) và cổng 22 với đúng một dải `<MY_IP>/32`.
- [ ] Máy `toeic-prod`: `t3.small`, key pair `toeic-termius`, IMDSv2 **Required**, không có IAM role, tab **Storage** ghi volume **Encrypted**, credit specification **Standard**.
- [ ] Termius vào được `ubuntu@EIP`. Trên máy:
  - `sudo tail -n 3 /var/log/user-data.log` có dòng `xong user data`;
  - `docker compose version` chạy được; `swapon --show` có `/swapfile`; `ls /opt/toeic/docker-compose.prod.yml` tồn tại;
  - `sudo sshd -T | grep -E '^(passwordauthentication|kbdinteractiveauthentication|permitrootlogin) '` cho `passwordauthentication no`, `kbdinteractiveauthentication no`, `permitrootlogin without-password` (hoặc `prohibit-password`).

## 7. DNS
Trỏ bản ghi A của tên miền về Elastic IP. Caddy chỉ xin được chứng chỉ khi bản ghi này đã có hiệu lực và cổng 80 mở.

Ở trang quản lý DNS của nhà đăng ký tên miền: thêm bản ghi loại **A**, tên `@` (hoặc tên miền con, ví dụ `toeic`), giá trị `EIP`, TTL 300. Xóa các bản ghi A, AAAA, ALIAS hoặc chuyển hướng cũ cho cùng tên (thường do nhà đăng ký tạo sẵn để đỗ tên miền); máy không có IPv6 nên không thêm AAAA. Không thêm `www`: Caddy chỉ xin chứng chỉ cho đúng tên trong `DOMAIN`.

**Checklist**
- [ ] `nslookup $DOMAIN 8.8.8.8` và `nslookup $DOMAIN 1.1.1.1` trả đúng `EIP`.

## 8. File `.env.production`
Secret nằm trong `/opt/toeic/.env.production`, quyền 600, chủ sở hữu root. File này không có trong git; người quản trị tạo một lần, `deploy/remote-deploy.sh` chỉ sửa dòng `IMAGE_TAG`.

Trên máy:
```bash
cd /opt/toeic
sudo cp deploy/.env.production.example .env.production
sudo chmod 600 .env.production
openssl rand -hex 24   # dán vào POSTGRES_PASSWORD và vào phần mật khẩu của DATABASE_URL
openssl rand -hex 32   # dán vào JWT_SECRET
sudo nano .env.production
```
Điền `DOMAIN`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `JWT_SECRET`, `SEED_TEACHER_EMAIL`, `SEED_TEACHER_PASSWORD` (ít nhất 12 ký tự) và `GEMINI_API_KEY` nếu có. Giữ `IMAGE_REGISTRY=ghcr.io/<chủ repo, viết thường>`.

Không in file ra màn hình khi có người khác nhìn, không chép vào chat hay issue. Sao lưu riêng các giá trị này (ví dụ trình quản lý mật khẩu): bản sao lưu CSDL không chứa chúng, và mất `POSTGRES_PASSWORD` thì phải đặt lại mật khẩu trong PostgreSQL.

**Checklist**
- [ ] `sudo stat -c '%a %U' /opt/toeic/.env.production` cho `600 root`.
- [ ] `sudo grep -cE '^(DOMAIN|IMAGE_REGISTRY|POSTGRES_PASSWORD|DATABASE_URL|JWT_SECRET|SEED_TEACHER_EMAIL|SEED_TEACHER_PASSWORD)=.+' /opt/toeic/.env.production` cho `7`.

## 9. Image trên GitHub Container Registry
Workflow `deploy.yml` đẩy image lên `ghcr.io/<chủ repo>/tp-backend` và `tp-frontend` bằng `GITHUB_TOKEN`, không cần secret nào. Package mới tạo ở chế độ private; máy EC2 kéo image không đăng nhập, nên sau lần đẩy đầu tiên phải chuyển hai package sang public (mã nguồn repo đã public, image không chứa secret).

GitHub → trang cá nhân → **Packages** → `tp-backend` → **Package settings** → **Change visibility** → **Public**; làm tương tự với `tp-frontend`.

**Checklist**
- [ ] Trên máy: `sudo docker pull ghcr.io/<chủ repo>/tp-backend:<tag>` chạy được, không báo `denied`.

## 10. Deploy
Lần đầu, đưa mã nguồn trên máy về `master` mới nhất để có bản `remote-deploy.sh` hiện tại: `sudo git -C /opt/toeic pull`. Các bước deploy, quay lại bản cũ và xử lý lỗi ở `deploy/README.md`. Tóm tắt:
1. Push tag `v*` (ví dụ `v1.1`); workflow Deploy chạy CI rồi đẩy image.
2. Workflow xanh thì trên máy: `sudo /opt/toeic/deploy/remote-deploy.sh v1.1`.
3. Kiểm tra theo `docs/PRODUCTION_CHECKLIST.md`.

**Checklist**
- [ ] `curl -I http://$DOMAIN` trả 308 sang `https://`; `curl -I https://$DOMAIN` trả 200 với chứng chỉ hợp lệ.

## 11. Sao lưu
Hai lớp: (i) `pg_dump` hằng ngày trên máy, giữ 14 ngày, khôi phục nhanh khi dữ liệu bị xóa nhầm; (ii) snapshot EBS hằng ngày của cả ổ đĩa, nằm ngoài máy, dùng khi mất máy hoặc hỏng ổ. Snapshot chụp sau giờ `pg_dump` nên luôn chứa bản dump mới nhất.

### 11.1. pg_dump hằng ngày bằng systemd timer
`deploy/systemd/toeic-backup.service` chạy `backup.sh` một lần (`Type=oneshot`); `toeic-backup.timer` gọi service này lúc 02:30 giờ Việt Nam (19:30 UTC), lùi ngẫu nhiên tối đa 10 phút; `Persistent=true` cho chạy bù nếu máy tắt đúng giờ chạy. Bản sao lưu ở `/var/backups/luyenthitoeic`, quyền 600.
```bash
cd /opt/toeic
sudo cp deploy/systemd/toeic-backup.service deploy/systemd/toeic-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now toeic-backup.timer
sudo systemctl start toeic-backup.service      # chạy ngay một lần để thử
```

### 11.2. Snapshot EBS bằng Amazon Data Lifecycle Manager
**Console:** EC2 → **Elastic Block Store** → **Lifecycle Manager** → **Create lifecycle policy** → **EBS snapshot policy** → Target resource types **Instance**, target tag `Name` = `toeic-prod` → IAM role **Default role** (Console tự tạo `AWSDataLifecycleManagerDefaultRole`) → Schedule: Frequency **Daily**, Every **24 hours**, Starting at **21:00 UTC** (04:00 giờ Việt Nam, sau bản `pg_dump`), Retention type **Count**, giữ **7** → **Create policy**.

Snapshot chụp khi máy đang chạy, ở trạng thái nhất quán như khi mất điện đột ngột (crash-consistent); PostgreSQL tự phục hồi từ WAL khi khởi động trên ổ tạo từ snapshot, và bản `pg_dump` trong snapshot là đường dự phòng.

**Khôi phục từ snapshot** (khi mất máy hoặc hỏng ổ): EC2 → **Snapshots** → chọn bản cần dùng → **Actions** → **Create volume from snapshot** (cùng Availability Zone với máy), dừng máy, tách ổ gốc cũ, gắn ổ mới làm `/dev/sda1`, bật máy. Hoặc **Create image from snapshot** rồi tạo máy mới từ image đó và gắn lại Elastic IP.

### 11.3. Thử khôi phục vào một CSDL tạm
Bản sao lưu chưa từng khôi phục thử thì chưa thể tin là dùng được. `deploy/restore.sh` có chế độ khôi phục vào CSDL tạm trong cùng container postgres: không dừng backend, không đụng CSDL `toeic`. Sau khi khôi phục, script in số dòng của các bảng chính ở bản khôi phục cạnh số dòng ở CSDL thật. Nên làm mỗi tháng một lần.
```bash
cd /opt/toeic
sudo ls -t /var/backups/luyenthitoeic | head -n 3       # chọn bản mới nhất
sudo deploy/restore.sh /var/backups/luyenthitoeic/toeic-<ngày>_<giờ>.dump --target-db toeic_restore_test --drop-after
```
Khôi phục thật (ghi đè CSDL `toeic`, dừng backend trong lúc khôi phục, hỏi xác nhận): `sudo deploy/restore.sh /var/backups/luyenthitoeic/<file>`.

**Checklist**
- [ ] `systemctl list-timers toeic-backup.timer` có thời điểm chạy tiếp theo; `systemctl status toeic-backup.service` của lần chạy gần nhất là `status=0/SUCCESS`; `journalctl -u toeic-backup.service -n 20` có dòng "Đã sao lưu".
- [ ] `restore.sh ... --target-db toeic_restore_test --drop-after` chạy xong, số dòng hợp lý.
- [ ] Sau một ngày: EC2 → **Snapshots** có snapshot do Lifecycle Manager tạo (tag `aws:dlm:lifecycle-policy-id`); sau 8 ngày chỉ còn 7 bản.

## 12. Giám sát
- **Trang còn chạy không:** `.github/workflows/uptime.yml` gọi `https://$DOMAIN/api/health` mỗi 30 phút, thử lại 3 lần, yêu cầu `"database":"up"`. Lần nào không đạt, job thất bại và GitHub gửi email cho người đã bật lịch (chủ repo; xem Settings → Notifications → Actions). Tên miền lấy từ biến repo `DOMAIN` nếu có, mặc định `luyenthitoeic.click`. GitHub tắt lịch sau 60 ngày repo không có hoạt động; khi đó bật lại ở trang Actions.
- **Máy hỏng phần cứng:** EC2 mặc định tự phục hồi (simplified automatic recovery) với loại máy hỗ trợ, chuyển máy sang phần cứng khác và giữ Elastic IP, ổ EBS.
- **Log:** mỗi container giữ log trên máy, tối đa 3 file 10 MB (`/etc/docker/daemon.json`). Xem bằng `sudo docker compose -f docker-compose.prod.yml --env-file .env.production logs --tail 100 backend`. Log deploy ở `/var/log/toeic-deploy.log`, log sao lưu trong journald.
- **Chưa có:** cảnh báo CPU cao, đĩa gần đầy, bộ nhớ thấp. Kiểm tra tay bằng `df -h /`, `free -m` và `deploy/check-host.sh` khi vào máy.

**Checklist**
- [ ] Chạy tay workflow "Kiểm tra production" ở trang Actions: job xanh.

## 13. Kiểm tra tổng thể sau khi dựng
Sau lần deploy đầu tiên, chạy toàn bộ `docs/PRODUCTION_CHECKLIST.md`. Thêm các mục hạ tầng:
- [ ] Từ máy cá nhân (IP quản trị): `nmap -Pn -p 22,80,443,3001,3002,5432 $EIP` (hoặc `nc -vz -w 5`) chỉ thấy 22, 80, 443 mở.
- [ ] Từ một mạng khác (ví dụ phát 4G từ điện thoại): cổng 22 hết thời gian chờ.
- [ ] Billing → **Bills** sau vài ngày: chỉ có các mục trong "Chi phí dự kiến".

## Chi phí dự kiến
Chỉ liệt kê các mục có tính phí, không ghi giá vì giá thay đổi theo thời gian và theo region. Trước khi dựng, kiểm tra bảng giá hiện hành cho region `ap-southeast-2` và ước tính bằng AWS Pricing Calculator; sau khi dựng, theo dõi bằng Budgets (mục 1.3) và Cost Explorer.
- **EC2** `t3.small`: tính theo giờ chạy. Máy ở trạng thái dừng không tính phí máy nhưng vẫn tính phí ổ đĩa và IP. Với `CpuCredits=standard` không có phí CPU vượt mức.
- **EBS** gp3: tính theo dung lượng mỗi tháng, kể cả khi máy dừng. **Snapshot EBS**: tính theo dung lượng thực lưu; các snapshot sau chỉ lưu phần thay đổi.
- **Địa chỉ IPv4 công khai và Elastic IP**: tính theo giờ cho mọi IPv4 công khai, kể cả khi đang gắn vào máy; Elastic IP không gắn vào máy nào vẫn bị tính.
- **Dữ liệu ra Internet** từ EC2: tính theo GB vượt mức miễn phí.
- Không tính phí: Data Lifecycle Manager (chỉ tính snapshot), IAM, hai ngân sách Budgets đầu tiên, GitHub Container Registry cho package public, GitHub Actions cho repo public (kiểm tra lại điều kiện hiện hành).

## Dọn dẹp
Xóa theo thứ tự dưới đây để không còn tài nguyên tính phí. Trước khi xóa, tải bản sao lưu mới nhất về máy cá nhân nếu cần giữ dữ liệu (Termius SFTP, hoặc `scp ubuntu@$EIP:/var/backups/luyenthitoeic/<file> .` sau khi `sudo cp` file sang thư mục của `ubuntu` và `chown`).
1. **Dừng ứng dụng:** trên máy, `cd /opt/toeic && sudo systemctl disable --now toeic-backup.timer && sudo docker compose -f docker-compose.prod.yml --env-file .env.production down`.
2. **GitHub:** tắt workflow "Kiểm tra production" và "Deploy" ở trang Actions.
3. **DNS:** xóa bản ghi A trỏ về `EIP` (tránh tên miền trỏ vào IP mà người khác có thể nhận lại sau này).
4. **Lifecycle Manager:** xóa policy; EC2 → **Snapshots** → xóa các snapshot của `toeic-prod`.
5. **EC2:** `aws ec2 terminate-instances --region $REGION --instance-ids $INSTANCE_ID`. Ổ EBS gốc xóa theo vì `DeleteOnTermination=true`; kiểm tra **Volumes** không còn gì của `toeic-prod`.
6. **Elastic IP:** `aws ec2 release-address --region $REGION --allocation-id $ALLOC_ID`.
7. **Security group và key pair:** `aws ec2 delete-security-group --region $REGION --group-id $SG_ID` (sau khi máy đã terminate); `aws ec2 delete-key-pair --region $REGION --key-name toeic-termius`, rồi xóa khóa `toeic-termius` và host `toeic-prod` trong Termius.
8. **Budgets:** giữ lại nếu tài khoản còn dùng; nếu không, xóa `toeic-5usd` và `toeic-10usd`.
9. **Kiểm tra cuối:** Billing → **Bills** tháng sau không còn dòng phí nào; nếu còn, tìm tài nguyên bằng **Tag Editor** (lọc tag `Name=toeic-prod`).
