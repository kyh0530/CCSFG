/**
 * sw-push.js – Web Push 이벤트 핸들러
 *
 * VitePWA가 생성하는 서비스 워커에서 importScripts로 로드.
 * push 수신 → 알림 표시, 알림 클릭 → 앱 열기.
 */

/* ── push 수신 ── */
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: '큐브ASP', body: event.data.text() };
  }

  const title = payload.title || '큐브ASP';
  const options = {
    body: payload.body || '',
    icon: '/webcc-mobile/icons/icon-192.png',
    badge: '/webcc-mobile/icons/badge-72.png',
    tag: payload.tag || 'default',
    renotify: true,   // 같은 tag여도 재알림 (소리/진동)
    vibrate: [200, 100, 200],
    data: {
      url: payload.url || '/webcc-mobile/',
    },
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

/* ── 알림 클릭 → 앱 열기 ── */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const url = event.notification.data?.url || '/webcc-mobile/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // 이미 열려 있는 창이 있으면 포커스
        for (const client of clientList) {
          if (client.url.includes('/webcc-mobile/') && 'focus' in client) {
            return client.focus();
          }
        }
        // 없으면 새 창 열기
        return self.clients.openWindow(url);
      })
  );
});
