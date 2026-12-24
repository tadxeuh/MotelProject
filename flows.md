# Quy trình vận hành nhà trọ

Mỗi dòng là một lát cắt của business flow đã cung cấp. Các mã cũ chỉ để tìm kiếm. [PRD](PRD.md) giữ quy tắc, [log](log.md) giữ trạng thái. Số tiền và số phòng trong ví dụ cũ không phải dữ liệu vận hành.

| ID | Người và thao tác | Thành công và ngoại lệ |
|---|---|---|
| F00 | Chủ đăng nhập → chọn kỳ → xem tổng quan, danh sách việc, sơ đồ theo dãy → chạm phòng. Thanh dưới gồm Tổng quan, Phòng, Ghi số, Phiếu, Khác | Có phòng dù chưa có phiếu. Tách số trống, giữ chỗ, bảo trì, đang thuê và phòng chờ ngoài tuyến. Lỗi tải có thử lại, không giả số 0 |
| F01 | Nhận phòng → lập đợt, thành viên, giá, mốc thật, chứng từ move_in | Tách cọc và tháng đầu. Không tạo lại khoản thu khi bổ sung người ở hoặc chuyển B |
| F02 | Xem tổng quan suy ra cả kỳ chưa tạo. Vào lượt ghi mới bổ sung regular còn thiếu | Ngày 01 tháng danh nghĩa cộng ngày hợp đồng trừ 1. Giữ tháng gốc khi tràn. Không bỏ kỳ trước |
| F03 | Lọc đợt thiếu số tới hạn → 8 chặng → lưu riêng điện/nước hoặc cả hai | Nước tạm theo 1–3 kỳ thực đủ tháng, làm tròn m³. Thiếu hết thì nhập tay. Trừ lượng tạm đã lập phiếu hiệu lực, kể cả chưa thu |
| F04 | Duyệt BILLING từng phòng → phát hành → chia sẻ riêng → xác nhận nhận phiếu | Phiếu đầu mặc định 0 tiền phòng, tính điện nước và dịch vụ áp dụng. Điều chỉnh từng khoản có lý do và giữ chỉ số, giá gốc. Hạn = ngày nhận + 7. Không nhận thì chưa tính trễ. Gửi lỗi chỉ thử lại tin |
| F05 | Chủ kiểm tra thực nhận → chọn đích kỳ hoặc mở sổ → duyệt phần dư | Giữ, phân bổ sau hoặc hoàn. Không tự ưu tiên nợ cũ. Khách báo chuyển không xóa nợ |
| F06 | Chốt số cuối → tiền thuê đủ tháng chưa thu + vệ sinh nếu dơ → duyệt cọc → bù, hoàn hoặc thu thiếu → bàn giao | Kỳ lẻ không thu thêm tiền phòng. Chủ duyệt trước 6 tháng. Thu hồi quyền cũ. Chỉ công khai phòng đã sẵn sàng |
| F07 | Người tìm phòng xem ảnh mẫu, giá, cọc, tiện ích và liên hệ. Còn chỗ thì hẹn xem. Hết chỗ thì đăng ký chờ | Chủ ghim và xem gợi ý theo nhu cầu, duyệt liên hệ trước khi giữ chỗ. Nếu nhận khách quay về F01. Không công khai người chờ |

## Mã cũ → đầu việc hiện tại

| Mốc | Mã nguồn từ business flow |
|---|---|
| MT-01 | DASH-01 (D01), ROOM-01, ROOM-02, AUTH-01 |
| MT-02 | TENANT-01, TENANT-02, TENANT-03, ROOM-03 |
| MT-03 | BILL-01, BILL-04, PAY-01, PAY-02 |
| MT-04 | METER-01, METER-02, METER-03 |
| MT-05 | BILL-02, BILL-03, ZALO-01 |
| MT-06 | CHECKOUT-01 |
| MT-07 | AUTH-02, HOME-01, HOME-02, WAIT-01, WAIT-02 |
| MT-08 | ZALO-02, PAY-03, PAY-04 |
| MT-09 | DATA-01, DATA-02 |
| Sau MVP, chưa gán sprint | DASH-02, CONTRACT-01, REPORT-01, METER-04, METER-05 |

### Đối chiếu Sheet

Master List cột E từng dùng `=IF(NOT(F4=""),C4&D4,"")`. C là ngày đại diện kỳ, D là mã phòng dạng chuỗi, F là tên. 01/08/2025 có giá trị 45870, ghép 1.7A thành 458701.7A. Không cắt theo số ký tự. Công thức chỉ giải thích mã. Q2 vẫn cần xác minh cơ chế sinh dòng và ánh xạ mã cũ. Phòng chờ ngoài tuyến.
