# SheetProjMotel · Kiến trúc trong một trang

**P0 · 1.0 · Thiết kế 0.9 đã chốt. Xem log.md trước triển khai.**

Một cơ sở cho thuê theo tháng. React + Vite + TypeScript phục vụ giao diện web trên điện thoại, máy tính bảng và máy tính. Supabase cung cấp Auth, PostgreSQL, Storage và Edge Functions. Mục tiêu chi phí MVP là 0 đồng trong hạn mức phù hợp. Hosting tĩnh chọn theo [PRD](PRD.md).

## Đặt xử lý ở đâu?

| Nhu cầu | Nơi xử lý |
|---|---|
| Nhập chỉ số, lọc, xem trước, giữ số khi lưu lỗi | Trình duyệt |
| Đọc tổng quan, phiếu riêng | Data API với quyền theo dòng (RLS), hoặc hàm đọc có kiểm tra quyền |
| Mở đợt thuê, tạo dòng kỳ, chốt phiếu, phân bổ thu | Hàm PostgreSQL gọi qua RPC, mỗi lệnh nguyên tử trong một giao dịch |
| Yêu cầu công khai cần chống spam, tác vụ có khóa bí mật | Edge Functions |
| Nhắc nợ, thử lại tin gửi lỗi khi đã tích hợp | Cron và hàng gửi, để sau MVP |

## Một vòng vận hành

1. Chủ mở Tổng quan. Danh mục phòng tồn tại độc lập với phiếu. Tải lỗi phải có nút thử lại.
2. Nhận khách tạo move_in. Cọc tách khỏi tiền tháng đầu. Phiếu regular đầu mặc định 0 tiền phòng, tính điện nước và dịch vụ áp dụng. Phiếu sau thu tháng vừa ở. Mở kỳ để ghi chỉ bổ sung dòng thiếu. Đổi khách tạo đợt mới.
3. Lọc từ ngày xuất phiếu theo [dữ liệu](database.md), đi 8 chặng theo [giao diện](ui-ux.md). Bỏ phòng chờ. Ghi số, phân biệt nước thật và tạm. Chỉ chuyển phòng sau khi lưu thành công.
4. Chọn nhóm nháp. Mỗi phiếu được chốt riêng theo phiên bản. Thử lại phòng lỗi, không nhân đôi phòng thành công.
5. Hạn 7 ngày từ lúc nhận. Chủ chọn kỳ và xử lý dư từng lần. Nợ cũ hiển thị để đối chiếu, không cộng lại thành doanh thu. Tiền cọc theo sổ riêng.
6. Trả phòng thu hồi quyền cũ. Chỉ công khai số phòng sẵn sàng. Chủ duyệt khách chờ.

## Trước chuyển dữ liệu

Chuyển B theo mục 9 của [database.md](database.md). Tách dư mở sổ, cọc và mốc chỉ số khỏi phát sinh mới. Đăng nhập, RLS, quyền tải phiếu và khôi phục phải được thử trước sử dụng thật. Dữ liệu thật không vào Git.

## Ba điều kiện dừng

Sai tiền, lộ phiếu hoặc không xác định được dữ liệu đã ghi sau lỗi mạng đều cần đối chiếu trước khi tiếp tục thao tác liên quan. Xem [thiết kế](architecture.md), [quyền](security.md) và [ca thử](log.md). Các điều kiện này chưa được kiểm thử trên ứng dụng đích.
