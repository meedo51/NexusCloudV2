// Custom service-worker handlers imported by the Workbox-generated SW.
// Handles push events, notification clicks, and background sync tags.

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  var title = data.title || 'NexusCloud';
  var options = {
    body: data.body,
    icon: data.icon || '/icons/icon-192.png',
    badge: data.badge || '/icons/icon-192.png',
    tag: data.tag,
    renotify: !!data.tag,
    data: { url: (data.data && data.data.url) ? data.data.url : '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = event.notification.data && event.notification.data.url ? event.notification.data.url : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      var client = clients.find(function (c) { return c.url.indexOf(self.location.origin) !== -1 && 'focus' in c; });
      if (client) {
        client.navigate(url);
        client.focus();
      } else {
        self.clients.openWindow(url);
      }
    })
  );
});

self.addEventListener('sync', function (event) {
  if (event.tag === 'nexuscloud-sync') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
        clients.forEach(function (c) { c.postMessage({ type: 'BACKGROUND_SYNC' }); });
      })
    );
  }
});
