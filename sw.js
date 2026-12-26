/* دومينو المحلة - offline shell. Bump CACHE on every deploy. */
const CACHE = 'mahalla-v23';
const SHELL = ['./', './index.html', './domino/', './domino/index.html', './rewards/index.html'];
const NAV_TIMEOUT = 2500;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* the offline shell for this request's path: rewards falls back to rewards, everything else to domino */
async function shellFor(pathname) {
  if (pathname.indexOf('/rewards/') >= 0) {
    return (await caches.match('./rewards/index.html')) || (await caches.match('./rewards/'));
  }
  return (await caches.match('./domino/index.html')) || (await caches.match('./index.html'));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  /* navigations: network first, short timeout, cache as the safety net */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const r = await Promise.race([
          fetch(req),
          new Promise((_, reject) => setTimeout(() => reject(new Error('nav-timeout')), NAV_TIMEOUT))
        ]);
        if (r && r.ok) {
          const c = await caches.open(CACHE);
          c.put(req, r.clone());
        }
        return r;
      } catch (err) {
        const shell = await shellFor(url.pathname);
        if (shell) return shell;
        throw err;
      }
    })());
    return;
  }

  /* everything else: cache first, refresh in the background */
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) {
      fetch(req).then(r => { if (r && r.ok) caches.open(CACHE).then(c => c.put(req, r.clone())); }).catch(() => {});
      return cached;
    }
    try {
      const r = await fetch(req);
      if (r && r.ok) { const c = await caches.open(CACHE); c.put(req, r.clone()); }
      return r;
    } catch (err) {
      const shell = await shellFor(url.pathname);
      if (shell) return shell;
      throw err;
    }
  })());
});
