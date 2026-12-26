// S.E.A. 현장 기록기 — 오프라인용 서비스 워커 (v8.0)
// index.html과 같은 폴더에 두고 https(또는 localhost)로 열어야 동작합니다 (예: Netlify).
// 앱 화면·엑셀 도구·음성 엔진 코드를 기기에 저장해서 인터넷 없이도 앱이 열리게 합니다.
// 음성 모델 파일(약 325MB)은 engine.js가 브라우저 전용 저장소(OPFS)에 따로 보관하므로 앱을 새 버전으로 올려도 지워지지 않습니다.
const CACHE = "sea-field-v8.0";
const APP_FILES = ["./", "./index.html", "./engine.js", "./manifest.webmanifest", "./icon-180.png", "./icon-512.png"];
// 엑셀 도구는 설치 때 미리 받아둠 (script 태그는 CORS 없이 불러와서 opaque 응답 → mode:no-cors로 받아야 함)
const PRECACHE_CDN = ["https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(APP_FILES);
    for (const url of PRECACHE_CDN) {
      try { const res = await fetch(new Request(url, { mode: "no-cors" })); await c.put(url, res); } catch (err) { /* 오프라인이면 다음 기회에 */ }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("sea-field-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 응답이 정상이거나 opaque(CORS 없이 받은 스크립트)면 저장
const storable = (res) => res && (res.ok || res.type === "opaque");

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Apps Script 조회는 항상 네트워크 (캐시하면 리포트가 옛날 값이 됨)
  if (url.hostname.endsWith("script.google.com") || url.hostname.endsWith("googleusercontent.com")) return;

  // 앱 화면: 네트워크 먼저, 실패하면 캐시
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./index.html", copy)); return res; })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }
  // 같은 폴더의 앱 파일(engine.js 등): 네트워크 먼저, 실패하면 캐시
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
        .catch(() => caches.match(req, { ignoreSearch: true, ignoreVary: true }))
    );
    return;
  }
  // CDN 라이브러리(SheetJS, 글꼴): 캐시 먼저, 없으면 받아서 저장
  if (/cdn\.sheetjs\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(url.hostname)) {
    e.respondWith(
      caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
        if (storable(res)) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
  }
});
