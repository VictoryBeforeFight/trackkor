/* TRACK 오프라인 캐시 (Vite 빌드 버전).
   index.html은 배포가 바뀌면 그 안의 해시 파일 경로(/assets/*.js, *.css)도 함께 바뀌는데,
   예전처럼 index.html을 캐시 우선(stale-while-revalidate)으로 주면 — 새 배포가 올라와
   옛 해시 파일이 서버에서 사라진 뒤에도 옛 index.html을 계속 보여주다가, 그 옛 index.html이
   가리키는 옛 해시 번들을 요청해 404를 받아 하얀 화면이 뜰 수 있습니다.
   그래서 index.html은 네트워크 우선으로 바꿨습니다 — 온라인이면 늘 최신 index.html을 받아서,
   그 안의 해시 경로와 실제로 캐시/서버에 있는 파일이 항상 맞물리게 합니다.
   /assets/의 해시 파일은 내용이 바뀌면 파일 이름도 같이 바뀌니(불변) 캐시 우선으로 영구 보관.
   m/ 메달 이미지, Pretendard 글꼴(cdn.jsdelivr.net)도 안 바뀌는 자원이라 캐시 우선.
   courses/privacy/terms 등 다른 정적 HTML은 네트워크 우선 + 오프라인일 때만 캐시로 대체.
   Supabase 등 그 외 외부 요청은 그대로 통과. */
var SHELL_CACHE = "track-shell-v4";
var ASSET_CACHE = "track-asset-v1"; /* Vite 해시 파일 — 내용이 바뀌면 파일명도 바뀌므로 버전을 올릴 일이 거의 없음 */
var IMG_CACHE = "track-img-v1"; /* m/의 메달 이미지 파일을 바꿀 때는 파일 이름을 바꾸거나 이 버전을 올리세요 */
var FONT_CACHE = "track-font-v1";
var ALL_CACHES = [SHELL_CACHE, ASSET_CACHE, IMG_CACHE, FONT_CACHE];
var SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
var STATIC = ["./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(SHELL_CACHE).then(function (c) {
      return c.addAll(SHELL);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return ALL_CACHES.indexOf(k) === -1; }).map(function (k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

/* 캐시에 있으면 그걸로 끝. 없을 때만 네트워크에서 받아 캐시에 저장 (바뀌지 않는 파일용). */
function cacheFirst(req, cacheName) {
  return caches.open(cacheName).then(function (c) {
    return c.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) c.put(req, res.clone());
        return res;
      });
    });
  });
}

/* 온라인이면 늘 네트워크에서 받아 캐시를 갱신. 오프라인일 때만 캐시(없으면 index.html)로 대체. */
function networkFirst(req, cacheName) {
  return caches.open(cacheName).then(function (c) {
    return fetch(req)
      .then(function (res) {
        if (res && res.ok) c.put(req, res.clone());
        return res;
      })
      .catch(function () {
        return c.match(req).then(function (hit) {
          return hit || c.match("./index.html");
        });
      });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);

  if (url.origin !== location.origin) {
    if (url.hostname === "cdn.jsdelivr.net") {
      e.respondWith(cacheFirst(req, FONT_CACHE));
    }
    return; // Supabase 등 그 외 외부 요청은 그대로 통과
  }

  if (url.pathname.indexOf("/m/") !== -1) {
    e.respondWith(cacheFirst(req, IMG_CACHE));
    return;
  }

  if (url.pathname.indexOf("/assets/") !== -1) {
    e.respondWith(cacheFirst(req, ASSET_CACHE));
    return;
  }

  var isIndex = req.mode === "navigate" || /\/(index\.html)?$/.test(url.pathname);
  if (isIndex) {
    e.respondWith(networkFirst(req, SHELL_CACHE));
    return;
  }

  var isStatic = STATIC.some(function (p) { return url.pathname.endsWith(p.replace("./", "/")); });
  if (isStatic) {
    e.respondWith(cacheFirst(req, SHELL_CACHE));
    return;
  }

  // 그 외 HTML(courses.html, privacy.html, terms.html 등): 네트워크 우선, 실패하면(오프라인) 캐시로 대체
  e.respondWith(networkFirst(req, SHELL_CACHE));
});
