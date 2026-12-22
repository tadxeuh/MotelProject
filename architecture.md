# SheetProjMotel · Kiến trúc đề xuất

**P0 · 1.0 · Kiến trúc đã rà soát. Các hợp đồng này chưa được lập trình.**

[PRD](PRD.md) quy định R1–R8. [Bản rút gọn](architecture-essential.md) tóm tắt luồng. Đọc kèm [quyền S1–S5](security.md) và [nhật ký](log.md).

## 1. Một ứng dụng, phân chia theo nghiệp vụ

React + Vite + TypeScript tạo bản web tĩnh. Supabase đảm nhiệm phần máy chủ. Không cần thêm máy chủ ứng dụng độc lập cho MVP.

```mermaid
flowchart TD
  UI[React và Vite] --> AUTH[Supabase Auth]
  UI --> READ[Data API và RLS]
  UI --> CMD[RPC nghiệp vụ]
  UI --> EDGE[Edge Functions]
  READ --> DB[(PostgreSQL)]
  CMD --> DB
  EDGE --> DB
  UI --> FILE[Storage riêng có chính sách quyền]
```

- **Giao diện** chia khu vực công khai, chủ, khách. Dùng TanStack Query theo người dùng, đợt thuê và kỳ. Xóa cache riêng khi đổi phiên. React Hook Form và Zod kiểm tra đầu vào để phản hồi sớm.
- **Đọc** chỉ chọn trường cần hiển thị. Tổng quan lấy phòng làm gốc rồi nối dữ liệu kỳ. Lỗi kết nối, đang tải và không có phiếu là ba trạng thái riêng. Tránh một yêu cầu cho mỗi phòng.
- **Ghi** bằng lệnh RPC có kiểm tra người gọi, quyền và dữ liệu trong PostgreSQL. Không cho trình duyệt tùy ý sửa sổ thu hoặc tổng tiền. Trạng thái nút trên UI không quyết định quyền.
- **Edge Functions** tiếp nhận đăng ký chờ có kiểm soát và xử lý tích hợp ngoài. Không chuyển tiếp tất cả truy vấn qua Edge Functions. Không lưu bí mật trong mã web.
- **Triển khai dự kiến** một repo có web, migration SQL, hàm tích hợp và kiểm thử. Đặt logic mỗi nghiệp vụ tại một nơi. Mô hình hiện là thiết kế, chưa tạo thư mục mã nguồn.

## 2. Dữ liệu tối thiểu

| Nhóm | Quan hệ và ràng buộc |
|---|---|
| rooms, leases | rooms.code là text duy nhất với phòng thường. Giữ mã gốc 1.0 để đối chiếu trước khi ánh xạ. A1 khác 1A. Một phòng có nhiều đợt nối tiếp, khoảng [vào, ra) không chồng lấn. Giao dịch nhận phòng kiểm tra giữ chỗ |
| people, lease_members | Một đại diện hoạt động mỗi đợt, nhiều người ở cùng. Quyền đọc nối user_id với đợt thuê được cấp, không cấp tự động cho mọi người ở cùng |
| periods, readings | UNIQUE(lease_id, billing_month, kind). Kỳ theo Asia/Ho_Chi_Minh. Số thực, tạm, đầu và cuối có nguồn, thời điểm, mã đồng hồ. Khi thay đồng hồ tạo đoạn đo mới |
| invoices, invoice_lines | Một phiếu hiệu lực mỗi dòng kỳ. Khi sửa lưu phiên bản thay thế và lý do. Chụp đơn giá, số lượng, tiền. Hạn xác lập riêng sau khi khách nhận |
| payments, allocations, deposits | Một lần thu có nhiều phân bổ. Phân bổ không vượt nguồn. Đích là kỳ kèm phiên bản hoặc opening_balances. Dư theo chủ duyệt. Giữ cọc riêng |
| requests, holds | Chỉ chủ đọc liên hệ, ghim và mời. Giữ chỗ có hạn và kiểm tra xung đột khi xác nhận |
| outbox, audit_events | Mỗi phiên bản phiếu, người nhận, loại tin và kênh có một tác vụ gửi. Lưu mã tham chiếu, trạng thái, lý do thay đổi |

Tiền VND lưu số nguyên. Chỉ số dùng thập phân chính xác, nước tạm tròn m³, mức đúng nửa đơn vị đề xuất làm tròn lên. Mốc thời gian ghi UTC, hiển thị giờ Việt Nam. Không dùng ngày máy chủ để suy ra tháng địa phương.

## 3. Hợp đồng nghiệp vụ dự kiến

| Thao tác | Đầu vào | Kết quả |
|---|---|---|
| Đọc dashboard | tháng, phiên chủ | Tính cả lịch chưa sinh dòng, không ghi.  Danh mục phòng đã xác minh, tiến độ, phải thu, đã thu và dư. 51 vị trí trên sơ đồ, 50 phòng theo tuyến. Tiến độ theo kỳ cần ghi, xem [database.md](database.md) |
| RPC open_lease | phòng, ngày, đại diện, giá, chỉ số bàn giao | Khóa phòng, kiểm tra thời gian và cọc, lưu đợt, thành viên, mốc và move_in. Cọc và tháng đầu hai khoản, chung mã nhóm khi nhận chung |
| RPC ensure_period | tháng, phiên chủ | Khi vào chế độ ghi, tính cả tháng danh nghĩa bị tràn, chỉ bổ sung regular thiếu từ first_billing_month. Mở báo cáo lịch sử không ghi dữ liệu |
| RPC save_reading | dòng kỳ, phiên bản, chỉ số và nguồn | Trả nháp mới hoặc báo xung đột. Không tự ghi đè số mới hơn |
| RPC issue_invoice | dòng kỳ, phiên bản nháp, khóa yêu cầu | Máy chủ kiểm tra dữ liệu, tính lại và chốt một phiếu. Chặn số bắt buộc còn thiếu theo loại kỳ, phiên bản cũ hoặc kỳ đã khóa |
| RPC record_payment | mã lần thu, số tiền, phương thức, phân bổ | Khóa các khoản theo thứ tự ổn định, kiểm tra dư, lưu lần thu và phân bổ cùng lúc |
| RPC mark_received | phiếu, bằng chứng, thời điểm | Hạn ngày nhận + 7 theo giờ Việt Nam. Thử lại không đổi hạn |
| RPC revise_invoice | phiên bản, lý do | Cùng kỳ, giữ phân bổ và rà chỉ số phụ thuộc. Không tự hoàn dư |
| RPC apply_credit / refund_credit / reverse_payment | đợt, nguồn tiền, đích, lý do | Khóa đợt rồi các kỳ theo thứ tự cố định. Kiểm tra hạn mức, ghi audit. Không tạo thu mới khi dùng dư |
| Đọc phiếu riêng | danh tính, mã phiếu | Kiểm tra quyền còn hiệu lực. Không cấp PDF tổng |
| RPC close_lease | số cuối, quyết toán, cọc, bàn giao | Ghi kết quả, đóng đợt và thu hồi quyền. Phòng bảo trì chưa sẵn sàng |
| Edge waitlist | liên hệ, ngày mong muốn | Phản hồi chung, không lộ hồ sơ hoặc thứ tự người khác |

### Lỗi mạng, đồng thời và gửi lại

Mọi lệnh tạo nhận khóa chống lặp theo người gọi và thao tác. Cùng khóa, cùng dữ liệu trả kết quả đã lưu. Khác dữ liệu báo xung đột. Ghi khóa và kết quả cùng giao dịch. Nếu mất phản hồi, tra cứu hoặc gửi lại với khóa cũ. Chỉ tạo khóa mới cho ý định mới. Lỗi giữa ghi thu và phân bổ hoàn tác cả hai.

Khi xuất nhóm, giao diện điều phối các lệnh issue_invoice có giới hạn số yêu cầu đồng thời. Mỗi phòng là một giao dịch độc lập. Trả kết quả theo phòng gồm đã xuất, đã tồn tại, dữ liệu thay đổi hoặc cần kiểm tra. Khi mở lại, đọc trạng thái đã lưu trước khi thử lại. PDF tổng chỉ ghép phiếu từ kết quả đã xác nhận.

### Ranh giới MVP

- MVP tạo ảnh và PDF theo dữ liệu chốt và phiên bản mẫu BILLING. Chia sẻ thủ công từng phòng. Giữ nguyên bản riêng nếu có yêu cầu lưu trữ.
- Khi đã duyệt kênh tự động, tạo tác vụ gửi cùng giao dịch phát hành. Cron gọi hàm xử lý các tác vụ đến hạn. Kiểm tra người nhận và trạng thái trước gửi. Giới hạn số lần thử, có hàng cần chủ xử lý. Nếu chưa rõ nhà cung cấp đã nhận, đối chiếu trước khi gửi lại. Gửi lỗi không đảo ngược phiếu.
- Trạng thái phòng, tiến độ ghi số, phát hành, gửi và thu tách riêng. Ví dụ một phòng có thể đang thuê, đã xuất, gửi lỗi và mới thu một phần.

### Phạm vi phát triển khi được giao

- MT-01 bắt đầu từ ứng dụng mới và dữ liệu giả. Tách dữ liệu giả khỏi bản chạy thật. MT-02 thiết lập xác thực chủ, migration tối thiểu, chính sách theo dòng và kiểm tra quyền trước khi lưu hồ sơ. Chỉ thêm bảng theo luồng được giao.
- Frontend chỉ xem trước. PostgreSQL kiểm tra quyền và phiên bản, tính lại tiền, ghi lịch sử cùng giao dịch. Không nhân đôi thuật toán thu tiền ở React và Edge. Bản in dùng số đã chốt. Hạn thanh toán có thể còn trống lúc phát hành.
- Khi thay đồng hồ hoặc sửa chỉ số dùng replace_meter / correct_reading. Bù cọc qua settle_deposit cùng giao dịch quyết toán. Kiểm tra nguồn, lý do và phân bổ trước khi đóng đợt. Các tên lệnh là thiết kế logic trong [database.md](database.md), chưa phải API đang chạy.
- MT-09 chuyển B sau kiểm tra khôi phục. MT-08 là nhánh tùy chọn sau MVP. Không cần Cron, Graphify hoặc Zalo để chạy thử một phòng.

## 4. Đối chiếu và phục hồi

- R3. Thực 328, đã lập phiếu tạm 9, thực mới 345 thì thu thêm 8. Nếu 334 thì ghi giảm 3 khi cùng giá. Nhiều kỳ trừ tổng tạm trên phiếu hiệu lực, kể cả khi chưa thu tiền. Đổi giá, thay đồng hồ, trả phòng hoặc thiếu lịch sử chuyển chủ duyệt.
- R5. Dư đợt = mở sổ có dấu + phát sinh hiệu lực − thu ròng. Dư kỳ theo phân bổ. Bù cọc giảm nợ nhưng không phải dòng tiền mới. Xem [database.md](database.md) mục 6.
- R8. Xuất bản sao thử đã ẩn thông tin. Nạp vào vùng tạm, lập bảng ánh xạ mã cũ với đợt thuê, dừng dòng mơ hồ. So phòng, khoản mở sổ, cọc, mốc thật, lượng tạm và kỳ đến hạn. Không nhập lại toàn bộ phiếu cũ. Chạy lại không tăng dòng. Ngày chuyển chỉ dùng một nguồn ghi. Nếu lệch, tạm dừng ghi, đối chiếu giao dịch sau mốc, quay về nguồn đã xác nhận và giữ nhật ký để nhập bù.

Chuyển B theo database.md mục 9. Sheet là nguồn đối chiếu. V2 Worker/D1 không phải nguồn mặc định. Chặn dữ liệu trùng hoặc mơ hồ. Không nhập lịch sử đã tất toán.

Tham khảo [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) và [Supabase Database Functions](https://supabase.com/docs/guides/database/functions).
