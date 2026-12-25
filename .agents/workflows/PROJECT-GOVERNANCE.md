# Project Governance · SheetProjMotel

## Roles
- Product Owner: quyết định nghiệp vụ, scope, chi phí, acceptance, merge và production release.
- PM: product brief, roadmap, dependencies, risk, plan/prompt review; chỉ đưa khuyến nghị.
- Codex/AI Engineer: repository discovery, implementation plan, code và tests.
- Independent Reviewer: review dựa trên evidence; không tự sửa khi chỉ được giao review.

## Startup / context recovery
1. Xác nhận repo, branch, HEAD, working tree và mục tiêu task.
2. Đọc bàn giao hiện hành trong log.md.
3. Chạy node tools/brief.mjs <MT>; dùng --resume khi phục hồi, --impact khi thay phần dùng chung.
4. Đọc đúng skill và tài liệu nguồn.
5. So baseline thực tế với baseline trong task; báo khác biệt trước khi hành động.
6. Không reset hoặc ghi đè thay đổi chưa rõ chủ sở hữu.

## Planning
1. PM/PO cung cấp product brief: mục tiêu, user, scope, non-goals, business constraints, acceptance intent.
2. Codex tự discovery repository và lập implementation plan dựa trên code, migrations, callers, tests thực tế.
3. Plan ghi rõ existing/modify/create/remove, file/function, dependencies, tests, migration, rollback, assumptions và effort tương đối.
4. Technical reviewer kiểm tra thiết kế và bằng chứng.
5. PM review scope, dependencies, financial/security/data risks, QA và vận hành.
6. PO quyết định business blockers và phê duyệt plan.
PM không viết thay Codex file-by-file implementation plan.

## Build prompt
Sau khi plan được PO duyệt, tạo build prompt bám sát plan. Review prompt về baseline, scope, file map, sequence, acceptance, restrictions, quality gate và stop conditions. PO cấp quyền build. Không gộp discovery/planning với build nếu chưa được giao rõ.

## Implementation
Dùng motel-implement. Xem diff, truy caller, tái sử dụng code, thêm regression. Server là nguồn quyết định cho tiền, quyền và transaction. Không báo success trước server confirmation. Không làm yếu test. Local-first quality gate, self-review toàn diff, một milestone/branch/PR.

## Independent review
Dùng motel-review. Finding gồm severity, file/function, reproduction, expected/actual, impact và verification. Sai tiền, lộ dữ liệu, mất lịch sử hoặc transaction không nguyên tử là blocker. Không ghi pass nếu thiếu evidence.

## Delivery / production
Local tests → self-review → PR → CI trên đúng SHA → independent review → PO merge.
Production cần hosting/cost approval, Auth/RLS/Storage review, secrets safety, backup/restore drill, monitoring/runbook, migration reconciliation, rollback và explicit go-live approval.
Merge không đồng nghĩa deploy; deploy không đồng nghĩa cutover.

## Stop conditions
Dừng phần bị ảnh hưởng khi business rule thiếu/mâu thuẫn, baseline khác dự kiến, scope mở rộng, destructive migration/production data access cần duyệt, không bảo toàn invoice/payment/audit history, hoặc test quan trọng không thể xác minh.
