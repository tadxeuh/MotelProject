# Nhật ký dự án · 21/12/2026

**P0 · 1.0 · Thiết kế 0.9 đã chốt.** Đọc [PRD](PRD.md), [kiến trúc](architecture.md) và [bảo mật](security.md). Đây là bảng điều phối và kiểm tra thủ công. Nhật ký nghiệp vụ giao dịch thuộc hệ thống riêng. Không đưa dữ liệu thật vào đây.

## Mốc và phụ thuộc

| Mã | Kết quả | Cần trước | Luồng | Quy tắc | Quyền | Kiểm tra | Trạng thái |
|---|---|---|---|---|---|---|---|
| MT-00 | Duyệt UI, dữ liệu, kiến trúc và hướng dẫn AI | Q1 | - | - | S1 S2 S3 S4 S5 | - | Đã rà soát tài liệu |
| MT-01 | Nền web, phiên chủ và Dashboard thử | MT-00 Q1 | F00 | R1 | S1 S2 | T01 T02 | Chủ đã nghiệm thu, merge 087b6f0 |
| MT-02 | Nhận phòng, move_in và lịch regular | MT-01 Q2 Q3 | F01 F02 | R2 R5 | S1 S2 S3 S4 | T03 T04 T15 T25 T26 | Chủ đã nghiệm thu, merge 51704ab |
| MT-03 | Một phòng từ số thực đến thu tiền | MT-02 Q3 | F02 F03 F04 F05 | R2 R3 R4 R5 | S1 S4 | T05 T06 T16 T25 T27 T29 T30 T34 | PR #4 đã merge |
| MT-04 | Ghi liên tục, đối soát tạm tính | MT-03 Q3 | F02 F03 | R3 | S1 S4 | T07 T08 T19 T21 T22 T23 T24 T26 T28 T33 | PR #7 CI đạt, chờ review |
| MT-05 | Xuất nhóm và chia sẻ riêng | MT-04 Q3 | F04 | R4 R7 | S1 S3 S4 | T09 T10 T20 T27 T34 | PR #9 CI đạt, chờ review |
| MT-06 | Quyết toán và bàn giao | MT-04 Q3 | F05 F06 | R2 R5 R7 | S1 S2 S4 | T04 T11 T31 T35 | PR #12 CI đạt, chờ review |
| MT-07 | Cổng khách, phòng trống, chờ | MT-06 Q4 | F07 F01 F05 | R6 R7 | S1 S2 S3 S4 | T12 T17 T18 T27 | Sau MVP (PO 28/12) |
| MT-08 | Gửi tự động và đối soát | MT-05 MT-07 Q4 | F04 F05 | R5 R7 | S1 S3 S4 S5 | T13 T27 | Sau MVP |
| MT-09 | Chuyển nguồn dữ liệu | MT-05 MT-06 Q2 Q3 Q4 | F02 | R8 | S1 S2 S3 S4 S5 | T14 T32 T36 | Đang build preflight dữ liệu giả |

Cột cần trước áp dụng khi triển khai thật. Có thể phân tích trước bằng dữ liệu giả. PO 28/12: MVP chủ trọ, MT-07/08 sau go-live; MT-09 phụ thuộc core MT-05/06. Dùng mã MT hai chữ số. Tên và số cột dùng cho công cụ trích việc. Mục kiểm tra liệt kê từng mã rời.

## Kết quả rà soát 1.0

- Đã đối chiếu Q1–Q3, F00–07, quyền và ERD 0.9. D01 chỉ ghi nhận ở V2. Chưa nghiệm thu phần mềm.
- Trước triển khai thật cần chốt hosting, tài khoản, bằng chứng nhận phiếu, thời gian lưu, trường tạm trú, giá thực tế và các ngoại lệ ở mục 10 database.md.
- Không tự chuyển nguồn. Phải có đối chiếu B, bản khôi phục và xác nhận chủ. Dữ liệu mẫu không phải cấu hình.

## Kịch bản dự kiến · chưa chạy trong vòng này

| Mã | Dữ liệu giả và thao tác | Phải thấy |
|---|---|---|
| T01 | Chủ mở kỳ rỗng và kỳ có phiếu ở 360/390 px | Bảng hiện trước ô tìm, đúng tổng |
| T02 | Lỗi tải bảng rồi thử lại | Không báo giả nợ 0, khôi phục đúng kỳ |
| T03 | Nhận phòng 1.7A, thêm người cùng ở, lưu lại | Một đợt, một move_in. Không tạo khoản thu trùng |
| T04 | Đổi khách, thử xem phiếu đợt khác và dùng phiên cũ | Máy chủ từ chối cả PDF |
| T05 | Kỳ thứ hai trở đi, giá giả để kiểm toán phép tính. 2 triệu + 100 × 4.000 + 8 × 15.000 + 80.000 | Nháp, PNG, PDF cùng 2.600.000 đ |
| T06 | T05 cộng nợ cũ 200.000, thu 1 triệu hai lần cùng khóa | Còn 1.800.000 đ, đúng một lần thu |
| T07 | Bỏ qua B, mất mạng khi ghi C | B còn chờ, C giữ dữ liệu để thử lại |
| T08 | Thực 328, tạm 9, sau đó 345 hoặc 334 | Thu thêm 8 hoặc giảm 3 cùng giá |
| T09 | Chọn 3 trong 5 nháp, bấm lại | 3 phiếu, PDF 3 trang, 2 nháp |
| T10 | Hai thiết bị sửa cùng nháp, xuất bản cũ | Từ chối bản cũ, không tạo trùng |
| T11 | Trả phòng, sửa chữa, bàn giao | Chỉ tăng số trống khi sẵn sàng và không giữ chỗ |
| T12 | Đăng ký chờ, ghim, xem trang công khai | Không lộ danh tính hay liên hệ |
| T13 | Gửi lại một tin lỗi và báo chuyển khoản | Đúng một người, chưa giảm nợ khi chưa xác minh |
| T14 | Khôi phục bản sao và đối chiếu một kỳ | Khớp từng đợt, số phiếu và dư nợ |
| T15 | Hai yêu cầu mở cùng một kỳ regular, cùng đợt thuê | Chỉ một dòng kỳ, không sửa dữ liệu đã chốt |
| T16 | Mô phỏng lỗi giữa ghi thu và phân bổ, sau đó thử lại | Lỗi không để giao dịch dở dang. Thử lại chỉ thu một lần |
| T17 | Đăng xuất khách A rồi đăng nhập khách B trên cùng máy | Không thấy dữ liệu A trong giao diện, cache ứng dụng hay tệp riêng được cấp qua API |
| T18 | Thử bằng tài khoản khách trên môi trường giả lập | Không ghi trực tiếp sổ thu, không gọi được lệnh của chủ, không đọc danh sách chờ |
| T19 | 328, tạm 9 rồi 7, thực mới 349, cùng giá và đợt | Thu thêm 5 m³. Nếu không có lịch sử thì yêu cầu duyệt |
| T20 | Nhóm 3 phòng, 1 nháp đổi phiên bản. Thử lại sau khi duyệt | Ban đầu 2 phiếu và 1 lỗi rõ phòng. Cuối cùng đúng 3 phiếu |
| T21 | Đủ 51 vị trí, mọi phòng thường đến lịch | Đúng 50 mã khác nhau, 1A khác A1, 2.8A → A1 → A2 → A3 → A4 → 1B. Kết thúc 1.3B. Không có phòng chờ |
| T22 | Lượt mẫu 14 phòng trong ui-ux.md, bỏ nhóm A vì chưa đến lịch | Còn 12, 2.6A → 2B. Không ưu tiên trễ vượt tuyến. Khi A đến lịch dùng đủ thứ tự mẫu |
| T23 | Lịch 31/12. Xem 30/12, 31/12 và 01/01 giờ Việt Nam | Không hiện sớm. Đến hạn hiện đúng một lần. Thiếu nước vẫn ở kỳ tháng 12. Đủ số thì ra khỏi lượt dù chưa thu tiền |
| T24 | Chỉ lưu điện, thử lại cùng khóa, đổi sang chỉ nước | Không nhân đôi. Điện đã xong không cần nhập lại. Nước chưa có không thành 0. Chặn phát hành khi còn thiếu |
| T25 | Nhận 15/11, cọc và thuê mỗi khoản 2,5 triệu. Xuất 15/12 và 15/01 | Tổng đầu 5 triệu, cọc riêng. Phiếu 15/12 mặc định 0 tiền phòng, áp dụng điện nước và dịch vụ. 15/01 thu thuê 15/12–15/01 đúng một lần và các khoản áp dụng |
| T26 | Ngày gốc 31, tháng 2 năm 2027 và 2028 | Hẹn 03/03 và 02/03 tương ứng. Tháng danh nghĩa vẫn là 02. Lần kế 31/03 |
| T27 | Xuất 18/12, khách nhận 19/12, gửi lại 22/12 | Chưa nhận chưa trễ. Hạn hết 26/12. Dư dương trễ từ 27/12. Không đặt lại hạn |
| T28 | Không có kỳ, một kỳ, rồi ba kỳ 8/9/9 m³ | Nhập tay có lý do, dùng một kỳ, sau đó 8,67 thành 9. Bỏ kỳ tạm và kỳ gộp |
| T29 | Dư cũ 200.000, mới 2,6 triệu, chủ phân bổ 1 triệu vào kỳ mới | Dư cũ 200.000, kỳ mới 1,6 triệu. Không tự ưu tiên kỳ cũ |
| T30 | Thu 3 triệu cho nợ 2,8 triệu. Dùng dư 100.000 rồi hoàn 100.000 | Hết dư, không tăng thu khi dùng dư. Chặn hoàn lặp và đảo thu khiến dư khả dụng âm |
| T31 | Trả kỳ lẻ trước 6 tháng. Cọc 2,5 triệu, điện nước 600.000, vệ sinh 150.000 | Chủ duyệt. Nếu bù đủ phí, hoàn 1,75 triệu. Nếu phí 2,85 triệu, thu thêm 350.000. Không tự giữ cọc |
| T32 | Import B hai lần, tháng đầu đã thu, có nợ, cọc và nước tạm chưa bù | Không lặp move_in hay kỳ cũ. Không tăng doanh thu. Tách opening_balances, deposits và import_anchor |
| T33 | Thay đồng hồ từ 12.350 lên 12.420 rồi 0 lên 50 | Đúng 120 kWh. Mốc 0 hợp lệ. Chặn ghi giảm không giải thích |
| T34 | In lại phiếu đã thu sau đổi giá và phát hành bản giảm | Bản gốc giữ nguyên, không cộng lại nợ. Chỉ một phiên bản hiệu lực, bảo toàn tiền đã thu |
| T35 | Hai phiên cùng bù cọc hoặc hoàn dư | Tổng không vượt nguồn. Lệnh lặp không ghi thêm. Không bù sang đợt khác |
| T36 | Trùng mã hoặc cùng đợt có cả nợ lẫn dư chưa duyệt bù | Tách ngoại lệ, không tự gộp. Khôi phục được và giữ Sheet làm nguồn khi đối chiếu lệch |

## Phát sinh và sai lệch

| Ngày | ID | Mức | Mô tả và tác động | Phụ trách | Việc kế tiếp |
|---|---|---|---|---|---|
| 21/12/2026 | D01 | Cao | V2 cũ, chủ chỉ thấy ô nhập mã. Chưa rõ nguyên nhân | Kỹ thuật | Tái hiện T01–02 khi được giao |
| 21/12/2026 | Q2 | Cao | Đã chốt 50 phòng ghi số và một phòng chờ ngoài tuyến | Chủ | Xác minh import và vai trò phòng chờ ngoài tuyến |
| 21/12/2026 | Q3 | Cao | Nợ nhập tay có nguy cơ cộng hai lần | PM và chủ | Đối chiếu T06 trước thu thật |

## Mẫu ghi thêm

Ngày · bản/commit · mã MT, R, S, T · môi trường · bước tái hiện · kỳ vọng · thực tế · bằng chứng đã ẩn dữ liệu · mức độ · người xử lý · hạn · kiểm tra lại · người duyệt.

Trạng thái thử gồm Chưa chạy, Bị chặn, Không đạt, Đạt có bằng chứng. Phân biệt với chủ nghiệm thu. Nếu sai tiền hoặc lộ dữ liệu, dừng luồng bị ảnh hưởng và theo S5.

## Lịch sử và bàn giao

- 21/12/2026 · 0.1 · Khởi tạo tài liệu, ghi nhận D01.
- 21/12/2026 · 0.2 · Chủ chốt Q1 về công nghệ và hướng free-first.
- 21/12/2026 · 0.3 · Đồng bộ 6 tài liệu, giữ draft.md trống. Bổ sung T15–18. Chưa chạy T01–18 ở vòng này. Chưa thay đổi ứng dụng, GitHub hay dữ liệu.
- 21/12/2026 · 0.4 · Thêm luồng, AGENTS.md, ba skill theo repo và công cụ trích việc. T19–20 là đề xuất kiểm tra. Chưa chạy T01–20 trên app.

- 21/12/2026 · 0.5 · Tích hợp Ponytail có điều chỉnh, brief rút gọn và tác động, kiểm thử công cụ. Chưa cài Graphify. Giữ D01 mở và T01–20 chưa chạy trên app.
- 21/12/2026 · 0.8 · Đồng bộ UI, ERD và tuyến sau PDF. Thêm T21–24 dự kiến. Chưa build, chưa chạy ca sản phẩm. Giữ MT-00 để duyệt.
- 22/12/2026 · 1.0 · Chốt database 0.9, đồng bộ luồng và T25–36. Chưa build, chưa chạy test sản phẩm.

## Bàn giao hiện hành

MT-00 | Đã rà soát thiết kế, chưa triển khai sản phẩm. Chờ chủ giao nhiệm vụ triển khai riêng.
MT-01 | Chủ đã nghiệm thu M01, PR #1 squash merge vào main tại 087b6f0. Bản thử npm run dev dùng dữ liệu giả. Hồi quy T01–02 khi tích hợp, giữ production tắt demo. Chưa triển khai thật.
MT-02 | Chủ đã nghiệm thu, PR #3 squash merge vào main tại 51704ab. Supabase local, giữ hồi quy Auth, SQL và nhận phòng.

MT-03 | Luồng một phòng qua Supabase local: mốc thực, nháp BILLING, phát hành, PNG/PDF, nhận phiếu và sổ thu. PR #4 đã merge vào main tại 3c8f72c3e5de608b738c0e7abc7268aaa12f61ea ngày 25/12/2026. CI được báo cáo đạt trên SHA bàn giao. Chưa có xác nhận production deployment hoặc go-live.

MT-04 | PR #7 trên branch feat/mt-04-reading-route: tuyến ghi số, nước tạm, đối soát theo phiếu hiệu lực, thay đồng hồ cơ bản và test hồi quy. CI đúng ac3dcab đạt. Chưa independent review, chưa nghiệm thu, chưa merge hoặc triển khai production.

MT-05 | Nhánh feat/mt-05-group-billing xếp trên PR #7: RPC đọc nhóm chỉ chủ, chọn nháp đủ điều kiện, phát hành từng phòng, đối chiếu mất phản hồi, PDF tổng từ phiếu chốt và test T09/T10/T20. Local typecheck, build, Vitest, brief đạt; CI đúng 6a306e9 đạt. Chưa independent review, chưa merge hoặc production.
MT-06 | PO chốt hai lựa chọn thu đủ/cho nợ kèm lý do và chỉ ghi hoàn cọc sau xác nhận thực chi. Nhánh feat/mt-06-checkout dựa PR #7: phiếu checkout kỳ lẻ, bù/hoàn cọc, bàn giao thu hồi quyền và test T11/T31/T35. Local gate và CI đúng 5203a75 đạt; chưa independent review, nghiệm thu, merge hoặc production.

OPS-02 | PR #14 CI #56 đạt trên 2054f3f: tổng công nợ hiện tại và thu nợ đợt đã đóng. OPS-03 đang build báo cáo tháng theo ngày phát hành thực tế (PO 28/12), chốt ngày Việt Nam, tách tiền thu/bù cọc/dư mở sổ, kiểm lịch sử phiên bản và quyền. Chưa nghiệm thu/production.

MT-09 | Preflight hợp đồng chuẩn hóa theo database.md §9, kiểm lỗi và tổng riêng nợ, dư, cọc, nước tạm; test dữ liệu giả. Chưa có lệnh nhập DB, chưa dry run nguồn thật, chưa T14/restore/cutover.

Giữ tối đa một dòng hiện hành cho mỗi MT. Trong lần bàn giao thay dòng có cùng mã, không chép lại lịch sử.

## Mẫu tổng kết phiên bản

Mục tiêu và mã MT · chức năng thực hiện · UI thay đổi · backend/DB thay đổi · môi trường, T đã chạy và kết quả · lỗi tồn · phần chưa làm · dòng log cập nhật · link bản thử nếu có. Chủ xác nhận riêng. Với thay đổi nhỏ chỉ ghi mã, kết quả, bằng chứng và bước kế.
