# SheetProjMotel · Hướng dẫn AI

Trả lời tiếng Việt. Tôn trọng yêu cầu hiện tại. Chỉ review thì không code. Không tự build, push, deploy, gửi tin hoặc thay dữ liệu thật ngoài nhiệm vụ.

1. Chọn một MT trong log.md. Đã biết mã thì chạy thẳng `node tools/brief.mjs MT-04` với mã cần làm. Không có Node thì tra dòng MT và các mã được dẫn. Chỉ tra nhanh dùng --short, thay đổi dùng chung xem --impact và nơi gọi thực tế.
2. Mở đúng mục liên quan dựa vào dòng Gợi ý trong brief. Với yêu cầu hẹp, không đọc lại nội dung vừa trích. PRD.md giữ phạm vi và Q. database.md giữ 10 quyết định, ERD và số tiền. flows.md giữ các bước. ui-ux.md giữ tương tác. architecture.md mục 3 giữ giao dịch. Đọc các mục S tương ứng trong security.md trước thay đổi. Không nạp toàn repo, PDF cũ, lịch sử chat hay dữ liệu khách. Nếu mâu thuẫn ảnh hưởng tiền hoặc quyền, nêu rõ trước khi tự suy diễn.
3. Chọn một quy trình trong .agents/skills khi cần. motel-plan cho kế hoạch, motel-review cho đánh giá, motel-implement khi được giao code. Ponytail chỉ khi yêu cầu. Không cài Graphify mặc định.
4. Xem diff trước khi sửa. Tái dùng code hiện có, tránh thêm phụ thuộc không cần thiết. Dự án mới không cần V2. Sửa V2 cần source thật. Không hardcode giá, mã phòng hay fixture. Giữ giao dịch, phân quyền và chống lặp.
5. Thử ca T liên quan và nhánh lỗi. Thay đổi kit chạy --check và node --test tools/brief.test.mjs. Không đánh dấu app đạt từ kiểm tra tài liệu. Cập nhật một dòng bàn giao MT trong log.md sau thay đổi có ý nghĩa, bỏ qua hỏi đáp. Báo kết quả, bằng chứng, giới hạn và bước kế ngắn gọn.

6. Implement → Verify → Self-review → PR → Owner review. Mỗi MT dùng một nhánh tính năng và một PR vào main. Khi được phép push, cập nhật các bản sửa trên cùng nhánh và PR. Không đẩy thẳng main hoặc tự nghiệm thu.
