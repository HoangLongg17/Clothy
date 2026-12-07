"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const CHAT_API_URL = process.env.NEXT_PUBLIC_CHATBOT_API_URL || "http://localhost:3001/api/chat";
const greeting = {
  role: "assistant",
  content: "Xin chào! Mình có thể giúp bạn tìm sản phẩm, kiểm tra tồn kho hoặc tìm hiểu mã giảm giá.",
};

export default function ChatbotWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([greeting]);
  const [sending, setSending] = useState(false);
  const endOfMessages = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (pathname?.startsWith("/admin")) return null;

  async function sendMessage(event) {
    event.preventDefault();
    const question = message.trim();
    if (!question || sending) return;
    const history = messages.slice(-8)
      .filter((item) => !item.error)
      .map(({ role, content }) => ({ role, content }));

    setMessages((current) => [...current, { role: "user", content: question }]);
    setMessage("");
    setSending(true);

    try {
      const response = await fetch(CHAT_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Chatbot hiện chưa thể trả lời. Vui lòng thử lại.");
      if (typeof result.reply !== "string" || !result.reply.trim()) {
        throw new Error("Chatbot chưa nhận được câu trả lời. Vui lòng thử lại.");
      }
      setMessages((current) => [...current, { role: "assistant", content: result.reply }]);
    } catch (error) {
      setMessages((current) => [...current, {
        role: "assistant",
        content: error.message || "Không thể kết nối chatbot. Vui lòng thử lại sau.",
        error: true,
      }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chatbot-widget">
      {open && (
        <section className="chatbot-panel" aria-label="Chat tư vấn CLOTHY">
          <header className="chatbot-header">
            <div>
              <strong>Trợ lý CLOTHY</strong>
              <span>Hỗ trợ chọn đồ và ưu đãi</span>
            </div>
            <button type="button" className="chatbot-close" aria-label="Đóng cửa sổ chat" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>
          <div className="chatbot-messages" aria-live="polite">
            {messages.map((item, index) => (
              <p
                className={`chatbot-message chatbot-message-${item.role}${item.error ? " chatbot-message-error" : ""}`}
                key={`${index}-${item.role}`}
              >
                {item.content}
              </p>
            ))}
            {sending && <p className="chatbot-message chatbot-message-assistant">Đang trả lời…</p>}
            <div ref={endOfMessages} />
          </div>
          <form className="chatbot-form" autoComplete="off" onSubmit={sendMessage}>
            <label className="sr-only" htmlFor="chatbot-message">Tin nhắn</label>
            <input
              id="chatbot-message"
              name="chatbot-message"
              ref={input}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Bạn cần tư vấn gì?"
              autoComplete="off"
              maxLength={1000}
              disabled={sending}
            />
            <button type="submit" aria-label="Gửi tin nhắn" disabled={!message.trim() || sending}>
              Gửi
            </button>
          </form>
        </section>
      )}
      <button
        type="button"
        className="chatbot-toggle"
        aria-label={open ? "Đóng chatbot" : "Mở chatbot tư vấn"}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? "×" : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5.75A2.75 2.75 0 0 1 6.75 3h10.5A2.75 2.75 0 0 1 20 5.75v7.5A2.75 2.75 0 0 1 17.25 16H11l-5.5 4v-4.2A2.75 2.75 0 0 1 4 13.25z" />
            <path d="M8 8h8M8 11.5h5" />
          </svg>
        )}
      </button>
    </div>
  );
}
