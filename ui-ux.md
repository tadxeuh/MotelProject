# SheetProjMotel · Thiết kế trải nghiệm điện thoại

**P0 · Repo 1.0 · Sau duyệt dữ liệu 0.9 · 21/12/2026**  
Bản đặc tả và hình minh họa tĩnh. Chưa có giao diện chạy thật. Đọc cùng [PRD](PRD.md), [luồng F00–F07](flows.md), [dữ liệu](database.md), [quyền](security.md) và [tiêu chí T](log.md). Giá, ảnh và số liệu minh họa không dùng làm cấu hình.

## Tuyến chính thức

Bản này thay thế nhãn “Chọn điểm ghé” và nhóm Riêng trong PDF trang 1, 2, 6. Đưa A1–A4 vào chặng 6. Giữ dãy cam cuối cùng. Chỉ phòng chờ nằm ngoài tuyến. Xem [danh mục 50 mã](database.md).

**Trệt 1–8 → Trệt A 1A–8A → Lầu 1 1.1–1.8 → Lầu 1A 1.1A–1.8A → Lầu 2A 2.1A–2.8A → A1–A4 → Trệt B 1B–3B → Lầu B 1.1B–1.3B.**

Ví dụ ngày 21/12 có 14 phòng cần ghi, 4 phòng trễ là 4, 7A, A1 và 2B. Lượt mẫu khác PDF để thử đủ tám chặng.

**1 → 4 → 8 → 2A → 7A → 1.1 → 1.6 → 1.7A → 2.1A → 2.6A → A1 → A4 → 2B → 1.3B**

| Màn hình | Hành vi cần duyệt |
|---|---|
| R01–R02 | Từ ngày xuất phiếu dự kiến, giữ phòng thiếu số trong danh sách đến khi lưu đủ. Tự bỏ chặng rỗng. Trễ có nhãn riêng. Không xếp theo mã chữ hay số ngày trễ. |
| R03–R05 | Mở ô điện → Tiếp → nước → Lưu và tiếp. Chế độ đơn chỉ cần Lưu và tiếp. Giữ mã lớn, số cũ, kỳ, phòng kế và nút chính trong vùng nhìn khi có bàn phím. Không mở cùng lúc hai bàn phím. |
| R06–R08 | Cảnh báo số bất thường, tạm tính hoặc lưu điện khi chưa có nước. Nếu bỏ qua, giữ trong nhóm quay lại. Khi mở lại chỉ đặt con trỏ vào ô thiếu. |
| R09 | Sau 2.6A báo “Tiếp theo A1”. Sau A4 chuyển thẳng sang 2B trong ví dụ. Nếu nhóm A chưa đến ngày thì sang thẳng dãy B. Không thêm hộp xác nhận đổi tầng. |
| R10 | Khi lỗi mạng, giữ nhập liệu trong phiên và cho thử lại. Bản nháp bền trên máy sau khi đóng trình duyệt trong PDF là đề xuất sau MVP. Không báo đã đồng bộ khi chưa nhận phản hồi. |
| R11 | Giữ tổng đầu lượt để hiện tiến độ. Ví dụ đã ghé 14, thiếu nước 7A, 1.3B lỗi lưu, còn 12 đủ điều kiện nếu không có lỗi khác. Mở lại danh sách cần xử lý hoặc duyệt 12 phòng. Khởi động lại thì tải lại từ máy chủ. |

A01 đăng nhập theo quyền. M11 xem kết quả phát hành và gửi riêng, thử lại phần lỗi. M12 lọc công nợ rồi vào M06. M14 thay đơn giá có ngày hiệu lực. M15 xem số cũ, số mới và lịch sử. M16 thu chi chi tiết là đề xuất sau MVP. QR, gửi Zalo tự động và báo sửa chữa chưa được triển khai.

## 1. Trải nghiệm mục tiêu

Chủ cầm điện thoại đi qua một dãy phòng. Mỗi phòng bình thường chỉ cần nhập hai số và chạm **Lưu và tiếp**. Đơn giá, dịch vụ và mốc cũ được lấy sẵn. Khi về nhà, chủ kiểm tra nhóm có cảnh báo trước khi phát hành. Khách thấy số cần trả và hạn ngay khi mở phiếu.

| Người dùng | Trang vào | Điều hướng |
|---|---|---|
| Chủ | M01 Tổng quan sau đăng nhập | Tổng quan · Phòng · Ghi số · Phiếu · Khác |
| Khách thuê | K01 Kỳ hiện tại | Phiếu · Lịch sử · Tài khoản |
| Khách tìm phòng | P01 Trang mẫu, không yêu cầu đăng nhập khi mở công khai | Xem phòng hoặc đăng ký chờ. Đăng nhập ở đầu trang |

PDF cũ chỉ minh họa bố cục. Các đơn giá ví dụ và vị trí nhóm A lấy theo quy tắc trong database.md khi có khác biệt.

Ưu tiên thứ tự công việc thay vì đặt tất cả chức năng lên Dashboard. Mỗi màn hình có một hành động chính. Giữ tháng, bộ lọc, vị trí cuộn khi quay lại. Khi ghi, ẩn thanh 5 mục để dành chỗ cho thao tác lưu.

## 2. Quy chuẩn hình ảnh đề xuất

| Thành phần | Quy chuẩn |
|---|---|
| Phong cách | Nền sáng, ít viền, số tiền lớn, màu xanh lục đậm, góc bo nhẹ. Tránh biểu đồ và ảnh trang trí trong luồng ghi số |
| Màu | Nền #F4F6F3, thẻ #FFFFFF, chữ #142F2A, phụ #526863, nút chính #095748, nhấn #D9F3BD, lỗi #A32D26, cảnh báo #865205 |
| Chữ | Inter hỗ trợ tiếng Việt, dự phòng system-ui. Số tiền 28–32 px đậm, tiêu đề 22–24 px, nhập liệu 18–22 px, thân 16 px, nhãn 13–14 px. Số căn phải, chữ số đồng độ rộng |
| Kích thước | Lề 16 px, bước 4/8/12/16/24 px, bo thẻ 16 px, nút 12 px. Vùng chạm tối thiểu 44 × 44 px. Nút chính cao 52 px |
| Biểu tượng | Lucide 20–24 px kèm chữ. Màu chỉ hỗ trợ. Luôn có nhãn như Đã ghi, Tạm tính, Quá hạn |
| Thiết bị | Thiết kế gốc 390 × 844. Kiểm 360 × 800, 390 × 844 và phóng to chữ. Ở 360 px, giảm số cột nếu thiếu chỗ, không co số tiền đến mức khó đọc |
| Màn hình lớn | Từ 768 px đặt danh sách cạnh chi tiết. Từ 1.024 px dùng bảng đối chiếu, giữ cùng luồng và API. Không ép bảng desktop vào điện thoại |

Số hiển thị theo vi-VN. Tiền 1.800.000 đ, số nước 8,5 m³, ngày 25/12/2026. Không rút gọn tiền trong màn hình xác nhận. Cho nhập dấu phẩy hoặc dấu chấm thập phân ở ô đo và chuẩn hóa rõ trước khi lưu, không hiểu nhầm dấu phân cách hàng nghìn. Mã phòng là chuỗi.

## 3. Màn hình chủ trọ

### M01 · Tổng quan · F00 · T01–02

- Đầu trang có kỳ đang xem và ngày cập nhật. Khối tiền cho biết còn thu đến cuối kỳ hoặc hôm nay nếu kỳ chưa kết thúc, số quá hạn nằm trong số này. Phân biệt tiền phát sinh kỳ này với tiền đã nhận trong kỳ. Hiển thị nhãn cho phần dư đầu kỳ.
- Sơ đồ có 51 vị trí. 50 phòng có thứ tự, một phòng chờ đứng riêng. Hiển thị “14 phòng cần ghi” khi có 14 phòng hợp lệ. Tách trễ lịch ghi khỏi trễ hạn thanh toán. Không lấy 51 làm mẫu số của mọi lượt.
- Việc cần làm là các hàng chạm được: ghi số, nháp chờ duyệt, nợ quá hạn, khách chờ. Ưu tiên tiếp tục vòng ghi nếu đang dở. Không bắt nhập phòng trước.
- M07 có ba bộ lọc độc lập gồm tình trạng thuê, tiến độ ghi và công nợ. Nhãn và ký hiệu đi cùng màu. Chạm tên dãy để mở rộng vùng chọn.
- Nếu lỗi tải, giữ khung và tháng, báo “Chưa tải được tổng quan” với Thử lại. Chỉ dùng số 0 nếu truy vấn thành công. Không dùng số mẫu khi tải lỗi.

### M02 · Ghi theo tuyến · F02–03 · T07–08, T15, T19

1. Mở lượt hôm nay, mặc định Điện + Nước. Cho chọn Chỉ điện hoặc Chỉ nước. Giữ tháng làm bộ lọc báo cáo. Lượt hôm nay bao gồm kỳ trước chưa ghi, hiện đúng tháng trên mỗi phòng.
2. Trên cùng luôn có mã phòng, tháng, tiến độ, phòng kế. Hiện số cũ chỉ đọc, nguồn và đơn vị cạnh ô mới. Không hiển thị tên người thuê trên màn hình đi ghi nếu không cần.
3. Mở bàn phím số phù hợp thiết bị. Phím tiếp chuyển điện sang nước. Số mới để trống đến khi nhập. Hiện chênh lệch tại chỗ, mở chi tiết mới xem tiền. Không tự lưu số 0.
4. Khi không đọc được nước, chạm “Tạm tính nước”. Mở M03. Khi đang nhập, đưa nút lưu lên trên bàn phím và vùng an toàn, không che lỗi.
5. Chạm Lưu và tiếp. Chỉ chuyển khi máy chủ xác nhận. Bỏ qua giữ phòng trong danh sách cần quay lại. Nếu còn nhập dở, hỏi giữ nháp hoặc bỏ thay đổi. Kết thúc dãy tóm tắt số đã ghi, tạm và bỏ qua.

Nếu số mới thấp hơn mốc thực, chuyển tới kiểm tra thay đồng hồ. Nếu thấp hơn mốc quy đổi nhưng vẫn cao hơn mốc thật thì hiện giảm trừ, không báo nhập sai. Mất kết nối giữ dữ liệu trong phiên và có Thử lại. Chưa hứa lưu offline sau khi đóng trình duyệt.

### M03 · Tạm tính và đối soát · F03

Bảng trượt từ dưới lên có tên phòng, các kỳ thực đủ điều kiện, lượng từng kỳ, trung bình và số đề xuất. Ví dụ 8, 10, 9 m³ → 9 m³. Chỉ ghi tạm sau xác nhận. Không ghi số 337 thành số thực nếu mốc thật 328. Lấy tối đa 3 kỳ thực đủ tháng, có 1–2 thì dùng số có sẵn. Làm tròn tới m³ nguyên, 8,67 → 9. Không có lịch sử thì chủ nhập tay. Đổi giá, đồng hồ hoặc khách phải rà lại.

Kỳ sau hiển thị “Đã tính tạm 9 m³” ngay cạnh mốc thật. Đọc 345 thì tính thêm 8. Đọc 334 thì ghi rõ “Giảm trừ 3 m³”. Trường hợp nhiều kỳ xem [database.md](database.md).

### M04 · Duyệt và xuất nhóm · F04 · T09–10, T20

- Lọc Chờ duyệt / Cần kiểm tra / Đã xuất. Chưa chọn sẵn dòng cảnh báo. Chọn tất cả chỉ áp dụng cho nhóm đủ điều kiện trong bộ lọc đang xem. Tạm tính đã xác nhận vẫn có nhãn riêng.
- Mỗi dòng có ô chọn, phòng, điện, nước, tiền phát sinh, nhãn lỗi nếu có. Nút xem mẫu dùng cùng dữ liệu chốt. Thanh dưới hiển thị số đã chọn và tổng phát sinh mới, không cộng các dư cũ lần nữa.
- Bước cuối cho xem danh sách và tổng trước khi phát hành. Không gộp gửi tin với việc xuất trong MVP. Nút xác nhận ghi rõ số lượng, khóa trong lúc xử lý.
- Kết quả mẫu: 3 phòng, 2 thành công, 1 nháp vừa đổi. Giữ 2 kết quả, chạm dòng lỗi để xem bản mới, duyệt lại đúng 1 phòng. Khi mất phản hồi, truy vấn lại trước khi thử tiếp. PDF tổng có nhãn “Chỉ dành cho chủ”.

### M05 · Chi tiết phiếu · F04–05 · T05

Mở phòng chọn kỳ chưa hoàn tất đến lịch sớm nhất. Nếu đã chốt hết, mặc định chọn kỳ mới nhất đã phát hành. Lựa chọn kỳ của chủ được giữ khi tải lại dữ liệu trong màn hình.

Đầu phiếu gồm phòng, tháng, hạn, trạng thái và số còn trả hiện tại. Chạm Chi tiết để xem chỉ số cũ → mới, lượng, đơn giá, Internet, phí cố định và khoản khác. Hiện nhãn nước tạm và cách đối soát ngay trên phiếu. Tách dư trước, phát sinh, tiền đã thu, còn lại. Bản phát hành có ngày chốt và số tiền lúc xuất. Dữ liệu thu sau đó nằm trong lịch sử. Nháp hiển thị ngày xuất dự kiến và tổng cần trả từ máy chủ. Bản chốt giữ ngày xuất, dư kỳ trước, phát sinh, đã phân bổ và tổng cần trả riêng với công nợ hiện tại.

Trước khi ghi nhận khách đã nhận phiếu, hiện “Chờ khách nhận”, không hiện quá hạn. Chủ ghi nhận ngày nhận có căn cứ. Hiện hạn sau 7 ngày, trễ từ ngày kế tiếp. Gửi lại không đặt lại hạn. Với bản điều chỉnh, mặc định giữ hạn nếu khách đã nhận. Chủ có thể chọn tính 7 ngày từ khi khách nhận bản mới. Chủ có Ghi nhận thu, ảnh PNG cho Zalo và PDF A5 dọc 148 × 210 mm để in. Cả hai dùng bản chụp BILLING với thông tin người thuê tại lúc xuất, số đo cũ/mới, tổng cần trả bằng số và chữ. PDF dùng chữ vector có font tiếng Việt. Hạn hiển thị theo ngày nhận đã xác nhận của phiên bản. Nếu thiết bị không hỗ trợ chia sẻ tệp, chuyển sang tải file. Khách không thấy nút quản trị.

### M06 · Ghi nhận thu · F05 · T06, T16

Chọn tiền mặt hoặc chuyển khoản đã kiểm tra, nhập số thực nhận, thời điểm và ghi chú tùy chọn. Nút Thu đủ điền số còn thiếu, không tự lưu. Trước xác nhận, hiện phân bổ từng kỳ và số còn lại dự kiến. Vượt nợ, sai phòng hoặc số dư vừa đổi phải xem lại.

Ví dụ T05–06: 1.7A phát sinh 2.600.000 đ, dư trước 200.000 đ, nhận 1.000.000 đ, còn 1.800.000 đ. Chủ có thể phân bổ nhiều kỳ trong một lần thu, xem dư sau phân bổ và xác nhận phần chưa phân bổ. Luôn hiện phần chưa phân bổ và lựa chọn giữ dư, dùng cho kỳ cụ thể hoặc hoàn. Mỗi lần thu có biên nhận riêng. Chỉ làm trống form khi máy chủ xác nhận thành công. Khi gửi lại cùng nội dung sau lỗi, giữ khóa yêu cầu. Nếu mất phản hồi, hiện “Đang kiểm tra lần thu” và dùng lại khóa thao tác.

### M07 sơ đồ · M08 chi tiết · M10 nhận khách · F01 · T03–04

M10 tách tiền cọc và tháng đầu, tổng nhận chung chỉ đối chiếu một lần. M04–05 hiển thị nhãn “Phiếu đầu · tiền phòng mặc định 0”. Phiếu sau hiển thị rõ khoảng tháng vừa ở. Không đánh dấu phiếu đầu dựa trên số bản ghi đã import.

Chạm phòng → Tổng quan, Người ở, Điện nước, Phiếu, Lịch sử. Phòng trống có nút Nhận khách. Ba bước ngắn: đại diện và người ở cùng → ngày, giá, dịch vụ, cọc đã nhận → chỉ số bàn giao và xác nhận. Sửa tên không tạo dòng mới. Không tự gán tài khoản cho người ở cùng. Nếu phòng vừa được giữ, báo xung đột trước khi ghi.

### M13 · Trả phòng · F06 · T11

Hiện tiền thuê đủ tháng chưa tính, kỳ lẻ 0 đ, phí vệ sinh mặc định 0 và lý do, cọc còn giữ, bù, cần hoàn hoặc thu thêm. Trước 6 tháng luôn chờ chủ duyệt cọc.

Tách Báo sắp trả khỏi Hoàn tất bàn giao. Chốt điện nước cuối, duyệt nợ, cọc được bù hoặc hoàn, xem số thực cần trả. Không đóng tự động khi chưa chốt được nước. Chủ xác nhận thu hồi quyền cũ, chọn Bảo trì hoặc Sẵn sàng. Chỉ gợi ý khách chờ khi phòng có thể nhận.

### M09 · Khách chờ · F07 · T12

Chỉ chủ thấy liên hệ. Danh sách ghim, ngày muốn thuê, ngày đăng ký và trạng thái. Có Gọi, Hẹn, Giữ chỗ và Đã hết nhu cầu. Đề xuất người đã ghim và phù hợp ngày vào, sau đó xét thứ tự đăng ký. Chủ duyệt trước khi liên hệ. Không tự giữ nếu hai người đang cùng được xem xét.

## 4. Khách thuê và người tìm phòng

- **K01** · Khách vào phiếu của đợt được cấp quyền, thấy còn trả, hạn và lịch sử. Không có xác nhận thu tiền mặt. QR và báo đã chuyển chỉ bật sau khi tích hợp. Khi quyền hết hạn xóa nội dung riêng và hướng dẫn liên hệ chủ. Không xem PDF tổng.
- **K01 · Lịch sử** · Lịch sử lọc theo kỳ, phân biệt tiền đã nhận và thông báo đang chờ xác minh. Đổi tài khoản không để lại dữ liệu cũ trên màn hình. **K02** dành cho báo sửa chữa sau MVP.
- **P01** · Một ảnh mẫu, giá tháng, số trống thực, cọc, dịch vụ, vị trí và hẹn xem. Khi hết chỗ đổi hành động thành “Đăng ký chờ”. Không hiện mã hay tên người ở. Chưa có dữ liệu thì hiển thị “Liên hệ kiểm tra phòng”.
- **P02** · Chỉ lấy tên, kênh liên hệ, ngày muốn vào và đồng ý được liên hệ. Trả lời chung, không tiết lộ người đã đăng ký. Không yêu cầu CCCD tại đây.

## 5. Hợp đồng UI và kiểm tra

| Trạng thái | Phản hồi bắt buộc |
|---|---|
| Đang tải | Giữ vị trí khối dữ liệu, không cho xác nhận trên số cũ |
| Trống | Nêu rõ không có dữ liệu trong kỳ và thao tác tiếp theo |
| Xung đột phiên bản | Hiện số vừa nhập và bản máy chủ, không tự ghi đè |
| Lỗi mạng | Giữ dữ liệu chưa gửi trong phiên. Không tự gửi lại với khóa khác |
| Thành công một phần | Hiển thị số thành công, lỗi, chưa rõ. Nút xử lý theo đúng nhóm |
| Hết quyền | Xóa dữ liệu riêng, yêu cầu đăng nhập lại |
| Lỗi biểu mẫu | Nhãn lỗi ngay cạnh ô, đưa tiêu điểm tới lỗi đầu và đọc được bằng trình đọc màn hình |

Đề xuất tái sử dụng AppShell, PeriodPicker, RoomTile, ReadingField, AmountSummary, ReviewSheet và StatusLabel. Chỉ tách component khi có nhu cầu. Tailwind và shadcn/ui cho khung, Lucide cho icon, React Hook Form và Zod cho form, TanStack Query cho dữ liệu theo tài khoản/kỳ. Máy chủ quyết định số chính thức.

Trước nghiệm thu: kiểm tra 360/390 px, bàn phím số, nút quay lại, mạng chậm, ngày chuyển tháng giờ Việt Nam, số tiền dài, điều hướng bàn phím, focus và người dùng đổi phiên. T01–T36 là ca dự kiến. Màn hình PDF minh họa nhiều thời điểm độc lập, không phải ảnh chụp app đang chạy.
