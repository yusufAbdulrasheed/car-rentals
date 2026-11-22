export function startKeepAlive() {
  // Render sets RENDER_EXTERNAL_URL automatically on web services
  const url = process.env.RENDER_EXTERNAL_URL;

  if (!url) {
    console.log('[keep-alive] RENDER_EXTERNAL_URL not set, disabled (probably running locally).');
    return () => {};
  }

  const INTERVAL = 10 * 60 * 1000; // 10 minutes

  const timer = setInterval(async () => {
    try {
      const res = await fetch(`${url}/health`);
      console.log(`[keep-alive] ping ${res.status} at ${new Date().toISOString()}`);
    } catch (err) {
      console.error('[keep-alive] ping failed:', (err as Error).message);
    }
  }, INTERVAL);

  return () => clearInterval(timer);
}