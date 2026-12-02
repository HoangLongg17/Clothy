import Image from "next/image";

export default function AccountFrame({ children }) {
  return <div className="account-frame">
    <Image className="account-portrait" src="/images/tai-khoan-v1.png" alt="Bộ sưu tập thường nhật CLOTHY" width={616} height={614} priority unoptimized />
    <div className="account-copy"><p className="eyebrow">Tài khoản CLOTHY</p>{children}</div>
  </div>;
}
