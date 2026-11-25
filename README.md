# Havuz

Kendi bilgisayarında çalışan **referans ve içerik panosu**. Beğendiğin içeriğin linkini yapıştırırsın, önizlemesi kendiliğinden çıkar. Markalarının görsel ve videolarını tek yerde toplarsın, paylaşımlarını planlarsın, Instagram profilinin telefonda nasıl duracağını önceden görürsün.

Hesap, veritabanı, abonelik yok. Her şey bilgisayarındaki bir klasörde durur. Kurulacak paket de yok: `npm install` gerekmez.

> **English:** Havuz is a local-first reference board and content desk for creators and small brands. Paste a link and get a preview; keep brand assets in one vault; plan posts on a board; preview an Instagram grid. Runs on your Mac with Node.js 22.2+ and no dependencies. The interface is in Turkish.

## Neler var

| Bölüm | Ne yapar |
|---|---|
| **Pano** | Link yapıştır (Instagram, TikTok, YouTube, X, Threads, Pinterest, Spotify, Vimeo, her site): ekran görüntüsü, başlık, hesap adı kendiliğinden gelir. Not ekle, projelere ayır, fikir kartı yaz, bilgisayardan görsel/video/ses/PDF ekle. |
| **Tuval** | Panonun beyaz tahta hâli (Excalidraw). İçerikleri sürükleyip yerleştir, ok çiz, post-it yapıştır. |
| **Marka Kasası** | Her markanın ham ve düzenlenmiş görsel/videoları. İç içe klasörler, sürükle bırak, toplu indirme (ZIP), ölçü ve boyut süzgeci. |
| **Paylaşım Masası** | Paylaşılacak işler üç sütunda: Paylaşım öncesi → Planlandı → Paylaşıldı. Açıklama, kanal, tarih, gönderi linki. |
| **Paylaşım Simülasyonu** | Markanın Instagram profili telefon görünümünde: biyografi, öne çıkanlar, ızgara, reels, story sırası. Paylaşmadan önce nasıl duracağını gör. |
| **PDF** | Seçtiğin referansları tek PDF yap, müşteriye ya da ekibe gönder. |
| **Referans kodu** | Her içeriğin `havuz://…` kodu var. Claude sohbetine yapıştırınca Claude içeriği dosya yüklemeden Havuz'dan okur. |
| **Yerel ağ** | Aynı Wi-Fi'deki diğer bilgisayarlardan erişim anahtarıyla aç. |

Telefon ekranına da uyar (900 px altında üst çubuk ve tam ekran menü).

## Gerekenler

- **Mac** (Apple Silicon ya da Intel). Küçük resimler macOS'un `sips` aracıyla üretilir; Linux ve Windows'ta açılır ama bazı özellikler çalışmaz.
- **Node.js 22.2 ya da daha yenisi** ([nodejs.org](https://nodejs.org)). Terminalde `node -v` ile bak.
- Önerilen: **ffmpeg** (video kapağı ve süresi) ve **Google Chrome** (link ekran görüntüsü ve PDF).
- İsteğe bağlı: **yt-dlp** (TikTok bilgisi ve video indirme).

Homebrew kullanıyorsan:

```bash
brew install node ffmpeg yt-dlp
```

## Kurulum

**Git ile (önerilir, sonra tek tıkla güncellenir):**

```bash
git clone https://github.com/fetihcbaskurt/havuz.git ~/Havuz
```

**ZIP ile:** GitHub sayfasında **Code → Download ZIP**, zip'i aç, çıkan klasörü `Havuz` adıyla ana klasörüne (`~/Havuz`) taşı.

Sonra Terminal'de aç:

```bash
cd ~/Havuz && npm start
```

Tarayıcıda http://127.0.0.1:4520 adresini aç. Terminal penceresi açık kaldıkça Havuz çalışır.

Çift tıkla açmak istersen `~/Havuz` klasöründeki **`Havuz-Ac.command`** dosyasını kullan. macOS ilk açılışta engellerse bir kez Terminal'de şunu çalıştır, sonra çift tık çalışır:

```bash
cd ~/Havuz && xattr -dr com.apple.quarantine . && chmod +x *.command
```

Havuz boş açılır. Sol menüden ilk projeni (markanı) ekle, sonra link yapıştırmaya başla.

| Dosya | Ne yapar |
|---|---|
| `Havuz-Ac.command` | Havuz'u başlatır ve tarayıcıda açar (yalnız bu Mac) |
| `Havuz-Ag-Ac.command` | Aynı Wi-Fi'deki diğer bilgisayarlara açar, adresleri ve erişim anahtarını yazar |
| `Havuz-Ag-Kapat.command` | Ağ erişimini kapatır, Havuz yalnız bu Mac'te kalır |
| `Havuz-Durdur.command` | Havuz'u tamamen kapatır |
| `Havuz-Guncelle.command` | Son sürümü indirir, açıksa yeniden başlatır |

4520 kapısı doluysa başka kapıyla aç: `PORT=4525 ./Havuz-Ac.command` (seçim `data/kapi.txt` içinde hatırlanır).

## Güncelleme

Git ile kurduysan `Havuz-Guncelle.command` dosyasına çift tıkla ya da:

```bash
cd ~/Havuz && git pull
```

ZIP ile kurduysan yeni ZIP'i indir, eski klasördeki `data/` klasörünü yeni klasöre taşı.

Verin güncellemeden etkilenmez: `data/` klasörü git'te değildir. Veri biçimi yalnız eklenerek değişir; eski kayıtlar yeni sürümde de açılır. Ne değiştiği [CHANGELOG.md](CHANGELOG.md) içinde.

## Verin nerede

Her şey `data/` klasöründe. Yedeklemek için bu klasörü kopyalaman yeter.

| Yer | İçinde |
|---|---|
| `data/havuz.json` | Pano: projeler, referanslar, notlar |
| `data/kasa.json` | Marka Kasası, Paylaşım Masası, Paylaşım Simülasyonu |
| `data/medya/`, `data/kasa-medya/` | Görseller, videolar, dosyalar (özgün hâliyle) |
| `data/yedek/` | Her açılışta alınan JSON yedekleri (son 30) |

Denemek için ayrı veri: `npm run deneme` (kapı 4521, veri `deneme-veri/`). Gerçek verine dokunmaz.

## Bölümler

### Pano
- Link alanına yapıştır ya da sayfanın herhangi bir yerinde ⌘V. Birden çok link aynı anda eklenir.
- Ekran görüntüsü bilgisayardaki Chrome'un görünmez kopyasıyla alınır (ayrı profil, kimsenin oturumu yok). Ayrıntıda **Canlı** sekmesi içeriğin kendi oynatıcısını, **Görüntü** kayıtlı ekran görüntüsünü gösterir (içerik silinse de kalır).
- Linksiz yazı fikir kartı olur. Ataş düğmesi ya da sürükle bırak ile bilgisayardan dosya eklenir (görsel, video, ses, PDF; tek dosya en çok 20 GB).
- Silinen referans Çöp'e gider, geri alınır.

### Marka Kasası
- Markalar panodaki projelerdir. Her markada **Ham** (çekimler) ve **Düzenlenmiş** (bitmiş işler) bölümü var.
- Dosyaları ya da klasörleri sürükle bırak; klasörler alt klasörleriyle aynı yapıda kurulur. Kartı başka klasörün üstüne sürükleyince taşınır.
- **Seç** ile dosya ve klasör seç: indir (çoklu seçimde ZIP), taşı, sil. Silinen önce Silinenler'e gider.
- **Hepsi bir arada** bütün alt klasörlerdeki dosyaları tek ızgarada gösterir. Boyut süzgeci ölçüye (9:16, 4:5, kare, yatay) ya da dosya boyutuna göre süzer.

### Paylaşım Masası
- Marka seç, dosyaları bir sütuna bırak ya da **Çıktı ekle**. Birden çok dosyada sorar: ayrı çıktılar mı, tek carousel mi.
- Kartı sütundan sütuna sürükleyince durumu değişir. Planlandı'ya geçerken tarih sorulur; sütun güne göre sıralanır.
- Ayrıntıda başlık, biçim, kanallar, açıklama (kopyala düğmesiyle), not, dosyalar. Havuz paylaşım yapmaz, yalnız takip eder.

### Paylaşım Simülasyonu
- Sağda telefonda markanın Instagram profili, solda markanın içerikleri (Paylaşım Masası çıktıları ve Marka Kasası dosyaları).
- **Profili düzenle** ile ad, kullanıcı adı, biyografi, bağlantı, takipçi sayısı. Profil fotoğrafı ve öne çıkan kapakları sürükle bırak.
- İçerikleri ızgaraya sürükle, sırayı ızgarada değiştir. Kareye tıklayınca gönderi akışı, Reels sekmesinde tam ekran reels.
- Story sekmesinde numaralı paylaşım sırası ve tam ekran story önizlemesi.
- Profilden kaldırmak dosyayı silmez.

### PDF
Panoda başlığın yanındaki **PDF** o görünümdeki bütün referansları, **Seç** → **PDF yap** yalnız seçtiklerini PDF yapar. Kapak notu, notlar ve düzen (sayfada bir ya da iki) seçilir. Dosyalar `data/pdf/` içinde bir hafta durur.

### Yerel ağ
`Havuz-Ag-Ac.command` ağ moduyla yeniden başlatır ve iki şey yazar: diğer bilgisayarın açacağı adres (`http://<Mac IP>:4520`) ve erişim anahtarı (her bilgisayarda bir kez girilir). Anahtar `data/ag-anahtar.txt` içindedir; değiştirmek için dosyayı sil ve ağ modunu yeniden aç.

Bağlantı şifresiz `http`'dir: yalnız güvendiğin ağda (ev, ofis) aç.

## Claude ile kullanmak (referans kodu)

Her içeriğin bir kodu var: `havuz://oge/<id>` (pano), `havuz://kasa/<id>` (kasa dosyası), `havuz://cikti/<id>` (Paylaşım Masası çıktısı).

- Ayrıntı penceresinde **Kodu kopyala**, ya da **Seç** ile birden çok içerik seçip **Kodları kopyala**.
- Kodu Claude Code sohbetine yapıştır. Claude içeriğin başlığını, notlarını ve dosyasını Havuz'dan okur; dosyayı indirip yeniden yüklemen gerekmez.

Claude'a bunu öğretmek için beceri dosyasını bir kez kur (Havuz klasöründe çalıştır):

```bash
mkdir -p ~/.claude/skills/havuz-referans && sed "s#HAVUZ_KLASORU#$PWD#g" claude/havuz-referans/SKILL.md > ~/.claude/skills/havuz-referans/SKILL.md
```

Kodları elle çözmek için: `node araclar/ref.mjs "havuz://kasa/…"`. Dosyanın bilgisayardaki yolu yalnız bu Mac'ten sorulunca verilir.

## API (betik ya da Claude için)

Havuz yerel bir HTTP sunucusudur; arayüzün yaptığı her şey API ile de yapılır. `<marka>` projenin kimliğidir (`GET /api/durum` → `projeler`).

```bash
H=http://127.0.0.1:4520
curl $H/api/durum                                            # projeler ve referanslar
curl -X POST $H/api/ekle -H 'content-type: application/json' -d '{"metin":"https://…"}'   # link ya da fikir ekle
curl "$H/api/ref?k=havuz://kasa/<id>&bicim=md"               # referans kodunu çöz (Markdown)
curl $H/api/kasa                                             # kasa dosyaları, klasörler, çıktılar, profiller
curl -X PUT --data-binary @reel.mp4 "$H/api/kasa/profil/<marka>/izgara?ad=reel.mp4&konum=0"   # ızgaraya gönderi ekle
curl -X PATCH $H/api/kasa/profil/<marka> -H 'content-type: application/json' -d '{"ad":"Marka","bio":"…"}'
```

## Dosya yapısı

| Dosya | Ne yapar |
|---|---|
| `server.js` | Sunucu, pano API'si, veri kaydı |
| `kasa.js` | Marka Kasası, Paylaşım Masası, Paylaşım Simülasyonu API'si |
| `onizleme.js`, `yakala.js` | Link türünü tanıma, ekran görüntüsü (görünmez Chrome) |
| `medya-arac.js`, `pdf.js` | Dosya türleri ve küçük resimler, PDF basımı |
| `ag.js` | Yerel ağ modu ve erişim anahtarı |
| `public/` | Arayüz (çerçevesiz JavaScript, derleme adımı yok) |
| `public/vendor/` | Excalidraw ve React (tuval için, MIT) |
| `araclar/ref.mjs` | Referans kodu çözücü (komut satırı) |

Güvenlik: sunucu varsayılan olarak yalnız `127.0.0.1`'i dinler. Önizleme için yerel ağ adreslerine (127.0.0.1, 192.168…) istek atılmaz.

## Katkı

Hata ve öneri için GitHub'da *Issue* aç. Kod değişikliğinde tek kural: veri biçimi yalnız eklenerek değişir (alan silinmez, yeniden adlandırılmaz), böylece herkesin eski verisi yeni sürümde açılır.

## Lisans

[MIT](LICENSE). Tuval için kullanılan Excalidraw ve React da MIT lisanslıdır; ayrıntı [THIRD-PARTY.md](THIRD-PARTY.md).
