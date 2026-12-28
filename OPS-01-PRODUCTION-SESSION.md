# OPS-01 · Đường chạy production cho chủ trọ

Baseline: MT-05 PR #9 xếp trên MT-04 PR #7. Đây là lát cắt code để bản dựng production có thể đăng nhập Supabase thật; **chưa tạo môi trường hoặc dùng dữ liệu thật**.

## Thay đổi

- `App.tsx` nạp màn quản trị trong bản dựng production thay vì trả trang demo bị tắt.
- `api.ts` chỉ nhận URL HTTPS ở production và publishable key; local integration giữ loopback. Không dùng service_role trong frontend.
- `LocalOwner.tsx` xác minh phiên và quyền chủ qua `get_room_overview`, giữ phiên sau reload ở production, xóa cache khi đăng xuất hoặc đổi tài khoản. Dòng nhãn thử nghiệm không xuất hiện ở bản production.
- Test production thiếu cấu hình phải chặn truy cập, không vô tình bật demo. Test integration vẫn kiểm tra xác thực và RLS qua Supabase cục bộ.

## Điều kiện để triển khai thực tế

1. Chủ cung cấp project Supabase riêng cho staging/production, vùng dữ liệu, host và domain theo quyết định Q-OPS-01. Chỉ đưa **URL + publishable key** vào biến build của host; secret/service_role nằm ngoài frontend.
2. Áp migration theo thứ tự ở staging, tạo tài khoản chủ qua quy trình có xác minh và cấp profile `owner` từ phía quản trị. Không tự nhận quyền chủ từ email hoặc trình duyệt. Kiểm tra MFA và phục hồi tài khoản trước go-live.
3. Kiểm tra riêng tài khoản chủ, tài khoản không có quyền, phiên cũ và đăng xuất/đổi tài khoản trên điện thoại. Kiểm tra quyền Data API, RPC và Storage; bật HTTPS, xem log và không log token/PII.
4. Backup/restore vào môi trường tách biệt, đối chiếu Sheet và ghi quy trình rollback. Chưa dùng thật nếu một trong các cổng MVP-DELIVERY-PLAN.md còn mở.

Rollback code: trả bản dựng trước OPS-01; không có migration hay thay đổi dữ liệu. Rollback dữ liệu phải theo runbook và bản sao đã thử, không dùng rollback code để đảo giao dịch tiền.

Local gate: typecheck/build, Vitest, Playwright demo/integration và SQL/Auth trên CI đúng SHA. Independent review còn bắt buộc trước merge; staging/production sẽ cần kiểm thực tế khi có môi trường.
