# CLOTHY

Website thời trang tiếng Việt dùng Next.js App Router, Node.js 24 và Cloud Firestore. Trang chủ hiển thị danh mục đang hoạt động và tối đa tám sản phẩm mới công bố. Mỗi thẻ dẫn đến trang sản phẩm. Trang danh mục giữ nguyên đường dẫn khi tải lại và hiển thị nhãn **Hết hàng** khi mọi biến thể hoạt động đều hết tồn.

## Chạy với dữ liệu của cửa hàng

Trong PowerShell, mở thư mục chứa `package.json`. Nếu đây là bản sao mới, chạy `npm ci` và sao chép `.env.example` thành `.env.local`. Đặt `FIREBASE_PROJECT_ID` và `NEXT_PUBLIC_FIREBASE_PROJECT_ID` thành `clothy-291106`.

Máy chủ hỗ trợ Google Application Default Credentials (ADC), tệp tài khoản dịch vụ qua `GOOGLE_APPLICATION_CREDENTIALS`, hoặc cặp `FIREBASE_CLIENT_EMAIL` và `FIREBASE_PRIVATE_KEY`. Với ADC, để trống hai biến của cặp khóa. Tài khoản dùng cho website cần quyền đọc Firestore. Máy chủ dùng bộ sưu tập `categories`, `brands`, `sizeCharts`, `products` và `variants`.

```powershell
npm run dev
```

Mở [trang chủ](http://localhost:3000). Các điểm vào khác gồm `/danh-muc`, `/danh-muc/{slug}`, `/tim-kiem` và `/san-pham/{slug}`. Website hiển thị trạng thái trống khi cơ sở dữ liệu chưa có hàng. Đặt ảnh đại diện trong `public/images` và tham chiếu tên tệp bằng `products/{slug}.images[0].file`. Trường `alt` chứa mô tả ảnh.

## Tìm và lọc sản phẩm

Ở `/tim-kiem`, nhập ` AO   TH ` để tìm **Áo thun cổ tròn**. Hệ thống tìm từ đầu tên, bỏ dấu tiếng Việt, chuẩn hóa khoảng trắng và nhận tối đa 80 ký tự. Có thể kết hợp từ khóa với một danh mục, một thương hiệu, một size và một màu. Trong danh mục Áo, chọn Thương hiệu A, M và Đen để thấy Áo thun cổ tròn. Áo khoác nhẹ có M trắng và L đen nên không xuất hiện với tổ hợp này.

Đường dẫn giữ các điều kiện khi tải lại hoặc chia sẻ. Mỗi nhãn điều kiện cho phép bỏ riêng lựa chọn đó. **Xóa bộ lọc** trả về danh sách ban đầu của màn hình đang mở. Trên màn hình nhỏ, mở các lựa chọn bằng nút **Bộ lọc**.

Trang web và `GET /api/products` dùng chung truy vấn. API nhận `q`, `category`, `brand`, `size`, `color` và `page`. Kết quả có `items`, `page`, `pageSize` (12) và `hasNext`. Ví dụ [xem kết quả JSON cho M đen](http://localhost:3000/api/products?category=ao&brand=thuong-hieu-a&size=M&color=den). Tham số không hợp lệ trả HTTP 400 cùng tên trường cần sửa.

Firestore dùng `products.nameKey` và các chỉ mục trong `firestore.indexes.json`. Khi dùng dự án Firebase mới, tạo các chỉ mục này và đợi trạng thái **Ready**. Khi nhập hoặc đổi tên hàng bằng công cụ ngoài ứng dụng, chạy `npm run catalog:sync-keys` để bổ sung hoặc sửa khóa tìm kiếm theo tên hiện hành.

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

Khi cần khởi tạo bộ mẫu trên Firestore thật bằng ADC, chạy `node --env-file=.env.local scripts/seed-catalog.mjs --init-project clothy-291106`. Lệnh yêu cầu tên dự án khớp cấu hình, tạo các bản ghi trong một giao dịch và giữ nguyên dữ liệu khi bộ mẫu đã tồn tại.

## Kiểm tra

```powershell
npm run lint
npm run build
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18086"
npm run test:catalog
```

Kiểm thử tích hợp tạo mã dự án Emulator riêng cho mỗi lần chạy. Ngoài trang chủ và danh mục, bộ kiểm thử bao phủ tiền tố tiếng Việt, giới hạn từ khóa, biến thể còn hàng, sản phẩm khớp sau lô 20 ứng viên đầu, phân trang ổn định và chuyển đổi khóa tìm kiếm của dữ liệu cũ.
