# CLOTHY

Website thời trang tiếng Việt dùng Next.js App Router, Node.js 24 và Cloud Firestore. Trang chủ hiển thị danh mục đang hoạt động và tối đa tám sản phẩm mới công bố. Mỗi thẻ dẫn đến trang sản phẩm. Trang danh mục giữ nguyên đường dẫn khi tải lại và hiển thị nhãn **Hết hàng** khi mọi biến thể hoạt động đều hết tồn.

## Chạy với dữ liệu của cửa hàng

Trong PowerShell, mở thư mục chứa `package.json`. Nếu đây là bản sao mới, chạy `npm ci` và sao chép `.env.example` thành `.env.local`. Đặt `FIREBASE_PROJECT_ID` và `NEXT_PUBLIC_FIREBASE_PROJECT_ID` thành `clothy-291106`.

Máy chủ hỗ trợ Google Application Default Credentials (ADC), tệp tài khoản dịch vụ qua `GOOGLE_APPLICATION_CREDENTIALS`, hoặc cặp `FIREBASE_CLIENT_EMAIL` và `FIREBASE_PRIVATE_KEY`. Với ADC, để trống hai biến của cặp khóa. Tài khoản dùng cho website cần quyền đọc Firestore. Máy chủ dùng bộ sưu tập `categories`, `brands`, `sizeCharts`, `products` và `variants`.

```powershell
npm run dev
```

Mở [trang chủ](http://localhost:3000). Các điểm vào khác gồm `/danh-muc`, `/danh-muc/{slug}`, `/tim-kiem` và `/san-pham/{slug}`. Website hiển thị trạng thái trống khi cơ sở dữ liệu chưa có hàng. Đặt ảnh đại diện trong `public/images` và tham chiếu tên tệp bằng `products/{slug}.images[0].file`. Trường `alt` chứa mô tả ảnh.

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

Lệnh nạp mẫu chỉ chấp nhận Emulator trên máy. Chạy lại lệnh này sẽ khôi phục các bản ghi mẫu. Để trở lại dữ liệu thật, mở cửa sổ PowerShell mới và chạy website với `.env.local`.

## Kiểm tra

```powershell
npm run lint
npm run build
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18086"
npm run test:catalog
```

Kiểm thử tích hợp tạo một mã dự án Emulator riêng cho mỗi lần chạy. Các ca kiểm tra bao gồm giới hạn tám sản phẩm, thứ tự công bố, hàng ẩn, danh mục trống, ảnh đầu tiên, giá VND, liên kết chi tiết và tồn của biến thể hoạt động.
