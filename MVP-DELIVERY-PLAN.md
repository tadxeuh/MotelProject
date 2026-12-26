# Kế hoạch đưa SheetProjMotel vào vận hành MVP

**26/12/2026 · PM plan để Product Owner duyệt phạm vi và go-live.** Repo là nguồn trạng thái; kế hoạch này không chứng nhận đã deploy. Baseline `main` sau MT-03 tại `3c8f72c`; MT-04 ở PR #7 (`ac3dcab`, CI đạt, chưa merge). MT-05 đã bắt đầu trên nhánh xếp sau MT-04, chưa qua CI GitHub.

## Định nghĩa hoàn thành

Một chủ trọ đăng nhập trên điện thoại, nhận phòng, mở kỳ, ghi điện/nước cả khi tạm tính, xuất và chia sẻ phiếu riêng, ghi thu/phân bổ/dư, quyết toán cọc khi trả phòng, xem số còn phải thu. Dữ liệu thật chuyển từ Sheet theo ánh xạ được duyệt và có cách quay lại Sheet khi sự cố. Có URL production, tài khoản chủ, kiểm tra phân quyền, backup/restore đã thử và chủ nghiệm thu một vòng thực tế. **Merge PR, build thành công hay có bản demo đều chưa phải go-live.**

Giả định làm việc chờ chủ xác nhận: ngày đầu **chủ tự vận hành, chia sẻ phiếu PNG/PDF riêng thủ công**. Cổng khách/đăng phòng trống (MT-07) và gửi Zalo/đối soát tự động (MT-08) sau ngày đầu. Nếu chủ cần khách tự đăng nhập ngay, thêm MT-07 vào đường găng trước go-live.

## Thứ tự triển khai và điều kiện qua cổng

| Chặng | Việc làm | Bằng chứng để đi tiếp |
|---|---|---|
| 0. Đóng MT-04 | Review độc lập PR #7, xử lý finding, CI đúng HEAD; chủ nghiệm thu tuyến, nước tạm/đối soát, thay đồng hồ; merge theo quyết định chủ | T07–08, T19, T21–24, T26, T28, T33 và 3 ca bổ sung đạt; không còn lỗi tiền/quyền mức Critical/High |
| 1. MT-05 | Duyệt nháp theo tuyến, phát hành nhóm từng phòng độc lập, hiển thị lỗi theo phòng, PDF tổng chỉ chủ, phiếu PNG/PDF riêng; không tự gửi hoặc tự ghi ngày nhận | T09, T10, T20, T27, T34; thử hai thiết bị và mất phản hồi; SQL/Auth, Playwright, PDF; review độc lập và nghiệm thu |
| 2. MT-06 | Chốt số cuối, tính thuê đủ tháng và kỳ lẻ, duyệt cọc trước 6 tháng, bù/hoàn/thu thêm có kiểm toán; bàn giao và chọn bảo trì/sẵn sàng; thu hồi quyền đợt cũ | T04, T11, T31, T35; SQL đồng thời, không âm nguồn; chủ nghiệm thu tiền cọc và trạng thái phòng |
| 3. Đường production | Bỏ khóa chỉ chạy local/integration, cấu hình Supabase qua biến môi trường an toàn, session chủ thật, RLS và Storage, URL host phù hợp; tách staging/production, logs/monitoring, runbook, giới hạn chi phí | Đăng nhập/đăng xuất và quyền trên staging với tài khoản tách biệt; build production không dùng mock; không lộ secret/PII; lỗi mạng có cách xử lý |
| 4. MT-09 chuẩn bị | Xuất Sheet đã ẩn thông tin để chạy thử; ánh xạ 50 phòng + phòng chờ, đợt thuê, mốc, cọc, nợ/dư, nước tạm; import idempotent vào staging; báo cáo ngoại lệ | T14, T32, T36; đối chiếu từng phòng/đợt/kỳ và tổng, trùng/mơ hồ dừng; import hai lần không sinh thêm; không chuyển dữ liệu thật khi lệch |
| 5. Phục hồi và pilot | Backup độc lập, khôi phục vào môi trường tách biệt; dry run ngày chuyển, rollback về Sheet, thử một phòng từ nhận đến trả/thu; chủ dùng trên điện thoại và kiểm mẫu in | Thời gian phục hồi/giới hạn gián đoạn được chủ chấp nhận; một vòng end-to-end và số dư khớp; người chịu trách nhiệm sự cố rõ ràng |
| 6. Go-live | Chủ duyệt cửa sổ chuyển nguồn, đóng ghi Sheet tại mốc, import đối chiếu, kiểm quyền và số dư, bật URL production; theo dõi giao dịch đầu và giữ Sheet làm nguồn fallback theo runbook | Biên bản nghiệm thu, CI/review, đối chiếu, backup/restore và xác nhận go-live rõ ràng của chủ |

MT-05/MT-06 có thể discovery song song nhưng thay đổi DB/phiếu/cọc phải tích hợp tuần tự và hồi quy. MT-09 dry run có thể làm sớm bằng bản sao ẩn dữ liệu, cutover nằm sau các cổng tiền và phục hồi. Mỗi MT một nhánh/PR; không ghép dữ liệu thật vào fixture, repo hoặc CI.

## Các quyết định còn cần chốt

| Quyết định | Mặc định để tiếp tục làm | Khi cần chốt |
|---|---|---|
| Phạm vi ngày đầu: chỉ chủ hay cổng khách | Chủ tự dùng, gửi phiếu riêng thủ công | Trước khóa scope go-live; nếu cần cổng khách, đưa MT-07 lên trước chặng 5 |
| Supabase project, vùng dữ liệu, hosting/domain và mức chi | Chạy local/staging với dữ liệu giả; không mua gói | Trước chặng 3 và tạo production |
| Quyền tài khoản chủ, cách phục hồi tài khoản, lưu hồ sơ và bản PDF | Thiết kế theo RLS hiện hành, chưa xử lý hồ sơ thật | Trước mở môi trường thật/khách |
| Tần suất backup, thời gian lưu, mức gián đoạn tối đa | Thiết kế và diễn tập, Sheet vẫn là nguồn vận hành | Trước chặng 5 |
| Bản Sheet nguồn, kỳ đối chiếu và ngày chuyển | Chuẩn bị mapper với dữ liệu giả | Trước dùng dữ liệu thật ở chặng 4/6 |
| Chỉ thay đồng hồ cơ bản T33 hay quản lý rộng hơn | T33 trong MVP | Trước mở scope ngoài MT-04 |

## Nhịp báo cáo

Sau mỗi chặng: branch/HEAD, PR, phần code thực có, test local và CI đúng SHA, finding còn lại, bằng chứng đã ẩn dữ liệu, quyết định PO và bước kế. Không tuyên bố vận hành khi chưa có URL production và đã kiểm tra dữ liệu/khôi phục.
