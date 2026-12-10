import { isUuid } from "@/lib/uuid";
import { withApiAuth, HttpError } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getSystemLogs } from "@/services/dataService";
export const GET = withApiAuth(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const cursor = params.has("cursor") ? params.get("cursor")! : undefined;
  if (cursor !== undefined && (!isUuid(cursor))) throw new HttpError(400, "Curseur invalide.");
  const rows = await getSystemLogs({ cursor, search: params.get("search")?.trim(), pageSize: 51 });
  const logs = rows.slice(0, 50);
  return NextResponse.json({ logs, nextCursor: rows.length > 50 ? logs[logs.length - 1].id : null });
});
