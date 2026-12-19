// ===== 電子手帳 service worker（オフラインで動かすための仕組み） =====
//
// 仕組み：
//  1) 初めて開いたとき、下の FILES の一覧をスマホに控えておく（キャッシュ）
//  2) その後は「まずネット（最新版）から取る → 取れなかったら控えを使う」
//     → 電波がある間は、更新した最新版が使われる
//     → 電波がないときは、控えで今まで通り開ける
//
// ★ 手帳のデータ（予定・メモ・写真など）は、ここには入らない。
//    これまで通り、スマホの LocalStorage に保存される。

// 控えの名前。ファイルの一覧を変えたいときは、数字（v1 → v2）を増やす
const CACHE_NAME = "techo-v1";

// 控えておくファイルの一覧
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png"
];

// インストール時：ファイルを控える
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(FILES); })
      .then(function () { return self.skipWaiting(); }) // すぐに新しい版へ切りかえる
  );
});

// 有効になったとき：古い名前の控えを消す
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys.filter(function (key) { return key !== CACHE_NAME; })
              .map(function (key) { return caches.delete(key); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

// 時間を決めてネットから取る関数（電波が弱くて待たされ続けるのを防ぐ）
function fetchWithTimeout(request, ms) {
  return new Promise(function (resolve, reject) {
    const timer = setTimeout(function () { reject(new Error("timeout")); }, ms);
    fetch(request).then(
      function (response) { clearTimeout(timer); resolve(response); },
      function (error) { clearTimeout(timer); reject(error); }
    );
  });
}

// ファイルを求められたとき：まずネット、だめなら控えを返す
self.addEventListener("fetch", function (event) {
  const request = event.request;

  // 自分のサイトのファイルを取る GET だけを扱う（それ以外は何もしない）
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetchWithTimeout(request, 4000)
      .then(function (response) {
        // 取れたら、控えも最新にしておく
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      })
      .catch(function () {
        // ネットから取れなかったら、控えを使う
        return caches.match(request, { ignoreSearch: true }).then(function (cached) {
          if (cached) {
            return cached;
          }
          // ページを開こうとしたときは、手帳の本体を返す
          if (request.mode === "navigate") {
            return caches.match("./index.html");
          }
          return Response.error();
        });
      })
  );
});
