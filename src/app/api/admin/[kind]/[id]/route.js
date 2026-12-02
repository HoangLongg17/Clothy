import { accountRoute } from "@/lib/server/private-http";
import { readResource, writeResource } from "@/lib/server/merchandise";
import { customerDetail, setStatus } from "@/lib/server/customers";

export async function GET(request, { params }) {
  const { kind, id } = await params;
  return accountRoute(request, true, (ctx) => kind === "customers" ? customerDetail(ctx, id, new URL(request.url).searchParams.get("cursor")) : readResource(ctx, kind, id));
}
export async function PATCH(request, { params }) {
  const { kind, id } = await params;
  return accountRoute(request, true, (ctx, body) => kind === "customers" ? setStatus(ctx, id, body) : writeResource(ctx, kind, id, body));
}
