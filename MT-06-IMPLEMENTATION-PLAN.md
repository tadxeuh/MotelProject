# MT-06 · Quyết toán và bàn giao · implementation plan

**26/12/2026 · Planning only.** Baseline discovery: `main` `3a7c8cc` và các hợp đồng đang ở PR #7 (MT-04), #9 (MT-05). Không thay migration/code trong PR plan này. Cần rebase discovery trên HEAD đã merge trước build.

## Product brief

Chủ ghi số điện/nước cuối, xem tiền thuê đủ tháng chưa tính, phí vệ sinh nếu có, nợ và cọc thực còn giữ; xác nhận phần cọc bù nợ, phần đã giao hoàn và tiền cần thu thêm, rồi bàn giao phòng thành bảo trì hoặc sẵn sàng. Không tự prorate tiền phòng, không tự hoàn/giữ cọc, không đóng khi nước chưa chốt. F05/F06, R2/R5/R7, T04/T11/T31/T35.

## Discovery từ mã thật

| Existing | Cần sửa/tạo |
|---|---|
| `motel.leases` có active/closed và `ends_at`; `lease_access` có `revoked_at`; `rooms.condition` ready/maintenance | RPC chốt bàn giao khóa lease + room, đặt `ends_at`, thu hồi quyền, chuyển trạng thái trong cùng transaction. Không xóa lịch sử |
| `periods.kind` chỉ move_in/regular, `lock_billing`, `reading_baseline`, `issue_invoice` chỉ xử lý regular tới hạn | Migration thêm kỳ checkout độc lập cho ngày trả lẻ; mốc cuối nối mốc thực gần nhất đúng đồng hồ. Chỉ điện nước/dịch vụ thực phát sinh, rent=0 nếu kỳ lẻ. Nếu đủ tháng chưa tính, dùng kỳ regular đúng khoảng, không sinh trùng |
| `invoices`/`invoice_lines` chụp phiếu; `balance_targets`, `lease_balance`, `available_credit` tính dư; `finance()` xử lý thu/hoàn dư, idempotency qua `claim/finish` | Snapshot khoản checkout và cleaning có reason, kiểm không âm. Hàm cọc lấy số thực: opening+receipt−offset−refund−retain. Bù cọc tạo deposit offset, payment method `deposit_offset` và allocation cùng transaction. Hoàn cọc chỉ ghi sau xác nhận tiền thực giao, với mã chống lặp và audit |
| `get_room_overview`, `BillingRoom`, `LocalOwner` và `reconcile_mt02_command` | M13 hai bước: dự kiến và hoàn tất; hiện từng kỳ nợ, cọc, phí, tiền cần thu/hoàn; UI gửi lệnh với khóa ổn định và đối chiếu khi mất phản hồi; thêm lỗi có thể sửa và trạng thái room |
| SQL/Auth regression, Playwright 360/390, PDF A5 | T04/T11/T31/T35 và kịch bản race hai yêu cầu bù/hoàn, mất phản hồi, không có số nước, đóng trước sáu tháng, sai đơn giá/nháp, quyền khách sau đóng |

## Thứ tự kỹ thuật dự kiến

1. Áp hai quyết định Product Owner ngày 26/12/2026 bên dưới. Truy toàn bộ caller trước sửa schema, đặc biệt route/regular billing/provisional reconciliation và `get_billing_context`.
2. Tạo checkout context read-only từ server: ngày, mốc cuối, kỳ đã phát hành, cọc thực, nợ/credit và điều kiện cần chủ duyệt. Không lấy `deposit_expected` làm tiền cọc khả dụng.
3. RPC lưu/chốt số cuối có version và nguồn. Tạo kỳ cuối riêng nếu cần; không thay phiếu đã phát hành. Đổi giá/đồng hồ hay số muộn phụ thuộc phiếu khác thì chặn và chủ duyệt có lịch sử.
4. Phát hành/điều chỉnh khoản kỳ cuối qua cùng snapshot billing. Cleaning mặc định 0; nếu >0 cần lý do. Giữ tiền thuê đủ tháng đúng một lần, kỳ lẻ không prorate. Không tạo phiếu tổng hợp làm thay đổi dư cũ hai lần.
5. RPC xử lý cọc dưới khóa lease, kiểm số dư cọc và đích phân bổ chính xác; ghi offset/refund/retain với audit, idempotency. Hai phiên cùng thao tác không vượt cọc. Sau giao dịch, kiểm `lease_balance` và `available_credit` không sai.
6. RPC hoàn tất bàn giao kiểm tất cả điều kiện: số cuối, phiếu kỳ cuối, cọc và dư theo quyết định PO, thu hồi quyền cũ và đóng lease atomically. Phòng maintenance không hiển thị là sẵn sàng. UI M13 và hồi quy end-to-end.

## Quyết định Product Owner đã chốt

| ID | Câu hỏi | Ảnh hưởng |
|---|---|---|
| PO-MT06-01 | Chủ chọn cho từng ca: thu đủ trước khi đóng, hoặc đóng còn nợ kèm xác nhận và lý do. Không mặc định chọn cho nợ. | `complete_handover` lưu lựa chọn, lý do và dư nợ tại lúc đóng; không xóa nợ |
| PO-MT06-02 | Chỉ ghi hoàn cọc sau khi chủ xác nhận đã giao tiền/chuyển khoản thực tế. | `refund` cần xác nhận thực chi, phương thức và mã giao dịch nếu chuyển khoản |

Các quyết định đã có: trước sáu tháng chủ duyệt từng ca; không tự giữ cọc; kỳ lẻ chỉ tiện ích/phí thực tế; cleaning mặc định 0 có lý do; dư tiền thuê trả trước cần chủ rà. Nếu thấy đợt thuê nhập B có cọc không rõ nguồn, dừng chính đợt đó để đối chiếu.

## Gate, rollback, effort

Tối thiểu 1 migration bổ sung, không sửa migration đã áp dụng; chỉ thêm cấu trúc/constraint không phá dữ liệu. Test SQL quyền/transaction trước UI, rồi Playwright trên điện thoại và regression toàn suite; giữ test cũ. Rollback code qua bản dựng trước, dữ liệu đã quyết toán không xóa: điều chỉnh có audit theo lệnh được duyệt. Effort tương đối **L** vì checkout thay đổi kỳ, tiền, cọc và quyền cùng lúc. Chặn merge nếu T31/T35, race và khôi phục không đạt. PM review: giữ scope checkout, không gộp đồng hồ nâng cao, portal/Zalo hoặc import. Hai quyết định PO đã được chốt, có thể bắt đầu build.
