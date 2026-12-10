import { notFound } from "next/navigation";
import AccountFrame from "@/components/account/account-frame";
import VerifyEmail from "@/components/account/verify-email";
import EmailAction from "@/components/account/email-action";
import AuthPage from "@/components/account/auth-page";
import PrivateGate from "@/components/account/session";
import { AccountHome, Orders, ProfileEditor } from "@/components/account/my-account";
import { webAuthEmulator } from "@/lib/server/auth-emulator";
import "@/app/accounts-admin.css";

const modes = { "dang-nhap": "login", "dang-ky": "register", "quen-mat-khau": "reset" };
export const metadata = { title: "Tài khoản", referrer: "no-referrer", robots: { index: false, follow: false } };
export default async function AccountPage({ params, searchParams }) {
  const { part = [] } = await params;
  const query = await searchParams;
  const [section, id] = part;
  const emulator = webAuthEmulator();
  if (part.length === 1 && section === "xac-minh-email") return <AccountFrame>
    <VerifyEmail emulator={emulator} returnTo={query.returnTo} issue={query.issue}/>
  </AccountFrame>;
  if (part.length === 1 && section === "xu-ly-email") return <AccountFrame>
    <EmailAction emulator={emulator}/>
  </AccountFrame>;
  if (part.length === 1 && Object.hasOwn(modes, section)) return <AccountFrame><AuthPage key={section}
    mode={modes[section]} returnTo={query.returnTo} emulator={emulator}/></AccountFrame>;
  if (section === "don-hang" && part.length <= 2) return <PrivateGate emulator={emulator}><Orders id={id}/></PrivateGate>;
  if (part.length && !(section === "ho-so" && part.length === 1)) notFound();
  return <AccountFrame><PrivateGate emulator={emulator}>{section ? <ProfileEditor/> : <AccountHome/>}</PrivateGate></AccountFrame>;
}
