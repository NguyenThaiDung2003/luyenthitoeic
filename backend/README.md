# Backend

API NestJS của hệ thống, chạy ở http://localhost:3001/api. Cách chạy toàn bộ dự án và cách kiểm thử ở [README gốc](../README.md).

```bash
npm run dev           # chạy ở chế độ theo dõi thay đổi
npm test              # test đơn vị và e2e, cần PostgreSQL và TEST_DATABASE_URL
npm run test:cov      # test kèm đo độ phủ
npm run lint          # oxlint
npm run build         # biên dịch ra dist/
npm run seed          # tạo danh mục chủ đề và tài khoản giáo viên
```

Biến môi trường: xem `.env.example`. Các script dữ liệu, đánh giá AI, đo tải và báo cáo nằm trong `scripts/`, gọi bằng các lệnh `npm run` khai báo trong `package.json`.
