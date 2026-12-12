# Frontend

Ứng dụng Next.js của hệ thống, chạy ở http://localhost:3002. Mọi lời gọi `/api` được chuyển tiếp sang backend theo `BACKEND_URL`. Cách chạy toàn bộ dự án và cách kiểm thử ở [README gốc](../README.md).

```bash
npm run dev           # chạy máy chủ phát triển ở cổng 3002
npm test              # test thành phần giao diện
npm run test:cov      # test kèm đo độ phủ
npm run lint          # ESLint
npm run build         # build production
```
