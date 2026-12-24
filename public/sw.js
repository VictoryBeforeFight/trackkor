/* TRACK 오프라인 캐시 (Vite 빌드 버전).
   index.html은 배포가 바뀌면 그 안의 해시 파일 경로(/assets/*.js, *.css)도 함께 바뀌는데,
   index.html만 먼저 캐시해두고 그 안이 가리키는 /assets/ 파일은 나중에(처음 그 파일이
   필요할 때) 받는 식으로 하면 — 설치 직후 바로 오프라인이 되거나, 첫 방문 뒤 오프라인이 되면
   index.html은 있어도 그 안의 JS/CSS가 캐시에 없어 하얀 화면이 뜰 수 있습니다.
   그래서 install 때 index.html을 받아 그 안의 /assets/ 파일을 모두 캐시에 넣은 "다음에만"
   index.html 자체를 저장합니다 — index.html이 캐시에 있다는 건 그 번들도 같이 있다는 뜻이 되게.
   매 요청(fetch)에서도 네트워크 우선이되, 응답이 올 때 그 index.html의 자산도 같이 받아 갱신하고,
   이번에는 시간 제한(2.5초)을 둬서 신호가 약해도 오래 기다리지 않고 캐시로 넘어갑니다.
   /assets/의 해시 파일은 내용이 바뀌면 파일 이름도 같이 바뀌니(불변) 캐시 우선으로 영구 보관.
   m/ 메달 이미지, Pretendard 글꼴(cdn.jsdelivr.net)도 안 바뀌는 자원이라 캐시 우선.
   courses/privacy/terms 등 다른 정적 HTML은 네트워크 우선 + 오프라인일 때만 캐시로 대체.
   Supabase 등 그 외 외부 요청은 그대로 통과. */
var SHELL_CACHE = "track-shell-v7";
var ASSET_CACHE = "track-asset-v1"; /* Vite 해시 파일 — 내용이 바뀌면 파일명도 바뀌므로 버전을 올릴 일이 거의 없음 */
var IMG_CACHE = "track-img-v1"; /* m/의 메달 이미지 파일을 바꿀 때는 파일 이름을 바꾸거나 이 버전을 올리세요 */
var FONT_CACHE = "track-font-v1";
var ALL_CACHES = [SHELL_CACHE, ASSET_CACHE, IMG_CACHE, FONT_CACHE];
var STATIC = [
  "./manifest.json",
  "./icon-192-v2.png",
  "./icon-512-v2.png",
  "./icon-512-maskable-v2.png",
  "./apple-touch-icon-v2.png",
  "./favicon-v2.svg",
  "./favicon-32-v3.png",
];

function assetUrls(html) {
  var out = [], re = /(?:src|href)="(\/assets\/[^"]+)"/g, m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out;
}

/* index.html은 그 안의 JS·CSS가 모두 캐시에 들어간 다음에만 저장 */
function storeIndex(res) {
  return res.text().then(function (html) {
    return caches.open(ASSET_CACHE).then(function (c) {
      return Promise.all(assetUrls(html).map(function (u) {
        return c.match(u).then(function (hit) { return hit || c.add(u); });
      }));
    }).then(function () { return caches.open(SHELL_CACHE); }).then(function (c) {
      return c.put("./index.html", new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
    });
  });
}

self.addEventListener("install", function (e) {
  e.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then(function (c) { return c.addAll(STATIC); }),
      fetch("./index.html", { cache: "reload" }).then(function (res) {
        if (!res.ok) throw new Error("index " + res.status);
        return storeIndex(res);
      })
    ]).then(function () { return self.skipWaiting(); })
  );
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

/* index.html 전용: 네트워크가 2.5초 안에 응답하면 그걸 쓰고, 늦으면 캐시로 먼저 보여준 뒤
   네트워크 응답이 와도 캐시는 백그라운드로 갱신(index.html에 맞는 자산도 같이 받아둠). */
function openIndex(e) {
  var cached = caches.open(SHELL_CACHE).then(function (c) { return c.match("./index.html"); });
  var net = fetch(e.request).then(function (res) {
    if (!res.ok) throw new Error("index " + res.status);
    return res;
  });
  e.waitUntil(net.then(function (res) { return storeIndex(res.clone()); }).catch(function () {}));
  var timeout = new Promise(function (resolve) { setTimeout(resolve, 2500); });
  return Promise.race([net.catch(function () {}), timeout]).then(function (res) {
    return res || cached.then(function (hit) { return hit || net; });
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

  // req.mode === "navigate" 조건은 두지 않습니다 — 두면 privacy.html 같은 다른 페이지도
  // index.html로 저장되어 버립니다.
  var isIndex = /\/(index\.html)?$/.test(url.pathname);
  if (isIndex) {
    e.respondWith(openIndex(e));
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
