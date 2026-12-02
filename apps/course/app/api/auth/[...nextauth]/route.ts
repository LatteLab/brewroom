import { NextRequest } from "next/server";
import { handlers } from "../../../../auth";
import { basePath } from "../../../../paths";

// App Router can pass a route-local URL. Auth.js matches the full browser-facing path.
function courseRequest(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/auth/")) url.pathname = basePath + url.pathname;
  return new NextRequest(url, request);
}

export function GET(request: NextRequest) { return handlers.GET(courseRequest(request)); }
export function POST(request: NextRequest) { return handlers.POST(courseRequest(request)); }
