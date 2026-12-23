/* TRACK 오프라인 캐시.
   index.html은 먼저 와 있는 사본을 바로 보여주고(앱이 느린 통신에서도 바로 열림),
   뒤에서 새 버전을 받아 캐시에 반영 — 다음 실행부터 반영됩니다(stale-while-revalidate).
   다른 HTML(courses/privacy/terms)은 그대로 네트워크 우선.
   m/ 메달 이미지는 안 바뀌니 캐시 우선, 미리 받지 않고 처음 쓸 때 저장.
   Pretendard 글꼴(cdn.jsdelivr.net, CSS+폰트 파일)도 캐시. Supabase 등 그 외 외부 요청은 그대로 통과. */
var SHELL_CACHE = "track-shell-v3";
var IMG_CACHE = "track-img-v1"; /* 나중에 m/의 메달 이미지 파일을 바꿀 때는 파일 이름을 바꾸거나
   이 버전(v1)을 올리세요 — 안 그러면 캐시 우선이라 옛 이미지가 계속 보여요 */
var FONT_CACHE = "track-font-v1";
var ALL_CACHES = [SHELL_CACHE, IMG_CACHE, FONT_CACHE];
var SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
var STATIC = ["./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function(e){
  e.waitUntil(caches.open(SHELL_CACHE).then(function(c){ return c.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return ALL_CACHES.indexOf(k)===-1; }).map(function(k){ return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

/* 캐시가 있으면 바로 그걸 주고, 동시에 네트워크에서 새로 받아 캐시를 갱신(다음 실행에 반영).
   캐시가 없으면 네트워크 응답을 기다렸다가 주고 캐시에 저장.
   event.waitUntil로 묶어서, 캐시 응답을 먼저 돌려준 뒤에도 브라우저가 서비스 워커를 바로
   끝내지 않고 뒤의 네트워크 요청·캐시 저장이 끝날 때까지 기다리게 합니다. */
function staleWhileRevalidate(event, req, cacheName){
  return caches.open(cacheName).then(function(c){
    return c.match(req).then(function(hit){
      var update = fetch(req).then(function(res){
        if(res && res.ok) return c.put(req, res.clone()).then(function(){ return res; });
        return res;
      }).catch(function(){ return hit; });
      event.waitUntil(update);
      return hit ? hit : update;
    });
  });
}

/* 캐시에 있으면 그걸로 끝. 없을 때만 네트워크에서 받아 캐시에 저장 (바뀌지 않는 파일용). */
function cacheFirst(req, cacheName){
  return caches.open(cacheName).then(function(c){
    return c.match(req).then(function(hit){
      if(hit) return hit;
      return fetch(req).then(function(res){
        if(res && res.ok) c.put(req, res.clone());
        return res;
      });
    });
  });
}

self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;
  var url = new URL(req.url);

  if(url.origin !== location.origin){
    if(url.hostname === "cdn.jsdelivr.net"){
      e.respondWith(cacheFirst(req, FONT_CACHE));
    }
    return; // Supabase 등 그 외 외부 요청은 그대로 통과
  }

  if(url.pathname.indexOf("/m/") !== -1){
    e.respondWith(cacheFirst(req, IMG_CACHE));
    return;
  }

  var isIndex = /\/(index\.html)?$/.test(url.pathname);
  if(isIndex){
    e.respondWith(
      staleWhileRevalidate(e, req, SHELL_CACHE).then(function(res){
        return res || caches.match("./index.html");
      })
    );
    return;
  }

  var isStatic = STATIC.some(function(p){ return url.pathname.endsWith(p.replace("./","/")); });
  if(isStatic){
    e.respondWith(cacheFirst(req, SHELL_CACHE));
    return;
  }

  // 그 외 HTML(courses.html, privacy.html, terms.html 등): 기존처럼 네트워크 우선,
  // 실패하면(오프라인) 캐시로 대체
  e.respondWith(
    fetch(req).then(function(res){
      var copy = res.clone();
      caches.open(SHELL_CACHE).then(function(c){ c.put(req, copy); });
      return res;
    }).catch(function(){
      return caches.match(req).then(function(hit){ return hit || caches.match("./index.html"); });
    })
  );
});
