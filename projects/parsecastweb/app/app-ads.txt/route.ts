import { NextResponse } from "next/server";

import { APP_ADS_TXT_CONTENT } from "../../src/lib/site";

export const dynamic = "force-static";

export function GET(): NextResponse {
  const normalizedBody = APP_ADS_TXT_CONTENT.endsWith("\n")
    ? APP_ADS_TXT_CONTENT
    : `${APP_ADS_TXT_CONTENT}\n`;

  return new NextResponse(normalizedBody, {
    headers: {
      "Cache-Control": "public, max-age=3600",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
