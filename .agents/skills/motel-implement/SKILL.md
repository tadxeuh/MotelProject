---
name: motel-implement
description: "Dùng khi triển khai hoặc sửa lỗi SheetProjMotel, kể cả xử lý finding trên PR hiện có."
---
# Một lát cắt có thể kiểm chứng

1. Xem diff trước khi sửa. Từ yêu cầu hoặc finding, lần theo nơi gọi đến nguồn lỗi. Với bản sửa, tái hiện bằng ca hẹp, thêm kiểm thử hồi quy và giới hạn diff. Không lập lại kế hoạch đã duyệt.
2. Tái dùng code, tránh thêm phụ thuộc. Build mới không cần V2, sửa V2 cần source thật. Không hardcode giá, mã phòng hoặc fixture trong nghiệp vụ hay UI.
3. Giao diện cần tải, trống, lỗi, thử lại và thành công. Giữ số nhập khi lỗi. Kiểm tra màn hình hẹp và bàn phím. Với server đối chiếu hợp đồng giao dịch, ràng buộc DB, quyền và chống lặp khi gửi lại.
4. Trong lúc sửa chạy test hẹp nhất, mở rộng theo ảnh hưởng. Đổi kit chạy `node tools/brief.mjs --check` và `node --test tools/brief.test.mjs`. Trước nghiệm thu kiểm tra đủ ca T, nhánh lỗi và bộ kiểm tra CI hiện hành. Báo phần chưa chạy, không suy kết quả app từ tài liệu.
5. Tự rà toàn bộ diff của nhiệm vụ, bỏ thay đổi thừa. PR ghi phạm vi, test, bằng chứng UI nếu có và giới hạn. Không commit ảnh hoặc báo cáo sinh tự động. Kiểm tra CI đúng SHA mới nhất, không ghi đã triển khai từ kết quả cục bộ.
