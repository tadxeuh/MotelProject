# SheetProjMotel · Hướng dẫn AI

Trả lời bằng tiếng Việt. Repository là nguồn xác nhận trạng thái dự án; không dựa riêng vào lịch sử chat hoặc trí nhớ AI.

## Quyền và ranh giới
- Product Owner quyết định nghiệp vụ, scope, chi phí, nghiệm thu, merge và production release.
- PM lập product brief, quản lý roadmap/rủi ro, review plan và prompt; không tự biến khuyến nghị thành quyết định đã duyệt.
- Codex/AI Engineer discovery repository, lập implementation plan dựa trên code thật và triển khai theo plan đã duyệt.
- Không tự build, push, deploy, gửi tin, thay dữ liệu thật hoặc merge ngoài nhiệm vụ được giao.
- Chỉ review thì không sửa. Planning-only không sửa application code, migration hoặc dữ liệu.
- Khi có mâu thuẫn nghiệp vụ, tiền, quyền hoặc scope, ghi finding và dừng phần bị ảnh hưởng; không tự suy diễn.

## Khởi động mỗi task/conversation mới
1. Xác nhận repository, branch, HEAD SHA và working tree. Không reset/ghi đè thay đổi chưa rõ chủ sở hữu.
2. Đọc bàn giao hiện hành trong `log.md`; kiểm tra GitHub PR/CI nếu trạng thái mới nhất ảnh hưởng task.
3. Xác định MT và mục tiêu. Chạy `node tools/brief.mjs <MT>`; dùng `--impact` khi đổi phần dùng chung, `--resume` khi phục hồi task, `--short` khi tra nhanh.
4. Đọc skill liên quan trong `.agents/skills/` và chỉ các tài liệu cần thiết.
5. Báo baseline, phạm vi, quyền được cấp và blocker trước khi thay đổi.
6. Nếu branch/SHA khác baseline hoặc bàn giao, báo khác biệt và đánh giá tác động trước khi tiếp tục.

## Skill và workflow
- Plan: `motel-plan` + `.agents/workflows/PROJECT-GOVERNANCE.md`.
- Implement: `motel-implement`.
- Independent review: `motel-review`.
- Ponytail chỉ khi được yêu cầu; không cài Graphify mặc định.

## Nguồn chuẩn
- MT/T/bàn giao: `log.md`; mục tiêu và R: `PRD.md`; F: `flows.md`; UI: `ui-ux.md`.
- ERD, tiền, chỉ số: `database.md`; transaction/RPC: `architecture.md`; quyền: `security.md`.
- Roadmap/decision: `MASTER-ROADMAP.md`, `PRODUCT-DECISIONS.md`; code facts: `IMPLEMENTATION-BASELINE.md`.
- Tài liệu không chứng minh code đã tồn tại. Nếu tài liệu và implementation khác nhau, ghi discrepancy. Với tiền/quyền, không tự quyết.

## Quy trình
Planning: Product brief → Codex discovery & implementation plan → technical review → PM review → Product Owner approval.
Build: approved plan → build prompt → prompt review → PO authorization → implementation → local quality gate → independent review → PR/CI → PO merge.
Không gộp planning và build trong một prompt nếu chưa được giao rõ.

## Delivery
Một milestone, một branch, một PR. Không đẩy thẳng main, không tự nghiệm thu. Báo SHA, thay đổi, test có bằng chứng, CI đúng SHA, giới hạn và bước tiếp. Sau thay đổi milestone, cập nhật đúng dòng bàn giao trong log.md.
