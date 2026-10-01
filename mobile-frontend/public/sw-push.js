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

/* ── 알림 클릭 → 앱 열기 ──
   url 에 ?open=화면ID 가 있으면 (예: AI 매출 브리핑 '/webcc-mobile/?open=_ai_brief')
   - 이미 열린 창: 포커스 + 메시지로 그 화면을 열게 한다 (App.jsx 가 'webcc-open' 메시지를 받음)
   - 열린 창이 없음: 그 주소로 새로 연다 (App.jsx 가 시작할 때 ?open= 을 읽음) */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const url = event.notification.data?.url || '/webcc-mobile/';
  let page = null;
  try { page = new URL(url, self.location.origin).searchParams.get('open'); } catch (e) { page = null; }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // 이미 열려 있는 창이 있으면 포커스 (+ 열 화면 알림)
        for (const client of clientList) {
          if (client.url.includes('/webcc-mobile/') && 'focus' in client) {
            if (page) client.postMessage({ type: 'webcc-open', page, url });
            return client.focus();
          }
        }
        // 없으면 새 창 열기
        return self.clients.openWindow(url);
      })
  );
});
