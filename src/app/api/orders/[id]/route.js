import { accountRoute } from "@/lib/server/private-http";
import { ownOrder } from "@/lib/server/customers";

export async function GET(request, { params }) {
  const { id } = await params;
  return accountRoute(request, false, (ctx) => ownOrder(ctx, id));
}
