# CLOTHY

CLOTHY là website thời trang tiếng Việt dùng Next.js App Router, React và Firebase. Khách có thể duyệt, tìm và lọc sản phẩm, xem tồn kho theo size và màu, nhận tư vấn size theo số đo và đăng nhập để thêm hàng vào giỏ. Giao diện ưu tiên máy tính và tự điều chỉnh khi mở bằng trình duyệt điện thoại. [Thiết kế trên Figma](https://www.figma.com/design/xNswHWpk6qQyogCiYlUA0l/Clothy?node-id=0-1)

## 1. Clone và cài đặt

Cài **Git**, **Node.js 24.x** (kèm npm và npx) và **JDK 21 trở lên** nếu dùng Firebase Emulator. Lần cài đầu cần Internet để tải các gói và bộ giả lập. Có thể kiểm tra bằng `git --version`, `node -v`, `npm -v` và `java -version`. [Cài Node.js](https://nodejs.org/en/download) · [Yêu cầu của Firebase Emulator](https://firebase.google.com/docs/emulator-suite/install_and_configure)

Mở terminal tại thư mục bạn muốn chứa dự án, rồi chạy trên nhánh mặc định `main`.

```sh
git clone https://github.com/HoangLongg17/Clothy.git
cd Clothy
npm ci
```

Từ đây, mọi lệnh đều chạy **trong thư mục có `package.json` và `firebase.json`**. Nếu đã có bản clone tại `D:\Clothy\clothy`, mở terminal ngay tại đó. Có thể gõ `code .` để mở đúng thư mục trong VS Code.

## 2. Chạy lần đầu bằng Firebase Emulator

Cách này chạy web, Firestore và đăng nhập trên máy bạn. Bạn có thể bắt đầu ngay sau `npm ci`, kể cả khi chưa có `.env.local` hoặc quyền truy cập Firebase của nhóm.

**Terminal 1 — khởi động Firestore và Authentication**

```sh
npx --yes firebase-tools@15.36.0 emulators:start --only "firestore,auth" --project demo-clothy
```

Giữ cửa sổ này mở. Khi thấy `All emulators ready!`, bạn có thể xem dữ liệu và tài khoản tại [Emulator UI](http://127.0.0.1:4000). Firestore dùng cổng `18086`, Authentication dùng `9099` theo [firebase.json](./firebase.json).

**Terminal 2 — nạp sản phẩm và chạy web**

Mở terminal thứ hai trong **cùng thư mục**. Chọn khối lệnh tương ứng với hệ điều hành.

**Windows PowerShell**

```powershell
$env:FIREBASE_PROJECT_ID = "demo-clothy"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18086"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
npm run seed:catalog
npm run dev
```

**macOS / Linux**

```sh
export FIREBASE_PROJECT_ID=demo-clothy
export FIRESTORE_EMULATOR_HOST=127.0.0.1:18086
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
npm run seed:catalog
npm run dev
```

Mở [CLOTHY trên localhost:3000](http://localhost:3000). Bạn sẽ thấy hai danh mục **Áo**, **Quần** và bốn sản phẩm, trong đó **Áo thun cổ tròn** có giá **200.000 ₫** và **Áo sơ mi xanh** có nhãn **Hết hàng**. Có thể xem số lượng từng biến thể trong collection `variants` ở Emulator UI.

- **Mở lại dự án.** Các biến môi trường trên chỉ có hiệu lực trong terminal đã đặt chúng. Mỗi lần mở terminal mới, đặt lại ba biến trước khi chạy lệnh. `Ctrl+C` dừng tiến trình trong cửa sổ hiện tại.
- **Giữ dữ liệu và tài khoản qua lần khởi động sau.** Mặc định Emulator dùng bộ nhớ tạm. Muốn lưu dữ liệu, ngay từ lần khởi động cần lưu, thêm `--export-on-exit=../clothy-emulator-data` vào lệnh ở Terminal 1 và dừng bằng `Ctrl+C`. Những lần sau, thêm cả `--import=../clothy-emulator-data` và `--export-on-exit=../clothy-emulator-data`. Sau khi nhập lại dữ liệu đã lưu, có thể chạy thẳng `npm run dev`. [Nhập và xuất dữ liệu Emulator](https://firebase.google.com/docs/emulator-suite/install_and_configure#start_up_emulators)
- **Thử phân trang.** Trong Terminal 2, trước khi chạy web hoặc sau khi dừng web bằng `Ctrl+C`, chạy `npm run seed:catalog -- --pagination-demo`. Lệnh tạo thêm 22 mẫu để có 26 sản phẩm trên ba trang. Tìm “mẫu phân trang” rồi lọc màu Đen sẽ còn **Mẫu phân trang 22**. Chạy lại lệnh seed cơ bản sẽ ghi lại bốn mẫu gốc và giữ các mẫu phân trang đã thêm.

### Thử đăng nhập và thêm vào giỏ

Bộ dữ liệu mẫu chỉ tạo hàng hóa. Để thử giỏ hàng bằng một tài khoản của riêng bạn trên Emulator, làm lần lượt như sau.

1. Trong [Emulator UI](http://127.0.0.1:4000), mở **Authentication → Add user**, nhập email và mật khẩu thử nghiệm rồi sao chép **UID** của tài khoản vừa tạo.
2. Mở **Firestore** trong cùng giao diện. Tạo collection `users`, tạo document có **Document ID đúng bằng UID**. Thêm hai trường `status` kiểu **string** với giá trị `ACTIVE` và `cartRevision` kiểu **number** với giá trị `0`.
3. Mở [Áo thun cổ tròn, size M, màu đen](http://localhost:3000/san-pham/ao-thun-co-tron?size=M&color=den). Bấm **Thêm vào giỏ**, đăng nhập bằng tài khoản vừa tạo, rồi bấm **Thêm vào giỏ** lần nữa để xác nhận.
4. Khi trang báo **Đã thêm**, xem document `users/{uid}/cart/{variantId}` trong Firestore. Mỗi lần thêm thành công tăng `quantity` một chiếc và tăng `cartRevision` của hồ sơ. Thao tác này giữ nguyên số tồn của SKU.

## 3. Chạy với Firebase thật của nhóm

Dùng chế độ này khi cần xem dữ liệu chung trên `clothy-291106`. Mở **terminal mới** để hai biến `FIRESTORE_EMULATOR_HOST` và `FIREBASE_AUTH_EMULATOR_HOST` của phiên demo không còn hiệu lực. Thành viên đã có quyền có thể kết nối trực tiếp với dữ liệu hiện có. [Firestore của CLOTHY](https://console.firebase.google.com/project/clothy-291106/firestore/databases/-default-/data)

1. Trong thư mục dự án, nếu chưa có `.env.local`, chạy `Copy-Item .env.example .env.local` (PowerShell) hoặc `cp .env.example .env.local` (macOS/Linux).
2. Trong **Firebase Console → Project settings → General → Your apps**, mở cấu hình Web App. Điền các biến sau vào `.env.local`. [Vị trí cấu hình Web App](https://firebase.google.com/docs/web/learn-more#config-object)

   | Biến | Giá trị khi chạy trên máy |
   | --- | --- |
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | `apiKey` của Web App |
   | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain` của Web App |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `clothy-291106`, trùng `projectId` của Web App |
   | `FIREBASE_PROJECT_ID` | `clothy-291106`, dùng cho Firebase Admin trên máy chủ |
   | `SITE_ORIGIN` | `http://localhost:3000` nếu dùng cổng mặc định |

3. Chọn **một** cách xác thực Firebase Admin trên máy chủ.

   - **Tệp tài khoản dịch vụ được cấp quyền.** Lưu JSON ngoài thư mục Git, rồi thêm `GOOGLE_APPLICATION_CREDENTIALS=C:/duong-dan/clothy-admin.json` vào `.env.local` với đường dẫn thật trên máy bạn. Để trống `FIREBASE_CLIENT_EMAIL` và `FIREBASE_PRIVATE_KEY`.
   - **Thông tin tài khoản dịch vụ qua biến môi trường.** Điền `FIREBASE_CLIENT_EMAIL` và `FIREBASE_PRIVATE_KEY` từ thông tin được cấp, để `GOOGLE_APPLICATION_CREDENTIALS` trống. Khi lưu khóa trên một dòng trong `.env.local`, đặt giá trị trong dấu ngoặc kép và giữ các ký tự xuống dòng `\n`.
   - **Tài khoản Google đã được cấp quyền của dự án.** Để trống các biến tài khoản dịch vụ và chạy `gcloud auth application-default login` để tạo Application Default Credentials (ADC) cho việc đọc danh mục. Khi dùng ADC cá nhân cho cả Firebase Authentication, làm theo hướng dẫn OAuth Desktop của Firebase. [Cấu hình ADC](https://docs.cloud.google.com/docs/authentication/set-up-adc-local-dev-environment) · [Firebase Admin SDK](https://firebase.google.com/docs/admin/setup#test-with-gcloud-end-user-credentials)

4. Chạy `npm run dev`, rồi mở [trang chủ](http://localhost:3000). Để thử thêm vào giỏ trên dự án thật, cần bật **Email/Password** trong Firebase Authentication, có tài khoản với hồ sơ `users/{uid}.status = ACTIVE` và quyền máy chủ để xác minh người dùng, đọc sản phẩm, ghi giỏ hàng.

`.env.local` chứa cấu hình riêng của từng máy và được Git bỏ qua. Giữ tệp JSON và khóa riêng bên ngoài repo. Chỉ các biến cấu hình Web App mới mang tiền tố `NEXT_PUBLIC_`.

## 4. Lệnh chạy và kiểm thử

| Lệnh | Khi nào dùng |
| --- | --- |
| `npm ci` | Cài đúng các phiên bản đã khóa trong `package-lock.json` sau khi clone hoặc khi lockfile thay đổi. |
| `npm run dev` | Chạy khi viết code. Next.js tự cập nhật trang khi lưu file. |
| `npm run build` | Biên dịch bản production vào `.next/`. |
| `npm start` | Phục vụ bản production đã build. Chạy lại `npm run build` khi cần đưa thay đổi mới vào bản này. |
| `npm run lint` | Kiểm tra mã bằng ESLint. |
| `npm run test:catalog` | Kiểm thử tích hợp danh mục, bộ lọc, trang sản phẩm, bảng size và giỏ hàng trên Firestore Emulator. |
| `npm run test:product-pages` | Kiểm thử phản hồi HTTP bằng bản production. Cần build trước, bộ test tự mở máy chủ tạm. |

**Chạy toàn bộ kiểm tra.** Giữ Emulator ở Terminal 1, dừng web bằng `Ctrl+C` trong Terminal 2 và chạy lần lượt tại đó. Hai bộ test dùng mã dự án Emulator riêng.

```sh
npm run lint
npm run build
npm run test:catalog
npm run test:product-pages
```

Để tự xem bản production trên máy, chạy `npm start` sau khi build rồi mở [localhost:3000](http://localhost:3000). Khi thay đổi biến `NEXT_PUBLIC_…`, build lại để cập nhật cấu hình trong trình duyệt.

## 5. Các luồng có thể thử

| Màn hình | Cách thử và kết quả mong đợi với dữ liệu mẫu |
| --- | --- |
| [Trang chủ](http://localhost:3000) và [danh mục](http://localhost:3000/danh-muc) | Trang chủ liệt kê danh mục hoạt động và tối đa tám sản phẩm mới công bố. Chọn **Áo** để mở đường dẫn có thể tải lại hoặc chia sẻ. |
| [Tìm kiếm](http://localhost:3000/tim-kiem) | Nhập `AO TH` để thấy **Áo thun cổ tròn**. Tìm theo đầu tên, bỏ dấu tiếng Việt, chuẩn hóa khoảng trắng, tối đa 80 ký tự. |
| [Lọc danh mục Áo](http://localhost:3000/danh-muc/ao?brand=thuong-hieu-a&size=M&color=den) | Chọn Thương hiệu A, M và Đen. Chỉ Áo thun cổ tròn có đủ hai thuộc tính trên một SKU còn hàng. Trên điện thoại, mở nút **Bộ lọc**. |
| Danh sách và phân trang | Mỗi trang tối đa 12 sản phẩm sau khi lọc. URL giữ từ khóa, điều kiện và số trang khi chia sẻ. Đổi bộ lọc đưa về trang đầu. Có thể gỡ riêng từng điều kiện hoặc **Xóa bộ lọc**. Các sản phẩm trùng tên chuẩn hóa được xếp theo mã. |
| [Chi tiết sản phẩm](http://localhost:3000/san-pham/ao-thun-co-tron) | Xem ảnh, giá, mô tả và bảng size theo thương hiệu và danh mục. Chọn ảnh thu nhỏ nếu sản phẩm có nhiều ảnh. Chọn một SKU còn hàng để thêm vào giỏ. |
| [Sản phẩm hết hàng](http://localhost:3000/san-pham/ao-so-mi-xanh) | Áo sơ mi xanh vẫn xem được ảnh, giá và bảng size. Thẻ và nút mua hiển thị **Hết hàng**. Lọc theo size hoặc màu chỉ lấy SKU còn hàng. |
| Tư vấn size | Trên trang Áo thun cổ tròn, chọn **Tư vấn chọn size**. Vòng ngực `95,5` hoặc `95.5` cm cho M, `96` và `102` cm cho L. Quần dùng vòng eo. Ô nhập nhận 40–200 cm, tối đa một chữ số lẻ. |
| Tư vấn theo tồn kho | Trên [Áo khoác nhẹ](http://localhost:3000/san-pham/ao-khoac-nhe?color=den), chọn màu Đen và nhập `92` cm trong mục tư vấn. Size M có màu Trắng còn 3 chiếc. Bấm **Chọn size** để quay lại đúng lựa chọn. |

## 6. Mã nguồn, API và dữ liệu

| Vị trí | Nội dung |
| --- | --- |
| [src/app](./src/app) · [src/components](./src/components) | Các trang Next.js, API và thành phần giao diện dùng chung cho desktop và mobile. |
| [src/lib/server](./src/lib/server) | Kết nối Firebase Admin, truy vấn danh mục, tư vấn size, giao dịch cập nhật giỏ và metadata. |
| [public/images](./public/images) | Ảnh sản phẩm. `products/{slug}.images[].file` chứa tên file, `alt` chứa mô tả ảnh. |
| [scripts](./scripts) · [tests](./tests) | Công cụ nạp mẫu, đồng bộ khóa tìm kiếm và các bộ kiểm thử. |
| [firestore.rules](./firestore.rules) · [firestore.indexes.json](./firestore.indexes.json) | Quy tắc truy cập Firestore và các chỉ mục phục vụ tìm kiếm, lọc. |

- `GET /api/products` nhận `q`, `category`, `brand`, `size`, `color` và `page`. Kết quả gồm `items`, `page`, `pageSize` và `hasNext`. [Thử truy vấn M đen](http://localhost:3000/api/products?category=ao&brand=thuong-hieu-a&size=M&color=den)
- `GET /api/products/{slug}` trả sản phẩm, bảng size và các biến thể đang hoạt động. Sản phẩm ẩn hoặc không tồn tại trả `404`. [Xem JSON của Áo thun cổ tròn](http://localhost:3000/api/products/ao-thun-co-tron)
- `POST /api/size-advice` nhận JSON, ví dụ `{"productId":"ao-khoac-nhe","measurementCm":92,"colorCode":"den"}`. `colorCode` là tùy chọn. Khi khớp, phản hồi gồm `size`, `range`, `reason`, `selectedColor` và `availableColors`. Số đo hợp lệ ngoài bảng cho `200` với `NO_MATCH`. Đầu vào sai cho `400` kèm tên trường. Số đo chỉ dùng trong yêu cầu hiện tại.
- Danh mục đọc từ `categories`, `brands`, `products`, `variants` và `sizeCharts`. Máy chủ kiểm tra lại tồn kho trong giao dịch thêm giỏ để xử lý cả trường hợp SKU thay đổi sau khi mở trang.
- Trang sản phẩm lấy mô tả SEO từ `products/{slug}.metaDescription` (50–160 ký tự) hoặc tạo từ dữ liệu sản phẩm khi thiếu. Canonical bỏ tham số size, màu. Trên Vercel, ứng dụng dùng tên miền Production từ `VERCEL_PROJECT_PRODUCTION_URL`, kể cả ở Preview. Có thể đặt `SITE_ORIGIN` thành tên miền HTTPS chính thức của cửa hàng. [Biến hệ thống của Vercel](https://vercel.com/docs/environment-variables/system-environment-variables)

**Bảo trì dữ liệu.** Sau khi nhập hoặc đổi tên sản phẩm bằng công cụ ngoài ứng dụng, chạy `npm run catalog:sync-keys` với cấu hình của đúng cơ sở dữ liệu để cập nhật `products.nameKey`. Với một dự án Firebase mới, tạo các chỉ mục trong `firestore.indexes.json` và đợi trạng thái **Ready**. Nếu người phụ trách cần khởi tạo bốn sản phẩm mẫu trên một dự án thật mới, cấu hình ADC cho dự án đó rồi dùng `node --env-file=.env.local scripts/seed-catalog.mjs --init-project <project-id>`, thay `<project-id>` bằng `FIREBASE_PROJECT_ID`. Lệnh tạo cả bộ trong một giao dịch, bỏ qua nếu đã có đủ và dừng để đối chiếu nếu chỉ có một phần.

## 7. Lỗi thường gặp khi chạy lần đầu

| Dấu hiệu | Cách xử lý |
| --- | --- |
| npm báo thiếu `package.json` hoặc thiếu script `dev` | Kiểm tra thư mục hiện tại có cả `package.json`, `package-lock.json` và `firebase.json`, rồi chạy `npm ci`. |
| PowerShell báo `npm.ps1 cannot be loaded` | Dùng `npm.cmd` và `npx.cmd` thay cho `npm` và `npx` trong các lệnh trên. |
| Emulator báo thiếu Java hoặc web báo `ECONNREFUSED` | Kiểm tra `java -version` (21+), chờ Terminal 1 báo sẵn sàng và đối chiếu hai cổng trong Terminal 2. Giá trị `…_EMULATOR_HOST` có dạng `127.0.0.1:cổng`, không có `http://`. |
| Web chạy nhưng chưa có sản phẩm mẫu | Kiểm tra `FIREBASE_PROJECT_ID=demo-clothy` ở Terminal 2, chạy lại `npm run seed:catalog` với Emulator đang mở và tải lại trang. |
| Firebase thật báo `PERMISSION_DENIED` hoặc báo hai project ID khác nhau | Đối chiếu hai project ID trong `.env.local`, kiểm tra quyền của tài khoản máy chủ và khởi động lại web. Nếu đăng nhập được nhưng chưa thêm được hàng, kiểm tra document `users/{uid}` và trường `status`. |
| Cổng web `3000` đang bận | Chạy `npm run dev -- --port 3001` và mở địa chỉ Next.js in trong terminal. Khi kiểm tra canonical, đặt `SITE_ORIGIN` theo cổng đang dùng. |
