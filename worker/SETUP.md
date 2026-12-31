# Version 11 private draft storage — not enabled by default

The test deployment has no credentials or storage binding. GET /api/editor/status
reports enabled:false; all online draft reads/writes are denied. Public website
assets remain unchanged. No publish route exists. Keep production untouched.

One-time owner setup (confirm separately before changing Cloudflare Access):
1. Configure a Cloudflare Access self-hosted application for the **test** editor
   and /api/editor/*, with an Allow policy limited to the owner's exact email.
   Confirm that Access covers the chosen hostname, including direct Worker URLs;
   the Worker independently validates every draft-read/write assertion.
2. Create a private Workers KV namespace, bind it to EDITOR_DRAFTS in the test
   deployment, and persist its namespace ID in the test Wrangler configuration.
3. Store EDITOR_ACCESS_TEAM (https://TEAM.cloudflareaccess.com),
   EDITOR_ACCESS_AUD (64-hex Application AUD), and EDITOR_OWNER_EMAIL (exact
   account email) as Worker environment configuration. Do not commit credentials.
4. Verify unauthenticated reads/writes are rejected; then sign in through Access
   and test status, online save, load on another browser and revision conflict.
   KV is eventually consistent; do not simultaneously edit from two devices.
5. Keep publishing disabled until a separate, versioned, tested publishing and
   rollback pipeline targets the exact production repository and deployment.
   The draft API never writes GitHub or public assets.

Cloudflare references:
https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
https://developers.cloudflare.com/workers/static-assets/binding/
