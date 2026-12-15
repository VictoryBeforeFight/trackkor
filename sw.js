/* TRACK 오프라인 캐시.
   페이지(HTML)는 네트워크 우선 — 배포하면 바로 반영되게.
   오프라인일 때만 캐시로 대체. 아이콘·manifest처럼 거의 안 바뀌는
   파일만 캐시 우선. Supabase 호출은 캐시 대상 아님. */
var CACHE = "track-shell-v2";
var SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
var STATIC = ["./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k!==CACHE; }).map(function(k){ return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function(e){
  var req = e.request;
  var url = new URL(req.url);
  if(url.origin !== location.origin) return; // Supabase 등 외부 요청은 그대로 통과

  var isStatic = STATIC.some(function(p){ return url.pathname.endsWith(p.replace("./","/")); });

  if(isStatic){
    e.respondWith(
      caches.match(req).then(function(hit){
        return hit || fetch(req).then(function(res){
          var copy = res.clone();
          caches.open(CACHE).then(function(c){ c.put(req, copy); });
          return res;
        });
      })
    );
    return;
  }

  // HTML 등 그 외 요청: 네트워크 우선, 실패하면(오프라인) 캐시로 대체
  e.respondWith(
    fetch(req).then(function(res){
      var copy = res.clone();
      caches.open(CACHE).then(function(c){ c.put(req, copy); });
      return res;
    }).catch(function(){
      return caches.match(req).then(function(hit){ return hit || caches.match("./index.html"); });
    })
  );
});
