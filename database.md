# SheetProjMotel · Thiết kế dữ liệu và ERD

**P0 · Repo 1.0 · Thiết kế 0.9 đã chốt · 21/12/2026**  
Phạm vi MT-00. Thiết kế logic cho Supabase PostgreSQL. Chưa có migration, dữ liệu thật hoặc quyết định chuyển V2. Căn cứ [PRD](PRD.md), [luồng](flows.md), [kiến trúc](architecture.md), [quyền](security.md) và [màn hình](ui-ux.md).

## Đối chiếu 10 quyết định · đọc trước ERD

Đọc trực tiếp Master List (tiêu đề, đơn giá và mẫu H4:AD500), BILLING, HĐDV và tiêu đề DS TẠM TRÚ. Các vị trí ô dưới đây giúp kiểm lại logic. Dữ liệu mẫu chưa được kiểm toán toàn bộ. Không đưa hồ sơ khách vào repo. Quy tắc ở đây thay thế ví dụ cũ trong PDF.

| # | Bằng chứng từ Sheet | Quyết định thiết kế |
|---|---|---|
| 1 | Master List H,W theo ngày hợp đồng. BILLING H11 lấy K theo kỳ, tên và phòng. F11 mẫu là 2 nhưng H11 không nhân theo F11 | Nhận phòng thu cọc 2.500.000 đ và tiền tháng đầu 2.500.000 đ theo ví dụ chủ xác nhận. Phiếu định kỳ đầu mặc định 0 tiền phòng, tính điện nước và dịch vụ áp dụng. Xem lịch mẫu bên dưới |
| 2 | W dùng DATE theo ngày của H | Chủ chọn tràn ngày sang tháng sau. Giữ tháng danh nghĩa và ngày gốc riêng |
| 3 | HĐDV dòng 33 ghi 7 ngày từ nhận. AD đếm từ Y, BILLING dùng TODAY() | Chủ chọn 7 ngày từ ngày nhận. Ngày phát hành phải lưu cố định. Mốc 10 ngày trong HĐDV 65–66 không tự đóng đợt |
| 4 | Không thấy công thức lấy trung bình trong mẫu cột N,O | Dùng tối đa 3 kỳ thực đủ tháng gần nhất cùng đợt và đồng hồ. Có 1–2 kỳ dùng số có sẵn. Không có thì chủ nhập tay |
| 5 | BILLING F13 trừ hai mốc, không xác định cách làm tròn tạm tính | Làm tròn trung bình một lần đến m³ nguyên gần nhất, 8,67 thành 9. Đề xuất 0,5 làm tròn lên. Không làm tròn mốc đo thật |
| 6 | Master List M2, O2, P2 lần lượt 4.000 đ/kWh, 25.000 đ/m³, 100.000 đ/line. BILLING G12 ghi cứng 4.000, G13–14 tham chiếu Sheet | Dùng giá chung theo Sheet làm mặc định khi đối chiếu. Lưu giá hiệu lực theo đợt, Internet nhân số line P. K là tiền phòng, Q phí cố định, R/S phí khác và diễn giải chỉ cộng khi T bật. Không suy ra ngoại lệ giá khi chưa xác minh |
| 7 | X, Z, AB, AC thể hiện phát hành, đã thu, thực thu và dư theo dòng | Chủ chọn kỳ và số tiền phân bổ mỗi lần. Không tự trừ nợ cũ |
| 8 | AC có thể âm, không thể suy ra đã hoàn hay chưa | Chủ quyết định giữ dư, dùng cho kỳ cụ thể hoặc hoàn. Không tự chuyển kỳ |
| 9 | V và BILLING dòng 17 cộng khi nhận cọc, trừ khi trả. HĐDV 23, 28, 54 có điều kiện hoàn | Cọc chuẩn 2.500.000 đ. Đủ tháng tính tiền phòng một lần. Kỳ cuối không đủ tháng không tính thêm tiền phòng. Điện nước và phí vệ sinh nếu phòng dơ được quyết toán với cọc |
| 10 | DS TẠM TRÚ và Master List có dữ liệu trùng vai trò | Phương án B đã chốt. Chỉ chuyển trạng thái vận hành cần thiết theo mục 8 |

### Lịch mẫu · kiểm tra không thu trùng

| Mốc | Khoản thu | Khoảng tiền phòng |
|---|---|---|
| 15/11 nhận phòng | Cọc 2.500.000 + tháng đầu 2.500.000 = 5.000.000 đ. Chốt số đầu | 15/11 đến trước 15/12 |
| 15/12 phiếu định kỳ đầu | Tiền phòng mặc định 0. Điện nước và dịch vụ theo thỏa thuận | Trống, vì tháng đầu đã thu |
| 15/01 phiếu định kỳ thứ hai | Tiền phòng tháng vừa ở và điện nước theo mốc thực. Dịch vụ theo thỏa thuận | 15/12 đến trước 15/01 |
| 15/02 nếu tiếp tục ở | Thu tháng vừa qua cùng điện nước và dịch vụ áp dụng | 15/01 đến trước 15/02 |

Chỉ tháng đầu thu trước. Từ phiếu định kỳ thứ hai thu tiền thuê cho tháng đã ở, không thu trước tháng kế. Xác định phiếu đầu theo lịch gốc của đợt, không theo số phiếu có trong app. Ghi trễ không dời khoảng thuê. Điều chỉnh tiền phòng từng kỳ cần lý do, giữ nguyên đơn giá hợp đồng. Khi bổ sung tiền phòng vào kỳ đầu, chủ xác nhận đã đối chiếu để tránh thu trùng. Kiểm thử khách rời 05/01 sau phiếu 15/12 thì khoảng 15/12–05/01 là kỳ lẻ, không cộng tiền phòng, chỉ quyết toán khoản thực tế và cọc.

Đề xuất rent_covered_until lưu mốc kết thúc khoảng thuê đã thu trước khi mở đợt hoặc chuyển nguồn. Không coi đây là số dư tài chính. Khi tính tiền phòng, so với các khoảng đã lập phiếu hiệu lực. Hai đầu rent_from, rent_to cùng trống nếu phiếu chỉ có điện nước. Nếu có tiền thuê, cả hai bắt buộc và rent_to lớn hơn rent_from. Cấm ghi trùng khoảng trong cùng đợt, kể cả lúc quyết toán. Ví dụ 2.500.000 đ tiền phòng không thay thế đơn giá từng đợt trong K.

### Lịch và hạn thanh toán

- billing_month là ngày 01 của tháng danh nghĩa. scheduled_on = billing_month + (bill_day − 1) ngày lịch. Ví dụ ngày gốc 31, kỳ 02/2027 hẹn 03/03, kỳ 03/2027 hẹn 31/03. Kỳ 02/2028 hẹn 02/03. Không cộng một tháng vào ngày đã tràn. Không dùng ngày thực ghi làm ngày gốc. Khoảng thuê dạng [rent_from, rent_to), không chồng ngày.
- Dashboard suy ra cả lịch chưa có dòng. Khi chủ mở lượt ghi, ensure_period bổ sung kỳ thiếu từ kỳ đầu hợp lệ đến các mốc đã tới, kể cả tháng trước bị tràn. Chỉ sau đó lọc theo scheduled_on. Một phòng có thể có hai mốc trong cùng tháng thực. Xem báo cáo không sinh dữ liệu.
- received_at trên invoices là thời điểm khách nhận phiếu, khác payments.received_at là lúc nhận tiền. Đề xuất chủ xác nhận nhận phiếu thủ công hoặc dùng bằng chứng giao thành công đã duyệt. Gửi đi chưa đủ. Khi chưa nhận, hiện “Chờ xác nhận nhận phiếu”, chưa có hạn, không tính quá hạn. Ghi nhận lần đầu một lần, có audit. Gửi lại cùng phiên bản không đổi hạn.
- due_on = ngày nhận tại Việt Nam + 7 ngày lịch. Nhận 19/12 thì hết hạn cuối 26/12, từ 27/12 mới trễ nếu còn nợ. Ngày nhận phải từ ngày xuất đến hôm nay theo giờ Việt Nam. Phiếu điều chỉnh mặc định giữ ngày nhận và hạn cũ nếu đã nhận. Chủ có thể chọn tính 7 ngày từ ngày khách nhận phiên bản mới. Không dùng TODAY() khi tải lại bản cũ.

## 1. Đọc trước khi duyệt

- Một nhà trọ, một kiểu phòng. Không thêm bảng chuỗi cơ sở hoặc gói thuê phần mềm. Phòng là tài sản. Đợt thuê là căn cứ để tính tiền và cấp quyền. Một người có thể thuê lại.
- Một dòng Master List tương ứng **một đợt thuê × một tháng danh nghĩa cho kỳ regular**. Nếu đổi khách giữa tháng, cùng phòng có hai dòng hợp lệ. Không dùng số phòng làm danh tính khách.
- Một người ở cùng không tự có quyền xem tiền. Mặc định chỉ cấp cho tài khoản đã xác minh và được chủ mời.
- Đơn giá và phiếu chốt giữ lịch sử. Nợ cũ chỉ là thông tin chuyển tiếp. Khoản thu và tiền cọc có sổ riêng.
- Thiết kế logic đã chốt. Mục 10 ghi các quyết định vận hành trước dữ liệu thật. Ảnh minh họa trong PDF không phải dữ liệu gốc.

## Danh mục và lịch ghi · Q2 đã chốt phần tuyến

51 vị trí trên sơ đồ. 50 phòng có mã trong tuyến. Phòng chờ là vị trí thứ 51, không có thứ tự ghi. Bảng dưới là cấu hình ban đầu cần đối chiếu khi nhập, không dùng làm danh sách cố định trong giao diện.

| Chặng | Khu vực | Mã hiển thị theo thứ tự | route_order |
|---|---|---|---|
| 1 | Trệt | 1, 2, 3, 4, 5, 6, 7, 8 | 1–8 |
| 2 | Trệt A | 1A, 2A, 3A, 4A, 5A, 6A, 7A, 8A | 9–16 |
| 3 | Lầu 1 | 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8 | 17–24 |
| 4 | Lầu 1A | 1.1A, 1.2A, 1.3A, 1.4A, 1.5A, 1.6A, 1.7A, 1.8A | 25–32 |
| 5 | Lầu 2A | 2.1A, 2.2A, 2.3A, 2.4A, 2.5A, 2.6A, 2.7A, 2.8A | 33–40 |
| 6 | Nhóm A | A1, A2, A3, A4 | 41–44 |
| 7 | Trệt B | 1B, 2B, 3B | 45–47 |
| 8 | Lầu 1B | 1.1B, 1.2B, 1.3B | 48–50 |

- Dùng khóa nội bộ của rooms khi nối dữ liệu. code là chuỗi duy nhất với phòng thường. Không thêm P, không đổi A1 thành 1A. Mã nguồn như 1.0 chỉ ánh xạ sang 1 sau khi đối chiếu. Trùng hoặc không khớp thì cách ly để kiểm tra, không tự tạo phòng.
- Đề xuất room_kind = regular hoặc waiting. Chỉ waiting được phép thiếu code, hiển thị “Phòng chờ”. Tối đa một dòng waiting, route_order luôn NULL. Không gán khách từ danh sách chờ vào dòng này. Tạm loại khỏi số trống công khai và công suất cho đến khi chủ xác nhận khả năng cho thuê.
- regular có route_order duy nhất, dương. Chỉ mục duy nhất có điều kiện trên route_order khác NULL. Đổi tuyến về sau phải cập nhật nguyên tử. Không có bảng phiên đi ghi ở MVP. Tuyến được suy ra từ phòng và kỳ.
- leases.bill_day là ngày xuất phiếu dự kiến của đợt thuê, 1–31. periods.scheduled_on lưu ngày cụ thể từng kỳ theo Asia/Ho_Chi_Minh. Ngày không tồn tại tràn theo quy tắc ở đầu tài liệu. Giữ nguyên lịch kỳ đã tạo khi đổi ngày cho kỳ sau. Thiếu lịch khi nhập thì đưa vào nhóm cần kiểm tra.
- scheduled_on mở quyền ghi thường kỳ. readings.actual_at là thời điểm đọc thực, invoices.issued_at là lúc phát hành, due_on là hạn thanh toán. Không lấy ba mốc này thay nhau. Ghi muộn không đổi kỳ. Chỉ tính hạn từ khi khách nhận phiếu.

### Truy vấn lượt ghi · F02–F03

1. Chỉ chủ được lấy danh sách. Lọc kỳ regular đang mở của đợt thuê hiệu lực, phòng regular có tuyến và scheduled_on không sau ngày địa phương của máy chủ. Bao gồm kỳ trước còn thiếu. Bàn giao và quyết toán đi luồng riêng. Không phát sinh kỳ từ thao tác xem.
2. Chọn điện, nước hoặc cả hai. Gom theo period_id trước khi đếm để tránh nhân đôi do hai đồng hồ. Thiếu bản ghi hợp lệ của loại đang chọn mới cần nhập. Số 0 hợp lệ khác NULL. Nước tạm đã xác nhận được tính là đã nhập, vẫn gắn nhãn khi duyệt. Thiếu mốc hoặc thay đồng hồ chưa xử lý phải hiện cảnh báo riêng.
3. Sắp route_order tăng dần sau khi lọc. Không ưu tiên ngày cũ đến mức đảo tuyến. Hai kỳ thiếu cùng phòng thì mở kỳ cũ nhất, khóa kỳ sau đến khi có mốc hợp lệ. Không dùng một lần đọc cho hai kỳ. Phiếu đã phát hành còn nợ chỉ vào công nợ.
4. Lưu riêng loại được gửi. Kiểm tra lại quyền, đợt, kỳ, ngày, đồng hồ và phiên bản trong giao dịch. Gửi lại cùng khóa trả kết quả cũ. Xung đột yêu cầu tải lại và so sánh. Bỏ qua không tạo readings. Chỉ bản đã lưu trên máy chủ mới dùng tính tiền. Chỉ mục đề xuất periods(scheduled_on, lease_id) cho kỳ mở, tận dụng khóa readings theo kỳ và đồng hồ.

## 2. ERD theo nhóm

21 bảng dự kiến gồm 20 bảng chính và outbox dùng sau MVP. auth_users là bảng ngoài do Supabase quản lý. property_settings chưa nằm trong ERD.

Đọc ký hiệu Mermaid: || đúng một, o| không hoặc một, o{ không hoặc nhiều, |{ ít nhất một. Sơ đồ chia theo luồng để đọc trên GitHub. Bảng lặp ở hai hình vẫn là cùng một bảng.

### A · Nhận phòng và quyền truy cập · F01, F06, F07

```mermaid
erDiagram
  rooms ||--o{ leases : hosts
  leases ||--o{ lease_members : includes
  people ||--o{ lease_members : joins
  auth_users ||--o| profiles : maps
  profiles ||--o{ lease_access : receives
  lease_members ||--o{ lease_access : authorizes
  rooms ||--o{ holds : reserves
  requests ||--o{ holds : requests
  holds o|--o| leases : converts
  leases ||--o{ deposits : posts
```

### B · Đồng hồ, dòng tháng và phiếu · F02–F04

```mermaid
erDiagram
  rooms ||--o{ meters : contains
  leases ||--o{ lease_rates : defines
  leases ||--o{ periods : spans
  lease_rates ||--o{ periods : defaults
  profiles ||--o{ readings : records
  readings o|--o{ readings : previous_actual
  invoices o|--o| invoices : replaces
  periods ||--o{ readings : collects
  meters ||--o{ readings : measures
  periods ||--o{ invoices : versions
  invoices ||--|{ invoice_lines : freezes
  readings o|--o{ invoice_lines : explains
  invoices ||--o{ outbox : queues
```

### C · Thu tiền và đối soát · F05–F06

```mermaid
erDiagram
  leases ||--o{ payments : receives
  payments ||--o{ allocations : distributes
  invoices o|--o{ allocations : at_version
  payments o|--o| payments : reverses
  leases ||--o| opening_balances : begins_with
  opening_balances o|--o{ allocations : clears
  periods o|--o{ allocations : settles
  periods ||--o{ invoices : bills
  leases ||--o{ deposits : records
  deposits o|--o| payments : offsets
  profiles ||--o{ command_keys : submits
  profiles o|--o{ audit_events : acts
```

Đợt nháp có thể chưa có thành viên. Đợt active phải có đại diện. Mỗi phân bổ chọn đúng một đích, hoặc cặp kỳ và phiên bản phiếu, hoặc số dư mở sổ. Khoản chưa phân bổ có thể chưa có dòng allocations. Phân bổ hóa đơn gắn với dòng kỳ ổn định. Khi thay phiên bản phiếu, số đã thu không mất. Phân bổ vào phiếu lưu phiên bản tại thời điểm phân bổ. Vai trò hệ thống trong audit không cần hồ sơ con người.

## 3. Từ điển bảng

Quy ước: id uuid PK trừ ngoại lệ được ghi, FK chỉ bảng đích, U là duy nhất, ? cho phép trống. Mọi bảng có created_at timestamptz. Dữ liệu sửa được có updated_at và version int tăng dần. Tiền VND bigint, chỉ số numeric(14,3), ngày date, thời điểm timestamptz, lịch tính theo Asia/Ho_Chi_Minh. API truyền tiền dạng chuỗi số nguyên khi có nguy cơ mất độ chính xác. Không dùng float cho tiền. Trạng thái text có danh sách giá trị hợp lệ.

### A · Danh mục và hồ sơ

| Bảng | Trường chính ngoài quy ước | Ràng buộc hoặc mục đích |
|---|---|---|
| profiles | id FK auth.users, role, enabled boolean | owner, tenant. Chỉ quản trị tin cậy cấp vai trò. auth_users trong ERD là auth.users |
| rooms | code text? U, room_kind, zone text?, route_order int? U, condition, list_price bigint, notes? | ready, maintenance, inactive. Mã chuẩn hóa khoảng trắng, giữ nguyên 1.0, A3, 1.3B. Không lưu occupied bằng cờ thứ hai |
| people | display_name text, phone text?, birth_year?, registration_ref text? | Hồ sơ riêng của chủ. Không thu ảnh giấy tờ trong MVP. DS TẠM TRÚ E–L có thêm thông tin định danh và địa chỉ. Không mặc định nhập giấy tờ. Địa chỉ in BILLING chỉ lấy nếu cần và đã duyệt |
| leases | room_id FK rooms, starts_at, ends_at?, status, hold_id? U FK holds, bill_day smallint, first_billing_month date, rent_covered_until date?, notice_at?, expected_end_on?, end_reason?, deposit_expected bigint | draft, active, closed, cancelled. Kết thúc sau lúc vào. Mốc bàn giao dùng giờ thực tế |
| lease_members | lease_id FK leases, person_id FK people, is_primary boolean, joined_at, left_at? | U theo đợt, người, lúc tham gia. Đúng một đại diện đang ở cho đợt active |
| lease_access | member_id FK lease_members, user_id FK profiles, granted_at, revoked_at? | Tối đa một quyền còn hiệu lực theo cặp. Kiểm tra cả ngày rời và trạng thái thuê |
| lease_rates | lease_id FK leases, valid_from date, valid_to date?, rent, electric_price, water_price, internet_unit_price, internet_lines, fixed_fee, fixed_label? | Đơn giá không âm. Các khoảng hiệu lực không chồng nhau trong một đợt |
| requests | name, phone, wanted_on date?, pinned boolean, state, consent_at, appointment_at?, last_contacted_at?, note? | new, contacted, invited, converted, withdrawn. Chỉ chủ xem. Không biến thành hồ sơ thuê khi chưa xác nhận |
| holds | request_id FK requests, room_id FK rooms, expires_at, state | active, expired, released, converted. Tại một thời điểm chỉ một lượt giữ hợp lệ mỗi phòng |

Cấu hình một nhà trọ có thể giữ tĩnh ở MVP. Nếu chủ cần sửa trực tiếp thì thêm property_settings một dòng độc lập ở giai đoạn sau, chỉ công khai trường được phép. Không đổi giá phiếu cũ. Số trống do truy vấn xác định. Giá niêm yết có thể khác giá khách cũ. Nếu giá phòng sẵn sàng khác nhau thì hiển thị khoảng giá. Khi chưa chốt giá, không hiển thị 0 đồng.

### B · Chỉ số và tính tiền

| Bảng | Trường chính | Bất biến |
|---|---|---|
| meters | room_id FK rooms, kind, installed_at, retired_at?, serial?, retired_reason? | electricity hoặc water. Không chồng thời gian của hai đồng hồ cùng loại trong mô hình một đồng hồ mỗi loại |
| periods | lease_id FK leases, billing_month date, kind, scheduled_on date, rate_id FK lease_rates, rent_from date?, rent_to date?, state, draft_charges jsonb | kind = move_in hoặc regular. U(lease_id, billing_month, kind). Tối đa một move_in mỗi đợt. billing_month là ngày 01. draft_charges chỉ giữ điều chỉnh nháp có nhãn, tiền và lý do. Khóa khi phát hành |
| readings | period_id FK periods, meter_id FK meters, segment_no int, previous_actual_reading_id? FK readings, note?, start_actual?, end_actual?, actual_at?, estimated_qty?, settled_qty, source, basis jsonb?, recorded_by FK profiles | U(period_id, meter_id, segment_no). source là actual, estimate, import_anchor hoặc handover. Điện không cho estimate. basis giữ ID kỳ dùng tính tạm và mốc thực |
| invoices | period_id FK periods, revision int, number text U, state, issued_at, received_at?, receipt_source?, due_on?, charge_total, prior_balance_snapshot, paid_snapshot, template_version, replaces_id? U FK invoices, reason? | U(period_id, revision). Một phiên bản issued mỗi kỳ. Các phiên bản cũ superseded hoặc void giữ nguyên số liệu |
| invoice_lines | invoice_id FK invoices, seq int, kind, label, quantity numeric, unit_price, amount, reading_id? FK readings, basis_snapshot jsonb? | U(invoice_id, seq). Tiền phòng, điện, nước, Internet, cố định, khác, điều chỉnh. Giảm trừ phải có căn cứ. Chốt số cũ/mới và nhãn ước tính |

Đoạn import_anchor dùng segment_no = 0, các đoạn vận hành dùng số dương. Khi nhận phòng, lưu `handover` tại `move_in`, segment_no = 1. Lấy `start_actual` của đúng đồng hồ làm mốc cho lần đo thực đầu tiên, kể cả 0. Bản ghi bàn giao để trống `end_actual` và không biểu thị tiêu thụ. Đồng hồ chạy liên tục theo phòng. Chủ có thể dùng phần nguyên của mốc gần nhất hoặc nhập số thực mới khi nhận khách. Chỉ nhập số nguyên, không làm tròn lên. Dữ liệu lịch sử có phần lẻ được giữ nguyên. Đoạn nháp có thể thiếu số mới. Không lấy 0 thay cho số chưa biết. Lần đổi đồng hồ giữ hai đoạn riêng, không trừ giữa hai thiết bị. Sau chốt, điều chỉnh bằng phiên bản mới, không sửa nội dung bản cũ.

### C · Thu tiền, gửi tin và lịch sử

| Bảng | Trường chính | Bất biến |
|---|---|---|
| opening_balances | lease_id U FK leases, as_of_date, amount_signed, source_ref U, verified_at, basis jsonb | B mở sổ một lần. Dương là nợ, âm là dư. Tách cọc. Không phát hành hay tính doanh thu mới |
| payments | lease_id FK leases, amount, kind, method, received_at, provider?, external_ref?, receipt_group_ref?, deposit_id? U FK deposits, reverses_id? U FK payments | amount dương, kind receipt, refund, credit_apply hoặc reversal. method cash, bank, deposit_offset. Một mã ngân hàng xác minh chỉ ghi một lần |
| allocations | payment_id FK payments, period_id? FK periods, invoice_id? FK invoices, opening_id? FK opening_balances, amount, applied_at | Đích XOR theo ERD C. Cùng đợt, đúng phiên bản khi phân bổ. Tổng không vượt nguồn. Xem mục 6 |
| deposits | lease_id FK leases, kind, amount, occurred_at, receipt_group_ref?, reason | opening, receipt (nhận), refund (hoàn), offset (bù nợ), retain (giữ lại có lý do). Số dư cọc không âm. Bù nợ tạo đúng một payment liên kết trong cùng giao dịch |
| command_keys | actor_id FK profiles, action, request_key uuid, payload_fingerprint, result_ref | U(actor_id, action, request_key). Lưu kết quả tối thiểu, không lưu dữ liệu hồ sơ thô |
| audit_events | actor_id? FK profiles, action, entity_type, entity_id uuid, reason?, request_key?, occurred_at | Chỉ thêm. Tham chiếu đa loại được kiểm tra trong hàm ghi. Không sao chép thông tin nhạy cảm |
| outbox | invoice_id FK invoices, recipient_ref, channel, message_kind, state, attempts, next_attempt_at?, provider_ref? | Sau MVP. U(invoice_id, recipient_ref, channel, loại tin) với trường loại tin message_kind. Kiểm tra quyền và số liên hệ trước gửi |

## 4. Các ràng buộc cần hiện thực khi viết migration

- Chặn đợt thuê giao nhau bằng exclusion constraint trên room_id và khoảng thời gian [vào, ra). Kết thúc mở là vô hạn. Chỉ áp dụng đợt active và closed. Giữ chỗ và nhận phòng cùng khóa bản ghi phòng. Không tính giữ chỗ đã hết hạn dù Cron chưa chạy.
- Một đại diện chưa rời dùng unique index có điều kiện. Đảm bảo có ít nhất một người bằng lệnh kích hoạt hoặc ràng buộc trì hoãn cuối giao dịch. Một phiếu issued mỗi kỳ dùng unique index có điều kiện.
- Chỉ mục cho luồng chính: periods(billing_month, state), readings(meter_id, actual_at), leases(room_id, starts_at), lease_access(user_id, revoked_at), allocations(period_id), invoices(due_on) cho phiếu hiệu lực, requests(state, pinned, wanted_on), outbox(state, next_attempt_at). Tránh tạo lại chỉ mục đã có từ PK/U. Kiểm tra kế hoạch truy vấn bằng dữ liệu thử.
- Bảo vệ quan hệ nhiều bảng bằng FK ghép hoặc hàm giao dịch có khóa. Đồng hồ phải thuộc phòng của đợt, giá phải thuộc đợt, phân bổ không đi sang người thuê khác. Không xóa dây chuyền lịch sử tiền khi vô hiệu tài khoản.
- Giới hạn ghi vào bảng tiền. Xác minh người gọi trong từng RPC, RLS cho bảng đọc, kiểm tra quyền khi tải tệp. Chỉ chủ thấy danh sách chờ và PDF tổng. Xem [S1–S5](security.md).

## 5. Lệnh và giao dịch

| Lệnh | Phải cùng thành công hoặc cùng hoàn tác | Lỗi cần hiện trên UI |
|---|---|---|
| open_lease | Khóa phòng, kiểm tra lịch, tạo người/đợt/thành viên, giá, cọc thực nhận nếu có, kỳ, mốc đầu và chuyển giữ chỗ | Phòng vừa được nhận, chưa đủ mốc, không tự ghi trùng |
| ensure_period | Chỉ thêm dòng thiếu của đợt giao với kỳ theo khóa duy nhất | Thiếu giá hoặc ngày chốt thì đánh dấu cần kiểm tra. Mở báo cáo không gọi lệnh |
| save_reading | Kiểm tra version dòng kỳ rồi lưu đoạn, nguồn, lịch sử và tăng version | Xung đột thì giữ số vừa nhập, cho so bản mới trước khi lưu |
| issue_invoice | Khóa kỳ, xác minh version và số liệu, tính lại phía DB, chốt dòng, phiên bản, audit và outbox nếu bật | Trả kết quả từng phòng. Không bỏ phiếu đã thành công nếu phòng khác lỗi |
| record_payment | Khóa dư nợ theo thứ tự kỳ cố định, kiểm tra quyền, số tiền, ghi thu và phân bổ | Dư thay đổi thì rà lại. Vượt nợ cần chủ chọn xử lý phần dư |
| close_lease | Xác minh chốt số cuối, quyết toán, xử lý cọc, thu hồi quyền và chuyển trạng thái phòng | Chưa chốt nước hoặc còn tranh chấp thì chờ chủ duyệt, chưa đưa phòng lên trang công khai |

Lệnh ghi dùng khóa chống lặp trong cùng giao dịch với kết quả. Mất phản hồi thì tra lại hoặc thử với khóa cũ. Cùng khóa nhưng khác dữ liệu trả lỗi. Không giữ giao dịch DB mở để kết xuất PDF hay gọi Zalo. Nếu đổi giá giữa kỳ, chặn tự tính cho đến khi chủ duyệt.

## 6. Cách kiểm tiền và nước

**Ví dụ kỳ định kỳ thứ hai trở đi** · Phòng 1.7A tháng 12/2026. Dữ liệu giả theo T05 và T06, không phải bảng giá.

| Dòng | Phép tính | VND |
|---|---|---:|
| Phòng | 1 tháng | 2.000.000 |
| Điện | (12.450 − 12.350) × 4.000 | 400.000 |
| Nước | (336 − 328) × 15.000 | 120.000 |
| Internet | 1 gói | 80.000 |
| Phát sinh mới | Tổng invoice_lines | 2.600.000 |
| Dư trước | Khoản còn thiếu của kỳ cũ | 200.000 |
| Trước thu | Tổng cần trả lúc xuất | 2.800.000 |
| Lần thu | Tiền mặt | 1.000.000 |
| Còn lại | Dư trước + phát sinh − thu | **1.800.000** |

Ví dụ chủ chọn 200.000 vào kỳ cũ và 800.000 vào kỳ hiện tại. Nếu chọn cả triệu vào kỳ này, kỳ cũ vẫn nợ 200.000. Tổng còn lại vẫn 1.800.000. Sổ thu cộng từng lần thu đúng một lần. Phiếu gốc hiển thị số tại lúc xuất. Màn hình hiện tại hiển thị dư mới nhất và lịch sử. Nếu sửa phiếu đã thu, giữ phân bổ và xử lý chênh lệch bằng điều chỉnh có lý do. Không tạo tiền hoàn tự động.

**Nước tạm** · Chọn tối đa 3 kỳ thực ghi đủ tháng của cùng đợt, loại kỳ ước tính và kỳ thực đã gộp nhiều tháng. Có 1–2 kỳ thì dùng các kỳ đó. Không có thì chủ nhập và ghi lý do. Đổi đơn giá cần duyệt. Ghi lượng tạm riêng, để end_actual trống. Khi có số thật, lượng tính kỳ này bằng số mới trừ mốc thật cuối trừ tổng lượng đã lập phiếu tạm từ mốc đó. Không trừ theo số tiền khách đã thanh toán.

- Mốc 328, đã tạm 9, đọc 345 → tính thêm 8 m³. Nếu đọc 334 → giảm trừ 3 m³ cùng giá. Mốc mới là số thực vừa đọc.
- Mốc 328, tạm 9 rồi 7, đọc 349 → tính 5 m³. Dùng khóa kỳ và lịch sử để không bù lần hai.
- Nếu tổng giảm vượt phát sinh, hoặc đổi giá, đồng hồ hay người thuê, giữ nháp, yêu cầu chủ xử lý và lưu lý do.

### Quyết toán và thanh toán

- Nhận phòng ghi mốc bàn giao riêng trước khi tính tiêu thụ. Đề xuất move_in là chứng từ thu nội bộ không đi vào tuyến. Chỉ ghi tiền thuê tháng đầu vào dòng tiền phòng và phân bổ khoản thu tương ứng. Cọc vào deposits riêng. Nếu nhận chung 5 triệu thì lưu cùng mã nhóm giao dịch, tổng 2 khoản bằng sao kê, không ghi thêm một khoản thu 5 triệu. Mốc thật đầu tiên làm gốc tính điện nước. Đợt nhập từ Sheet đã thu tháng đầu không tạo lại move_in.
- Khi trả phòng đủ tháng, chỉ tính tiền thuê nếu khoảng đó chưa được tính. Kỳ cuối lẻ không tự tính tiền phòng theo ngày. Nếu kỳ tháng đã phát hành và phát sinh điện nước cuối, phát hành bản điều chỉnh cùng kỳ, giữ phân bổ. Không tạo thêm một tháng tiền thuê để chứa phí. Trả trước 6 tháng phải để chủ duyệt từng trường hợp, không tự giữ cọc. Nếu khách rời ngay trong tháng đã trả trước, đưa phần tiền thuê chưa sử dụng cho chủ rà, không tự tính tiền hoàn.
- Tính trên cọc thực nhận còn lại, không mặc định mọi khách cũ đã nộp đủ 2.500.000 đ. Phòng dơ cho nhập phí vệ sinh một lần với lý do, số tiền chủ xác nhận và dòng riêng cleaning. Mặc định 0. Chủ xem nợ từng kỳ và chọn phần được bù. Bù tối đa bằng cọc khả dụng và khoản phải trả đã chọn. Dư cọc thì hoàn, thiếu thì khách đóng thêm. Không ghi đã hoàn hay đã thu khi chưa giao tiền.
- Ví dụ kỳ lẻ, cọc 2.500.000, điện 400.000, nước 200.000, vệ sinh 150.000, không nợ khác. Bù 750.000, hoàn 1.750.000. Nếu tổng khoản đã chọn là 2.850.000 thì khách cần bù 350.000. Dòng cọc trên bản in là thông tin quyết toán riêng, không cộng trừ lần nữa vào doanh thu hoặc charge_total.
- Mỗi lần thu, chủ chọn kỳ và số phân bổ. Dư kỳ = phát sinh phiên bản hiệu lực trừ phân bổ ròng của kỳ. Dư toàn đợt = mở sổ có dấu + tổng phát sinh hiệu lực − thu ròng. Thu ròng gồm tiền thực thu và bù cọc, trừ hoàn tiền thừa và tính đảo giao dịch theo dấu đối ứng. Không đưa nhận/hoàn cọc thuần túy vào thu ròng này. Không cộng lại prior_balance_snapshot. Dư trước trên bản in gồm dư dương các kỳ trước và nợ mở sổ đủ điều kiện. Dư có khả dụng chỉ dùng sau khi chủ chọn phân bổ. Dư âm phải hiển thị rõ. Công nợ theo từng kỳ vẫn tồn tại nếu có tiền chưa phân bổ, cho chủ rà trước khi nhắc khách.
- Đề xuất xử lý tiền dư qua payments.kind bổ sung credit_apply, chỉ là bút toán nội bộ, không tăng thu ròng. Giữ phần chưa phân bổ trong đợt. Khóa đợt, tính tiền dư khả dụng bằng tổng dư dương chưa trả của các kỳ và đích mở sổ trừ dư toàn đợt. Chỉ cho dùng hoặc hoàn trong giới hạn này. credit_apply phải phân bổ đủ, refund không phân bổ. Sau khi sửa phiếu hoặc đảo thu, kiểm tra lại số đã dùng, chặn nếu âm. Không tự áp vào kỳ mới. Đảo toàn giao dịch một lần, cùng đợt và đúng phân bổ gốc. Hoàn một phần là refund riêng.
- Lệnh dự kiến mark_received, revise_invoice, apply_credit, refund_credit, reverse_payment và settle_deposit kiểm tra quyền, khóa đợt rồi các kỳ theo cùng thứ tự, kiểm tra phiên bản và khóa chống lặp. Ghi audit trong giao dịch. Phiếu thay thế cùng kỳ, chỉ thay bản hiệu lực mới nhất, không tạo vòng. Mỗi invoice_lines.reading_id phải cùng kỳ. Chỉ một phiếu hiệu lực. Bản cũ giữ nguyên dữ liệu, ngày và mẫu in.
- replace_meter đóng mốc cũ và mở mốc mới trong một giao dịch. Giữ chỉ số ở readings, không sao chép lên meters. Ví dụ 12.350 → 12.420 và 0 → 50 tính 120 kWh. correct_reading giữ lý do, trước/sau và người xác nhận. Nếu đã phát hành, giữ ảnh chụp số liệu trên dòng phiếu, rà kỳ sau phụ thuộc và buộc điều chỉnh trước khi chốt tiếp. previous_actual_reading_id trỏ mốc thật liền trước cùng đồng hồ, không tự tham chiếu. Luôn trừ các lượng tạm trên phiên bản hiệu lực từ mốc đó đúng một lần. Trường basis lưu nguồn, lượng thô, lượng đã làm tròn và tham chiếu đã đối soát.

## 7. Truy vấn dành cho giao diện

- M01 Tổng quan: danh mục phòng đã xác minh nối trái kỳ. Đếm phòng vật lý riêng với số lượt thuê. Số đang thuê theo thời điểm xem, tiền theo tháng chọn, luôn ghi rõ nhãn. Nợ quá hạn là tập con của dư dương có ngày đến hạn đã qua.
- M02 / R01–R11 dùng truy vấn lượt ghi ở đầu tài liệu. Tách số phòng trong lượt khỏi tổng sơ đồ. Đếm riêng số đã ghé, đủ số và đủ điều kiện phát hành.
- M04–M06: dư đợt theo công thức mục 6. Dư từng kỳ dựa trên phân bổ của kỳ đó. Không cộng prior_balance_snapshot lần nữa. Nhập số dư đầu từ Sheet đúng một lần dưới dạng khoản mở sổ có nguồn, không vừa nhập dư vừa nhập lịch sử tạo cùng khoản nợ.
- P01: số sẵn sàng = phòng regular đã xác minh ở trạng thái ready, không có đợt đang hiệu lực hoặc giữ chỗ chưa hết hạn. Không lấy số 51 trừ số hóa đơn. Không công khai mã phòng, tên hoặc lịch sử.

## 8. Kiểm tra dữ liệu theo nhóm khi được giao

1. Danh mục, người, đợt, quyền, cấu hình giá và lịch sử thao tác. Kiểm tra T03, T04, T15.
2. Đồng hồ, kỳ và phiếu. Một phòng T05, sau đó T07–T10 và T19–T20.
3. Thu, cọc và phân bổ. Kiểm tra T06, T11, T16. Chỉ đưa đủ nhóm 1–3 vào thử một kỳ hoàn chỉnh.
4. Mở hàng chờ và cổng khách khi T12, T17, T18 đạt. Outbox và nhà cung cấp sau khi duyệt Q4. Thử lại T13.
5. Đối chiếu dữ liệu giả, nạp bản sao đã ẩn thông tin, thử khôi phục gồm tệp và quyền, so số dư từng đợt trước quyết định chuyển nguồn theo T14. Không đổi nguồn thật trong vòng review.

## 9. Chuyển dữ liệu B · chưa thực hiện

1. Chọn ngày cắt sổ và đóng băng bản sao riêng. Giữ lịch sử cũ trong Sheet. So DS TẠM TRÚ A–D, Q–S với Master List C–K theo phòng, đại diện và ngày vào. Chỉ đưa đợt còn hiệu lực cùng người ở cần thiết vào app. Không dùng tên, số dòng hoặc mã ghép tháng làm khóa chính. Đợt đã đóng còn nợ đưa vào danh sách ngoại lệ, không chuyển nợ cho khách mới.
2. Ghi ngày gốc, giá, dịch vụ, khoảng tiền thuê đã thu đến đâu và kỳ đầu tiên app được phép phát hành. Dùng first_billing_month cho kỳ đầu do app quản lý. Không chạy tạo kỳ ngược về ngày vào của khách nhập từ Sheet. Phân biệt kỳ đã thanh toán trước với tiền dư thực sự.
3. Mỗi đợt đối chiếu I/J/U và khoản khấu trừ trước để ghi cọc còn giữ một lần vào deposits với kind opening. Không ghi nhận tiền vào ngày chuyển. AC đối chiếu với V, X, Y, Z, AB và chứng từ thực nhận. Loại phần cọc đã tách. Không cộng thêm nợ cuối kỳ DS nếu cùng nguồn. Không tự đổi chuỗi ghi chú thành tiền. AD đếm tuổi nợ, không nhập làm ngày đến hạn.
4. opening_balances lưu số ròng có dấu tại ngày cắt, không sinh hóa đơn và không tính vào doanh thu mới. Lưu chi tiết kỳ cũ trong basis để tra cứu và chỉ phân bổ vào một đích “Dư đầu kỳ”. Nếu cần thu riêng từng tháng cũ hoặc tồn tại cả nợ và dư chưa được phép bù thì dừng gộp, yêu cầu chủ duyệt tách đích. Chỉ hiển thị quá hạn lịch sử khi có căn cứ hạn. Không bịa ngày nhận.
5. Lấy mốc thực gần nhất cho từng loại và thiết bị, ngày đọc, tối đa 3 lượng nước thực đủ tháng và toàn bộ lượng tạm kể từ mốc cuối chưa đối soát. Đề xuất lưu trên readings nguồn import_anchor gắn với kỳ đầu app, phân đoạn 0, basis lưu lịch sử rút gọn. Mốc này không đánh dấu đã ghi kỳ mới, không tính tiền. Không biến mốc chưa rõ thành 0. Nếu không có chứng cứ phân biệt số thật và số tạm thì đưa vào hàng đối chiếu.
6. Chạy thử trên bản ẩn danh. Đối chiếu từng đợt rồi tổng nợ dương, dư có, cọc, số hợp đồng, lịch tiếp theo và mốc đồng hồ. Lưu mã lô, dấu nguồn và ánh xạ ổn định trong hồ sơ import riêng. Cùng lô chạy lại không tạo trùng. Chỉ chuyển sau khi chủ duyệt chênh lệch và kiểm tra khôi phục. Không ghi dữ liệu thật vào Git.

### Sai lệch cần kiểm tra trước khi so BILLING

- H27 cộng AC theo tên và phòng không giới hạn kỳ. Khi in lại có thể gộp chính kỳ đang in. Tính dư trước từ đợt và các kỳ trước, ghi ảnh chụp lúc phát hành. Tách số hiện tại trên cổng khách.
- F12–F13 dùng mốc cũ 0 để bỏ tính. Trong app 0 là chỉ số hợp lệ. M và O có công thức dùng khoảng lùi 28/30/31 ngày. Dùng mốc thật theo đồng hồ, không lùi số ngày cố định.
- Giá điện BILLING G12 và M2 hiện khớp nhưng có thể lệch khi sửa riêng. Dùng cùng nguồn giá đã chốt cho dòng phiếu, ảnh, PDF và tổng hợp. Ghi phí khác âm như giảm trừ có lý do.
- Ca thử bổ sung trước khi triển khai gồm ngày 31 tràn qua tháng nhuận, nhận phiếu muộn, kỳ đầu thu trước, hai mốc bằng 0, đối soát tạm qua ngày chuyển, bù cọc và trả thiếu, in lại phiếu đã thu, dùng dư rồi đảo giao dịch, nhập cùng lô hai lần. Đây là kịch bản dự kiến.

## 10. Điểm cần duyệt trước dữ liệu thật

- Xác nhận bằng chứng nhận phiếu khi gửi thủ công, dữ liệu mã cũ, số dư mở sổ và quyền xem sau trả phòng. Đơn giá trong Sheet là mốc đối chiếu, không tự áp cho hợp đồng mới.
- Chốt biểu phí vệ sinh nếu muốn tự điền. Hiện chủ nhập theo thực tế. Mẫu hợp đồng không tự kích hoạt chế tài.
- ERD là thiết kế logic. Chưa tạo bảng, migration, tài khoản, ứng dụng hay lệnh nhập dữ liệu.
