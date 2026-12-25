---
name: motel-implement
description: "Dùng khi triển khai hoặc sửa lỗi SheetProjMotel, kể cả xử lý finding trên PR hiện có."
---
# Một lát cắt có thể kiểm chứng

1. Xem diff trước khi sửa. Từ yêu cầu hoặc finding, lần theo nơi gọi đến nguồn lỗi. Với bản sửa, tái hiện bằng ca hẹp, thêm kiểm thử hồi quy và giới hạn diff. Không lập lại kế hoạch đã duyệt.
2. Tái dùng code, tránh thêm phụ thuộc. Build mới không cần V2, sửa V2 cần source thật. Không hardcode giá, mã phòng hoặc fixture trong nghiệp vụ hay UI.
3. Giao diện cần tải, trống, lỗi, thử lại và thành công. Giữ số nhập khi lỗi. Kiểm tra màn hình hẹp và bàn phím. Với server đối chiếu hợp đồng giao dịch, ràng buộc DB, quyền và chống lặp khi gửi lại.
4. Ưu tiên kiểm thử cục bộ. Triển khai và sửa trong workspace, chạy các test bị ảnh hưởng trong lúc làm. Trước khi push để bàn giao, chạy đầy đủ bộ hồi quy hiện hành, gồm ca T và nhánh lỗi. Đổi kit chạy `node tools/brief.mjs --check` và `node --test tools/brief.test.mjs`.
5. Tự rà toàn bộ diff, bỏ thay đổi thừa. Khi được phép push, gộp các thay đổi liên quan vào một lần push nếu khả thi. Mỗi milestone dùng một PR. PR ghi phạm vi, kết quả test, bằng chứng UI nếu có và giới hạn. Không commit ảnh hoặc báo cáo sinh tự động.
6. Dùng GitHub CI để xác minh độc lập cuối cùng trên SHA bàn giao. Nếu môi trường cục bộ thiếu khả năng chạy test tích hợp bắt buộc, chạy phần đó trên CI và ghi rõ giới hạn. Khi CI lỗi, chỉ đọc log và mã liên quan rồi sửa trong workspace. Không bỏ qua hoặc nới test để CI đạt. Báo riêng phần đã chạy cục bộ, kết quả CI và phần chưa xác minh.
