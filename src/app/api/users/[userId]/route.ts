import { NextRequest } from "next/server";
import { withApiAuth } from "@/lib/auth";
import { deactivateUser } from "@/lib/users";
export const DELETE = withApiAuth(
  async (
    _request: NextRequest,
    context: RouteContext<"/api/users/[userId]">,
  ) => {
    return deactivateUser(Number((await context.params).userId));
  },
);
