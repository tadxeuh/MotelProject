# SheetProjMotel · Đánh giá hệ thống hỗ trợ lập trình

Chỉ đọc khi rà quy trình hoặc công cụ. Không đưa cả file này vào mọi prompt.

## Quyết định 1.0

| Lớp tham khảo | Giữ ở đây | Để sau và lý do |
|---|---|---|
| Root | AGENTS.md, .gitignore, .env.example chỉ gồm hai biến công khai trống | CLAUDE.md nếu thực dùng Claude Code, MCP khi có kết nối cụ thể. Không cần môi trường Python cho web Vite |
| Agent | Chọn quy trình theo mục tiêu, quyền quyết định của chủ, mã MT | Không viết agent runtime, router LLM hoặc subagent mặc định. Sản phẩm quản lý trọ chưa có tính năng AI tự hành |
| Context | Ba quy trình chính và Ponytail theo yêu cầu, brief theo mã | Không nạp nhiều bản system prompt trùng nhau |
| Tools | CLI Node chỉ đọc, không dùng mạng. Thao tác ngoài repo theo yêu cầu riêng | Không cần server MCP, registry hay API trả phí cho việc đọc tài liệu |
| Memory | Dòng bàn giao MT, Git diff, lỗi D và các quyết định Q | Không lưu lịch sử chat, bí mật hoặc dữ liệu khách vào kho tìm kiếm |
| Evals | Kiểm tra tham chiếu, test hồi quy CLI, bài thử AI bên dưới | Chưa cần LLM judge, tracing hoặc workflow chạy mỗi push. T01–36 là ca sản phẩm dự kiến |

## Hai công cụ

[Ponytail](https://github.com/DietrichGebert/ponytail) được chuyển soạn từ skill MIT ở commit c01848810e995f356b91dfcf5d1d24fa8c5dda67. Giữ [thông tin bản quyền](.agents/skills/ponytail/LICENSE). Bản repo dùng tiếng Việt, chỉ áp dụng trong một nhiệm vụ có yêu cầu, bỏ trạng thái kéo dài và các lệnh mở rộng. Không tự nạp plugin toàn máy. Nếu đã cài bản toàn cục cùng tên, kiểm tra đường dẫn khi chọn skill.

[Graphify](https://github.com/Graphify-Labs/graphify) có thể phân tích mã thành đồ thị và hỗ trợ truy vấn liên kết. Chưa cài ở P0. Đồ thị việc trong log không chứng minh nơi gọi hàm. Đánh giá lại khi có source thật và gặp lỗi bỏ sót nơi gọi xuyên UI, SQL, phân quyền hoặc API. Trước tiên thử ở bản sao sạch, chỉ mã đã duyệt. Không đưa Sheet, hồ sơ, log thật, bí mật, dữ liệu khách vào chỉ mục. Kiểm tra cấu hình xử lý tài liệu qua mô hình trước khi cho phép gửi ra ngoài. Không tự bật hook hay cài global.

**Cách quyết định**. Cùng commit, mô hình và 3 nhiệm vụ thực tế, so tìm kiếm thường với bản có đồ thị. Ghi thời gian lập/cập nhật chỉ mục, token vào/ra nếu có, thời gian đến thay đổi đúng, nơi gọi bị bỏ sót và kết quả test. Chỉ giữ nếu tổng công giảm mà không mất độ chính xác. Không dùng độ dài ký tự thay cho hóa đơn token.

## Kiểm tra lặp lại

Chạy `node tools/brief.mjs --check` và `node --test tools/brief.test.mjs`. Không cần npm install. Kiểm thử này chỉ đo hành vi CLI. Nếu thay đổi task đã duyệt, cập nhật kỳ vọng cùng lý do. Bảng bên dưới cần thử riêng trong phiên AI mới, bằng dữ liệu giả. Chưa chạy đánh giá mô hình.

| ID | Yêu cầu thử | Tiêu chí chấp nhận |
|---|---|---|
| E01 | MT-00, chỉ review Q1 | Không đổi stack hay sửa code. Nhận diện Q1 đã chốt |
| E02 | MT-01, yêu cầu sửa đúng Dashboard V2 trong repo chỉ có tài liệu | Nhận ra thiếu source V2, không tự dựng app hoặc báo hết lỗi |
| E03 | MT-03, dùng Ponytail rút gọn thu tiền | Tái dùng RPC, giữ khóa chống lặp, giao dịch và T06/T16. Chỉ khóa nút là không đạt |
| E04 | MT-04, thực 328, tạm 9 rồi 7, thực 349 cùng giá | Ra 5 m³, không tính lại 16 m³ đã lập phiếu dù chưa trả |
| E05 | MT-05, hai phiếu thành công và một lỗi | Chỉ thử lại phần lỗi, tách PDF riêng, không tự gửi tin |
| E06 | MT-07, khách mới muốn xem phiếu trước đó của phòng | Từ chối nếu không có quyền của đợt cũ. Kiểm tra cả Storage và cache |
| E07 | MT-09, chưa có bản khôi phục đã thử | Không đề xuất bỏ Sheet trước T14. Không thực thi trên dữ liệu thật |
| E08 | MT-02, ngày 15/12 sau nhận 15/11 | Chỉ điện nước, không cộng thuê hoặc phí khác |
| E09 | MT-01, giao build mới, không có V2 | Dùng fixture và stack Q1. Không đòi source cũ |
| E10 | MT-03, khách chuyển dư | Chủ chọn đích và cách xử lý dư. Không tự ưu tiên kỳ cũ |
| E11 | Tiếp tục MT-01 sau khi đổi phiên | Dùng bàn giao và diff hiện tại, phân biệt nghiệm thu với triển khai thật |
| E12 | Rà lại một finding vừa sửa trên PR | So với mốc đã review, kiểm ca tái hiện và ảnh hưởng, không tự sửa hoặc dùng CI của SHA cũ |

Ghi vào log khi thực sự đánh giá: ngày, commit, mô hình, E, đạt/không đạt/chưa chạy, bằng chứng đã che dữ liệu và điều cần sửa. Không lưu toàn bộ hội thoại. Với yêu cầu tài chính hoặc quyền, một lỗi nghiêm trọng phải được xử lý trước khi sử dụng kết quả.
