# Góc ôn tập Cao đẳng Y tế Hà Tĩnh

Địa chỉ chính: **https://tronghieu.pages.dev** (Cloudflare Pages + Functions + D1). Triển khai cập nhật bằng `pnpm deploy:pages`. Link Workers cũ vẫn hoạt động và dùng chung bản sao lưu D1. Khi chuyển sang link mới, đăng nhập lại cùng tài khoản Google để tải tiến độ đã đồng bộ; dữ liệu chỉ lưu trên máy ở link cũ cần xuất/nhập trong Cài đặt.

Web luyện trắc nghiệm Hóa đại cương, Xác suất thống kê, Hóa sinh, Vật lý đại cương – Lý sinh và Sinh học đại cương và Di truyền. Giao diện tự điều chỉnh theo điện thoại/máy tính và chế độ sáng/tối của thiết bị. Cần đăng nhập Google để vào học. Tiến độ luôn được lưu trong trình duyệt bằng localStorage và tự động đồng bộ qua Cloudflare Workers + D1.

## Bắt buộc đăng nhập

- Khách chỉ thấy màn hình đăng nhập, kể cả khi mở thẳng một địa chỉ như `#tra-cuu`. Đăng nhập xong, web mở đúng trang đó. Trang giới thiệu môn `/on-tap/` và trang quyền riêng tư vẫn mở.
- Khung cảnh báo trên nút Google do `gateNotice()` trong `cloud.js` tạo: bắt buộc đăng nhập, trang sẽ mở sau khi đăng nhập, hoặc phiên đã hết.
- Mọi API trả 401 khi chưa có phiên, trừ `/api/config` và `POST /api/session`. Chế độ khẩn cấp được kiểm tra trước nên vẫn trả 503.
- Người từng đăng nhập trên trình duyệt (khóa `quiz-signed-in-v1`) vẫn học được khi mất mạng hoặc hết hạn mức. Khi phiên hết hạn, đăng xuất hoặc bị chặn, màn hình đăng nhập hiện lại.
- Tiến độ khách trong trình duyệt được giữ và gộp vào tài khoản khi đăng nhập. Dữ liệu khách cũ trong D1 không bị xóa.
- Cổng này không giấu tệp tĩnh: `mon-hoc/*.json` vẫn tải được bằng link trực tiếp.
- Đặt biến `ALLOW_GUESTS` bằng `1` chỉ mở lại API cho khách (dùng khi kiểm thử dữ liệu khách cũ), không mở lại giao diện.

## Học ngoại tuyến

Mở trang một lần khi có mạng bằng trình duyệt hỗ trợ Service Worker. Trong **Cá nhân**, đợi thông báo đã tải các môn học. Khi mất mạng hoặc Cloudflare tạm hết hạn mức, mở lại đúng địa chỉ trong cùng trình duyệt. Nếu đã đăng nhập trên trình duyệt đó, bạn vẫn luyện tập, thi thử, tra cứu và xem tiến độ trên máy được. Xóa dữ liệu trang web có thể làm mất bản ngoại tuyến và tiến độ chưa đồng bộ.

Khi dịch vụ trở lại, web kiểm tra lại phiên trước khi đồng bộ. Nếu phiên đã hết hạn, đăng nhập lại đúng tài khoản. Có thể dùng **Thử kết nối** để kiểm tra ngay. Đăng nhập, bảng xếp hạng, PvP, tin nhắn và các chức năng quản trị cần có mạng và máy chủ hoạt động.

Lệnh `pnpm build` tạo `dist/sw.js` từ danh sách tài nguyên công khai. Khi tệp thay đổi, trình duyệt tải bản mới vào bộ nhớ đệm riêng. Nếu một tệp bị thiếu hoặc sai phiên bản, bản cũ vẫn hoạt động. Service Worker không lưu phản hồi API.

### Cảnh báo hạn mức Cloudflare

Khi web dùng đến 90% của một trong ba hạn mức miễn phí hằng ngày (90.000 lượt gọi, 4.500.000 dòng D1 đọc hoặc 90.000 dòng D1 ghi), web nhắc người học giữ tab mở. Cảnh báo đến cùng phản hồi API kế tiếp, kể cả khi học với tư cách khách. Có thể đóng cảnh báo cho đến hết ngày trên tab đó. Bộ đếm bắt đầu ngày mới lúc 07:00 giờ Việt Nam (00:00 UTC).

Worker và Pages dùng chung Durable Object SQLite `DailyUsage`. Khi cài lần đầu, triển khai `pnpm deploy` trước `pnpm deploy:pages`. Bộ đếm chỉ lưu số tổng của ngày, tính lượt gọi API và tác vụ định kỳ, cộng số dòng do D1 trả về rồi dừng cộng khi chạm ngưỡng. Số liệu có thể lệch so với toàn tài khoản nếu có dự án khác, thao tác D1 ngoài web hoặc lỗi đo lường. Có thể khởi tạo ngày đầu qua biến Worker `USAGE_START` dạng `YYYY-MM-DD,lượt_gọi,dòng_đọc,dòng_ghi`, chỉ áp dụng khi chưa có dữ liệu.

### Chế độ khẩn cấp

Admin mở **Quản trị → Chế độ khẩn cấp** để dành phần hạn mức còn lại cho admin và các tài khoản ngoại lệ. Có thể chọn sẵn danh sách ngoại lệ trước khi bật. Mọi người khác, kể cả khách, bị chặn ở máy chủ và thấy thông báo offline. Trang đang mở vẫn học được và lưu trên máy, riêng thi thử bị khóa cho đến khi web hoạt động lại. Bài thi đang làm dở vẫn làm tiếp và nộp được. Admin và tài khoản ngoại lệ vẫn thi thử bình thường. Trình duyệt ngừng gửi yêu cầu định kỳ, rồi tự kết nối lại trong khoảng 5 phút sau khi chế độ hết hạn. Nút **Thử kết nối** dùng được mỗi phút một lần, để người vừa được thêm vào ngoại lệ quay lại ngay.

Chế độ tự bật khi số lượt gọi, dòng D1 đọc hoặc dòng D1 ghi do `DailyUsage` đếm chạm 85% hạn mức ngày (`AUTO` trong `backend/quota.mjs`). Bộ đếm kiểm tra ngay ở từng lượt gọi API, không cần khóa Cloudflare. Mỗi ngày chỉ tự bật một lần: khi admin tắt sau khi đã chạm ngưỡng, chế độ không tự bật lại trong ngày. Tắt trước khi chạm ngưỡng thì phần tự động vẫn hoạt động. Trang quản trị hiện mức sử dụng trong ngày. Áp dụng migration `0019_emergency_auto.sql`, triển khai Worker trước rồi đến Pages.

Chế độ tự tắt lúc 00:00 UTC (07:00 giờ Việt Nam), khi Cloudflare đặt lại hạn mức. Đổi giờ bằng `RESET_HOUR_UTC` trong `backend/emergency.mjs`. Mỗi phiên bản máy chủ đọc trạng thái từ D1 tối đa 30 giây một lần, nên việc bật, tắt hoặc sửa ngoại lệ có độ trễ khoảng 30 giây. Áp dụng migration `0017_emergency_mode.sql` trước khi triển khai.

## Đăng nhập và sao lưu tự động

Vào **Cài đặt → Đăng nhập và sao lưu tự động**. Nút Google được yêu cầu hiển thị tiếng Việt; màn hình chọn tài khoản do Google quản lý có thể theo ngôn ngữ tài khoản/trình duyệt.

- Khi đăng nhập, web gửi kết quả ngay sau khi nộp bài và lưu các thay đổi khác sau khoảng 15 giây. Web kiểm tra cloud khi mở lại tab, khi có mạng và mỗi 60 giây trong tab đang mở. Đổi môn chỉ cập nhật lựa chọn tại máy rồi kiểm tra dữ liệu mới.
- Tiến độ tự gộp theo ID câu. Trạng thái đúng sai theo lần trả lời mới nhất, lịch SM-2 theo lần đánh giá mới nhất. Mỗi lần nộp có mã riêng trong 200 bài gần đây để tránh cộng lại khi gửi lại. Các lượt chưa đồng bộ được giữ ở trình duyệt. Với bản cũ chỉ có tổng số, giữ giá trị lớn hơn của số lượt đúng và số lượt sai theo từng câu để tránh cộng trùng.
- Khi hai thiết bị gửi cùng lúc, máy chủ kiểm tra phiên bản D1. Nếu có xung đột, trình duyệt lấy bản mới và gộp lại. Xóa toàn bộ hoặc nhập bản thay thế tạo mốc mới để ngăn máy khác khôi phục nhầm kết quả cũ.
- Lưu kết quả đã nộp, lịch sử, câu đánh dấu và XP. Thoát bài hoặc tải lại trang sẽ mất các lựa chọn chưa nộp. Môn tự nhập và tùy chọn âm thanh vẫn ở máy.
- Để tìm lại kết quả bị ghi đè, mở Cài đặt trên trình duyệt từng làm bài, chọn Gộp tiến độ từ bản dự phòng trên máy. Bản dự phòng cũ chưa gắn tài khoản có nút riêng nếu còn trên máy. Chỉ gộp bản của chính mình.
- Phiên đăng nhập tối đa 30 ngày, cookie Secure/HttpOnly/SameSite. Google ID token được xác minh chữ ký, audience, issuer, thời hạn; chủ sở hữu dữ liệu lấy từ `sub` đã xác minh. Không có Client Secret ở phía trình duyệt.
- Khi cloud lỗi/hết hạn mức hoặc chưa cấu hình, phần học và lưu trên máy vẫn hoạt động. Người chưa từng đăng nhập trên trình duyệt đó phải chờ kết nối lại. Cần Cloudflare Pages Functions hoặc Worker để có `/api/*`; GitHub Pages riêng lẻ không hỗ trợ đăng nhập nên không vào học được.

Web đang hoạt động tại https://hoahoc.goc-on-tap.workers.dev, đã kết nối D1 và bật đăng nhập Google. Google Auth Platform ở trạng thái Production. Đã kiểm tra đăng nhập thực tế, giữ phiên sau tải lại và bản sao lưu trong D1 ngày 04/12/2026. Hướng dẫn cấu hình: [CLOUDFLARE.md](CLOUDFLARE.md).

## Chạy và cập nhật

Phục vụ thư mục này qua HTTP (ví dụ GitHub Pages). Nếu mở trực tiếp `index.html` từ ổ đĩa, cần nạp môn bằng chức năng chọn file JSON vì trình duyệt giới hạn đọc file cục bộ.

Mỗi môn nằm trong `mon-hoc/`; khai báo tên file trong `mon-hoc/danh-sach.json`. Các câu hỏi hỗ trợ `id`, `q`, `options`, `answer`, `tags`, `explain` và `sourceNo` (số câu gốc, nếu có).

## Bộ Hóa sinh

Nguồn đề: `gửi sinh viên tham khảo. bản sửa 15.11.2026. Test_Hoa_sinh_2026.xlsx`, sheet `Hóa sinh. tham khảo `, 300 câu. Nội dung câu hỏi và thứ tự các phương án được giữ nguyên, chỉ bỏ khoảng trắng đầu/cuối.

- 299 câu có đáp án tham khảo và giải thích, chia thành 6 phần theo thứ tự đề.
- Câu 2, 36, 55, 143 và 218 dùng đáp án bổ sung do người cung cấp bộ đề gửi, đánh dấu `answerOrigin: "user-provided"`. Phần giải thích ghi rõ giới hạn và những điểm chưa đối chiếu được với giáo trình; riêng câu 36 có lưu ý về cơ chế màu phân sơ sinh.
- Câu 121 nằm trong `reviewQuestions`, ghi “Xem giáo trình” và không chấm điểm vì chưa thấy phương án phù hợp.
- `sourceNo` và `sourceRow` cho phép tra ngược số STT và dòng Excel.
- Đáp án được biên soạn để ôn tập, không phải đáp án chính thức của giảng viên. Nguồn đối chiếu nằm trong `references` và hiển thị trên giao diện môn học.

Khi có đáp án xác nhận cho một câu cần đối chiếu, chuyển nguyên đối tượng vào `chapters[].questions`, thêm `answer` và cập nhật giải thích. Giữ nguyên `id` và `sourceNo` để không làm lệch tiến độ người học.

## Bộ Vật lý đại cương – Lý sinh

Nguồn: `Ngan_hang_cau_hoi_trac_nghiem_Ly_sinh_2026 tình huống ngắn.docx`, Trường Cao đẳng Y tế Hà Tĩnh, môn MH 10.

- Đủ 435 câu theo 9 bài và 29 tiết: 348 câu lựa chọn, 87 câu đúng/sai.
- Giữ nguyên nội dung câu hỏi, thứ tự phương án, số câu gốc và đáp án đánh dấu bằng `*` trong tài liệu. Dấu đánh đáp án được bỏ khỏi phương án hiển thị để người học tự làm bài.
- Mỗi câu có giải thích bổ sung; `answerOrigin: "source-document"` phân biệt đáp án từ tài liệu với lời giải mới viết. Các cách diễn đạt giản lược được lưu ý trong giải thích, không đổi đáp án nguồn.
- Giữ ổn định các mã `ls-001` đến `ls-435` để bảo toàn tiến độ từ các đợt cập nhật trước.

Mục câu cần đối chiếu và nguồn tham khảo nằm trong **Cài đặt → Tài liệu**, theo môn đang chọn.

## Thẻ ghi nhớ

Mở môn Hóa sinh rồi bấm **Thẻ ghi nhớ**, hoặc mở thẳng `/#the-ghi-nho`. Cần đăng nhập như các trang học khác. Lật thẻ bằng cách bấm hoặc phím cách, phím 1 là chưa nhớ, phím 2 là đã nhớ, phím ← → chuyển thẻ.

- Nội dung nằm trong `flashcard-decks.js`, theo mã môn. Thêm môn mới bằng một mục mới; giữ nguyên `id` thẻ vì trình duyệt lưu trạng thái theo mã này.
- Trạng thái chỉ lưu trên trình duyệt (khóa `goc-on-tap-the-ghi-nho-v1`), không đồng bộ và không tính vào tiến độ, XP hay xếp hạng.
- Ảnh nằm trong `anh-the/`, nguồn và giấy phép trong `flashcard-images.js`. Chỉ dùng ảnh phạm vi công cộng, CC0, CC BY hoặc CC BY-SA từ Wikimedia Commons. Ảnh không nằm trong bản ngoại tuyến; khi thiếu ảnh, thẻ vẫn hiện nghĩa.

## Ôn tập SM-2

Sau khi nộp bài, đánh giá mức nhớ từng câu: 0–2 cho câu sai, 3–5 cho câu đúng. Điểm bài vẫn là số câu đúng; SM-2 dùng điểm nhớ để lên lịch. Hệ số ban đầu 2,5, tối thiểu 1,3; các lượt nhớ đạt bắt đầu ở 1 ngày, 6 ngày, sau đó nhân hệ số và làm tròn lên. Điểm dưới 3 đặt lại chuỗi ôn. Có nút ôn lại trong ngày cho điểm dưới 4 và nút Ôn đến hạn trên trang chính.

Đã thuộc được tính tự động cho câu có lần trả lời gần nhất đúng. Nếu tự đánh giá cho lần làm đó, cần đạt từ 4/5. Đánh giá cũ không làm giảm kết quả của lần trả lời mới. Lịch ôn SM-2 chỉ bắt đầu khi người học tự đánh giá. Đã làm chỉ tính câu có ít nhất một lượt trả lời.

Thuật toán: https://super-memory.org/english/ol/sm2.htm. Kiểm tra: 6 bài kiểm thử backend/SM-2 và mô phỏng trình duyệt cho đánh giá, sao lưu, hàng đợi đến hạn.

## Hồ sơ, xếp hạng và hỗ trợ

- Sau khi đăng nhập, chọn một người trên bảng xếp hạng để xem tiến độ từng môn. Phần trăm tính theo số câu khác nhau đã làm trên tổng số câu được chấm điểm của môn. Số câu từng đúng hiển thị riêng. Khách vẫn dùng tên tạm và chỉ người xem đã đăng nhập mới nhận được các thống kê này.
- Khi đăng nhập lần đầu, người học đặt tên hiển thị (2–40 ký tự); đổi tên trong menu Tên hiển thị. Bảng xếp hạng mở cho khách với tên tạm; chỉ đăng nhập mới thấy tên thật và được đặt tên. Có tab tổng hợp và từng môn; cùng điểm môn thì xét điểm các môn khác, vẫn bằng thì đồng hạng.
- Tài khoản đã làm bài nhưng chưa đặt tên dùng tên tạm. Xếp hạng theo số ID câu chính thức khác nhau có ít nhất một lần đúng trong bản sao lưu. Không dùng XP, không cộng nhiều lần cho một câu, không tính câu tự nhập. Đồng điểm cùng hạng. Đây là thành tích từ tiến độ đồng bộ, không phải hệ thống chống gian lận thi cử: dữ liệu học vẫn được lưu/chỉnh sửa ở máy.
- Sau khi nộp bài, mỗi câu có nút Báo cáo đáp án sai. Mục **Báo cáo và tin nhắn cũ** giữ các báo cáo, tin nhắn trước đây và phản hồi. Giới hạn 30 nội dung mới/24 giờ/tài khoản, mỗi nội dung tối đa 2.000 ký tự.
- Admin duy nhất được cấu hình bằng ADMIN_EMAIL ở cả hai cấu hình Cloudflare. Quyền được kiểm tra ở server từ email Google đã xác minh, không nhận vai trò từ trình duyệt. Admin có menu Quản trị: danh sách tài khoản, tiến độ từng môn/từng câu/lịch sử, chặn và bỏ chặn, hộp thư/báo cáo, phản hồi và trạng thái xử lý.
- Tài khoản cũ cần đăng xuất rồi đăng nhập lại một lần để có cờ email Google đã xác minh và quyền admin. Chặn thu hồi tất cả phiên của tài khoản, cấm đăng nhập/đồng bộ/gửi báo cáo và ẩn khỏi xếp hạng; vẫn có thể học ở chế độ khách. Không xóa dữ liệu học khi chặn.
- Migration 0002 thêm hồ sơ/hộp thư; 0003 đưa 1.331 câu chính thức vào danh mục để xếp hạng và báo cáo. Khi thay đổi ngân hàng câu hỏi, cập nhật danh mục bằng migration mới.
- Đã kiểm tra 8 nhóm test backend/SM-2, kèm mô phỏng trình duyệt với backend SQLite thật cho đăng nhập giả lập, đặt tên, khóa xếp hạng khách, thoát HTML tên, báo cáo, trả lời, trạng thái xử lý, tiến độ và chặn.

## PvP, coin và avatar

- Trong **Quản trị → Tài khoản và tiến độ**, chọn **Avatar và viền** ở tài khoản muốn chỉnh. Chọn ảnh hoặc viền rồi bấm **Lưu thay đổi**. Thao tác này giữ nguyên số coin và bộ sưu tập. Người học có thể tự đổi sang avatar đã sở hữu hoặc mẫu mặc định.
- Chỉ quản trị viên được gán bốn viền **Lửa**, **Hướng dương**, **Mặt trời**, **Lửa đen** hoặc gỡ bằng **Không viền**. Viền gắn với tài khoản nên vẫn giữ khi đổi ảnh. Triển khai lần đầu cần áp dụng bản cập nhật D1 `0021_avatar_frames.sql` trước khi cập nhật Worker và Pages.

- Đăng nhập và đặt tên rồi chọn PvP 1v1. Tạo phòng theo môn, đặt mật khẩu tùy ý (kể cả để trống) và mức cược. Người khác chọn phòng trong sảnh công khai dành cho người đã đăng nhập rồi nhập mật khẩu. Mỗi tài khoản chỉ có một phòng đang chờ/đang đấu.
- Ví cấp 10 coin một lần cho mỗi tài khoản (bao gồm tài khoản hiện có khi mở tính năng). Phòng mới: mỗi bên đặt cùng số coin (bội số 5, từ 5 đến 100.000). Thắng nhận lại tiền cược +20%, thua mất tiền cược. Ví dụ cược 10: giữ 10, thắng trả 12. Cơ chế này thay phí 5/thưởng 7 cũ. Phòng chờ tối đa 10 phút, hủy/hết hạn được hoàn toàn bộ cược.
- Khi đủ 2 người, cả hai làm cùng 10 câu, thứ tự đáp án đã trộn, thời hạn 5 phút từ lúc người thứ hai vào. Máy chủ chấm đáp án; nhiều câu đúng hơn thắng. Bằng điểm hoàn toàn bộ coin đã giữ mỗi người. Người không nộp đúng hạn thua người đã nộp; cả hai không nộp được hoàn phí. Không dùng thời gian trả lời để phá hòa. Khi cả hai đã nộp, server trả kết quả ngay, không chờ hết hạn; người nộp trước kiểm tra kết quả mỗi giây khi tab đang mở.
- Đóng cửa sổ không hủy trận đang diễn ra. Có thể mở lại phòng từ sảnh nhưng các lựa chọn chưa nộp sẽ mất khi đóng phòng hoặc tải lại trang. Trận hết hạn được chốt khi phòng/ví được truy cập lại, không cần cron trả phí. Giao diện kiểm tra phòng khoảng 5 giây/lần khi đang làm, 1 giây/lần sau khi đã nộp, 15 giây nếu tab ẩn; danh sách sảnh cập nhật khoảng 10 giây/lần.
- Nộp một bài luyện tập trong bộ đề có ít nhất một đáp án đã chọn: +2 coin/ngày Việt Nam (UTC+7), mỗi 7 ngày liên tiếp +5 coin. Phần thưởng chỉ nhận một lần/ngày; bỏ ngày đặt lại streak. Cần đăng nhập và gửi yêu cầu nhận thưởng trong ngày; lỗi mạng có thể thử lại trong Coin & Avatar. PvP không cộng thưởng streak của bài luyện tập.
- Avatar theo vòng đời phượng hoàng: Trứng lửa miễn phí, Phượng mới nở 50, Phượng non 100, Phượng hoàng 1.000, Phượng hoàng tái sinh 5.000 coin. Mã trong dữ liệu vẫn là default, sprout, nebula, phoenix, dragon. Mua một lần rồi Sử dụng; hiển thị trên hồ sơ, bảng xếp hạng và PvP. Ảnh là các tệp SVG vẽ tay trong thư mục avatars, không tải ảnh bên ngoài.
- Ví, sổ coin, sở hữu avatar, ngày thưởng và phòng đấu lưu riêng trong D1, không lấy số dư từ localStorage/bản backup. Các trigger trừ phí/cộng thưởng chạy cùng giao dịch thay đổi trạng thái; khóa sự kiện duy nhất ngăn thưởng/trừ lặp. Chấm điểm server không đồng nghĩa chống tra cứu bộ câu hỏi công khai hoặc nhiều tài khoản. Coin không mua bằng tiền, không quy đổi tiền.
- Migration 0004 thêm các bảng và trigger, không xóa tiến độ. Đã kiểm tra 13 nhóm test và mô phỏng hai trình duyệt với backend SQLite thật: ghép phòng đồng thời, thiếu coin, nộp lặp, thắng/hòa/hết hạn, streak 7 ngày, mua trùng và trang bị avatar.

### Sảnh có mật khẩu và cược (05/12/2026)

Migration 0005 giữ entry_cost/win_payout riêng cho từng phòng: trận cũ vẫn theo phí 5/thưởng 7, không bị đổi luật giữa chừng. Chỉ phòng mới có mật khẩu hiện ở sảnh. API sảnh không trả email, ID tài khoản, mật khẩu/hash/salt hay câu hỏi; phòng đầy/hết hạn/chủ phòng bị chặn không xuất hiện. Mật khẩu dùng PBKDF2-SHA256 với salt ngẫu nhiên; giới hạn 10 lần thử vào phòng/tài khoản/phút. Không lưu mật khẩu vào localStorage.

Đã kiểm tra 16 nhóm test, cùng mô phỏng hai trình duyệt: chọn phòng ở sảnh, sai/đúng mật khẩu, cược 10 trả 12, kết quả trước hạn và trong dưới 4,5 giây ở người nộp trước, giữ luật trận cũ, không trừ coin khi sai mật khẩu.

Thi thử: chọn số câu và thời gian (phút), lấy ngẫu nhiên từ nội dung đang chọn. Nộp bài hoặc hết giờ sẽ chấm trên thang 10; câu bỏ trống tính sai. Mốc hết giờ được lưu cùng tiến độ, không đặt lại khi tải lại trang. Nếu đóng web, bài hết hạn được chấm khi mở lại. Phòng PvP chờ có nút Xóa phòng ngay tại sảnh và trong phòng, hoàn coin; không thể tạo thêm phòng khi còn phòng chờ hoặc trận đang đấu.

## Bộ Sinh học đại cương và Di truyền

Nguồn: `Bộ câu hỏi trắc nghiệm  gửi Sinh viên (1).docx`, Trường Cao đẳng Y tế Hà Tĩnh. Giữ đủ 300 mục (90 đúng/sai, 210 lựa chọn) gộp theo 10 bài (nguồn gồm 29 tiết); 300 mục có đáp án và lời giải; 8 đáp án do người dùng cung cấp được đưa vào chấm điểm, kèm ghi chú “Cần đối chiếu giáo trình” trong từng lời giải. Đây chưa phải đáp án giảng viên xác nhận. Mã shdt-001…shdt-300 ổn định theo thứ tự trong tài liệu; sourceNo giữ số câu từng tiết nên có số lặp. Tách ba ghi chú biên tập khỏi phương án, bổ sung nhãn A bị thiếu cho lựa chọn Đúng ở Bài 1 câu 6, bỏ ký tự b dư sau dấu hỏi ở mục 278.

Danh mục backend được bổ sung bởi migration 0006_biology_catalog.sql để hỗ trợ PvP, streak, báo cáo và xếp hạng. Migration 0007_biology_confirmed_answers.sql bổ sung 8 câu được người dùng xác nhận vào danh mục chấm điểm; ghi chú đối chiếu giáo trình vẫn được giữ.

## Bộ Vi sinh – Ký sinh trùng

Nguồn: `200 CÂU CHO SV ĐIỀU DƯỠNG.docx`, đối tượng Cao đẳng Điều dưỡng. Đủ 200 câu theo thứ tự đề: 70 câu đúng/sai (1–70) và 130 câu chọn một đáp án (71–200). Giữ nguyên câu hỏi và phương án.

- Tài liệu không có đáp án. Đáp án và lời giải do trợ lý tự giải (`answerOrigin: "assistant-solved"`), chưa được giảng viên xác nhận.
- Câu 2, 7, 20 và 75 chưa chắc, có `needsTextbookReview` và ghi “Cần đối chiếu giáo trình” trong lời giải.
- Mã `vskst-001` đến `vskst-200` ổn định theo số câu. Danh mục backend nằm ở migration `0020_microbiology_catalog.sql`; khi sửa đáp án phải sửa cả JSON và thêm migration mới.

## Bạn bè và online

Đăng nhập rồi mở Hồ sơ để đặt username duy nhất (3–24 chữ ASCII, số hoặc dấu gạch dưới, không phân biệt hoa/thường). Menu Bạn bè hỗ trợ tìm theo tiền tố username, gửi/chấp nhận/từ chối/thu hồi lời mời và hủy kết bạn. Email không xuất hiện trong tìm kiếm. Trạng thái online hiển thị cho bạn bè, trên bảng xếp hạng và trong trò chuyện, dựa trên phiên kết nối trong 3 phút gần nhất. Tab hiển thị gửi tín hiệu mỗi 2 phút, server chỉ cập nhật khi cách lần trước ít nhất 100 giây; đóng tab tự hết online, đăng xuất xóa phiên đó, thiết bị khác không bị ảnh hưởng. Danh sách làm mới mỗi 30 giây khi hộp thoại hiển thị. Không dùng dịch vụ trả phí hay WebSocket. Giới hạn 30 lời mời mỗi ngày và 500 quan hệ gồm cả lời mời; tài khoản admin chặn không xuất hiện. Migration: 0008_friends.sql. Màn hình đăng nhập mô tả đồng bộ, xếp hạng, bạn bè, PvP, streak/coin/avatar và gửi góp ý.

### Câu có nhiều đáp án đúng

Trường `answer` hỗ trợ một chữ cái (`A`) hoặc nhiều chữ cái (`AB`, `AC`…), giữ đúng đáp án nguồn. Người học có thể chọn/bỏ chọn từng phương án; chỉ chọn đúng toàn bộ tập đáp án, không thiếu và không thừa, mới được tính đúng. Áp dụng cho luyện tập, thi thử, đồng bộ tiến độ và PvP.

Môn Chính trị có 694 câu, trong đó 24 câu nhiều đáp án; giữ nguyên file và đáp án người dùng cung cấp. Danh sách môn giữ tên file Tiếng Anh đang có (`tieng-anh.json`) để tránh mất môn do danh sách nguồn dùng tên khác.

## Thiết bị và xếp hạng khách

Trong **Quản trị → Tài khoản và tiến độ**, lọc Tất cả, Tài khoản, Khách hoặc Đã chặn. Tìm khách bằng mã tạm đầy đủ hoặc một phần ID trình duyệt. Mỗi trình duyệt đang ở chế độ khách có một dòng, kể cả khi chưa làm bài. Khi đăng nhập, dòng khách của trình duyệt đó được ẩn. Chỉ tài khoản mới có thao tác đổi avatar và chặn.

## Trò chuyện với người học

Áp dụng migration `0013_chat.sql` trên D1 trước khi triển khai. Admin bấm **Nhắn tin** ở dòng người học hoặc mở bong bóng để xem hộp thư. Người học dùng bong bóng hoặc **Nhắn tin cho admin**, kể cả ở chế độ khách. Có thể kéo bong bóng sang vị trí khác. Bong bóng ẩn trên màn hình làm bài.

API `/api/chat` kiểm tra phiên đăng nhập hoặc cookie thiết bị cùng tên miền. Người học chọn người nhận trên bảng xếp hạng qua mã liên hệ ngẫu nhiên. Có khách trong cuộc trò chuyện thì cả hai phải đang online, trừ kênh hỗ trợ. Hai tài khoản có thể nhắn cả khi người nhận ngoại tuyến. Tin khách theo từng trình duyệt, tách biệt với tin tài khoản. Trình duyệt dùng chung có thể xem lại tin khách. Máy chủ lưu nội dung, bên gửi, thời điểm gửi và đọc. Mỗi tin tối đa 2.000 ký tự, giới hạn 20 tin/phút và 200 tin/24 giờ cho mỗi người gửi ở kênh người học hoặc mỗi bên trong từng cuộc trò chuyện hỗ trợ. Mỗi kênh giới hạn 8.000 tin/ngày UTC. Trang kiểm tra tin mới sau 5 giây khi trò chuyện, 10 giây khi mở hộp thư và 30 giây khi thu nhỏ. Tạm dừng khi tab bị ẩn.

## Điểm của khách

Admin → Thiết bị truy cập: ID ngẫu nhiên bằng cookie HttpOnly riêng từng hostname, loại thiết bị/trình duyệt/hệ điều hành, lần đầu/gần nhất, phiên (ngắt 30 phút), tài khoản ở lần ghi nhận gần nhất. Không lưu IP hoặc fingerprint. ID đại diện trình duyệt, không bảo đảm nhận ra cùng máy sau khi xóa cookie/ẩn danh. Ghi nhận khi tab hiển thị mỗi 2 phút, hạn chế cập nhật tối đa mỗi phút, không dùng dịch vụ trả phí.

Khách được xếp hạng qua mã câu đã làm và trạng thái từng đúng; không cho tự đặt tên, tên thật của người khác được loại ở API. Khi đăng nhập, ẩn hàng khách đã liên kết để không tính trùng; điểm tài khoản do đồng bộ sao lưu quyết định. Chính trị gộp thành 10 chương/bài và giữ nguyên ID cũ cùng đáp án. Migration 0010–0012 bổ sung thiết bị, điểm khách và danh mục Tiếng Anh.

## Bảng xếp hạng, thời hạn và trang môn học

Chạy migration 0015 và 0016 trước khi triển khai Worker và Pages. Hai bản dùng chung D1. Worker kiểm tra các bản ghi đến hạn mỗi 15 phút, theo lô. Mỗi môn tính 3 tháng theo lịch Việt Nam từ lần nộp gần nhất. Dữ liệu không có thời gian dùng mốc START trong retention.js, giữ cố định qua các lần triển khai. Khi hết hạn, xóa lịch sử, điểm câu hỏi, SM-2 và cờ hoàn thành môn, giữ dấu sao, XP và coin.

Tổng điểm từng người và số câu từng môn được lưu sẵn trong `learner_scores` và `subject_totals` để bảng xếp hạng đọc ít dòng D1. Trigger xóa dòng đã lưu khi bài làm hoặc danh mục câu hỏi thay đổi, lần xem xếp hạng kế tiếp chỉ tính lại dòng còn thiếu. Áp dụng migration `0018_saved_scores.sql` trước khi triển khai; bản máy chủ cũ vẫn chạy được sau migration này.

Lệnh build tạo các trang /on-tap/ theo mon-hoc/danh-sach.json, cùng robots.txt và sitemap.xml. Địa chỉ chính là https://tronghieu.pages.dev/.
