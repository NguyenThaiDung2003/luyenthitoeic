# Hướng dẫn dựng hạ tầng AWS

Tài liệu này hướng dẫn tự dựng hạ tầng cho bản production: một máy EC2 chạy `docker-compose.prod.yml`, image lấy từ ECR, secret lấy từ SSM Parameter Store, GitHub Actions deploy qua OIDC. Mỗi bước có cách làm trên giao diện web (Console) và lệnh AWS CLI tương đương; chọn một trong hai. Mọi lệnh do người quản trị tự chạy. Phần sao lưu S3 và giám sát CloudWatch nằm ở mục 10 trở đi (bổ sung ở C5); quy trình deploy tự động ở `deploy/README.md` (C4).

```
GitHub Actions ──OIDC──▶ IAM GitHubDeployRole ──push──▶ ECR (tp-backend, tp-frontend)
       └──ssm:SendCommand──▶ EC2 t3.small (Ubuntu 26.04, Elastic IP)
                                ├─ IAM role toeic-ec2-role: pull ECR, đọc /toeic/prod/*, ghi S3
                                ├─ deploy/fetch-env.sh ──▶ SSM Parameter Store /toeic/prod/*
                                └─ docker compose: caddy :80/:443 → frontend → backend → postgres
Người dùng ──DNS A──▶ Elastic IP
```

| File | Vai trò |
|---|---|
| `deploy/aws/ecr-lifecycle.json` | Lifecycle ECR: giữ 10 image gần nhất |
| `deploy/aws/ec2-trust.json`, `deploy/aws/ec2-policy.json` | Trust policy và quyền tối thiểu của role EC2 |
| `deploy/aws/github-trust.json`, `deploy/aws/github-deploy-policy.json` | Trust policy OIDC và quyền của `GitHubDeployRole` |
| `deploy/aws/user-data.sh` | Cài Docker, compose plugin, AWS CLI, swap, lấy mã nguồn |
| `deploy/fetch-env.sh` | Chạy trên EC2: đọc SSM thành `.env.production` quyền 600 |

## 0. Quy ước
- Region: `ap-southeast-1` (Singapore). Mọi lệnh CLI dưới đây ghi rõ `--region`, trừ IAM (dịch vụ toàn cục) và Budgets (chỉ chạy ở `us-east-1`).
- Chỗ `<...>` là giá trị cần thay. Các lệnh CLI chạy trong bash (Linux, macOS, Git Bash hoặc WSL) từ thư mục gốc repo, sau khi đặt các biến sau:
  ```bash
  export AWS_PROFILE=toeic-admin
  export REGION=ap-southeast-1
  export ACCOUNT_ID=<12 chữ số>          # sau bước 1: aws sts get-caller-identity --query Account --output text
  export DOMAIN=toeic.example.com
  export BUCKET=toeic-backup-$ACCOUNT_ID # tên bucket sao lưu, tạo ở mục 10
  export REPO=NguyenThaiDung2003/luyenthitoeic
  export ALERT_EMAIL=<email nhận cảnh báo>
  ```
- Các file policy chứa chỗ trống `<ACCOUNT_ID>`, `<BUCKET>`, `<INSTANCE_ID>`. Hàm sau điền giá trị, ghi ra `deploy/aws/filled/` (đã có trong `.gitignore`) và in đường dẫn tương đối để dùng với `file://`. Đường dẫn tương đối chạy được cả trong Git Bash trên Windows, nơi `aws.exe` không hiểu `/tmp`:
  ```bash
  fill() { mkdir -p deploy/aws/filled; sed -e "s/<ACCOUNT_ID>/$ACCOUNT_ID/g" -e "s/<BUCKET>/$BUCKET/g" -e "s/<INSTANCE_ID>/${INSTANCE_ID:-}/g" "deploy/aws/$1" > "deploy/aws/filled/$1"; echo "deploy/aws/filled/$1"; }
  ```
- Cài AWS CLI v2 trên máy cá nhân theo hướng dẫn chính thức của AWS, và Session Manager plugin (cần ở bước 4.6).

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
Hai ngân sách theo tháng, 5 USD và 10 USD. Mỗi ngân sách gửi email khi chi phí thực tế vượt mức và khi chi phí dự báo cuối tháng vượt mức. Budgets chỉ cảnh báo, không tự dừng tài nguyên.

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
- [ ] `aws sts get-caller-identity --profile toeic-admin` in ARN dạng `arn:aws:iam::<ACCOUNT_ID>:user/toeic-admin`.
- [ ] `toeic-admin` đã có MFA.
- [ ] `aws budgets describe-budgets --region us-east-1 --account-id $ACCOUNT_ID --query 'Budgets[].BudgetName'` có `toeic-5usd`, `toeic-10usd`.

## 2. ECR: hai repository image
Repository `tp-backend` và `tp-frontend`, quét lỗ hổng khi đẩy image lên (`scanOnPush`), lifecycle chỉ giữ 10 image gần nhất. Tag để chế độ MUTABLE: nếu đặt IMMUTABLE, chạy lại deploy cho cùng một tag git sẽ bị từ chối khi đẩy image.

Lifecycle policy (`deploy/aws/ecr-lifecycle.json`):
```json
{
  "rules": [
    {
      "rulePriority": 1,
      "description": "Chi giu 10 image gan nhat",
      "selection": {
        "tagStatus": "any",
        "countType": "imageCountMoreThan",
        "countNumber": 10
      },
      "action": { "type": "expire" }
    }
  ]
}
```

**Console:** Amazon ECR → **Private registry** → **Repositories** → **Create repository** → tên `tp-backend`, Image tag mutability **Mutable**, Encryption AES-256 → tạo. Mở repository → **Edit** (hoặc Actions → Edit) → bật **Scan on push**. Mục **Lifecycle policy** → **Create rule** → Rule priority 1, Image status **Any**, Match criteria **Image count more than** `10` → lưu. Lặp lại với `tp-frontend`.

**CLI:**
```bash
for repo in tp-backend tp-frontend; do
  aws ecr create-repository --region "$REGION" --repository-name "$repo" \
    --image-tag-mutability MUTABLE \
    --image-scanning-configuration scanOnPush=true \
    --encryption-configuration encryptionType=AES256
  aws ecr put-lifecycle-policy --region "$REGION" --repository-name "$repo" \
    --lifecycle-policy-text file://deploy/aws/ecr-lifecycle.json
done
```

**Checklist**
- [ ] `aws ecr describe-repositories --region $REGION --query 'repositories[].[repositoryName,imageScanningConfiguration.scanOnPush]' --output table` có hai repository, cột thứ hai `True`.
- [ ] `aws ecr get-lifecycle-policy --region $REGION --repository-name tp-backend` trả về policy ở trên (tương tự cho `tp-frontend`).
- [ ] Ghi lại `ECR_REGISTRY=$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com` để dùng ở bước 5.

## 3. IAM role cho EC2
Role `toeic-ec2-role` gắn vào máy qua instance profile `toeic-ec2-profile`, nên trên máy không có khóa AWS nào; AWS CLI tự lấy thông tin xác thực tạm thời từ metadata. Gồm:
- policy có sẵn `AmazonSSMManagedInstanceCore`: để SSM Agent đăng ký máy, dùng Session Manager (thay SSH) và Run Command (C4 deploy bằng `ssm:SendCommand`);
- policy tự viết `toeic-ec2-policy`, chỉ cấp những quyền máy thật sự cần:
  - `ecr:GetAuthorizationToken` trên `*`: API này không hỗ trợ giới hạn theo resource; chỉ dùng để lấy mật khẩu đăng nhập registry;
  - kéo image (`BatchGetImage`, `GetDownloadUrlForLayer`, `BatchCheckLayerAvailability`) chỉ trên hai repository; không có quyền đẩy hay xóa image;
  - đọc tham số `GetParametersByPath`, `GetParameters`, `GetParameter` chỉ dưới `/toeic/prod`; ARN `parameter/toeic/prod` (không có `/*`) cần cho `GetParametersByPath`;
  - S3 chỉ trong tiền tố `db/` của bucket sao lưu: `PutObject` để `backup.sh` ghi bản sao lưu; `GetObject` và `ListBucket` (lọc theo tiền tố `db/`) để `restore.sh` tìm và tải bản sao lưu về khi khôi phục. Không có quyền xóa: bản cũ do lifecycle của bucket xóa, nên máy bị chiếm quyền cũng không xóa được bản sao lưu;
  - không cần `kms:Decrypt` vì SecureString dùng khóa mặc định `aws/ssm`; nếu đổi sang khóa KMS riêng thì thêm `kms:Decrypt` trên ARN của khóa đó.
- Quyền ghi CloudWatch Logs được thêm ở mục 11 (C5).

Trust policy (`deploy/aws/ec2-trust.json`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "ec2.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Permission policy (`deploy/aws/ec2-policy.json`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "EcrLogin",
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Sid": "EcrPull",
      "Effect": "Allow",
      "Action": [
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer",
        "ecr:BatchCheckLayerAvailability"
      ],
      "Resource": [
        "arn:aws:ecr:ap-southeast-1:<ACCOUNT_ID>:repository/tp-backend",
        "arn:aws:ecr:ap-southeast-1:<ACCOUNT_ID>:repository/tp-frontend"
      ]
    },
    {
      "Sid": "ReadProdParameters",
      "Effect": "Allow",
      "Action": [
        "ssm:GetParametersByPath",
        "ssm:GetParameters",
        "ssm:GetParameter"
      ],
      "Resource": [
        "arn:aws:ssm:ap-southeast-1:<ACCOUNT_ID>:parameter/toeic/prod",
        "arn:aws:ssm:ap-southeast-1:<ACCOUNT_ID>:parameter/toeic/prod/*"
      ]
    },
    {
      "Sid": "WriteAndReadBackups",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject"],
      "Resource": "arn:aws:s3:::<BUCKET>/db/*"
    },
    {
      "Sid": "ListBackups",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::<BUCKET>",
      "Condition": { "StringLike": { "s3:prefix": ["db/*"] } }
    }
  ]
}
```

**Console:**
1. IAM → **Roles** → **Create role** → Trusted entity **AWS service**, Use case **EC2** → **Next**.
2. Tìm và chọn `AmazonSSMManagedInstanceCore` → **Next** → tên `toeic-ec2-role` → **Create role**. Console tự tạo instance profile cùng tên `toeic-ec2-role`; khi đó ở bước 4 chọn tên này thay cho `toeic-ec2-profile`.
3. Mở role → **Add permissions** → **Create inline policy** → tab **JSON** → dán `ec2-policy.json` đã thay `<ACCOUNT_ID>`, `<BUCKET>` → tên `toeic-ec2-policy` → **Create policy**.

**CLI:**
```bash
aws iam create-role --role-name toeic-ec2-role --assume-role-policy-document file://deploy/aws/ec2-trust.json
aws iam attach-role-policy --role-name toeic-ec2-role --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam put-role-policy --role-name toeic-ec2-role --policy-name toeic-ec2-policy --policy-document "file://$(fill ec2-policy.json)"
aws iam create-instance-profile --instance-profile-name toeic-ec2-profile
aws iam add-role-to-instance-profile --instance-profile-name toeic-ec2-profile --role-name toeic-ec2-role
```

**Checklist**
- [ ] `aws iam list-attached-role-policies --role-name toeic-ec2-role` có `AmazonSSMManagedInstanceCore`.
- [ ] `aws iam get-role-policy --role-name toeic-ec2-role --policy-name toeic-ec2-policy` không còn chuỗi `<ACCOUNT_ID>` hay `<BUCKET>`.
- [ ] `aws iam get-instance-profile --instance-profile-name toeic-ec2-profile --query 'InstanceProfile.Roles[].RoleName'` có `toeic-ec2-role`.

## 4. EC2
### 4.1. Security group
Chỉ mở TCP 80 (để Caddy xin chứng chỉ và chuyển sang HTTPS) và TCP 443. Không mở cổng 22: quản trị bằng Session Manager, kết nối đi ra từ SSM Agent nên không cần cổng vào. Chiều ra giữ mặc định (cho phép tất cả) vì máy cần tới ECR, SSM, Let's Encrypt, kho gói Ubuntu, Docker và API Gemini. Muốn dùng HTTP/3 thì mở thêm UDP 443; không mở thì trình duyệt dùng HTTP/2.

**Console:** EC2 → **Security Groups** → **Create security group** → tên `toeic-web`, VPC mặc định → Inbound rules: **HTTP** từ `0.0.0.0/0` và `::/0`; **HTTPS** từ `0.0.0.0/0` và `::/0` → **Create**.

**CLI:**
```bash
VPC_ID=$(aws ec2 describe-vpcs --region "$REGION" --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
SG_ID=$(aws ec2 create-security-group --region "$REGION" --vpc-id "$VPC_ID" \
  --group-name toeic-web --description "TOEIC web: chi mo 80 va 443" --query GroupId --output text)
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" --ip-permissions \
  'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
  'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]'
echo "$SG_ID"
```

### 4.2. Chọn AMI và loại máy
- Loại máy: `t3.small` (2 vCPU, 2 GB RAM, x86_64). Image do GitHub Actions build cho `linux/amd64`, cùng kiến trúc.
- Nếu chọn `t4g.small` (Graviton, ARM): lấy AMI `arm64` (thay `amd64` trong đường dẫn dưới đây), và ở C4 đặt biến `ARCH=arm64` để build image cho `linux/arm64`; image amd64 không chạy được trên máy ARM.
- AMI: Ubuntu Server 26.04 LTS của Canonical. Lấy ID mới nhất qua tham số công khai thay vì chép tay:
  ```bash
  AMI_ID=$(aws ssm get-parameter --region "$REGION" \
    --name /aws/service/canonical/ubuntu/server/26.04/stable/current/amd64/hvm/ebs-gp3/ami-id \
    --query Parameter.Value --output text)
  echo "$AMI_ID"
  ```
  Nếu lệnh báo không có tham số, xem các đường dẫn hiện có bằng `aws ssm get-parameters-by-path --region $REGION --path /aws/service/canonical/ubuntu/server/26.04/stable/current/ --recursive --query 'Parameters[].Name'`.

### 4.3. Tạo máy
Cấu hình:
- ổ gốc gp3 25 GB, mã hóa, xóa cùng máy;
- bắt buộc IMDSv2 (`HttpTokens=required`) để chống lấy trộm thông tin xác thực của role qua lỗi SSRF;
- không gắn key pair (không SSH);
- `CpuCredits=standard`: mặc định t3 là `unlimited`, khi CPU cao kéo dài sẽ phát sinh phí; `standard` thì máy chậm lại thay vì tính thêm tiền;
- user data là `deploy/aws/user-data.sh`: cài Docker Engine và compose plugin từ kho của Docker, AWS CLI v2, cấu hình xoay vòng log của Docker, tạo swap 2 GB, `git clone` repo vào `/opt/toeic`. Log ở `/var/log/user-data.log`.

**Console:** EC2 → **Launch instances**:
1. Name `toeic-prod`; AMI **Ubuntu Server 26.04 LTS**, kiến trúc 64-bit (x86); Instance type `t3.small`.
2. Key pair: **Proceed without a key pair**.
3. Network settings → **Edit** → VPC mặc định, Auto-assign public IP **Enable**, **Select existing security group** → `toeic-web`.
4. Configure storage: `25` GiB, **gp3**; **Advanced** → Encrypted **Yes**, Delete on termination **Yes**.
5. Advanced details: IAM instance profile `toeic-ec2-profile` (hoặc `toeic-ec2-role` nếu tạo role trên Console); Metadata version **V2 only (token required)**; Credit specification **Standard**; User data: dán toàn bộ nội dung `deploy/aws/user-data.sh`.
6. **Launch instance**.

**CLI:**
```bash
INSTANCE_ID=$(aws ec2 run-instances --region "$REGION" \
  --image-id "$AMI_ID" --instance-type t3.small \
  --iam-instance-profile Name=toeic-ec2-profile \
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
Nếu `run-instances` báo instance profile không hợp lệ ngay sau bước 3, chờ khoảng 10 giây cho IAM lan truyền rồi chạy lại.

### 4.4. Elastic IP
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

### 4.5. Ghi lại các giá trị
`INSTANCE_ID` (dùng ở bước 7 và làm secret `EC2_INSTANCE_ID` ở C4), `SG_ID`, `ALLOC_ID`, `EIP`.

### 4.6. Vào máy bằng Session Manager
**Console:** EC2 → chọn `toeic-prod` → **Connect** → tab **Session Manager** → **Connect**.

**CLI** (cần Session Manager plugin trên máy cá nhân):
```bash
aws ssm start-session --region "$REGION" --target "$INSTANCE_ID"
```
Phiên đăng nhập bằng user `ssm-user`; dùng `sudo` cho các lệnh quản trị. Mã nguồn ở `/opt/toeic` thuộc root.

**Checklist**
- [ ] `aws ec2 describe-security-groups --region $REGION --group-ids $SG_ID --query 'SecurityGroups[0].IpPermissions[].[IpProtocol,FromPort]' --output text` chỉ có `tcp 80` và `tcp 443`.
- [ ] `aws ec2 describe-instances --region $REGION --instance-ids $INSTANCE_ID --query 'Reservations[0].Instances[0].[InstanceType,MetadataOptions.HttpTokens,IamInstanceProfile.Arn,KeyName]'` cho `t3.small`, `required`, ARN của instance profile, `None`.
- [ ] `aws ssm describe-instance-information --region $REGION --filters Key=InstanceIds,Values=$INSTANCE_ID --query 'InstanceInformationList[0].PingStatus'` trả `Online` (có thể mất vài phút sau khi máy chạy).
- [ ] Trong Session Manager: `sudo tail -n 5 /var/log/user-data.log` có dòng `xong user data`; `docker compose version`, `aws --version` chạy được; `swapon --show` có `/swapfile`; `ls /opt/toeic/docker-compose.prod.yml` tồn tại.
- [ ] Trong Session Manager: `aws sts get-caller-identity` trả ARN dạng `assumed-role/toeic-ec2-role/...` (máy dùng role, không có khóa).
- [ ] `aws ec2 describe-addresses --region $REGION --allocation-ids $ALLOC_ID --query 'Addresses[0].InstanceId'` trả `INSTANCE_ID`.

## 5. Secrets trong SSM Parameter Store
Mọi biến của `.env.production` (danh sách đầy đủ ở `deploy/.env.production.example`) lưu dưới `/toeic/prod/<TÊN_BIẾN>`. Tên biến là phần cuối của đường dẫn và phải viết hoa giống tên biến môi trường.

| Tham số | Loại | Ghi chú |
|---|---|---|
| `DATABASE_URL` | SecureString | `postgresql://toeic:<POSTGRES_PASSWORD>@postgres:5432/toeic`, mật khẩu phải trùng `POSTGRES_PASSWORD` |
| `POSTGRES_PASSWORD` | SecureString | `openssl rand -hex 24` |
| `JWT_SECRET` | SecureString | `openssl rand -hex 32` (ít nhất 32 ký tự) |
| `GEMINI_API_KEY` | SecureString | Khóa API của mô hình AI. Không có khóa thì bỏ qua tham số này (SSM không nhận giá trị rỗng); nhận xét sau bài khi đó dựng từ thống kê |
| `SEED_TEACHER_PASSWORD` | SecureString | Ít nhất 12 ký tự |
| `DOMAIN`, `ECR_REGISTRY`, `SEED_TEACHER_EMAIL` | String | Không phải bí mật nhưng bắt buộc |
| `GEMINI_MODEL`, `AI_FEEDBACK_DAILY_LIMIT`, `AUTH_RATE_LIMIT`, ... | String | Tùy chọn, chỉ tạo khi muốn đổi giá trị mặc định |

`IMAGE_TAG` không lưu ở SSM: script deploy (C4) truyền vào khi chạy `fetch-env.sh`. SecureString mã hóa bằng khóa KMS mặc định `aws/ssm`, không phát sinh phí KMS. Dùng bậc Standard (miễn phí, giá trị tối đa 4 KB).

Lưu ý: giá trị không được chứa dấu nháy đơn hoặc xuống dòng (`fetch-env.sh` sẽ từ chối). Không gõ secret trực tiếp trên dòng lệnh để tránh lọt vào lịch sử shell: sinh ngẫu nhiên bằng `openssl` như dưới đây, còn giá trị phải nhập tay thì đọc bằng `read -rs`.

**Console:** Systems Manager → **Parameter Store** → **Create parameter** → Name `/toeic/prod/JWT_SECRET`, Tier **Standard**, Type **SecureString**, KMS key `alias/aws/ssm` (mặc định), Value dán giá trị → **Create parameter**. Lặp lại cho từng dòng của bảng (loại String chọn Type **String**).

**CLI** (chạy trên máy cá nhân):
```bash
put() { aws ssm put-parameter --region "$REGION" --name "/toeic/prod/$1" --type "$2" --value "$3" --overwrite >/dev/null && echo "đã lưu /toeic/prod/$1"; }

PG_PASSWORD=$(openssl rand -hex 24)
put POSTGRES_PASSWORD SecureString "$PG_PASSWORD"
put DATABASE_URL      SecureString "postgresql://toeic:${PG_PASSWORD}@postgres:5432/toeic"
put JWT_SECRET        SecureString "$(openssl rand -hex 32)"
read -rs -p "Mật khẩu giáo viên đầu tiên (>= 12 ký tự): " V; echo; put SEED_TEACHER_PASSWORD SecureString "$V"
read -rs -p "Khóa API Gemini (Enter để bỏ qua): " V; echo; [[ -n "$V" ]] && put GEMINI_API_KEY SecureString "$V"
unset V PG_PASSWORD

put DOMAIN             String "$DOMAIN"
put ECR_REGISTRY       String "$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com"
put SEED_TEACHER_EMAIL String "<email giáo viên>"
```
Đổi một secret về sau: chạy lại `put` với `--overwrite` (đã có trong hàm), rồi deploy lại để máy đọc giá trị mới. Riêng `POSTGRES_PASSWORD` chỉ có tác dụng lúc tạo CSDL lần đầu; đổi sau đó phải đổi cả mật khẩu trong PostgreSQL bằng `ALTER USER`.

## 6. `deploy/fetch-env.sh` trên EC2
Script đọc mọi tham số dưới `/toeic/prod/` (giải mã SecureString), ghi thành `.env.production` ở `/opt/toeic` với quyền 600:
- đặt `umask 077` và ghi ra file tạm, kiểm tra đủ các biến bắt buộc của `docker-compose.prod.yml`, rồi mới thay file cũ; thiếu biến thì báo lỗi và giữ nguyên file cũ;
- mỗi giá trị bọc trong nháy đơn để compose không diễn giải `$` hay `#`; từ chối giá trị có nháy đơn hoặc nhiều dòng;
- `IMAGE_TAG` lấy từ biến môi trường nếu có, không thì giữ giá trị trong file cũ;
- không in giá trị nào ra màn hình.

Spec ban đầu ghi file đích là `.env`; dùng `.env.production` cho khớp với `docker-compose.prod.yml` (C2), `backup-db.sh`, `restore-db.sh` và tài liệu triển khai. Đổi bằng biến `ENV_FILE` nếu cần.

Chạy thử (trong Session Manager):
```bash
cd /opt/toeic
sudo git pull                 # lấy bản mới của script nếu repo đã cập nhật
sudo deploy/fetch-env.sh      # in: Đã ghi .env.production với N biến từ SSM
sudo ls -l .env.production    # -rw------- 1 root root ...
sudo docker compose -f docker-compose.prod.yml --env-file .env.production config --quiet && echo hợp lệ
```
Lệnh `config` báo thiếu `IMAGE_TAG` là bình thường ở lần đầu: tag được đặt khi deploy (C4). Có thể kiểm tra trước bằng `sudo IMAGE_TAG=thu deploy/fetch-env.sh`.

**Checklist**
- [ ] `aws ssm get-parameters-by-path --region $REGION --path /toeic/prod/ --query 'Parameters[].[Name,Type]' --output table` có đủ các tham số bắt buộc, đúng loại.
- [ ] Trên EC2, `sudo deploy/fetch-env.sh` không báo lỗi; `.env.production` có quyền `-rw-------`.
- [ ] `git -C /opt/toeic status --short` không liệt kê `.env.production` (đã bị `.gitignore` bỏ qua).

## 7. OIDC cho GitHub Actions
GitHub Actions xin token OIDC, đổi lấy thông tin xác thực tạm thời của `GitHubDeployRole`. Không có access key nào lưu trên GitHub.

### 7.1. Identity provider
**Console:** IAM → **Identity providers** → **Add provider** → **OpenID Connect** → Provider URL `https://token.actions.githubusercontent.com`, Audience `sts.amazonaws.com` → **Add provider**.

**CLI:**
```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com
```
AWS xác thực GitHub bằng danh sách CA tin cậy của mình nên không cần thumbprint. Bản CLI cũ bắt buộc `--thumbprint-list` thì cập nhật CLI.

### 7.2. Role `GitHubDeployRole`
**Điều kiện assume.** Token chỉ được chấp nhận khi `aud` là `sts.amazonaws.com` và `sub` thuộc repo `NguyenThaiDung2003/luyenthitoeic`, ở nhánh `master`, tag `v*`, hoặc environment `production`. Workflow deploy (C4) chạy trong environment `production`; khi job có environment, GitHub ghi `sub` dạng `repo:<REPO>:environment:production` chứ không theo nhánh hay tag. Vì vậy giới hạn "chỉ master hoặc tag `v*`" phải đặt thêm ở environment trên GitHub (bước 7.3). Hai lớp cộng lại: AWS chỉ tin đúng repo và environment, GitHub chỉ cho master và tag `v*` chạy trong environment đó.

Trust policy (`deploy/aws/github-trust.json`; nếu repo đổi tên hoặc chủ sở hữu thì sửa ba dòng `sub`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:NguyenThaiDung2003/luyenthitoeic:ref:refs/heads/master",
            "repo:NguyenThaiDung2003/luyenthitoeic:ref:refs/tags/v*",
            "repo:NguyenThaiDung2003/luyenthitoeic:environment:production"
          ]
        }
      }
    }
  ]
}
```

**Quyền.** Đẩy image lên đúng hai repository ECR (`BatchGetImage`, `GetDownloadUrlForLayer` cần khi đẩy để kiểm tra lớp và manifest đã có); `ssm:SendCommand` chỉ với document `AWS-RunShellScript` và chỉ tới máy `INSTANCE_ID`; đọc kết quả lệnh bằng `GetCommandInvocation`, `ListCommandInvocations` (hai API này không hỗ trợ giới hạn theo resource nên dùng `*`, chỉ đọc được kết quả, không chạy được gì). Không có quyền IAM, EC2 hay đọc Parameter Store: secret do máy tự đọc bằng role của nó.

Permission policy (`deploy/aws/github-deploy-policy.json`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "EcrLogin",
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Sid": "EcrPush",
      "Effect": "Allow",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:InitiateLayerUpload",
        "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload",
        "ecr:PutImage",
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer"
      ],
      "Resource": [
        "arn:aws:ecr:ap-southeast-1:<ACCOUNT_ID>:repository/tp-backend",
        "arn:aws:ecr:ap-southeast-1:<ACCOUNT_ID>:repository/tp-frontend"
      ]
    },
    {
      "Sid": "RunDeployScriptOnInstance",
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": [
        "arn:aws:ec2:ap-southeast-1:<ACCOUNT_ID>:instance/<INSTANCE_ID>",
        "arn:aws:ssm:ap-southeast-1::document/AWS-RunShellScript"
      ]
    },
    {
      "Sid": "ReadCommandResult",
      "Effect": "Allow",
      "Action": ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"],
      "Resource": "*"
    }
  ]
}
```

**Console:**
1. IAM → **Roles** → **Create role** → **Web identity** → Identity provider `token.actions.githubusercontent.com`, Audience `sts.amazonaws.com`, GitHub organization `NguyenThaiDung2003`, repository `luyenthitoeic` → **Next** → không chọn policy nào → tên `GitHubDeployRole` → **Create role**.
2. Mở role → tab **Trust relationships** → **Edit trust policy** → thay bằng `github-trust.json` đã điền `<ACCOUNT_ID>` → **Update policy**.
3. **Add permissions** → **Create inline policy** → **JSON** → dán `github-deploy-policy.json` đã điền `<ACCOUNT_ID>`, `<INSTANCE_ID>` → tên `github-deploy-policy` → **Create policy**.

**CLI** (cần `INSTANCE_ID` từ bước 4):
```bash
aws iam create-role --role-name GitHubDeployRole \
  --assume-role-policy-document "file://$(fill github-trust.json)" \
  --description "GitHub Actions deploy TOEIC qua OIDC"
aws iam put-role-policy --role-name GitHubDeployRole --policy-name github-deploy-policy \
  --policy-document "file://$(fill github-deploy-policy.json)"
aws iam get-role --role-name GitHubDeployRole --query Role.Arn --output text   # giá trị cho secret AWS_DEPLOY_ROLE_ARN (C4)
```

### 7.3. Environment `production` trên GitHub
**Giao diện:** repo → **Settings** → **Environments** → **New environment** `production` → **Deployment branches and tags** → **Selected branches and tags** → **Add deployment branch or tag rule**: Branch `master`; thêm rule Tag `v*`. Bước duyệt tay (**Required reviewers**), các secret và biến của workflow deploy: xem `deploy/README.md` mục 1.

**gh CLI** (tương đương):
```bash
gh api -X PUT "repos/$REPO/environments/production" --input - <<'JSON'
{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
gh api -X POST "repos/$REPO/environments/production/deployment-branch-policies" -f name=master -f type=branch
gh api -X POST "repos/$REPO/environments/production/deployment-branch-policies" -f name='v*' -f type=tag
```

**Checklist**
- [ ] `aws iam list-open-id-connect-providers` có ARN kết thúc bằng `token.actions.githubusercontent.com`.
- [ ] `aws iam get-role --role-name GitHubDeployRole --query 'Role.AssumeRolePolicyDocument'` có đúng ba giá trị `sub` của repo này, không có `*` đứng riêng.
- [ ] `aws iam get-role-policy --role-name GitHubDeployRole --policy-name github-deploy-policy` không còn `<INSTANCE_ID>`.
- [ ] `gh api repos/$REPO/environments/production/deployment-branch-policies --jq '.branch_policies[] | [.name,.type]'` có `master branch` và `v* tag`.
- [ ] Thử assume thật được làm ở C4 bằng một lần chạy workflow.

## 8. DNS
Trỏ bản ghi A của tên miền về Elastic IP. Caddy chỉ xin được chứng chỉ khi bản ghi này đã có hiệu lực và cổng 80 mở.

**Nhà đăng ký tên miền bất kỳ:** vào trang quản lý DNS → thêm bản ghi loại **A**, tên `@` (hoặc tên miền con, ví dụ `toeic`), giá trị `EIP`, TTL 300. Nếu có bản ghi **AAAA** cũ cho cùng tên thì xóa, vì máy không có IPv6.

**Route 53** (nếu tên miền có hosted zone ở Route 53). Console: Route 53 → **Hosted zones** → chọn zone → **Create record** → Record type **A**, Value `EIP`, TTL 300 → **Create records**. CLI:
```bash
ZONE_ID=$(aws route53 list-hosted-zones-by-name --dns-name "<tên miền gốc>." --query 'HostedZones[0].Id' --output text)
aws route53 change-resource-record-sets --hosted-zone-id "$ZONE_ID" --change-batch "{
  \"Changes\": [{ \"Action\": \"UPSERT\", \"ResourceRecordSet\": {
    \"Name\": \"$DOMAIN\", \"Type\": \"A\", \"TTL\": 300, \"ResourceRecords\": [{ \"Value\": \"$EIP\" }] } }] }"
```

**Checklist**
- [ ] `dig +short $DOMAIN` (hoặc `nslookup $DOMAIN`) trả đúng `EIP`, kiểm tra từ một mạng khác nếu được.
- [ ] Sau lần deploy đầu tiên (C4): `curl -I http://$DOMAIN` trả 308 sang `https://`, `curl -I https://$DOMAIN` trả 200 với chứng chỉ hợp lệ.

## 9. Kiểm tra tổng thể sau khi dựng
- [ ] Từ máy cá nhân: `nc -vz -w 5 $EIP 22` và `nc -vz -w 5 $EIP 5432` đều thất bại (hết thời gian chờ); `nc -vz -w 5 $EIP 443` kết nối được sau khi Caddy chạy. Có `nmap` thì `nmap -Pn -p 22,80,443,3001,3002,5432 $EIP` chỉ thấy 80 và 443 mở.
- [ ] IAM → **Access analyzer** (nếu bật) không báo role nào cho phép truy cập từ ngoài tài khoản, trừ `GitHubDeployRole` với nguồn là OIDC provider.
- [ ] Billing → **Bills** sau vài ngày: chỉ có các dịch vụ trong mục "Chi phí dự kiến".

## 10. Sao lưu lên S3
Bổ sung ở C5. Bucket dùng tên `$BUCKET`; role EC2 ở bước 3 đã có quyền ghi và đọc tiền tố `db/` của bucket này.

## 11. Log và cảnh báo trên CloudWatch
Bổ sung ở C5.

## Chi phí dự kiến
Chỉ liệt kê các dịch vụ có tính phí trong cấu hình này, không ghi giá vì giá thay đổi theo thời gian và theo region. Trước khi dựng, kiểm tra bảng giá hiện hành của từng dịch vụ cho region `ap-southeast-1` và ước tính bằng AWS Pricing Calculator; sau khi dựng, theo dõi bằng Budgets ở bước 1.3 và Cost Explorer.
- **EC2** `t3.small`: tính theo giờ chạy. Máy ở trạng thái dừng không tính phí máy nhưng vẫn tính phí ổ đĩa và IP. Với `CpuCredits=standard` không có phí CPU vượt mức.
- **EBS** gp3 25 GB: tính theo dung lượng mỗi tháng, kể cả khi máy dừng; snapshot (nếu tạo) tính riêng.
- **Địa chỉ IPv4 công khai và Elastic IP**: tính theo giờ cho mọi IPv4 công khai, kể cả khi đang gắn vào máy; Elastic IP không gắn vào máy nào vẫn bị tính.
- **ECR**: dung lượng image lưu trữ (lifecycle giữ 10 image mỗi repository để giới hạn phần này); quét `scanOnPush` cơ bản.
- **Dữ liệu ra Internet** (data transfer out) từ EC2 và ECR: tính theo GB vượt mức miễn phí.
- **S3** (C5): dung lượng bản sao lưu, số request; lifecycle xóa bản cũ sau 14 ngày.
- **CloudWatch** (C5): dung lượng log nhập vào và lưu trữ, số alarm; **SNS**: email thông báo.
- **Route 53** (nếu dùng): hosted zone theo tháng và số truy vấn; phí đăng ký hoặc gia hạn tên miền nếu mua qua AWS.
- **Parameter Store**: bậc Standard không tính phí; bậc Advanced hoặc gọi API với thông lượng cao thì có tính phí. **KMS**: khóa mặc định `aws/ssm` không tính phí lưu khóa; khóa riêng thì có.
- Không tính phí: IAM, OIDC provider, Session Manager, Run Command trên máy EC2, hai ngân sách Budgets đầu tiên (kiểm tra lại điều kiện miễn phí hiện hành).

## Dọn dẹp
Xóa theo thứ tự dưới đây để không còn tài nguyên tính phí và không bị lỗi phụ thuộc. Trước khi xóa, sao lưu CSDL lần cuối về máy cá nhân nếu cần giữ dữ liệu.
1. **Dừng ứng dụng và sao lưu:** trong Session Manager, `cd /opt/toeic && sudo deploy/backup-db.sh`, tải bản sao lưu về (`aws s3 cp` sau C5), rồi `sudo docker compose -f docker-compose.prod.yml --env-file .env.production down`.
2. **GitHub:** tắt workflow deploy hoặc xóa secret `AWS_DEPLOY_ROLE_ARN` để không còn lần deploy nào chạy.
3. **DNS:** xóa bản ghi A trỏ về `EIP` (tránh tên miền trỏ vào IP mà người khác có thể nhận lại sau này).
4. **EC2:** `aws ec2 terminate-instances --region $REGION --instance-ids $INSTANCE_ID`, rồi `aws ec2 wait instance-terminated ...`. Ổ EBS gốc xóa theo vì `DeleteOnTermination=true`; kiểm tra **Volumes** và **Snapshots** không còn gì của `toeic-prod`.
5. **Elastic IP:** `aws ec2 release-address --region $REGION --allocation-id $ALLOC_ID` (Elastic IP không gắn vẫn bị tính phí).
6. **Security group:** `aws ec2 delete-security-group --region $REGION --group-id $SG_ID` (chỉ xóa được sau khi máy đã terminate).
7. **ECR:** `aws ecr delete-repository --region $REGION --repository-name tp-backend --force` và tương tự `tp-frontend` (`--force` xóa luôn image bên trong).
8. **Parameter Store:** `aws ssm get-parameters-by-path --region $REGION --path /toeic/prod/ --query 'Parameters[].Name' --output text | xargs -n 10 aws ssm delete-parameters --region $REGION --names`.
9. **S3, CloudWatch, SNS** (C5): làm rỗng rồi xóa bucket (`aws s3 rb s3://$BUCKET --force`; nếu bật versioning thì phải xóa cả các phiên bản cũ), xóa log group, alarm, SNS topic.
10. **IAM:** `aws iam remove-role-from-instance-profile --instance-profile-name toeic-ec2-profile --role-name toeic-ec2-role`; `aws iam delete-instance-profile --instance-profile-name toeic-ec2-profile`; xóa inline policy rồi role: `aws iam delete-role-policy --role-name toeic-ec2-role --policy-name toeic-ec2-policy`, `aws iam detach-role-policy --role-name toeic-ec2-role --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore`, `aws iam delete-role --role-name toeic-ec2-role`; `aws iam delete-role-policy --role-name GitHubDeployRole --policy-name github-deploy-policy`, `aws iam delete-role --role-name GitHubDeployRole`; cuối cùng `aws iam delete-open-id-connect-provider --open-id-connect-provider-arn arn:aws:iam::$ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com`.
11. **Budgets:** giữ lại để tiếp tục nhận cảnh báo nếu tài khoản còn dùng; nếu không, `aws budgets delete-budget --region us-east-1 --account-id $ACCOUNT_ID --budget-name toeic-5usd` (và `toeic-10usd`).
12. **Kiểm tra cuối:** Billing → **Bills** tháng sau không còn dòng phí nào của các dịch vụ trên; nếu còn, tìm tài nguyên bằng **Tag Editor** (lọc tag `Name=toeic-prod`) hoặc **Resource Explorer**.
