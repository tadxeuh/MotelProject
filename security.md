# Bảo mật và quyền riêng tư · Đặc tả đề xuất

**P0 · 1.0 · Kiểm soát thiết kế, chưa chạy thử.** Phạm vi gồm R1–R8 trong [PRD](PRD.md) và các lệnh ở [kiến trúc](architecture.md). Đây là tiêu chí trước khi dùng thật. Chưa thực hiện kiểm toán hoặc kiểm thử bảo mật trên V2.

## S1 · Quyền tối thiểu

| Dữ liệu | Công khai | Khách đã xác minh | Chủ |
|---|---|---|---|
| Mẫu phòng, giá, số trống | Xem | Xem | Quản lý |
| Danh sách chờ | Gửi yêu cầu | Gửi yêu cầu | Xem và xử lý |
| Hồ sơ tạm trú, liên hệ người ở cùng | Không | Không qua API phiếu | Theo nhu cầu |
| Phiếu, lịch sử thu | Không | Chỉ đợt được cấp | Xem và ghi nhận |
| PDF tổng, điều chỉnh tiền, xuất dữ liệu | Không | Không | Xác thực lại khi thao tác nhạy cảm |

Mặc định từ chối. Kiểm tra quyền ở máy chủ trên từng bản ghi, cả khi tải ảnh và PDF. Áp dụng RLS cho bảng được truy cập qua API dữ liệu. Không dùng quyền quản trị cho yêu cầu thường. Nếu tác vụ nền dùng quyền cao, giới hạn phạm vi và ghi nhật ký. Chưa cấp vai trò nhân viên.

### Ranh giới Supabase

- Bản dựng Vite chỉ chứa URL dự án và khóa được phép công khai. Không đưa secret key hoặc service_role vào biến VITE_*, repo, log hay tệp gửi khách.
- Phân biệt danh tính đăng nhập với quyền chủ. Chỉ cấp quyền chủ từ nguồn do hệ thống quản lý. Không tin vai trò, user_id hoặc tổng tiền do trình duyệt tự gửi.
- Bảng nhạy cảm chỉ mở đúng quyền cần dùng. Với RPC, giới hạn EXECUTE theo vai trò. Ưu tiên chạy theo quyền người gọi. Hàm cần nâng quyền phải tự kiểm tra danh tính và phạm vi, cố định search_path an toàn, dùng tên đối tượng đầy đủ và kiểm thử riêng. Cấm ghi trực tiếp để vượt qua quy tắc sổ thu.
- Kiểm tra quyền với cả Data API, RPC và Storage. Không để view công khai truy cập hồ sơ gốc vượt phạm vi. Chỉ cho phép đăng ký chờ qua đầu vào có giới hạn tần suất.

## S2 · Tài khoản và phiên

- Khởi tạo chủ bằng lời mời tới danh tính đã xác minh. Không cho khách đầu tiên mở trang tự nhận quyền chủ. Bật MFA cho chủ trước vận hành. Kiểm tra luồng khôi phục.
- Không dùng mã phòng làm mật khẩu hay danh tính lâu dài. Mời khách bằng liên kết một lần có hạn. Kết thúc hợp đồng phải vô hiệu quyền kể cả với phiên cũ. Nếu cần truy cập lịch sử, định nghĩa quyền riêng ở Q4.
- Kiểm tra danh tính phía máy chủ. Bảo vệ thao tác dùng cookie bằng kiểm tra nguồn và cơ chế CSRF thích hợp. Nếu bổ sung cookie phiên do máy chủ cấp, đặt Secure, HttpOnly và SameSite phù hợp. Với SPA, rà soát cách SDK lưu phiên và không ghi token vào log. Xóa cache dữ liệu riêng khi đăng xuất. Không cache chung nội dung tài khoản.
- Giới hạn đăng nhập, gửi yêu cầu và tải file. Kiểm tra dữ liệu đầu vào phía máy chủ, truy vấn tham số hóa, hiển thị văn bản do khách nhập an toàn.

## S3 · Hồ sơ và tệp

Chỉ thu trường cần thiết. Không đưa CCCD, số điện thoại, mật khẩu, khóa, ảnh đồng hồ, dữ liệu Sheet hay URL tải riêng vào Git, log, công cụ phân tích hoặc fixture. Lưu file riêng tư, kiểm quyền trước khi tải. Nếu dùng URL ký, đặt hạn ngắn, lưu ý URL cũ có thể còn hiệu lực đến khi hết hạn. Ưu tiên tải qua API kiểm tra lại quyền nếu cần thu hồi ngay. PWA chỉ cache tài nguyên giao diện công khai.

## S4 · Tiền và kênh gửi

Máy chủ tính lại tiền. Yêu cầu báo chuyển khoản không làm giảm nợ. Xác nhận giao dịch qua nguồn đã xác minh, kiểm tra mã giao dịch duy nhất, số tiền và đợt thuê. Sai lệch đưa vào hàng chờ. Hủy hoặc sửa phải ghi người thực hiện, thời gian, tham chiếu, lý do và bút toán điều chỉnh. Trước gửi kiểm tra người nhận hiện hành. Không dùng PDF tổng khi gửi khách.

- Chỉ chủ được xác nhận thời điểm nhận phiếu có căn cứ, sửa phiên bản, chọn đích thu, hoàn dư, bù cọc và nhập số dư. Chặn thao tác khác đợt, sai phiên bản, cấp lại quyền qua dữ liệu import. Không tự giữ cọc. Không ghi hồ sơ thật trong log kiểm thử.
- Phân biệt phát hành, gửi và nhận. Không nhắc khi chưa có hạn hoặc không còn nợ. Không trả thông tin mở sổ thô, command_keys, audit_events hay outbox cho khách.

## S5 · Vận hành và sự cố

Tách môi trường thử và thật, giữ khóa trong kho bí mật của nền tảng. Sao lưu hạn chế truy cập, kiểm tra khôi phục tại môi trường tách biệt. Chốt thời hạn lưu, mức mất dữ liệu cho phép và thời gian phục hồi ở Q4.

Khi nghi lộ phiếu hoặc sai tiền, dừng kênh liên quan, thu hồi quyền hoặc khóa bị ảnh hưởng, giữ bằng chứng đã che thông tin, báo chủ, đối chiếu và thử lại trước khi mở. Log trong Git chỉ ghi mã sự cố và tham chiếu đã làm sạch. Không đưa chi tiết nhạy cảm vào GitHub.

Trước khi mở cho khách, thử khôi phục cơ sở dữ liệu và tệp riêng ở môi trường tách biệt. Kiểm tra liên kết hồ sơ với tài khoản, quyền và số dư. Không coi bản xuất CSV là bản sao đầy đủ. Nếu chưa khôi phục được thì chưa bỏ nguồn hiện hành.

Đọc kèm [T04, T06, T10, T12–18](log.md). Cơ sở thiết kế gồm [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) và [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Tham khảo Supabase về [khóa API](https://supabase.com/docs/guides/api/api-keys), [hàm database](https://supabase.com/docs/guides/database/functions) và [quyền Storage](https://supabase.com/docs/guides/storage/security/access-control).
