---
name: motel-review
description: "Dùng khi đọc chéo tài liệu, review diff, thiết kế kiểm thử hồi quy hoặc kiểm tra nghiệm thu SheetProjMotel."
---
# Rà soát dựa trên bằng chứng

1. Xác định phiên bản, môi trường, MT và ca T. Review PR từ diff với nhánh đích. Khi rà lại, so với SHA đã review, kiểm từng finding và nơi gọi bị ảnh hưởng. Nếu thiếu mốc tin cậy, xem toàn diff của nhiệm vụ.
2. Đối chiếu quy tắc R với luồng F, quyền S, ràng buộc dữ liệu và kết quả T. Chọn thêm một tình huống biên liên quan như mạng lỗi, dữ liệu trống hoặc thay đổi người thuê.
3. Với tiền, thử tính tay bằng dữ liệu giả rồi so phiếu, số dư và giao dịch. Với quyền, dùng hai tài khoản thử khác đợt. Không thử trên dữ liệu khách thật.
4. Báo phát hiện theo mức độ: chặn phát hành nếu lộ dữ liệu, sai tiền hoặc mất bản ghi. Nêu vị trí, bước tái hiện, kỳ vọng, thực tế và cách kiểm tra lại. Không tự sửa trong yêu cầu chỉ review.
5. Không ghi Đạt nếu thiếu bằng chứng. Với báo cáo phát hành dùng mẫu trong log.md. Nếu không có phát hiện, nêu giới hạn đã kiểm tra.
