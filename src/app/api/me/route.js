import { ownProfile, updateOwn } from "@/lib/server/accounts";
import { accountRoute } from "@/lib/server/private-http";

export function GET(request) {
  return accountRoute(request, false, ({ identity, user }) => ownProfile(identity, user));
}

export function PATCH(request) {
  return accountRoute(request, false, updateOwn);
}
