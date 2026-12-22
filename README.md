# SheetProjMotel · Repo Kit 1.0

Quản lý một nhà trọ theo tháng trên điện thoại. Bộ tài liệu gốc đã rà soát theo database 0.9. Chưa có ứng dụng, migration, môi trường thật hay triển khai tự động.

## Đưa lên GitHub

1. Tạo repo riêng tư trống. Giải nén và đặt nội dung trực tiếp ở gốc. Nếu đã có repo, xem diff và giữ ghi chú riêng.
2. Mở thư mục trong VS Code hoặc GitHub Desktop. Kiểm tra cả .agents/, .env.example, .gitignore và draft.md trống. Không đưa ZIP, bản Sheet, tệp khách hoặc khóa thật vào Git.
3. Kiểm tra bên dưới nếu có Node 22 hoặc 24. Commit gợi ý `docs: establish SheetProjMotel v1.0 baseline`. Đẩy lên nhánh chính và kiểm tra README cùng các thư mục ẩn.

## Mở đúng phần

| Nhu cầu | Tài liệu |
|---|---|
| Tổng quan | [Kiến trúc một trang](architecture-essential.md) · [PRD và stack](PRD.md) |
| Trải nghiệm | [Luồng F00–07](flows.md) · [UI mobile](ui-ux.md) |
| Logic và ERD | [Database mục 2, ba sơ đồ Mermaid](database.md) · [RPC và phục hồi](architecture.md) · [Quyền](security.md) |
| Tiến độ | [10 đầu việc và 36 ca dự kiến](log.md) · [Nháp](draft.md) |
| AI | [Hướng dẫn](AGENTS.md) · [Đánh giá và công cụ tùy chọn](evals.md) |

## Kết quả rà soát ngày 22/12/2026

- Giữ React, Vite, TypeScript và Supabase. Quyết định hosting trước khi deploy theo điều kiện trong PRD. Không có chi phí dịch vụ phát sinh từ bộ tài liệu.
- Dùng một bản ERD duy nhất trong database.md. Đọc lịch mẫu đầu file trước khi sửa tiền, mục 6 cho quyết toán và mục 9 cho chuyển B. Các ví dụ UI cũ chỉ minh họa.
- MT-00 đã rà soát. T01–T36 là ca nghiệm thu tương lai. Các mục cần xác minh trước vận hành nằm trong log.md và database.md mục 10.
- Khi đổi phiên AI, gửi mã việc và mục tiêu. AI dùng AGENTS.md, brief và dòng bàn giao trong log.md để tiếp tục. Không cần gửi lại toàn bộ lịch sử.

## Kiểm tra tài liệu

Không cần npm install, tài khoản, API key hay kết nối mạng.

```sh
node tools/brief.mjs --check
node --test tools/brief.test.mjs
```

## Giao việc sau khi chủ quyết định build

Dùng `node tools/brief.mjs` để xem danh sách. Đã biết mã thì chạy thẳng `node tools/brief.mjs MT-01`. Thêm `--short` nếu chỉ cần định hướng hoặc `--impact` nếu đổi quy tắc dùng chung. Không cần chạy cả ba. Chỉ lưu thay đổi trạng thái trong log.md.

Gợi ý nhiệm vụ đầu tiên khi đã sẵn sàng

> MT-01. Khởi tạo ứng dụng mới theo Q1 và làm Dashboard chủ bằng dữ liệu giả trên 360/390 px. Kiểm tra T01–02. Không dùng dữ liệu thật, không deploy. Ghi rõ phần mô phỏng và những gì đã thử.

D01 là triệu chứng của prototype V2. Repo này không chứa mã V2. Việc tái hiện lỗi cũ tách khỏi triển khai mới.
