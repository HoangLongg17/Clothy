const express = require("express");
const cors = require("cors");
const axios = require("axios");
const dotenv = require("dotenv");
const { GoogleGenerativeAI } = require("@google/generative-ai");

dotenv.config();

const PORT = Number(process.env.PORT) || 3001;
const CONTEXT_URL = process.env.CLOTHY_CONTEXT_URL || "http://localhost:3000/api/chatbot/context";
const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGINS || "http://localhost:3000").split(",").map((origin) => origin.trim()).filter(Boolean)
);
const app = express();

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
}));
app.use(express.json({ limit: "16kb" }));

app.get("/", (_req, res) => res.json({ status: "ok", message: "CLOTHY Chatbot Server" }));

app.post("/api/chat", async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message || message.length > 1000) {
    return res.status(400).json({ error: "invalid_message", message: "Tin nhắn phải có từ 1 đến 1000 ký tự." });
  }
  const history = req.body?.history ?? [];
  if (!Array.isArray(history) || history.length > 8 || history.some((item) =>
    !item || !["user", "assistant"].includes(item.role) ||
    typeof item.content !== "string" || !item.content.trim() || item.content.length > 1000
  )) {
    return res.status(400).json({ error: "invalid_history", message: "Lịch sử chat không hợp lệ." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ error: "chatbot_not_configured", message: "Chatbot chưa được cấu hình API key." });
  }

  try {
    const contextResponse = await axios.get(CONTEXT_URL, { timeout: 8000 });
    const { products, coupons } = contextResponse.data || {};
    if (!Array.isArray(products) || !Array.isArray(coupons)) {
      throw new Error("Invalid CLOTHY context response");
    }

    const productContext = products.map((product) => {
      const price = Number(product.priceVnd).toLocaleString("vi-VN");
      const variants = product.variants.map(({ size, color, stock }) =>
        `${color}/${size}: ${stock > 0 ? `còn ${stock}` : "hết hàng"}`).join("; ");
      const chart = product.sizeChart;
      const measurement = chart?.measureType === "CHEST" ? "vòng ngực" : chart?.measureType === "WAIST" ? "vòng eo" : null;
      const sizeRanges = measurement && Array.isArray(chart.rows)
        ? chart.rows.map(({ size, minCm, maxCm }, index) =>
          `${size}: ${minCm} đến ${index === chart.rows.length - 1 ? `và bao gồm ${maxCm}` : `dưới ${maxCm}`} cm`).join("; ")
        : "";
      const fitGuide = measurement
        ? `Bảng size theo ${measurement}${chart.instruction ? ` (${chart.instruction})` : ""}: ${sizeRanges || "chưa có khoảng size."}`
        : "Chưa có bảng size để tư vấn độ vừa vặn.";
      return `- ${product.name} (Thương hiệu: ${product.brand}, Danh mục: ${product.category}, Giá: ${price} ₫, ${product.soldOut ? "hết hàng" : "còn hàng"}). Mô tả: ${product.description || "Không có mô tả."} Các tổ hợp màu/size và tồn kho: ${variants || "không có biến thể."} ${fitGuide}`;
    }).join("\n");
    const couponContext = coupons.map((coupon) => {
      const discount = coupon.type === "PERCENT" ? `${coupon.value}%` : `${Number(coupon.value).toLocaleString("vi-VN")} ₫`;
      const cap = coupon.maxDiscount ? `, giảm tối đa ${Number(coupon.maxDiscount).toLocaleString("vi-VN")} ₫` : "";
      return `- Mã ${coupon.code}: giảm ${discount}${cap}, đơn tối thiểu ${Number(coupon.minSubtotal).toLocaleString("vi-VN")} ₫${coupon.endsAt ? `, hết hạn ${coupon.endsAt}` : ""}`;
    }).join("\n");
    const conversation = history.map(({ role, content }) =>
      `${role === "user" ? "Khách hàng" : "Trợ lý"}: ${content.trim()}`).join("\n");

    const prompt = `Bạn là trợ lý tư vấn thời trang của CLOTHY. Dựa trên dữ liệu sản phẩm và mã giảm giá dưới đây để trả lời khách hàng bằng tiếng Việt, ngắn gọn và hữu ích. Dùng lịch sử để hiểu các câu hỏi tiếp nối nhưng luôn ưu tiên dữ liệu cửa hàng mới nhất bên dưới. Không bịa sản phẩm, giá, tồn kho, màu, size hoặc ưu đãi; nếu không có dữ liệu phù hợp, hãy nói rõ. Với sản phẩm liên quan, nêu tên, thương hiệu, giá và tình trạng hàng. Không hứa giữ hàng hoặc áp dụng mã thay cho hệ thống.

Khi tư vấn màu và size, chỉ dùng các tổ hợp màu/size được liệt kê cho đúng sản phẩm. Chỉ gợi ý tổ hợp còn hàng; nếu tổ hợp khách hỏi đã hết, báo rõ. Có thể liệt kê màu hoặc size đang còn hàng dựa trên số lượng tồn kho.
Khi khách muốn biết size nào vừa người, dùng đúng bảng size của sản phẩm. Hỏi số đo vòng ngực nếu bảng dùng vòng ngực, hoặc vòng eo nếu bảng dùng vòng eo; không kết luận size chỉ từ chiều cao/cân nặng và không tự suy diễn độ rộng/chật. Các khoảng size tính từ mốc dưới (bao gồm) đến mốc trên (không bao gồm), riêng mốc trên của size cuối cùng được tính vào size đó. Nếu chưa có bảng size, nói rõ và chỉ nêu các size có sẵn.

Sản phẩm đang bán:
${productContext || "Chưa có sản phẩm."}

Mã giảm giá đang áp dụng:
${couponContext || "Hiện không có mã giảm giá phù hợp."}

Lịch sử gần đây:
${conversation || "Chưa có."}

Tin nhắn của khách hàng:
${message}

Trả lời:`;

    const modelName = (process.env.GEMINI_MODEL || "gemini-2.0-flash").replace(/^models\//, "");
    const model = new GoogleGenerativeAI(process.env.GEMINI_API_KEY).getGenerativeModel({ model: modelName });
    const result = await model.generateContent(prompt);
    const reply = result.response.text().trim().replace(/\*\*|__|`/g, "");
    if (!reply) throw new Error("Gemini returned an empty response");
    return res.json({ reply });
  } catch (error) {
    console.error("Chatbot request failed:", error.message || error);
    return res.status(502).json({
      error: "chatbot_unavailable",
      message: "Chatbot tạm thời chưa thể trả lời. Vui lòng thử lại sau.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`CLOTHY Chatbot Server listening on port ${PORT}`);
  console.log(`API endpoint: http://localhost:${PORT}/api/chat`);
});
