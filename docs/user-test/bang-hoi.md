# Bảng hỏi sau buổi thử

Dán đúng các câu dưới đây vào Google Form, giữ nguyên thứ tự và **mã ở đầu tiêu đề** (`S1.`, `A1.`, `M1.`...). Script `npm run user-test:report` nhận cột theo mã này. Có thể sửa câu chữ phía sau mã, nhưng không dùng dấu chấm phẩy `;` trong tiêu đề, vì script dò ký tự phân cách của CSV từ dòng tiêu đề.

## Đoạn mô tả đầu form

> Cảm ơn bạn đã dùng thử hệ thống luyện thi TOEIC Reading. Bảng hỏi gồm 16 câu, mất khoảng 5 phút. Form không thu thập email, họ tên hay bất kỳ thông tin cá nhân nào; câu trả lời chỉ dùng để tổng hợp số liệu cho đồ án tốt nghiệp. Không có câu trả lời đúng hay sai, hãy chọn theo cảm nhận thật của bạn.

## Cài đặt form

- Phần "Cài đặt → Câu trả lời": **tắt** "Thu thập địa chỉ email", **tắt** "Giới hạn 1 câu trả lời" (tùy chọn này bắt đăng nhập Google và ghi lại tài khoản).
- 14 câu thang điểm dùng loại câu hỏi **"Phạm vi tuyến tính"** từ 1 đến 5, nhãn 1 = "Hoàn toàn không đồng ý", 5 = "Hoàn toàn đồng ý", bật **"Bắt buộc"**.
- 2 câu mở dùng loại **"Đoạn"**, không bắt buộc.
- Không thêm câu hỏi về tên, tuổi, trường, lớp, số điện thoại.

## Phần 1. Mức độ dễ sử dụng (thang SUS)

Đoạn mô tả phần: "Với mỗi câu, chọn mức độ bạn đồng ý, từ 1 (hoàn toàn không đồng ý) đến 5 (hoàn toàn đồng ý). 'Hệ thống' là trang luyện thi bạn vừa dùng. Hãy trả lời nhanh theo cảm nhận đầu tiên."

| Tiêu đề câu hỏi |
|---|
| S1. Tôi nghĩ rằng tôi muốn sử dụng hệ thống này thường xuyên. |
| S2. Tôi thấy hệ thống phức tạp một cách không cần thiết. |
| S3. Tôi thấy hệ thống dễ sử dụng. |
| S4. Tôi nghĩ rằng tôi cần sự hỗ trợ của người có chuyên môn kỹ thuật để có thể sử dụng hệ thống này. |
| S5. Tôi thấy các chức năng trong hệ thống được kết hợp tốt với nhau. |
| S6. Tôi thấy hệ thống có quá nhiều điểm không nhất quán. |
| S7. Tôi nghĩ rằng hầu hết mọi người sẽ học cách sử dụng hệ thống này rất nhanh. |
| S8. Tôi thấy hệ thống rất rườm rà và khó thao tác. |
| S9. Tôi cảm thấy rất tự tin khi sử dụng hệ thống. |
| S10. Tôi cần học nhiều thứ trước khi có thể bắt đầu sử dụng hệ thống này. |

Đây là 10 câu của thang SUS (System Usability Scale) gốc của John Brooke, dịch sang tiếng Việt, giữ đúng thứ tự và chiều câu: câu lẻ mang ý tích cực, câu chẵn mang ý tiêu cực. Không đảo thứ tự, không đổi chiều câu, vì công thức tính điểm dựa vào đó.

## Phần 2. Giải thích và nhận xét của AI

Đoạn mô tả phần: "Các câu sau hỏi về phần 'Giải thích bằng AI' cho từng câu hỏi và phần 'Nhận xét của AI' ở trang kết quả."

| Tiêu đề câu hỏi |
|---|
| A1. Lời giải thích của AI giúp tôi hiểu vì sao đáp án đúng và vì sao các phương án khác sai. |
| A2. Lời giải thích của AI chính xác, không mâu thuẫn với đáp án. |
| A3. Nhận xét của AI sau bài làm phản ánh đúng điểm mạnh và điểm yếu của tôi. |
| A4. Nhận xét và gợi ý ôn tập giúp tôi biết nên ôn gì tiếp theo. |

## Phần 3. Ý kiến thêm (không bắt buộc)

| Tiêu đề câu hỏi |
|---|
| M1. Điều bạn thấy hữu ích nhất khi dùng hệ thống là gì? |
| M2. Điều gì cần cải thiện, nhất là ở phần giải thích và nhận xét của AI? |

Nhắc người tham gia không ghi tên, email hay thông tin nhận dạng vào hai câu mở.
