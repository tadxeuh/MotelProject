# SheetProjMotel · Hướng dẫn AI

Trả lời tiếng Việt. Chỉ review thì không sửa. Không tự build, push, deploy, gửi tin hay thay dữ liệu thật ngoài nhiệm vụ.

## Chọn ngữ cảnh

- Chỉ mở skill liên quan trong `.agents/skills/`. Lập hoặc chỉnh kế hoạch dùng `motel-plan`, triển khai hoặc sửa lỗi dùng `motel-implement`, rà soát độc lập dùng `motel-review`. Ponytail chỉ khi được yêu cầu. Không cài Graphify mặc định.
- Việc mới chạy `node tools/brief.mjs MT-04` với mã tương ứng. Bỏ mã để tìm việc. Thiếu Node tra `log.md`. Việc riêng của kit đi từ công cụ và test.
- Chọn một chế độ đủ dùng. `--short` tra mã, `--resume` thêm gợi ý và bàn giao, `--impact` xem phụ thuộc khi đổi phần chung rồi kiểm tra nơi gọi.
- Tái dùng ngữ cảnh còn đúng. Khi phục hồi, đối chiếu yêu cầu mới nhất, nhánh/HEAD, diff và bàn giao. Chỉ đọc phần thiếu, đổi hoặc mâu thuẫn. Không nạp cả repo, lịch sử chat, PDF cũ hay dữ liệu khách.

## Nguồn chuẩn

- MT, T và bàn giao trong `log.md`. Phạm vi, Q và R trong `PRD.md`. F trong `flows.md`, tương tác trong `ui-ux.md`.
- Tiền, ERD và 10 quyết định trong `database.md`, giao dịch trong `architecture.md` §3. Đọc mục S của `security.md` trước thay đổi quyền, tiền hoặc tệp. Nêu mâu thuẫn về tiền hoặc quyền trước khi quyết định.

## Bàn giao

Implement → Verify → Self-review → PR → Owner review. Một MT, một nhánh, một PR. Khi được phép push, sửa tiếp trên cùng PR. Không đẩy thẳng main hay tự nghiệm thu.

Báo ngắn kết quả, bằng chứng local và CI theo SHA, giới hạn, bước tiếp. Sau thay đổi MT có ý nghĩa, thay một dòng bàn giao hiện hành trong `log.md`. Bỏ qua hỏi đáp.
