/**
 * PeerPass - Cloudflare Worker Entrypoint
 * Serves static assets with automatic SPA fallback to index.html
 */
export default {
  async fetch(request, env) {
    // 1. Try to fetch the requested static asset
    const response = await env.ASSETS.fetch(request);

    // 2. If 404 and it's a page navigation request, route to /index.html (SPA Fallback)
    if (response.status === 404) {
      const accept = request.headers.get("accept") || "";
      if (accept.includes("text/html") || !request.url.includes(".")) {
        const url = new URL(request.url);
        url.pathname = "/index.html";
        return env.ASSETS.fetch(new Request(url.toString(), request));
      }
    }

    return response;
  }
};
