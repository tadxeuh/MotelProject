# Kế hoạch đưa SheetProjMotel vào vận hành MVP

**28/12/2026 · phạm vi MVP đã được PO duyệt.** Main `3a7c8cc`; PR #7 `ac3dcab`, #9 `6a306e9`, #10 `0a2a255`, #12 `5203a75` đều CI đạt trên HEAD riêng, chưa review độc lập/merge. Bản tích hợp #13 `35c65ed` đạt CI #55 (SQL/Auth 42/42, Playwright 18/18, PDF A5); chưa merge/deploy. OPS-02 #14 đang kiểm chứng tổng công nợ hiện tại và thu nợ khách cũ.

## Định nghĩa hoàn thành

Một chủ trọ đăng nhập trên điện thoại, nhận phòng, mở kỳ, ghi điện/nước cả khi tạm tính, xuất và chia sẻ phiếu riêng, ghi thu/phân bổ/dư, quyết toán cọc khi trả phòng, xem Dashboard dữ liệu thật và thu nợ đợt thuê đã đóng, kể cả khi có khách mới. Dữ liệu thật chuyển từ Sheet theo ánh xạ được duyệt và có cách quay lại Sheet khi sự cố. Có URL production, tài khoản chủ, kiểm tra phân quyền, backup/restore đã thử và chủ nghiệm thu một vòng thực tế. **Merge PR, build thành công hay có bản demo đều chưa phải go-live.**

PO duyệt ngày 28/12/2026: **chủ tự vận hành, chia sẻ phiếu PNG/PDF riêng thủ công**. MT-07 và MT-08 sau MVP.

## Thứ tự triển khai và điều kiện qua cổng

| Chặng | Việc làm | Bằng chứng để đi tiếp |
|---|---|---|
| 0. Đóng MT-04 | Review độc lập PR #7, xử lý finding, CI đúng HEAD; chủ nghiệm thu tuyến, nước tạm/đối soát, thay đồng hồ; merge theo quyết định chủ | T07–08, T19, T21–24, T26, T28, T33 và 3 ca bổ sung đạt; không còn lỗi tiền/quyền mức Critical/High |
| 1. MT-05 | Duyệt nháp theo tuyến, phát hành nhóm từng phòng độc lập, hiển thị lỗi theo phòng, PDF tổng chỉ chủ, phiếu PNG/PDF riêng; không tự gửi hoặc tự ghi ngày nhận | T09, T10, T20, T27, T34; thử hai thiết bị và mất phản hồi; SQL/Auth, Playwright, PDF; review độc lập và nghiệm thu |
| 2. MT-06 | Chốt số cuối, tính thuê đủ tháng và kỳ lẻ, duyệt cọc trước 6 tháng, bù/hoàn/thu thêm có kiểm toán; bàn giao và chọn bảo trì/sẵn sàng; thu hồi quyền đợt cũ | T04, T11, T31, T35; SQL đồng thời, không âm nguồn; chủ nghiệm thu tiền cọc và trạng thái phòng |
| 2a. Tích hợp và hoàn thiện vận hành | Gộp kiểm thử MT-04/05/06 và OPS-01; Dashboard dữ liệu thật; công nợ khách cũ, thu nợ theo lease ID, giữ lịch sử, tách khách mới | CI trên bản tích hợp; đối chiếu tổng tiền/cọc/dư; thu nợ khách cũ không ảnh hưởng khách mới; review và nghiệm thu | 
| 3. Đường production | Bỏ khóa chỉ chạy local/integration, cấu hình Supabase qua biến môi trường an toàn, session chủ thật, RLS và Storage, URL host phù hợp; tách staging/production, logs/monitoring, runbook, giới hạn chi phí | Đăng nhập/đăng xuất và quyền trên staging với tài khoản tách biệt; build production không dùng mock; không lộ secret/PII; lỗi mạng có cách xử lý |
| 4. MT-09 chuẩn bị | Xuất Sheet đã ẩn thông tin để chạy thử; ánh xạ 50 phòng + phòng chờ, đợt thuê, mốc, cọc, nợ/dư, nước tạm; import idempotent vào staging; báo cáo ngoại lệ | T14, T32, T36; đối chiếu từng phòng/đợt/kỳ và tổng, trùng/mơ hồ dừng; import hai lần không sinh thêm; không chuyển dữ liệu thật khi lệch |
| 5. Phục hồi và pilot | Backup độc lập, khôi phục vào môi trường tách biệt; dry run ngày chuyển, rollback về Sheet, thử một phòng từ nhận đến trả/thu; chủ dùng trên điện thoại và kiểm mẫu in | Thời gian phục hồi/giới hạn gián đoạn được chủ chấp nhận; một vòng end-to-end và số dư khớp; người chịu trách nhiệm sự cố rõ ràng |
| 6. Go-live | Chủ duyệt cửa sổ chuyển nguồn, đóng ghi Sheet tại mốc, import đối chiếu, kiểm quyền và số dư, bật URL production; theo dõi giao dịch đầu và giữ Sheet làm nguồn fallback theo runbook | Biên bản nghiệm thu, CI/review, đối chiếu, backup/restore và xác nhận go-live rõ ràng của chủ |

MT-05/MT-06 có thể discovery song song nhưng thay đổi DB/phiếu/cọc phải tích hợp tuần tự và hồi quy. MT-09 dry run có thể làm sớm bằng bản sao ẩn dữ liệu, cutover nằm sau các cổng tiền và phục hồi. Mỗi MT một nhánh/PR; không ghép dữ liệu thật vào fixture, repo hoặc CI.

## Các quyết định còn cần chốt

| Quyết định | Mặc định để tiếp tục làm | Khi cần chốt |
|---|---|---|
| Supabase project, vùng dữ liệu, hosting/domain và mức chi | Chạy local/staging với dữ liệu giả; không mua gói | Trước chặng 3 và tạo production |
| Quyền tài khoản chủ, cách phục hồi tài khoản, lưu hồ sơ và bản PDF | Thiết kế theo RLS hiện hành, chưa xử lý hồ sơ thật | Trước mở môi trường thật/khách |
| Tần suất backup, thời gian lưu, mức gián đoạn tối đa | Thiết kế và diễn tập, Sheet vẫn là nguồn vận hành | Trước chặng 5 |
| Bản Sheet nguồn, kỳ đối chiếu và ngày chuyển | Chuẩn bị mapper với dữ liệu giả | Trước dùng dữ liệu thật ở chặng 4/6 |
| Chỉ thay đồng hồ cơ bản T33 hay quản lý rộng hơn | T33 trong MVP | Trước mở scope ngoài MT-04 |

## Nhịp báo cáo

Sau mỗi chặng: branch/HEAD, PR, phần code thực có, test local và CI đúng SHA, finding còn lại, bằng chứng đã ẩn dữ liệu, quyết định PO và bước kế. Không tuyên bố vận hành khi chưa có URL production và đã kiểm tra dữ liệu/khôi phục.

## Discovery tiếp theo (28/12)

- Dashboard tháng: xác nhận PO chọn tháng phát hành hay tháng danh nghĩa khi phát hành muộn; dư đầu kỳ/phát sinh/thu và điều chỉnh phải đối chiếu theo cùng cửa sổ, không cộng prior_balance_snapshot; giữ cọc nhận/hoàn riêng và bù cọc tách khỏi thực thu tiền mặt. Dùng hóa đơn hiệu lực tại mốc báo cáo, số dư theo lease ID, không bù khách khác. Không suy ra số lịch sử từ snapshot hiện tại.
- MT-09: `open_lease` luôn tạo move_in và thu tiền, nên không dùng cho import B. Discovery source, mapping, normalized rows và báo cáo lỗi trước khi viết command nhập. `opening_balances` có source_ref unique, deposits có kind opening, readings có import_anchor; cần lô nhập có fingerprint, không tạo doanh thu cũ. Nước tạm chưa bù phải có provenance riêng, vì MT-04 hiện chỉ trừ phiếu phát hành hiệu lực; không tạo phiếu giả để nhập lịch sử. Nếu có đợt đóng vẫn còn nợ, giữ lease riêng hoặc ngoại lệ được chủ xác nhận, không gắn sang khách mới. Test T14/T32/T36 trên dữ liệu giả trước dry run có nguồn. Không ghi link hoặc dữ liệu khách vào repo.
- Production: chưa tạo staging/production. Chuẩn bị dự án tách biệt, migration theo thứ tự, chủ thử nghiệm, backup/restore và smoke test; chỉ làm sau khi PO duyệt môi trường và quyền. Sheet vẫn là nguồn vận hành đến ngày cutover được chốt.
