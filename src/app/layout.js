import "./globals.css";

export const metadata = {
  title: { default: "CLOTHY · Thời trang thường nhật", template: "%s · CLOTHY" },
  description: "Khám phá áo thun, sơ mi và quần suông cho nhịp sống hằng ngày tại CLOTHY.",
};

export default function RootLayout({ children }) {
  return <html lang="vi"><body>{children}</body></html>;
}
