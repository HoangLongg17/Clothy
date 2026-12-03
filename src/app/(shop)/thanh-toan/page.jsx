import PrivateGate from "@/components/account/session";
import { webAuthEmulator } from "@/lib/server/auth-emulator";
import CheckoutViewer from "./checkout-viewer";

export const metadata = { title: "Thanh toán · CLOTHY" };

export default async function CheckoutPage() {
  const emulator = webAuthEmulator();
  return <PrivateGate emulator={emulator}><CheckoutViewer emulator={emulator} /></PrivateGate>;
}