import { bootstrap, ownProfile } from "@/lib/server/accounts";
import { jsonBody, identityResponse } from "@/lib/server/private-http";
import { fullName, plainFields } from "@/lib/account-fields.mjs";

export function POST(request) {
  return identityResponse(request, async (identity) => {
    const input = plainFields(await jsonBody(request), ["displayName"]);
    const name = input.displayName === undefined ? undefined : fullName(input.displayName);
    return ownProfile(identity, await bootstrap(identity, name));
  });
}
