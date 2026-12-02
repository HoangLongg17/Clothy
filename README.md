# CLOTHY

Website thời trang tiếng Việt dùng Next.js App Router, Node.js 24 và Cloud Firestore. Trang chủ hiển thị danh mục đang hoạt động và tối đa tám sản phẩm mới công bố. Mỗi thẻ dẫn đến trang sản phẩm. Trang danh mục giữ nguyên đường dẫn khi tải lại và hiển thị nhãn **Hết hàng** khi mọi biến thể hoạt động đều hết tồn.

## Chạy với dữ liệu của cửa hàng

Trong PowerShell, mở thư mục chứa `package.json`. Nếu đây là bản sao mới, chạy `npm ci` và sao chép `.env.example` thành `.env.local`. Đặt `FIREBASE_PROJECT_ID` và `NEXT_PUBLIC_FIREBASE_PROJECT_ID` thành `clothy-291106`.

Máy chủ hỗ trợ Google Application Default Credentials (ADC), tệp tài khoản dịch vụ qua `GOOGLE_APPLICATION_CREDENTIALS`, hoặc cặp `FIREBASE_CLIENT_EMAIL` và `FIREBASE_PRIVATE_KEY`. Với ADC, để trống hai biến của cặp khóa. Duyệt hàng dùng quyền đọc các collection `categories`, `brands`, `sizeCharts`, `products` và `variants`. Khi khách xác nhận thêm hàng, máy chủ cần xác minh tài khoản Firebase và ghi giỏ của UID đó trong Firestore.

```powershell
npm run dev
```

Mở [trang chủ](http://localhost:3000). Các điểm vào khác gồm `/danh-muc`, `/danh-muc/{slug}`, `/tim-kiem` và `/san-pham/{slug}`. Website hiển thị trạng thái trống khi cơ sở dữ liệu chưa có hàng. Đặt ảnh đại diện trong `public/images` và tham chiếu tên tệp bằng `products/{slug}.images[0].file`. Trường `alt` chứa mô tả ảnh.

## Tìm và lọc sản phẩm

Ở `/tim-kiem`, nhập ` AO   TH ` để tìm **Áo thun cổ tròn**. Hệ thống tìm từ đầu tên, bỏ dấu tiếng Việt, chuẩn hóa khoảng trắng và nhận tối đa 80 ký tự. Có thể kết hợp từ khóa với một danh mục, một thương hiệu, một size và một màu. Trong danh mục Áo, chọn Thương hiệu A, M và Đen để thấy Áo thun cổ tròn. Áo khoác nhẹ có M trắng và L đen nên không xuất hiện với tổ hợp này.

Đường dẫn giữ các điều kiện khi tải lại hoặc chia sẻ. Mỗi nhãn điều kiện cho phép bỏ riêng lựa chọn đó. **Xóa bộ lọc** trả về danh sách ban đầu của màn hình đang mở. Trên màn hình nhỏ, mở các lựa chọn bằng nút **Bộ lọc**.

Trang web và `GET /api/products` dùng chung truy vấn. API nhận `q`, `category`, `brand`, `size`, `color` và `page`. Kết quả có `items`, `page`, `pageSize` (12) và `hasNext`. Ví dụ [xem kết quả JSON cho M đen](http://localhost:3000/api/products?category=ao&brand=thuong-hieu-a&size=M&color=den). Tham số không hợp lệ trả HTTP 400 cùng tên trường cần sửa.

Firestore dùng `products.nameKey` và các chỉ mục trong `firestore.indexes.json`. Khi dùng dự án Firebase mới, tạo các chỉ mục này và đợi trạng thái **Ready**. Khi nhập hoặc đổi tên hàng bằng công cụ ngoài ứng dụng, chạy `npm run catalog:sync-keys` để bổ sung hoặc sửa khóa tìm kiếm theo tên hiện hành.

## Phân trang và chi tiết sản phẩm

Danh mục và tìm kiếm hiển thị tối đa 12 sản phẩm mỗi trang sau khi lọc. Các mẫu trùng tên chuẩn hóa được xếp theo mã sản phẩm. Chuyển trang giữ nguyên điều kiện trong URL. Đổi từ khóa, danh mục, thương hiệu, size hoặc màu trở về trang đầu.

Mở `/san-pham/ao-thun-co-tron?size=M&color=den` để thử chọn màu và kích cỡ. Nút **Xem bảng size** mở bảng của đúng thương hiệu và danh mục. Trang đọc ảnh và mô tả từ sản phẩm. Khi có nhiều ảnh, chọn ảnh thu nhỏ để đổi ảnh chính. API công khai `GET /api/products/{slug}` trả chi tiết, bảng size và các biến thể hoạt động. Sản phẩm ẩn hoặc không tồn tại trả HTTP 404.

**Thêm vào giỏ** yêu cầu một biến thể còn hàng. Khách đăng nhập bằng tài khoản Firebase Email/Password đang có hồ sơ `users/{uid}` với `status = ACTIVE`, rồi xác nhận lại trên trang sản phẩm. Mỗi lần xác nhận thêm một chiếc vào dòng đúng SKU. Máy chủ đọc lại trạng thái công bố và tồn kho trong giao dịch, cập nhật số lượng và `cartRevision`. Tồn kho chỉ thay đổi ở bước đặt đơn.

## Sản phẩm hết hàng và đường dẫn chính thức

Sản phẩm đã công bố và còn biến thể hoạt động vẫn mở được khi toàn bộ số tồn bằng 0. Ví dụ, tìm **Áo sơ mi xanh** để thấy nhãn **Hết hàng** trên thẻ và xem ảnh, giá, bảng size trên trang chi tiết. Lọc theo tên hoặc thương hiệu vẫn thấy mẫu này. Khi chọn size hoặc màu, kết quả chỉ giữ sản phẩm có biến thể phù hợp còn hàng.

Trang `/san-pham/{slug}` trả tiêu đề và mô tả riêng trong phần `<head>` của HTML. Trên Firestore, điền `products/{slug}.metaDescription` bằng mô tả tiếng Việt dài 50–160 ký tự. Với dữ liệu cũ thiếu trường này, trang tạo mô tả từ tên, thương hiệu và nội dung sản phẩm. Sản phẩm ẩn hoặc không tồn tại trả HTTP 404.

Canonical luôn dùng đường dẫn sản phẩm, bỏ các tham số như size và màu. Khi triển khai Vercel, ứng dụng tự dùng `VERCEL_PROJECT_PRODUCTION_URL` cả ở bản Preview. Nếu cửa hàng có tên miền HTTPS riêng, đặt `SITE_ORIGIN` thành địa chỉ đó. Ở máy cá nhân, `SITE_ORIGIN=http://localhost:3000` dùng để xem thử canonical. Nếu tắt biến hệ thống của Vercel, hãy cấu hình `SITE_ORIGIN` bằng tên miền chính thức trên Vercel.

## Tư vấn chọn size

Từ trang sản phẩm, chọn **Tư vấn chọn size**. Bảng và cách đo lấy từ `products/{slug}.sizeChartId` theo thương hiệu và danh mục. Áo dùng vòng ngực, quần dùng vòng eo. Nút **Xem bảng size** trên trang sản phẩm mở nhanh cùng bảng này.

Nhập từ 40 đến 200 cm với tối đa một chữ số lẻ rồi chọn **Xem gợi ý size**. Với Áo thun cổ tròn, `95,5` và `95.5` đều cho size M. Cả 96 và 102 cm đều thuộc size L. Nếu số đo rơi vào khoảng trống hoặc ngoài bảng, màn hình mời khách xem lại cách đo.

Kết quả cho biết khoảng đo và tồn kho theo màu đang chọn. Nếu màu đó hết, khách có thể chọn màu khác còn hàng trong cùng size. Mỗi nút **Chọn size** mở lại sản phẩm với đúng size và màu để khách xác nhận mua.

API công khai `POST /api/size-advice` nhận JSON gồm `productId`, `measurementCm` và `colorCode` tùy chọn. Mỗi lần gửi đọc bảng size và các SKU đang hoạt động trên Firestore. Kết quả khớp có `size`, `range`, `reason`, `selectedColor` và `availableColors`. Số đo chỉ dùng cho yêu cầu hiện tại. Định dạng sai trả HTTP 400 kèm tên trường, sản phẩm ẩn trả 404. Số đo hợp lệ ngoài các khoảng trả HTTP 200 với trạng thái `NO_MATCH`.

## Chạy với bốn sản phẩm mẫu trên Emulator

Cần Java 21 trở lên. Từ thư mục dự án, khởi động Firestore Emulator trong một cửa sổ PowerShell.

```powershell
npx firebase-tools emulators:start --only firestore --project demo-clothy
```

Trong cửa sổ PowerShell thứ hai, chạy các lệnh sau. Bộ mẫu có hai danh mục Áo và Quần. Áo thun cổ tròn có giá 200.000 ₫ và Áo sơ mi xanh có tồn bằng 0.

```powershell
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18086"
$env:FIREBASE_PROJECT_ID = "demo-clothy"
npm run seed:catalog
npm run dev
```

Lệnh nạp mẫu mặc định dùng Emulator. Chạy lại sẽ khôi phục các bản ghi mẫu trên Emulator. Để trở lại dữ liệu thật, mở cửa sổ PowerShell mới và chạy website với `.env.local`.

Để thử trang 2 và 3, khởi động Emulator bằng `npx firebase-tools emulators:start --only firestore,auth --project demo-fr0506`. Trong một cửa sổ PowerShell khác, chạy các lệnh sau. Tùy chọn `--pagination-demo` tạo 26 sản phẩm trong Emulator. Tìm “mẫu phân trang” rồi chọn Đen sẽ ra mẫu số 22.

```powershell
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18086"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
$env:FIREBASE_PROJECT_ID = "demo-fr0506"
npm run seed:catalog -- --pagination-demo
npm run dev
```

Khi cần khởi tạo bộ mẫu trên Firestore thật bằng ADC, chạy `node --env-file=.env.local scripts/seed-catalog.mjs --init-project clothy-291106`. Lệnh yêu cầu tên dự án khớp cấu hình, tạo các bản ghi trong một giao dịch và giữ nguyên dữ liệu khi bộ mẫu đã tồn tại.

## Kiểm tra

```powershell
npm run lint
npm run build
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18086"
npm run test:catalog
npm run test:product-pages
```

Kiểm thử tích hợp tạo mã dự án Emulator riêng cho mỗi lần chạy. Bộ kiểm thử bao gồm tìm kiếm tiếng Việt, lọc trước khi phân trang, thứ tự khi trùng tên, dữ liệu cũ, ảnh và bảng size, SKU hết hoặc chưa có, cập nhật tồn sau khi mở trang và hai lần xác nhận cùng phiên bản giỏ.

`test:product-pages` dùng bản đã build và tự mở máy chủ tạm. Bộ kiểm thử đọc phản hồi HTTP khi thay đổi tồn kho, mô tả SEO và trạng thái công bố trên Emulator.
