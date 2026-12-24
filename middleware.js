// Serve the markdown copy of a page to clients that ask for it with Accept: text/markdown.
// Rewrites are done with the x-middleware-rewrite header, so no package is needed.
export const config = { matcher: ["/", "/e/:id*", "/s/:id*", "/method", "/deadlines", "/roadmap", "/changes", "/hacks", "/agents", "/research"] };
export default function middleware(request) {
  const accept = request.headers.get("accept") || "";
  if (!/text\/markdown/i.test(accept) || /\.md$/.test(new URL(request.url).pathname)) return;
  const u = new URL(request.url);
  u.pathname = u.pathname === "/" ? "/index.md" : `${u.pathname.replace(/\/$/, "")}.md`;
  return new Response(null, { headers: { "x-middleware-rewrite": u.toString(), "Vary": "Accept" } });
}
