---
name: motel-implement
description: "Dùng khi được yêu cầu triển khai hoặc sửa một tính năng SheetProjMotel có phạm vi rõ, từ mobile UI tới Supabase và SQL."
---
# Một lát cắt có thể kiểm chứng

1. Đọc brief, diff và đường đi hiện tại của dữ liệu. Đối chiếu hợp đồng mục 3 của architecture.md nếu có thay đổi server. Xác định nguồn lỗi trước khi sửa.
2. Với giao diện, xử lý tải, trống, lỗi, thử lại và thành công. Giữ số nhập khi lưu lỗi. Kiểm tra thao tác trên màn hình hẹp và điều hướng bằng bàn phím.
3. Với dữ liệu, nêu ràng buộc, quyền gọi và hành vi khi gửi lại. Dùng migration mới nếu cần, mô tả phục hồi. Không ghép nhiều lần ghi độc lập cho một giao dịch nguyên tử.
4. Chạy kiểm tra hẹp nhất có giá trị dựa vào script thực sự có trong repo. Nếu thay đổi phần dùng chung, mở rộng sang ca hồi quy bị ảnh hưởng. Không cài môi trường chỉ để vượt qua việc thiếu source.
5. So diff lần cuối. Ghi mã T, kết quả thực, lỗi còn mở và hướng tiếp tục. Không gắn trạng thái triển khai khi mới chạy cục bộ.
6. Theo quy trình PR trong AGENTS.md, chạy các kiểm tra của CI và tự rà diff trước khi mở hoặc cập nhật PR. Nêu phạm vi, kết quả cục bộ, bằng chứng giao diện nếu có và giới hạn. Không commit ảnh hay báo cáo sinh tự động. Kiểm tra CI theo SHA mới nhất và chờ chủ duyệt.
