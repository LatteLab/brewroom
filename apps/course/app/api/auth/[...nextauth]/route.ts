import { NextRequest } from "next/server";
import { emailEnabled, googleEnabled, handlers } from "../../../../auth";
import { basePath } from "../../../../paths";

// App Router can pass a route-local URL. Auth.js matches the full browser-facing path.
function courseRequest(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/auth/"))
    url.pathname = basePath + url.pathname;
  return new NextRequest(url, request);
}

function handle(request: NextRequest) {
  if (!emailEnabled && !googleEnabled)
    return new Response("Course sign-in is awaiting configuration.", {
      status: 503,
    });
  return request.method === "POST"
    ? handlers.POST(courseRequest(request))
    : handlers.GET(courseRequest(request));
}
export { handle as GET, handle as POST };
