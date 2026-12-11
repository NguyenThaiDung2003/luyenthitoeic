# Báo cáo đồ án tốt nghiệp

**Đề tài:** Hệ thống luyện thi TOEIC Reading có AI giải thích và gợi ý ôn tập

Báo cáo viết bằng LaTeX theo template của trường. Quy tắc viết nằm ở mục "Quy tắc viết báo cáo" trong `CLAUDE.md`.

## Cấu trúc
| Đường dẫn | Nội dung |
|---|---|
| `DoAn.tex` | File gốc, chép từ template; chỗ khác template có comment `THÊM`, `SỬA`, `TẮT SO VỚI TEMPLATE` |
| `Bia.tex`, `Bia_lot.tex` | Trang bìa và bìa lót |
| `Chuong/1_Gioi_thieu.tex` … `6_Ket_luan.tex` | Sáu chương, tên file và cách nạp (`\subfile`) giữ như template |
| `Chuong/0_2_Loi_cam_on.tex`, `0_3_Tom_tat_noi_dung.tex`, `0_4_Tom_tat_noi_dung_English.tex` | Phần đầu |
| `Chuong/Phu_luc_B.tex` | Phụ lục đặc tả use case |
| `Tu_viet_tat.tex` | Danh mục thuật ngữ và từ viết tắt |
| `Danh_sach_tai_lieu_tham_khao.bib` | Tài liệu tham khảo, kiểu IEEE |
| `Hinhve/` | Hình vẽ |
| `template/` | Template gốc của trường, chỉ để tham chiếu, không sửa |
| `MAPPING.md` | Ánh xạ bản nháp Markdown sang template, mục còn thiếu, mâu thuẫn |

## Biên dịch
```bash
cd report
latexmk -pdf DoAn.tex
```
Mỗi file trong `Chuong/` cũng biên dịch riêng được. Trang đầu bản PDF in số `\todo` còn lại và danh sách của chúng. Trang này phải xóa trước khi nộp.

## Hình vẽ
Các sơ đồ UML viết bằng PlantUML, mỗi hình có file `.puml` (để sửa) và `.png` (để chèn) cùng tên trong `Hinhve/`. Sau khi sửa `.puml`, xuất lại PNG bằng Docker (image chính thức đã kèm Graphviz), chạy từ thư mục gốc repo:

```bash
docker run --rm -v "$(pwd)/report/Hinhve:/data" plantuml/plantuml -tpng -charset UTF-8 "/data/*.puml"
```

Trên Git Bash của Windows thêm `MSYS_NO_PATHCONV=1` trước lệnh và dùng `$(pwd -W)` thay cho `$(pwd)`.

| File | Nội dung |
|---|---|
| `usecase_tong_quat` | Use case tổng quát, hai tác nhân Học viên và Giáo viên |
| `usecase_lam_bai_thi` | Phân rã "Làm bài thi" |
| `usecase_quan_ly_cau_hoi_va_de_thi` | Phân rã "Quản lý câu hỏi và đề thi" |
| `usecase_xem_ket_qua_va_on_tap` | Phân rã "Xem kết quả và ôn tập" |
| `hoat_dong_luyen_de_on_tap` | Hoạt động: luyện đề, xem lỗi, nhận giải thích, ôn tập |
| `goi_kien_truc_tang` | Gói theo tầng: giao diện, API, nghiệp vụ, truy cập dữ liệu, dịch vụ ngoài |
| `lop_chi_tiet` | Lớp `AttemptsService`, `RecommendationsService`, `AiService`, `AuthService` |
| `trinh_tu_nop_bai` | Trình tự nộp bài và chấm điểm, có khóa dòng `SELECT ... FOR UPDATE` |
| `trinh_tu_xem_giai_thich` | Trình tự xem giải thích AI đã duyệt |
| `trinh_tu_dang_nhap` | Trình tự đăng nhập, JWT trong cookie HttpOnly |
| `erd` | ERD đủ 13 bảng, khóa, ràng buộc, hành vi khi xóa |

Ảnh thiết kế chép từ `design/<màn hình>/screen.png`, không có file nguồn `.puml` (dùng ở mục 4.2.1, ghi rõ là bản thiết kế):

| File | Nguồn |
|---|---|
| `thiet_ke_phong_thi.png` | `design/phong-thi-truc-tuyen` |
| `thiet_ke_ket_qua.png` | `design/ket-qua-bai-thi-toeic` |
| `thiet_ke_giai_thich_ai.png` | `design/giai-thich-ai-panel-phan-tich-cau-sai` |
| `thiet_ke_thong_ke.png` | `design/thong-ke-diem-yeu-va-on-tap-goi-y` |

## Bản nháp Markdown cũ
`bao-cao-do-an.md` là bản nháp viết trước khi có template. Nội dung sẽ được chuyển dần sang LaTeX theo `MAPPING.md`; số liệu trong đó đo ngày 2026-11-01 và cần đo lại.
