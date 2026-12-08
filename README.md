# Async Break PWA

İki kişinin yoğun çalışma sırasında birbirinin odağını bölmeden ortak mola verebilmesini sağlayan, **çift anahtarlı (two-key launch)** asenkron mola uygulaması. Cloudflare Workers, Cloudflare KV ve Telegram Bot API üzerinde çalışır.

## Nasıl Çalışır?

Uygulama klasik mesajlaşma veya tek taraflı bildirim yerine sessiz eşleşme mantığıyla çalışır:

1. **0/2 → 1/2 (İlk kişi basar):** Molaya hazır olan kişi butona basar. Durumu zaman damgasıyla kaydedilir; karşı tarafa **hiçbir bildirim gitmez**.
2. **1/2 → 0/2 (Sessiz iptal):** İlk kişi fikir değiştirip tekrar basarsa bayrağı sessizce iner, karşı tarafa bildirim gitmez.
3. **1/2 → 2/2 (Eşleşme / Mola Vakti):** Diğer kişi kafasını kaldırıp uygulamayı açtığında karşı tarafın saat kaçtan beri beklediğini görür ve kendi butonuna basar. Sistem `2/2` eşleşmesini yakalar:
   - İki kişinin ve botun bulunduğu ortak Telegram grubuna mola bildirimi gönderilir.
   - Son ortak mola zamanı güncellenir.
   - Bir sonraki turda bayrakların açık unutulmaması için iki kullanıcının durumu da anında sıfırlanır.

---

## Ön Gereksinimler

- **Node.js** (v18 veya üzeri) ve `npm`
- **Cloudflare hesabı** (ücretsiz Workers ve KV katmanı yeterlidir)
- **Telegram hesabı** (bildirim gönderecek bot ve iki kişilik özel grup için)
- Token üretimi için `openssl` (macOS ve Linux'ta yerleşik gelir)

---

## 1. Kurulum

Bağımlılıkları yükleyin ve yerel ortam değişkeni dosyasını oluşturun:

```bash
npm install
cp .dev.vars.example .dev.vars
```

> `.dev.vars` dosyası `.gitignore` içindedir; gizli anahtarlarınız Git deposuna eklenmez.

---

## 2. Rastgele 32 Byte Token Üretme

Uygulamada kullanıcı adı/şifre yerine iki kullanıcı için ayrı 32 byte (64 hex karakter) gizli anahtar kullanılır. Aşağıdaki komutu iki kez çalıştırarak `TOKEN_A` ve `TOKEN_B` değerlerini üretin:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Ürettiğiniz bu iki değeri not edin; hem yerel geliştirme için `.dev.vars` dosyasına hem de canlı ortam için Cloudflare Secrets içine ekleyeceksiniz.

---

## 3. Telegram Botu ve Grup Chat ID Alma

Eşleşme (`2/2`) anında iki kişiye aynı anda bildirim gidebilmesi için Telegram'da bir bot ve üçlü (Kullanıcı A + Kullanıcı B + Bot) bir grup kurulur:

1. **Bot oluşturma:**
   - Telegram'da `@BotFather` ile sohbet başlatın ve `/newbot` komutunu gönderin.
   - Bot için bir ad ve `bot` ile biten bir kullanıcı adı seçin.
   - `@BotFather` size bir **HTTP API Token** verecektir. Bu değer `TELEGRAM_BOT_TOKEN` olarak kullanılacak.

2. **Özel mola grubunu kurma:**
   - Telegram'da yeni bir grup oluşturun ve yalnızca ikinci kişiyi (Partner) ve yeni oluşturduğunuz botu gruba ekleyin.
   - Botun gruba gönderilen mesajları görebilmesi için grupta test amaçlı bir mesaj yazın (ör. `/start` veya `merhaba`).

3. **Grup `chat.id` değerini bulma:**
   - Aşağıdaki komutu kendi bot token'ınızla çalıştırın (veya URL'yi tarayıcıda açın):

   ```bash
   curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates"
   ```

   - Dönen JSON çıktısında `"chat": { "id": -1001234567890, ... }` (veya `-987654321` gibi **eksi işaretli** bir sayı) göreceksiniz.
   - Bu negatif sayı `TELEGRAM_CHAT_ID` değerinizdir.
   - Eğer `result` dizisi boş gelirse gruba yeni bir mesaj gönderip komutu tekrar çalıştırın.

---

## 4. Cloudflare KV Namespace Oluşturma ve Yapılandırma

Henüz giriş yapmadıysanız Cloudflare hesabınıza bağlanın:

```bash
npx wrangler login
```

Durum bilgisini saklayacak KV namespace'i oluşturun:

```bash
npx wrangler kv namespace create BREAK_KV
```

Komut çıktısında buna benzer bir blok göreceksiniz:

```toml
[[kv_namespaces]]
binding = "BREAK_KV"
id = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

1. Çıktıdaki `id` değerini kopyalayın ve `wrangler.toml` dosyasındaki `[[kv_namespaces]]` bölümünde yer alan `id` alanına yapıştırın.
2. İsteğe bağlı olarak `wrangler.toml` içindeki `[vars]` bölümünden arayüzde görünecek isimleri özelleştirin:

```toml
[vars]
NAME_A = "Ali"
NAME_B = "Ayşe"
```

---

## 5. Canlı Ortam Secret'larını Ekleme

Ürettiğiniz token'ları ve Telegram bilgilerini Cloudflare Workers Secrets olarak kaydedin. Her komut sizden ilgili değeri yapıştırmanızı ister:

```bash
npx wrangler secret put TOKEN_A
npx wrangler secret put TOKEN_B
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

---

## 6. Yerel Geliştirme ve Canlıya Alma

### Yerel geliştirme

`.dev.vars` dosyasını doldurun:

```env
TOKEN_A=<64-karakter-token-a>
TOKEN_B=<64-karakter-token-b>
TELEGRAM_BOT_TOKEN=<bot-token>
TELEGRAM_CHAT_ID=<negatif-grup-chat-id>
```

> **Not:** Yerel geliştirme sırasında `TELEGRAM_BOT_TOKEN` veya `TELEGRAM_CHAT_ID` tanımlı değilse uygulama hata vermez; konsola uyarı loglayıp normal şekilde çalışmaya devam eder.

Tip kontrolü ve yerel sunucuyu başlatma:

```bash
npm run typecheck
npm run dev
```

Yerel sunucu açıldığında tarayıcıda `http://localhost:8787/?key=<TOKEN_A>` (ve ikinci bir gizli pencerede `http://localhost:8787/?key=<TOKEN_B>`) adresleriyle iki kullanıcı akışını uçtan uca test edebilirsiniz.

### Canlıya alma (Deploy)

```bash
npm run deploy
```

Deploy tamamlandığında Wrangler size uygulamanın canlı adresini (ör. `https://async-break-pwa.<subdomain>.workers.dev`) verecektir.

---

## 7. Telefona PWA Olarak Ekleme ve İlk Giriş

Deploy sonrasında iki kullanıcı için ayrı giriş linkleri oluşturup kişilere özel olarak paylaşın:

- **Kullanıcı A:** `https://<domain>/?key=<TOKEN_A>`
- **Kullanıcı B:** `https://<domain>/?key=<TOKEN_B>`

### Token nasıl saklanır?

Kullanıcı kendi linkini ilk kez açtığında uygulama URL'deki `key` parametresini tarayıcının `localStorage` alanına kaydeder ve `history.replaceState` ile URL'yi anında `https://<domain>/` haline getirerek token'ı adres çubuğundan temizler. Böylece token tarayıcı geçmişinde veya ekran görüntülerinde açıkta kalmaz.

### iPhone (Safari)

1. Kişiye özel `https://<domain>/?key=<TOKEN>` linkini **Safari** ile açın (token kaydedilir ve URL temizlenir).
2. Alt bardaki **Paylaş (Share)** simgesine dokunun.
3. **Ana Ekrana Ekle (Add to Home Screen)** seçeneğini seçip **Ekle**'ye dokunun.
4. Ana ekrandaki ikondan uygulamayı açın.

> **iOS Notu:** iOS, Safari ile Ana Ekrana eklenen PWA'nın `localStorage` alanını ayrı tutabilir. Uygulamayı ana ekrandan ilk açtığınızda kilit ekranı görünürse, token'ınızı tek seferlik olarak ekrandaki alana yapıştırıp kaydetmeniz yeterlidir.

### Android (Chrome)

1. Kişiye özel `https://<domain>/?key=<TOKEN>` linkini **Chrome** ile açın.
2. Sağ üstteki **Menü (`⋮`)** simgesine dokunun.
3. **Uygulamayı yükle (Install app)** veya **Ana ekrana ekle (Add to Home screen)** seçeneğini seçin.
4. Onayladıktan sonra uygulamayı ana ekranınızdan tam ekran olarak kullanabilirsiniz.
