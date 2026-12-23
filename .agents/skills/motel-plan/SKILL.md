---
name: motel-plan
description: "Dùng cho SheetProjMotel khi lập hoặc tinh chỉnh kế hoạch, phân tích yêu cầu mới, tách task hoặc rà phạm vi trước khi viết code."
---
# Từ yêu cầu tới một việc có thể kiểm tra

1. Dùng brief còn đúng hoặc tra mã tính năng cũ trong flows.md. Chọn kết quả nhỏ nhất kiểm tra được và chỉ ra phụ thuộc. Khi tinh chỉnh chỉ nêu phần đổi, tác động và tiêu chí bị ảnh hưởng. Giữ quyết định đã duyệt.
2. Xác định người dùng, đầu vào, thay đổi trạng thái, tác động tới tiền và quyền, kết quả quan sát được. Tách quy tắc đã duyệt khỏi giả định.
3. Nếu chưa có quyết định ảnh hưởng dữ liệu thật, ghi Q và phương án thử độc lập. Không mở lại Q1 chỉ vì phát sinh một màn hình.
4. Trả phiếu ngắn gồm MT, mục tiêu, phạm vi loại trừ, file có thể đổi, điều kiện nghiệm thu và mã T. Với yêu cầu thay đổi tài liệu, cập nhật nguồn chính và liên kết, chạy kiểm tra bộ tài liệu. Với câu hỏi, không sửa file.

Ví dụ MT-01 chỉ cần phân biệt lỗi tải, kỳ rỗng và dữ liệu có thật. Không gộp chuyển DB vào việc này.
