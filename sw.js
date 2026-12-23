// Offline shell for the static build. Network first, cache as the fallback.
const VERSION = 'medup-1'
const SHELL = ['./', './index.html', './style.css', './app.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png']
const DATA = ['./data/state.json', './data/lectures/index.json', './data/search.json']

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION)
    await Promise.allSettled(SHELL.concat(DATA).map(url => cache.add(new Request(url, { cache: 'reload' }))))
    self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  event.respondWith((async () => {
    try {
      const response = await fetch(request)
      if (response.ok) (await caches.open(VERSION)).put(request, response.clone())
      return response
    } catch (error) {
      const hit = await caches.match(request)
      if (hit) return hit
      if (request.mode === 'navigate') return (await caches.match('./index.html')) || Response.error()
      throw error
    }
  })())
})
