import "./globals.css";
import { Suspense } from "react";
import ChatbotWidget from "@/components/chatbot-widget";

export const metadata = {
  title: { default: "CLOTHY · Thời trang thường nhật", template: "%s · CLOTHY" },
  description: "Khám phá áo thun, sơ mi và quần suông cho nhịp sống hằng ngày tại CLOTHY.",
};

export default function RootLayout({ children }) {
  return <html lang="vi"><body>{children}<Suspense fallback={null}><ChatbotWidget /></Suspense></body></html>;
}
