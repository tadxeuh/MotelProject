# MT-05 · Xuất nhóm và chia sẻ thủ công · 26/12/2026

Baseline triển khai: PR #7 `ac3dcab96a473bb119a4e61d9ad8d922ee4d1477`, CI đạt. Nhánh MT-05 xếp trên MT-04, PR riêng. Chỉ dùng dữ liệu giả để kiểm thử.

## Mục tiêu và phạm vi

Chủ xem một danh sách nháp theo tuyến, lọc trạng thái, chọn các phòng đủ số, xem tổng phát sinh mới, xác nhận từng phiếu và xử lý kết quả từng phòng. Tải PDF tổng chỉ dành cho chủ từ những phiên bản phiếu đã phát hành; tải PNG/PDF riêng từ chi tiết phòng hiện có. Không gửi tin tự động, không coi thao tác tải là khách đã nhận.

F04, R4/R7, T09/T10/T20/T27/T34. Các quyết định về ngày nhận, phiên bản, tiền và quyền vẫn do RPC hiện hành quyết định.

## Discovery và file map

| Hiện trạng | Thao tác |
|---|---|
| `get_room_overview` và `get_billing_context(lid)` trả phòng/kỳ, `issue_invoice(k,pid,v)` kiểm tra phiên bản và chống lặp | Tạo RPC `get_group_billing_context()` chỉ cho chủ; trả ngữ cảnh từng đợt hoạt động theo thứ tự tuyến, không ghi dữ liệu |
| `LocalOwner.tsx` điều phối lệnh một phòng; `BillingRoom.tsx` tải phiếu chốt | Tạo `GroupBilling.tsx` cho chọn/lọc/xem trước/kết quả từng phòng; gắn vào màn chủ; tái dùng RPC phát hành, đối chiếu sau khi mất phản hồi |
| `export.ts` tạo PDF A5 một phiếu | Tái dùng hàm vẽ để ghép PDF tổng theo ID phiếu đã xác nhận từ máy chủ, đánh dấu chỉ dành cho chủ; không dùng nháp làm PDF tổng |
| SQL/Auth và Playwright trên dữ liệu giả | Thêm hồi quy quyền đọc, T09/T10/T20, PDF tổng và không tự ghi nhận khách nhận |

## Thứ tự, an toàn và phục hồi

1. RPC đọc bắt buộc `require_owner`; chỉ lấy đợt active. UI chọn theo ID kỳ + version; không chọn sẵn dòng cảnh báo. Bản xem trước chỉ để chủ quyết định, máy chủ tính lại khi phát hành.
2. Mỗi phòng phát hành bằng một RPC `issue_invoice` riêng với UUID ổn định cho lần thử. Giới hạn đồng thời; lỗi một phòng không đảo phiếu khác. Nếu phản hồi không rõ, đọc lại server trước khi thử với cùng khóa, tuyệt đối không tạo khóa mới cho cùng ý định.
3. Sau kết quả đọc lại ngữ cảnh và `get_invoice_detail(iid)` cho các phiếu thành công. Chỉ ghép PDF từ snapshot chốt, không cộng dư trước vào tổng phát sinh nhóm. Phiếu thất bại phải duyệt lại sau khi nháp thay đổi.
4. Migration chỉ thêm hàm đọc, rollback có thể drop hàm. Không sửa lịch sử tiền hoặc schema hiện có. Không đưa secret lên client.

## Gate

Local typecheck/build/Vitest/brief; CI SQL/Auth, Playwright 360/390 px, PDF A5 và font Việt trên đúng SHA; self-review diff; review độc lập trước merge. Dừng khi thấy thiếu rule tiền/quyền hoặc mất tính nhất quán giữa kết quả phát hành và PDF.

PM review: phạm vi phù hợp MVP chủ tự vận hành, không mở rộng sang cổng khách/Zalo; T09/T10/T20 và riêng tư PDF là bắt buộc. Build prompt: triển khai đúng file map, giữ RPC phát hành hiện hành và transaction từng phòng; kiểm tra lỗi mạng/phiên bản, quyền, PDF; báo riêng các gate chưa chạy. Product Owner đã giao tiếp tục tới MVP trong phiên này.
