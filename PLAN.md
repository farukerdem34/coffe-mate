# Async Break PWA — Proje Planı

## 1. Problem ve Amaç
İki kişinin (Kullanıcı A ve Kullanıcı B) yoğun çalışma sırasında birbirinin odağını bölmeden ortak mola verebilmesini sağlayan, **çift anahtarlı (two-key launch)** asenkron mola uygulaması.

### Temel Akış
1. **0/2 → 1/2 (İlk kişi basar):** Kullanıcının durumu `ready: true` ve `since: <timestamp>` olur. Karşı tarafa **hiçbir bildirim gitmez**. Kullanıcı çalışmaya devam eder.
2. **1/2 → 0/2 (Sessiz iptal):** İlk basan kişi vazgeçip butona tekrar basarsa bayrağı iner (`ready: false`, `since: null`). Karşı tarafa bildirim gitmez.
3. **1/2 → 2/2 (Eşleşme / Mola Vakti):** Diğer kişi kafasını kaldırıp uygulamayı açtığında karşı tarafın saat kaçtan beri hazır olduğunu görür ve kendi butonuna basar. Sistem `2/2` eşleşmesini yakalar:
   - İki kullanıcıya birden ortak bildirim gönderilir (Telegram Bot API).
   - `lastMatchAt` güncellenir.
   - Bir sonraki turda bayrakların açık unutulmaması için **her iki kullanıcının `ready` değeri anında `false`, `since` değeri `null` yapılır**.

---

## 2. Teknoloji Yığını
- **Runtime & Hosting:** Cloudflare Workers (TypeScript)
- **Statik Dosya Sunumu:** Cloudflare Workers Static Assets (`./public`)
- **Durum Saklama (State):** Cloudflare KV (`BREAK_KV`)
- **Frontend:** Vanilla HTML5, CSS3, ES6+ JavaScript (build adımı yok, sıfır bağımlılık)
- **PWA:** `manifest.json` (`display: standalone`) + minimal `sw.js`
- **Bildirim:** Telegram Bot API (iki kişinin ve botun bulunduğu özel gruba `sendMessage`)

---

## 3. Dizin Yapısı

```text
async-break-pwa/
├── plan.md
├── README.md
├── package.json
├── tsconfig.json
├── wrangler.toml
├── .gitignore
├── .dev.vars.example
├── src/
│   ├── index.ts          # Worker giriş noktası, router ve static asset fallback
│   ├── auth.ts           # Bearer token doğrulama (constant-time)
│   ├── state.ts          # KV okuma/yazma ve durum makinesi mantığı
│   ├── notify.ts         # Telegram Bot API bildirim gönderici
│   └── types.ts          # Env, State ve API yanıt tipleri
└── public/
    ├── index.html        # Tek sayfalık mobil-öncelikli arayüz
    ├── style.css         # Minimal, sakin dark/light uyumlu stil
    ├── app.js            # Token bootstrap, polling/focus refresh, toggle akışı
    ├── manifest.json     # PWA manifest (Android + iOS)
    ├── sw.js             # Minimal service worker (API isteklerini cache'leme)
    ├── robots.txt        # Arama motorlarını tamamen engelle
    └── icons/
        └── icon.svg      # Basit uygulama ikonu (SVG + manifest uyumlu)
```

---

## 4. Güvenlik ve Kimlik Doğrulama
- Klasik kullanıcı adı/şifre veya veritabanı kullanılmaz.
- İki kullanıcı için 32 byte rastgele token üretilir (`TOKEN_A`, `TOKEN_B`) ve Cloudflare Wrangler Secrets olarak saklanır.
- İsteğe bağlı kullanıcı adları ortam değişkeniyle verilebilir (`NAME_A`, `NAME_B`, varsayılan: `"Ben"` / `"Partner"` veya `"Kullanıcı A"` / `"Kullanıcı B"`).
- Tüm `/api/*` uç noktaları `Authorization: Bearer <token>` başlığını zorunlu kılar.
- Token karşılaştırması zamanlama saldırılarına karşı `crypto.subtle.timingSafeEqual` (veya eşit uzunluklu sabit zamanlı byte karşılaştırması) ile yapılır.
- Geçersiz veya eksik token durumunda `401 Unauthorized` dönülür ve durum verisi kesinlikle paylaşılmaz.
- **İlk giriş (Bootstrap) akışı:**
  - Kullanıcı uygulamayı ilk kez `https://<domain>/?key=<TOKEN>` linkiyle açar.
  - `app.js` URL'deki `key` parametresini `localStorage` içine kaydeder ve `window.history.replaceState({}, "", "/")` ile URL'den anında siler.
  - Token yoksa veya API `401` dönerse, ekranda sadece sade bir "Yetkisiz Erişim" mesajı ve manuel token girilebilecek basit bir kilit ekranı gösterilir.
- **Gizlilik:** `robots.txt` içinde `Disallow: /` ve `index.html` içinde `<meta name="robots" content="noindex, nofollow">` bulunur.

---

## 5. Veri Modeli (Cloudflare KV)
KV namespace (`BREAK_KV`) içinde tek bir anahtar kullanılır: `break_state`

```json
{
  "users": {
    "userA": { "ready": false, "since": null },
    "userB": { "ready": false, "since": null }
  },
  "lastMatchAt": null
}
```

- Anahtar henüz yoksa varsayılan boş durum üretilir.
- Tüm zaman damgaları Unix epoch milisaniye (`Date.now()`) olarak tutulur; saat formatı (`HH:MM`) istemci tarafında yerel saat dilimine göre gösterilir.

---

## 6. API Sözleşmesi

### `GET /api/status`
- **Auth:** Gerekli (`Bearer <token>`)
- **Yanıt (`200 OK`):**
```json
{
  "me": {
    "id": "userA",
    "name": "Ömer",
    "ready": true,
    "since": 1765196400000
  },
  "partner": {
    "id": "userB",
    "name": "Partner",
    "ready": false,
    "since": null
  },
  "lastMatchAt": 1765189200000
}
```

### `POST /api/toggle`
- **Auth:** Gerekli (`Bearer <token>`)
- **Davranış:**
  - İsteği yapan kullanıcının `ready` durumu `true` ise → `false` ve `since: null` yap (`action: "cancelled"`).
  - İsteği yapan kullanıcının `ready` durumu `false` ise:
    - Partner `ready: false` ise → kendi durumunu `ready: true`, `since: Date.now()` yap (`action: "armed"`). Bildirim gönderme.
    - Partner `ready: true` ise → her iki kullanıcının durumunu `ready: false`, `since: null` yap, `lastMatchAt = Date.now()` kaydet, `ctx.waitUntil()` içinde Telegram bildirimini tetikle (`action: "matched"`).
- **Yanıt (`200 OK`):** Güncel durum + `action` (`"armed" | "cancelled" | "matched"`).

---

## 7. Bildirim Katmanı (`src/notify.ts`)
- Ortam değişkenleri: `TELEGRAM_BOT_TOKEN` ve `TELEGRAM_CHAT_ID`.
- Mesaj örneği: `☕ Mola vakti! İkiniz de hazırsınız.`
- `TELEGRAM_BOT_TOKEN` veya `TELEGRAM_CHAT_ID` tanımlı değilse (örneğin yerel geliştirme sırasında) hata fırlatıp isteği bozmak yerine `console.warn` ile loglayıp güvenli şekilde devam eder.
- Bildirim isteği `ctx.waitUntil(...)` ile çalıştırılır; böylece kullanıcı arayüzü Telegram API yanıtını beklemeden anında güncellenir.

---

## 8. Frontend ve UX Gereksinimleri (`public/`)
- **Mobil öncelikli tasarım:** iPhone (Safari PWA + `env(safe-area-inset-*)`) ve Android Chrome için tam ekran, tek elle erişilebilir büyük ana buton.
- **Durum kartları:**
  - **Partner durumu:** Hazır değilse sakin nötr gösterge ("Çalışıyor"); hazırsa vurgulu gösterge ve zaman damgası ("14:00'ten beri molaya hazır").
  - **Kendi butonun:**
    - Pasifken: `"Molaya Hazırım"` (basınca sinyali açar).
    - Aktifken: `"Bekliyorum (14:00) — İptal Et"` (basınca sessizce iptal eder).
    - Partner zaten hazırken: `"Eşleş ve Molaya Çık"` (basınca 2/2 tetiklenir).
  - **Son eşleşme bilgisi:** En altta sade bir satır ("Son ortak mola: 13:15").
- **Canlı güncelleme:**
  - Sayfa açıldığında ve `visibilitychange` (uygulama ön plana geldiğinde) olayında `/api/status` otomatik çekilir.
  - Uygulama açıkken her 15 saniyede bir hafif polling yapılır; arka plandayken durur.
- **Çift tıklama koruması:** İstek devam ederken buton geçici olarak `disabled` olur.
- **Eşleşme geri bildirimi:** `action === "matched"` döndüğünde ekranda kısa, sakin bir onay banner'ı ("Mola vakti! Bildirim gönderildi.") görünür.

---

## 9. Yapılandırma ve Geliştirme Ortamı
- `wrangler.toml`:
  - `main = "src/index.ts"`
  - `[assets]` → `directory = "./public"`, `binding = "ASSETS"`
  - `[[kv_namespaces]]` → `binding = "BREAK_KV"` (placeholder id ile)
  - `[vars]` → `NAME_A`, `NAME_B`
- `.dev.vars.example`:
  ```env
  TOKEN_A=replace-with-64-char-hex-token-a
  TOKEN_B=replace-with-64-char-hex-token-b
  TELEGRAM_BOT_TOKEN=replace-with-bot-token
  TELEGRAM_CHAT_ID=replace-with-group-chat-id
  ```
- `package.json` scriptleri:
  - `dev`: `wrangler dev`
  - `deploy`: `wrangler deploy`
  - `typecheck`: `tsc --noEmit`

---

## 10. Kabul Kriterleri (Definition of Done)
- [ ] `npm run typecheck` sıfır hata ile geçiyor.
- [ ] Geçersiz veya eksik token ile `/api/status` ve `/api/toggle` `401` dönüyor.
- [ ] `?key=...` ile ilk açılışta token kaydedilip URL temizleniyor.
- [ ] 0/2 → 1/2 geçişinde bildirim gitmiyor, zaman damgası doğru kaydediliyor.
- [ ] 1/2 → 0/2 geçişinde bayrak sessizce iniyor.
- [ ] 1/2 → 2/2 geçişinde Telegram bildirimi tetikleniyor ve iki bayrak da otomatik sıfırlanıyor.
- [ ] `manifest.json`, `sw.js` ve `robots.txt` eksiksiz ve doğru MIME/path ile sunuluyor.
- [ ] `README.md` içinde sıfırdan kurulum, KV oluşturma, secret ekleme, Telegram chat ID alma ve telefona PWA ekleme adımları yer alıyor.

