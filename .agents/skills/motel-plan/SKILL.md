---
name: motel-plan
description: "Dùng cho SheetProjMotel khi lập product brief, phân tích yêu cầu, tách task hoặc chuẩn bị đầu vào cho implementation plan."
---
# Từ yêu cầu tới kế hoạch có thể kiểm chứng

1. Dùng brief còn đúng hoặc tra mã tính năng trong flows.md. Chọn kết quả nhỏ nhất kiểm tra được, nêu phụ thuộc và giữ quyết định đã duyệt.
2. Xác định người dùng, đầu vào, thay đổi trạng thái, tác động tới tiền/quyền/dữ liệu và kết quả quan sát được. Tách approved rules, assumptions và open decisions.
3. PM/Product Owner cung cấp product brief: objective, in-scope, out-of-scope, business constraints, acceptance intent và quyền được cấp.
4. Với implementation plan file-by-file, AI Engineer/Codex phải discovery repository thực tế trước và là người lập plan. Không suy đoán danh sách file, RPC, migration hoặc caller từ tài liệu thiết kế.
5. Plan do Codex lập phải phân biệt existing/modify/create/remove; chỉ ra file/function/migration/test cụ thể; dependencies; transaction/data impact; security; regression; rollback; effort tương đối; blockers và evidence.
6. Technical review kiểm tra tính khả thi. PM review scope, dependency, rủi ro tài chính/dữ liệu/quyền, tiến độ và khả năng nghiệm thu. Product Owner quyết định business rules và phê duyệt cuối.
7. Nếu chưa có quyết định ảnh hưởng dữ liệu thật, ghi rõ blocker và phương án. Không tự mở lại quyết định đã duyệt.
8. Trả product brief ngắn gồm MT, mục tiêu, scope, non-goals, dependencies, acceptance intent và mã T. Không thay Codex viết implementation plan chi tiết khi task yêu cầu Codex discovery.
9. Với yêu cầu thay đổi tài liệu, cập nhật nguồn chuẩn và liên kết, chạy kiểm tra bộ tài liệu. Với câu hỏi, không sửa file.

Không gộp discovery/planning và build trong một task nếu Product Owner chưa cấp quyền rõ ràng.
