# SheetProjMotel · Yêu cầu sản phẩm

**Bản 1.0 · 21/12/2026 · Phase 0**  
Q1 và mô hình dữ liệu 0.9 đã chốt. Repo 1.0 chỉ chứa thiết kế và công cụ đọc tài liệu.

## Kết quả cần đạt

Một chủ trọ tự đi ghi điện nước trên điện thoại, kiểm tra một lượt, phát hành theo phòng và biết còn thiếu bao nhiêu tiền. Khách thuê xem phiếu riêng. Người tìm phòng xem một mẫu phòng, giá và số còn trống. 51 vị trí gồm 50 phòng có mã theo 8 chặng và phòng chờ ngoài tuyến. Xem [danh mục](database.md).

Phạm vi là một cơ sở cho thuê dài hạn do chủ trọ trực tiếp quản lý. Chưa có nhu cầu bán phần mềm, quản lý nhiều chủ trọ hoặc thu phí thuê bao. Việc chọn gói hosting vẫn phải xét mục đích sử dụng thực tế.

## Q1 · Công nghệ đã chốt

Ưu tiên vận hành đơn giản, một kho mã, ứng dụng web ưu tiên điện thoại và dịch vụ dữ liệu được quản lý. Tận dụng React, TypeScript và SQL. Không cần tự vận hành VPS, dịch vụ WebSocket hay hàng đợi riêng trong MVP.

| Thành phần | Lựa chọn | Vai trò |
|---|---|---|
| Web | React, Vite, TypeScript strict | Giao diện responsive, hướng tới PWA cài được |
| Giao diện | Tailwind CSS, shadcn/ui, Lucide React | Dùng chung biểu mẫu, thẻ phòng, trạng thái và điều hướng |
| Dữ liệu giao diện | TanStack Query | Tải theo kỳ, làm mới sau khi lưu, xóa dữ liệu riêng khi đổi tài khoản |
| Biểu mẫu | React Hook Form, Zod | Kiểm tra dữ liệu nhập và báo lỗi tại trường. Máy chủ vẫn xác minh lại |
| Database | Supabase PostgreSQL, migration SQL trong Git | Ràng buộc dữ liệu, giao dịch, phân quyền theo dòng (RLS) |
| Backend | Supabase Data API, PostgreSQL Functions và Supabase Edge Functions | Đọc theo quyền, ghi nhiều bảng trong giao dịch, tách tích hợp cần khóa bí mật |
| Xác thực | Supabase Auth | Cấp quyền theo chủ và đợt thuê, không dùng mã phòng làm mật khẩu |
| Tệp | Supabase Storage | Tệp riêng tư khi cần lưu. Tách ảnh mẫu công khai khỏi hồ sơ và phiếu |
| Hosting | Bản dựng tĩnh Vite có thể triển khai trên Cloudflare Pages hoặc Vercel | Ưu tiên gói miễn phí phù hợp. Chỉ dùng Vercel Hobby khi đáp ứng điều kiện sử dụng |
| Tác vụ theo lịch | Supabase Cron khi cần | Nhắc nợ, xử lý hàng gửi hoặc hết hạn giữ chỗ ở giai đoạn sau |
| Kiểm thử và CI | Vitest, kiểm thử tích hợp PostgreSQL, Playwright, GitHub Actions | Kiểm tra tiền, quyền, ghi trùng, giao diện điện thoại và bản dựng |

### Ngân sách và điều kiện vận hành

- Mục tiêu hạ tầng MVP là **0 đồng/tháng** trong hạn mức đủ điều kiện. Chưa tính tên miền riêng, OTP, Zalo, ngân hàng, lưu trữ và sao lưu bổ sung. Không tự chuyển sang gói trả phí.
- Theo dõi dung lượng database, tệp, lưu lượng ra và số lượt gọi hàm. Đề xuất rà soát ở 70%, 85% và 95% hạn mức. Khi cần nâng cấp, trình chủ dự án số liệu và chi phí trước khi mua.
- Trước khi dùng thật, kiểm tra nguy cơ tạm dừng do ít hoạt động, phương án sao lưu độc lập và khả năng khôi phục. Nếu không đáp ứng được mức gián đoạn cho phép, giữ Sheet làm nguồn vận hành đến khi có phương án được duyệt.
- Kiểm tra lại [Supabase](https://supabase.com/pricing), [Cloudflare Pages](https://developers.cloudflare.com/pages/functions/pricing/) và [điều khoản Vercel](https://vercel.com/legal/terms) khi chọn môi trường triển khai.

### Cách giữ MVP đơn giản

1. Khi chủ mở kỳ mới, khởi tạo các dòng còn thiếu. Mở lại không sinh trùng. Không cần lịch chạy riêng cho bước này.
2. Lưu chỉ số, chốt phiếu và xác nhận thu phải trả kết quả rõ ràng. Nếu lưu lỗi, giữ dữ liệu nhập. Khi xuất nhóm, hiển thị kết quả từng phòng.
3. Lưu số liệu và phiên bản mẫu tại lúc chốt. Tạo PNG/PDF theo yêu cầu, chỉ lưu bản gốc riêng khi cần. Không tính lại phiếu cũ theo giá hiện hành.
4. Chia sẻ thủ công trong MVP. Khi tích hợp Zalo, lưu yêu cầu gửi để xử lý sau khi chốt. Gửi lỗi chỉ thử lại tin đó. Nhắc nợ phải kiểm tra dư nợ mới nhất.

## Hành trình và tiêu chí

| Mã | Quy tắc | Kiểm tra |
|---|---|---|
| R1 | Chủ đăng nhập vào Tổng quan. Thấy kỳ, số phòng, tiến độ, khoản thu và nợ. Chạm để lọc. Ô mã phòng chỉ dùng tìm kiếm | T01–02 |
| R2 | Một đợt thuê có một đại diện. Thu riêng cọc và tháng đầu khi nhận phòng. Phiếu định kỳ đầu mặc định 0 tiền phòng, điện nước và dịch vụ áp dụng bình thường. Từ phiếu thứ hai thu tháng vừa ở. Điều chỉnh tiền phòng từng kỳ cần lý do. Không khai báo tạm trú ra ngoài | T03–04, T15, T25 |
| R3 | Ghi từ ngày xuất phiếu dự kiến hoặc muộn hơn đến khi đủ số. A1–A4 sau lầu 2A, trước trệt B và lầu B. Phòng chờ ngoài tuyến. Ghi tiếp theo tuyến, bỏ qua và quay lại. Không mất số nhập nếu lưu lỗi. Nước không đọc được dùng mức tiêu thụ trung bình và ghi rõ tạm tính | T07–08, T19, T21–24, T26, T28, T33 |
| R4 | BILLING chụp dữ liệu tại lúc phát hành. Ghi nhận khách nhận phiếu riêng, hạn sau 7 ngày. Chia sẻ PNG/PDF riêng, PDF tổng chỉ chủ | T05, T09–10, T20, T27, T34 |
| R5 | Chủ xác nhận và chọn phân bổ từng lần. Dư do chủ quyết định. Tách cọc, mở sổ và doanh thu. Kỳ cuối lẻ không cộng thuê, phí vệ sinh theo thực tế. Trước 6 tháng chủ duyệt cọc | T06, T11, T16, T29–31, T35 |
| R6 | Một ảnh mẫu, giá, số phòng sẵn sàng. Hết phòng vẫn đăng ký được. Chủ ghim, ưu tiên rồi liên hệ. Không công khai danh sách | T12 |
| R7 | Khách chỉ xem đợt thuê được phép. Chia sẻ riêng trước, Zalo tự động và QR sau. Phiếu tiền phòng chưa phải tích hợp hóa đơn thuế | T04, T13, T17–18 |
| R8 | Chuyển B từ Sheet, giữ lịch sử cũ tại nguồn. Đối chiếu một kỳ và thử khôi phục trước khi chuyển | T14, T32, T36 |

Giao diện đề xuất gồm Tổng quan, Phòng, Ghi số, Phiếu và Khác. Kiểm tra ở 360 và 390 px, thao tác một tay, không dùng màu làm dấu hiệu duy nhất. PWA cài đặt và ghi offline là hai mốc riêng.

## Trạng thái quyết định

- **Vận hành sau Q1.** Chọn nơi hosting đủ điều kiện, vùng dữ liệu, quy trình mời chủ và khách, cùng cách khôi phục tài khoản. Có thể chia sẻ phiếu riêng thủ công khi khách chưa có tài khoản.
- Q2 · Đã chốt 50 phòng theo tuyến và một phòng chờ ngoài tuyến. Chuyển B. Kiểm tra ánh xạ mã trước nhập thật.
- Q3 · Đã chốt 10 quyết định đầu database.md. Ngày tràn DATE, hạn 7 ngày từ nhận, chọn kỳ và xử lý dư thủ công. Không tự quyết ngoại lệ.
- Q4 trước mở cho khách. Quyền xem sau trả phòng, thời gian lưu hồ sơ, kênh gửi, ghim ưu tiên, thời hạn giữ chỗ, ngân sách Zalo và khôi phục dữ liệu.

Mốc đầu chỉ cần một phòng thử từ nhận khách đến thu tiền. Báo cáo lợi nhuận, hợp đồng tự điền, bảo trì, OCR và ngoại tuyến để sau. Xem [nhật ký](log.md).


Bàn giao theo [log.md](log.md). V2 chỉ là tham khảo lịch sử. Bắt đầu bằng dữ liệu giả khi chủ yêu cầu.
