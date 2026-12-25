# SheetProjMotel · MotelProject

Ứng dụng quản lý một nhà trọ theo tháng, mobile-first. Repository hiện chứa ứng dụng React/Vite, Supabase migrations/RPC, tests và tài liệu sản phẩm.

## Bắt đầu ở task/conversation mới
1. Đọc [AGENTS.md](AGENTS.md).
2. Xác nhận branch, HEAD, working tree và bàn giao trong [log.md](log.md).
3. Chạy `node tools/brief.mjs <MT>`.
4. Đọc [Project Governance](.agents/workflows/PROJECT-GOVERNANCE.md) và skill liên quan.
5. Không build nếu chưa có implementation plan được duyệt và nhiệm vụ build rõ ràng.

## Tài liệu chuẩn
| Nhu cầu | Tài liệu |
|---|---|
| Product | [PRD](PRD.md), [flows](flows.md) |
| Architecture/data/security | [architecture](architecture.md), [database](database.md), [security](security.md) |
| UX | [ui-ux](ui-ux.md) |
| Roadmap/decisions | [MASTER-ROADMAP](MASTER-ROADMAP.md), [PRODUCT-DECISIONS](PRODUCT-DECISIONS.md) |
| Implementation facts | [IMPLEMENTATION-BASELINE](IMPLEMENTATION-BASELINE.md) |
| Progress/tests | [log](log.md) |

## Stack và quality
React, Vite, TypeScript, TanStack Query, Supabase PostgreSQL/Auth, Vitest, Playwright, GitHub Actions. Xem package.json để biết scripts hiện hành.

```sh
node tools/brief.mjs --check
node --test tools/brief.test.mjs
```

Một milestone, một branch, một PR. Local-first Quality Gate trước push; CI phải kiểm tra trên đúng SHA. Không commit dữ liệu khách, secrets, Sheet gốc hoặc artifacts tự sinh. Merge không đồng nghĩa deploy hay cutover.

MT-03 đã merge qua PR #4 tại `3c8f72c3e5de608b738c0e7abc7268aaa12f61ea`. Chưa có xác nhận production deployment hoặc go-live.
