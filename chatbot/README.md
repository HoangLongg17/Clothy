# CLOTHY Chatbot

Backend Express riêng dùng Google Gemini để tư vấn sản phẩm, màu sắc, size và mã giảm giá của CLOTHY. Backend đọc danh sách biến thể màu/size còn hàng cùng bảng size qua API của ứng dụng Next.js (`/api/chatbot/context`), không kết nối trực tiếp hoặc ghi dữ liệu vào Firestore. Widget gửi tối đa tám tin nhắn gần nhất để chatbot hiểu câu hỏi tiếp nối; lịch sử chỉ nằm trong phiên trình duyệt hiện tại, không được lưu lâu dài.

## Yêu cầu

- Node.js 24.x và npm.
- Ứng dụng CLOTHY đã cài dependencies, cấu hình Firebase và có thể chạy tại `http://localhost:3000`.
- Một Google Gemini API key.

## 1. Lấy Gemini API key

1. Mở [Google AI Studio API keys](https://aistudio.google.com/apikey) và đăng nhập bằng tài khoản Google.
2. Chọn **Create API key**. Nếu được hỏi, chọn một Google Cloud project hoặc tạo project mới.
3. Sao chép key vừa tạo. Giữ key riêng tư; không gửi key lên GitHub, không đưa vào mã frontend và không đặt trong biến `NEXT_PUBLIC_*`.
4. Nếu key bị lộ, hãy thu hồi key đó trong Google AI Studio và tạo key mới.

Việc sử dụng Gemini có thể chịu giới hạn quota hoặc điều kiện của tài khoản/project. Kiểm tra trang API keys và Google AI Studio nếu key không gọi được model.

## 2. Cấu hình môi trường

Mở PowerShell tại thư mục gốc của repository và tạo file `.env` riêng cho chatbot:

```powershell
Copy-Item chatbot\.env.example chatbot\.env
notepad chatbot\.env
```

Thay `your_gemini_api_key_here` bằng key vừa tạo:

```env
PORT=3001
GEMINI_API_KEY=your_real_api_key
GEMINI_MODEL=gemini-2.0-flash
CLOTHY_CONTEXT_URL=http://localhost:3000/api/chatbot/context
FRONTEND_ORIGINS=http://localhost:3000
```

Không thêm dấu ngoặc quanh giá trị key và không có khoảng trắng quanh dấu `=`. `.env` nằm trong `chatbot/` và được Git bỏ qua.

| Biến | Ý nghĩa |
| --- | --- |
| `PORT` | Cổng backend chatbot; mặc định `3001`. |
| `GEMINI_API_KEY` | Key bí mật lấy từ Google AI Studio. |
| `GEMINI_MODEL` | Model Gemini cần dùng; mặc định `gemini-2.0-flash`. |
| `CLOTHY_CONTEXT_URL` | API Next.js cung cấp sản phẩm và khuyến mãi; mặc định `http://localhost:3000/api/chatbot/context`. |
| `FRONTEND_ORIGINS` | Origin được phép gọi chatbot từ trình duyệt. Nhiều origin có thể phân tách bằng dấu phẩy. |

Ứng dụng CLOTHY cũng cần cấu hình Firebase trong file `.env.local` ở thư mục gốc theo hướng dẫn tại [README chính](../README.md). Nếu frontend không gọi chatbot ở `http://localhost:3001/api/chat`, thêm URL tương ứng vào `.env.local`:

```env
NEXT_PUBLIC_CHATBOT_API_URL=http://localhost:3001/api/chat
```

Khi đổi biến `NEXT_PUBLIC_*`, khởi động lại frontend để Next.js nhận giá trị mới.

## 3. Cài đặt và khởi động

Chạy ứng dụng CLOTHY và chatbot trong hai cửa sổ terminal riêng:

**Terminal 1 — tại thư mục gốc repository:**

```powershell
npm ci
npm run dev
```

**Terminal 2 — tại thư mục gốc repository:**

```powershell
Set-Location chatbot
npm ci
npm start
```

Chatbot chạy tại `http://localhost:3001`. Kiểm tra backend bằng cách mở `http://localhost:3001/`; phản hồi mong đợi là JSON có `"status":"ok"`. Mở CLOTHY tại `http://localhost:3000` và nhấn biểu tượng chat ở góc dưới bên phải. Widget xuất hiện trên các trang khách hàng và được ẩn trong khu vực `/admin`.

## API

Frontend gửi tin nhắn và tối đa tám tin nhắn trước đó đến `POST http://localhost:3001/api/chat`:

```json
{
  "message": "Tôi có vòng ngực 92 cm",
  "history": [
    { "role": "user", "content": "Áo thun cổ tròn còn size nào?" },
    { "role": "assistant", "content": "Bạn gửi số đo vòng ngực để mình đối chiếu bảng size nhé." }
  ]
}
```

Khi thành công, backend trả JSON dạng `{"reply":"..."}`. Dữ liệu sản phẩm và mã giảm giá được lấy mới từ `CLOTHY_CONTEXT_URL` khi xử lý câu hỏi.

## Khắc phục sự cố

- **Chatbot báo chưa được cấu hình API key:** kiểm tra `GEMINI_API_KEY` trong `chatbot/.env`, bảo đảm đã lưu file và khởi động lại `npm start`.
- **Không thể kết nối chatbot:** kiểm tra backend đang chạy ở cổng `3001`, `NEXT_PUBLIC_CHATBOT_API_URL` trỏ đúng URL và `FRONTEND_ORIGINS` khớp origin của frontend.
- **Không tải được dữ liệu cửa hàng:** kiểm tra ứng dụng Next.js đang chạy, `CLOTHY_CONTEXT_URL` đúng địa chỉ và cấu hình Firebase Admin của ứng dụng. Thử mở trực tiếp URL `/api/chatbot/context`; phản hồi thành công gồm `products` và `coupons`.
- **Gemini trả lỗi hoặc không phản hồi:** kiểm tra key còn hiệu lực, model trong `GEMINI_MODEL` được tài khoản hỗ trợ, quota và log của terminal chatbot.
