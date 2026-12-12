# Đo hiệu năng

| Tệp | Vai trò |
|---|---|
| `load-test.js` | Kịch bản k6: lưu nháp 20 và 50 người, nộp bài 20 người, API thống kê |
| `server.example.json` | Mẫu cấu hình máy chủ; chép thành `server.json` và điền trước khi xuất báo cáo |
| `perf-data.json` | Dữ liệu và token do `npm run perf:setup` sinh ra; không đưa lên git |
| `summary.json` | Kết quả thô do k6 xuất (`--summary-export`) |

Các bước chạy ở `docs/DEPLOYMENT.md`, mục 2.8. Kết quả: `docs/perf-results.md`, `report/tables/perf.tex`.
