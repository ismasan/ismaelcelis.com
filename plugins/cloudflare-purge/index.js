// Empties Cloudflare's cache of the blog after a production deploy, so
// readers get the new pages now rather than when the 5-minute edge TTL runs
// out (see netlify.toml).
//
// Netlify environment variables:
//   CLOUDFLARE_ZONE_ID    the ismaelcelis.com zone's ID (its Overview page)
//   CLOUDFLARE_API_TOKEN  a token with Zone > Cache Purge > Purge on that zone
//
// It purges the blog's hostnames only, not the whole zone, so the other
// sites on the domain (links.ismaelcelis.com) keep their caches.

const HOSTS = ['ismaelcelis.com', 'www.ismaelcelis.com'];

module.exports.onSuccess = async ({ utils }) => {
  const { CONTEXT, CLOUDFLARE_ZONE_ID: zone, CLOUDFLARE_API_TOKEN: token } = process.env;

  if (CONTEXT !== 'production') return;
  if (!zone || !token) {
    console.log('cloudflare-purge: CLOUDFLARE_ZONE_ID or CLOUDFLARE_API_TOKEN not set, skipping.');
    return;
  }

  const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ hosts: HOSTS }),
  });
  const body = await response.json().catch(() => ({}));

  if (!response.ok || !body.success) {
    // The deploy is already live: report the failure without failing the build.
    const errors = (body.errors || []).map((e) => `${e.code} ${e.message}`).join('; ');
    utils.build.failPlugin(`cloudflare-purge: purge failed (HTTP ${response.status}) ${errors}`);
    return;
  }

  utils.status.show({ summary: `Purged Cloudflare's cache for ${HOSTS.join(', ')}` });
};
