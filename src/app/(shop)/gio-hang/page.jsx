import PrivateGate from "@/components/account/session";
import { webAuthEmulator } from "@/lib/server/auth-emulator";
import CartViewer from "./cart-viewer";

export const metadata = { title: "Giỏ hàng · CLOTHY" };

export default async function CartPage() {
  const emulator = webAuthEmulator();
  return <PrivateGate emulator={emulator}><CartViewer /></PrivateGate>;
}