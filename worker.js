/**
 * PeerPass - Cloudflare Worker Entrypoint
 * Uses Cloudflare Workers Static Assets with native Single Page Application routing.
 */
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  }
};
