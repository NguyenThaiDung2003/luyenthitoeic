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

## Bản nháp Markdown cũ
`bao-cao-do-an.md` là bản nháp viết trước khi có template. Nội dung sẽ được chuyển dần sang LaTeX theo `MAPPING.md`; số liệu trong đó đo ngày 2026-11-01 và cần đo lại.
