# Triển khai miễn phí trên Cloudflare

## Trạng thái hiện tại

Đã triển khai tại https://hoahoc.goc-on-tap.workers.dev. D1 `hoahoc-progress` và Google Client ID đã được cấu hình trong `wrangler.jsonc`; Google Auth Platform đã chuyển Production. Ngày 04/12/2026 đã xác nhận đăng nhập thật, phiên còn hiệu lực sau tải lại và bản sao lưu tồn tại trong D1. Không cần tạo lại tài nguyên cho dự án này; sau khi cập nhật mã, chạy `pnpm deploy` để cập nhật web. Push GitHub riêng lẻ chưa tự triển khai Cloudflare.

Các bước dưới đây dành cho việc dựng lại hoặc triển khai sang tài khoản khác.

Dùng **Workers Free + D1 Free**, không bật Workers Paid hay mua tên miền. Cloudflare cung cấp địa chỉ `workers.dev`. Google Identity Services chỉ dùng đăng nhập, không cần Gmail API, Client Secret hay quyền đọc thư. Đăng nhập Google cần OAuth Client ID cho web.

## 1. Chuẩn bị

Cài Node.js 24 và pnpm, rồi chạy trong thư mục repo:

```sh
pnpm install
pnpm test
pnpm build
pnpm exec wrangler login
pnpm exec wrangler d1 create hoahoc-progress
```

Trong `wrangler.jsonc`, thay `database_id` toàn số 0 bằng ID D1 vừa tạo. Đảm bảo tài khoản đang dùng **Workers Free**. Không chạy deploy với ID mẫu.

```sh
pnpm exec wrangler d1 migrations apply hoahoc-progress --remote
pnpm deploy
```

Lưu URL HTTPS `https://hoahoc.<ten-tai-khoan>.workers.dev` do lệnh deploy trả về. Lần triển khai này chạy web, đăng nhập còn chờ Client ID. Nếu đã có web ở địa chỉ khác, không đổi DNS ngay; kiểm tra bản Workers trước. Tiến độ localStorage không tự đi theo khi đổi tên miền: có thể xuất/nhập qua Cài đặt để chuyển dữ liệu cũ sang địa chỉ mới.

## 2. Google đăng nhập

1. Vào [Google Cloud Console](https://console.cloud.google.com/), tạo/chọn dự án cho “Góc ôn tập Cao đẳng Y tế Hà Tĩnh”. Không bật thanh toán hay dùng thử trả phí cho tính năng này.
2. Trong **Google Auth Platform → Branding**, đặt tên “Góc ôn tập Cao đẳng Y tế Hà Tĩnh”, chọn email hỗ trợ của chủ tài khoản. Khai báo trang chủ và trang quyền riêng tư tại `<URL-web>/privacy.html` theo yêu cầu Google.
3. Chọn **Audience → External**. Khi còn Testing, thêm email tài khoản thử nghiệm; chuyển Production khi đã kiểm tra để người dùng khác có thể đăng nhập.
4. **Clients → Create client → Web application**. Thêm đúng URL gốc HTTPS của web vào **Authorized JavaScript origins**, không thêm đường dẫn hay dấu `/` cuối. Luồng JavaScript callback này không yêu cầu redirect URI.
5. Copy **Client ID** (đuôi `.apps.googleusercontent.com`) vào `GOOGLE_CLIENT_ID` trong `wrangler.jsonc`. Không đưa Client Secret vào repo.
6. Chạy `pnpm deploy` lại. Thử trên điện thoại và máy tính: đăng nhập cùng tài khoản, làm bài, chờ “Đã đồng bộ”, rồi mở thiết bị kia.

Google có thể yêu cầu xác minh tên miền/thông tin thương hiệu tùy cấu hình. Các bước đăng nhập, xác minh và chấp thuận tài khoản phải được chủ tài khoản hoàn tất.

## 3. Phát triển và kiểm tra

```sh
pnpm exec wrangler d1 migrations apply hoahoc-progress --local
pnpm dev
```

`pnpm test` kiểm tra JWT giả/hết hạn/sai đối tượng, phiên đăng nhập, tách dữ liệu giữa tài khoản, chống yêu cầu khác nguồn, dữ liệu lỗi/quá lớn, bản cũ đến muộn, xóa và đăng xuất. `pnpm exec wrangler deploy --dry-run` kiểm tra gói triển khai mà không publish.

`scripts/build.mjs` chỉ chép danh sách tài nguyên công khai vào `dist/`; không phục vụ toàn bộ repo. Nếu dùng Cloudflare Workers kết nối GitHub, dùng `pnpm build` làm build command và `pnpm exec wrangler deploy` làm deploy command sau khi đã cấu hình D1/Client ID.

## Giới hạn miễn phí

Theo tài liệu Cloudflare kiểm tra ngày 02/12/2026: Workers Free có 100.000 yêu cầu Worker/ngày; D1 Free có 5 triệu dòng đọc/ngày, 100.000 dòng ghi/ngày và tổng 5 GB lưu trữ. Tài nguyên tĩnh có chính sách tính phí riêng. Giữ tài khoản ở Free; khi hết hạn mức, đồng bộ trả lỗi và tiến độ vẫn ở máy, không tự nâng gói. Miễn phí có giới hạn, không bảo đảm phục vụ lượng người dùng không giới hạn.

Nguồn: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
# Địa chỉ Pages mới (04/12/2026)

Website chính: https://tronghieu.pages.dev. Project Pages `tronghieu` dùng cấu hình `pages/wrangler.jsonc`; Functions trong `pages/functions/api/[[path]].js` gọi chung backend hiện có và cùng D1 `hoahoc-progress`. Không cần chuyển hay tạo lại dữ liệu.

Chạy `pnpm deploy:pages` để build và triển khai Pages. `pnpm deploy` vẫn cập nhật Worker cũ. Google OAuth đã thêm origin `https://tronghieu.pages.dev`, giữ origin Workers cũ. Đã kiểm tra website, API config và nút Google tiếng Việt; chưa kiểm tra hoàn tất đăng nhập thực tế trên địa chỉ Pages mới.

Trình duyệt tách dữ liệu và cookie theo địa chỉ web. Đăng nhập cùng Google trên link mới để lấy bản cloud. Với tiến độ chưa đồng bộ, dùng Xuất dữ liệu ở link cũ rồi Nhập dữ liệu ở link mới. Link cũ vẫn hoạt động.
