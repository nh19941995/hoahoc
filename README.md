# Góc ôn tập

Web luyện trắc nghiệm Hóa đại cương, Xác suất thống kê và Hóa sinh. Giao diện tự điều chỉnh theo điện thoại/máy tính và chế độ sáng/tối của thiết bị. Tiến độ được lưu trong trình duyệt bằng localStorage.

## Chạy và cập nhật

Phục vụ thư mục này qua HTTP (ví dụ GitHub Pages). Nếu mở trực tiếp `index.html` từ ổ đĩa, cần nạp môn bằng chức năng chọn file JSON vì trình duyệt giới hạn đọc file cục bộ.

Mỗi môn nằm trong `mon-hoc/`; khai báo tên file trong `mon-hoc/danh-sach.json`. Các câu hỏi hỗ trợ `id`, `q`, `options`, `answer`, `tags`, `explain` và `sourceNo` (số câu gốc, nếu có).

## Bộ Hóa sinh

Nguồn đề: `gửi sinh viên tham khảo. bản sửa 15.11.2026. Test_Hoa_sinh_2026.xlsx`, sheet `Hóa sinh. tham khảo `, 300 câu. Nội dung câu hỏi và thứ tự các phương án được giữ nguyên, chỉ bỏ khoảng trắng đầu/cuối.

- 299 câu có đáp án tham khảo và giải thích, chia thành 6 phần theo thứ tự đề.
- Câu 2, 36, 55, 143 và 218 dùng đáp án bổ sung do người cung cấp bộ đề gửi, đánh dấu `answerOrigin: "user-provided"`. Phần giải thích ghi rõ giới hạn và những điểm chưa đối chiếu được với giáo trình; riêng câu 36 có lưu ý về cơ chế màu phân sơ sinh.
- Câu 121 nằm trong `reviewQuestions`, ghi “Xem giáo trình” và không chấm điểm vì chưa thấy phương án phù hợp.
- `sourceNo` và `sourceRow` cho phép tra ngược số STT và dòng Excel.
- Đáp án được biên soạn để ôn tập, không phải đáp án chính thức của giảng viên. Nguồn đối chiếu nằm trong `references` và hiển thị trên giao diện môn học.

Khi có đáp án xác nhận cho một câu cần đối chiếu, chuyển nguyên đối tượng vào `chapters[].questions`, thêm `answer` và cập nhật giải thích. Giữ nguyên `id` và `sourceNo` để không làm lệch tiến độ người học.
