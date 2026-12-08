# Coffee Mate (`coffe-mate`)

İki kişinin (Kullanıcı A ve Kullanıcı B) birbirinin odağını bölmeden ortak mola verebilmesini sağlayan **çift anahtarlı (two-key launch)** asenkron mola PWA'sı.

- **0/2 → 1/2:** İlk kişi butona basar; karşı tarafa bildirim gitmez.
- **1/2 → 0/2:** İlk basan kişi vazgeçerse sessizce iptal eder.
- **1/2 → 2/2:** İkinci kişi de basınca eşleşme olur, Telegram'a ortak bildirim gider ve iki bayrak otomatik sıfırlanır.

---

## CLI ile Sıfırdan Kurulum ve Deploy

### 1. Bağımlılıkları yükleyin

```bash
npm install
```

### 2. `COFFE_MATE_KV` namespace'ini ve ID'sini oluşturun

Wrangler veya `cf` CLI ile KV namespace'i oluşturun:

```bash
npx wrangler kv namespace create COFFE_MATE_KV
```

Çıktıdaki `id` değerini (`"..."`) kopyalayıp `wrangler.toml` içindeki `[[kv_namespaces]]` bölümüne yazın:

```toml
[[kv_namespaces]]
binding = "COFFE_MATE_KV"
id = "<BURAYA_KV_ID>"
```

### 3. `TOKEN_A` ve `TOKEN_B` üretin ve secret olarak yükleyin

Token'ları `.env` dosyasına üretmek için:

```bash
npm run env:generate
```

*(Alternatif olarak manuel: `openssl rand -hex 32`)*

Ardından üretilen token'ları Cloudflare Worker secret'ı olarak yükleyin:

```bash
npx wrangler secret put TOKEN_A
npx wrangler secret put TOKEN_B
```

*(İsteğe bağlı Telegram bildirimi için:)*

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

### 4. `NAME_A` ve `NAME_B` değerlerini belirleyin

`wrangler.toml` içindeki `[vars]` bölümünü düzenleyin:

```toml
[vars]
NAME_A = "Ömer"
NAME_B = "Partner"
```

Veya `wrangler.toml` dosyasını değiştirmeden deploy sırasında CLI'dan geçin:

```bash
npx wrangler deploy --var NAME_A:"Ömer" --var NAME_B:"Partner"
```

---

## Deploy Seçenekleri

### Seçenek A: Domainsiz Deploy (`*.workers.dev`)

Ekstra domain ayarı gerekmeden doğrudan yayınlamak için:

```bash
npm run deploy
```

Çıktıda verilen `https://coffe-mate.<hesap-alt-alan-adiniz>.workers.dev` adresi üzerinden hemen kullanabilirsiniz.

### Seçenek B: Custom Domain ile Deploy

Cloudflare hesabınızda barındırılan bir domain'e (ör. `mola.alanadiniz.com`) bağlamak için `wrangler.toml` dosyasına `routes` ekleyin:

```toml
routes = [
  { pattern = "mola.alanadiniz.com", custom_domain = true }
]
```

Ardından deploy edin:

```bash
npm run deploy
```

Cloudflare DNS kaydını ve SSL sertifikasını otomatik oluşturur.

---

## İlk Giriş ve Telefona PWA Ekleme

1. İki kullanıcıya kendi token'ıyla linki paylaşın:
   - Kullanıcı A: `https://<domain>/?key=<TOKEN_A>`
   - Kullanıcı B: `https://<domain>/?key=<TOKEN_B>`
2. Link açıldığında token otomatik olarak `localStorage`'a kaydedilir ve `?key=` parametresi URL'den temizlenir.
3. **iPhone (Safari):** Paylaş (`↑`) → **Ana Ekrana Ekle**
4. **Android (Chrome):** Menü (`⋮`) → **Ana ekrana ekle / Uygulamayı yükle**
