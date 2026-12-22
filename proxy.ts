import { NextResponse, type NextRequest } from "next/server";

/**
 * The app has no login, so it only answers pages opened on this Mac. Checking Host stops a website from
 * pointing its own address at this server; checking Origin stops it from posting forms here.
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
  if (!local || (origin && origin !== `http://${host}`)) return new NextResponse("Not allowed", { status: 403 });
  return NextResponse.next();
}
