// Csak az értesítésekhez kell, nem gyorsítótáraz semmit.
self.addEventListener('push', e => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || 'Kosár', {
    body: d.body || 'Frissült a lista.', icon: '/icon-192.png', data: { tab: d.tab || 'weekly' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tab = e.notification.data?.tab || 'weekly';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(all => {
    if (!all.length) return self.clients.openWindow('/?tab=' + tab);
    all[0].postMessage({ tab });
    return all[0].focus();
  }));
});
