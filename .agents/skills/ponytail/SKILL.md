---
name: ponytail
description: "Bật khi người dùng gọi $ponytail hoặc yêu cầu cắt phức tạp, giảm phụ thuộc, thu gọn diff cho SheetProjMotel. Áp dụng trong nhiệm vụ hiện tại."
license: MIT
---
# Ponytail cho SheetProjMotel

Bản chuyển soạn từ [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail/blob/c01848810e995f356b91dfcf5d1d24fa8c5dda67/skills/ponytail/SKILL.md). Giữ LICENSE cùng thư mục. Bản này chỉ chạy theo yêu cầu, không giữ trạng thái qua task, không dùng hook hoặc plugin.

## Chọn cách nhỏ nhất vẫn đủ nghiệp vụ

- Xác định kết quả nhìn thấy, mã MT và điều người dùng loại trừ. Nếu chỉ review thì dừng ở đề xuất.
- Kiểm tra nơi gọi, test và ảnh hưởng dữ liệu. Ưu tiên cấu hình hoặc tái dùng component, RPC hay module hiện có. Tiếp đến xét API nền tảng, thư viện đã có rồi mới thêm code. Khi cần thư viện mới, nêu vấn đề mà các lựa chọn sẵn có chưa giải quyết.
- Tránh wrapper chỉ truyền tham số, abstraction cho nhu cầu chưa có, đổi định dạng toàn repo và dựng hạ tầng mới. Giữ thay đổi dễ đọc, có thể hoàn tác. Sửa nơi phát sinh lỗi và mọi nơi phụ thuộc thực sự.
- Với thay đổi có hành vi, chạy test hẹp và một đường lỗi. Nếu chưa chạy được, nêu lý do và rủi ro còn lại. Không tự tạo chứng cứ.

## Giới hạn

Không bỏ RLS, kiểm tra quyền máy chủ, xử lý lỗi, tính nguyên tử, khóa chống lặp, đối soát, khả năng tiếp cận hoặc kiểm thử có ý nghĩa. Không dùng số dòng làm tiêu chí thành công.

- Lite: nêu phương án gọn hơn, giữ yêu cầu ban đầu.
- Full (mặc định khi gọi): chọn thay đổi nhỏ nhất đủ phạm vi.
- Ultra: rà lại tính cần thiết trước, vẫn giữ mọi yêu cầu đã chốt.

Ví dụ MT-03: nếu hai lần gửi tạo hai khoản thu, khóa nút chỉ hỗ trợ UX. Phải bảo vệ lệnh record_payment tại DB và thử T06, T16. Không thêm Redis chỉ để chống lặp.

Báo ngắn kết quả, bằng chứng và điều chưa kiểm chứng. Không tự commit, gửi PR hoặc chuyển sang task khác.
