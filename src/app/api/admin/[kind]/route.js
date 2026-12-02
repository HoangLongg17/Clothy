import { accountRoute } from "@/lib/server/private-http";
import { listResources, writeResource } from "@/lib/server/merchandise";
import { listCustomers } from "@/lib/server/customers";

export async function GET(request, { params }) {
  const { kind } = await params;
  const query = new URL(request.url).searchParams;
  return accountRoute(request, true, (ctx) => kind === "customers" ? listCustomers(ctx, query) : listResources(ctx, kind, query.get("productId")));
}
export async function POST(request, { params }) {
  const { kind } = await params;
  return accountRoute(request, true, (ctx, body) => writeResource(ctx, kind, null, body), 201);
}
