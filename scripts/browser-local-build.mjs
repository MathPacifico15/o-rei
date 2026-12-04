import { access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

// Optional file-backed HTTP responses for environments that restrict local sockets.
export async function routeLocalBuild(context, origin, directory = process.env.O_REI_BROWSER_BUILD) {
  if (!directory) return;
  const build = resolve(directory);
  await access(resolve(build, 'index.html'));
  await context.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url());
    const resource = url.pathname === '/' ? 'index.html' : '.' + decodeURIComponent(url.pathname);
    const path = resolve(build, resource);
    if (!path.startsWith(build + sep)) return route.fulfill({ status: 403 });
    try { await route.fulfill({ path, headers: { 'Cache-Control': 'no-store' } }); }
    catch { await route.fulfill({ status: 404 }); }
  });
}
