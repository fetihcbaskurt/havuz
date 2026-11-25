// Marka Kasası — markaların ham ve düzenlenmiş görsel/video dosyaları (Havuz'un içinde ayrı bölüm).
// Veri ayrı dosyada durur (kasa.json); havuz.json'a dokunmaz. Dosyalar kasa-medya/ içinde, özgün hâliyle saklanır.
// Küçük görseller (ızgara) ve HEIC için tarayıcıda açılan kopya ayrıca üretilir; üretilemezse yükleme yine tamamlanır.
import { readFile, writeFile, rename, mkdir, copyFile, readdir, unlink, stat } from 'node:fs/promises';
import { createWriteStream, createReadStream, existsSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { UZANTI, TUR_HATASI, onizlemeUret, dosyaAkit } from './medya-arac.js';

const SINIFLAR = ['ham', 'duzenlenmis'];
// Tür tanıma ve önizleme ortak modülde (medya-arac.js): görsel, video, ses, PDF.
const SINIR = 20 * 1024 ** 3; // tek dosya en çok 20 GB
const kimlik = (n = 12) => randomUUID().replace(/-/g, '').slice(0, n);
const simdi = () => new Date().toISOString();

export async function kasaKur({ VERI, YEDEK, projeler, json, govdeOku }) {
  const DOSYA = path.join(VERI, 'kasa.json');
  const MEDYA = path.join(VERI, 'kasa-medya');
  const KUCUK = path.join(MEDYA, 'kucuk');
  await mkdir(KUCUK, { recursive: true });

  let k = { surum: 1, dosyalar: [], klasorler: [] };
  if (existsSync(DOSYA)) {
    k = { ...k, ...JSON.parse(await readFile(DOSYA, 'utf8')) };
    await copyFile(DOSYA, path.join(YEDEK, `kasa-acilis-${simdi().replace(/[:.]/g, '-')}.json`));
    const eski = (await readdir(YEDEK)).filter((f) => f.startsWith('kasa-acilis-')).sort();
    for (const f of eski.slice(0, -30)) await unlink(path.join(YEDEK, f)).catch(() => {});
  }
  k.dosyalar ||= [];
  // Klasörler sonradan geldi: eski dosyalar markanın ana klasöründe durur.
  k.klasorler ||= [];
  // Paylaşım Masası: markaya özel üretilmiş paylaşım çıktıları (görsel/video), durumu: hazir → planli → paylasildi.
  k.ciktilar ||= [];
  // Paylaşım Simülasyonu: marka başına Instagram profili (biyografi, öne çıkanlar, ızgara). Izgara kaynağa bağlanır, dosya kopyalamaz.
  k.profiller ||= [];
  for (const d of k.dosyalar) if (!('klasor' in d)) d.klasor = null;
  const paketler = new Map(); // jeton → { ogeler, ad, zaman }

  // Yarıda kalan yüklemelerin parçaları açılışta temizlenir.
  for (const f of await readdir(MEDYA)) if (f.endsWith('.yukleniyor')) await unlink(path.join(MEDYA, f)).catch(() => {});

  let zaman = null;
  let zincir = Promise.resolve();
  const kaydetHemen = () => {
    const p = zincir.then(async () => {
      await writeFile(DOSYA + '.yaziliyor', JSON.stringify(k, null, 1));
      await rename(DOSYA + '.yaziliyor', DOSYA);
    });
    zincir = p.catch((e) => console.error('Kasa kayıt hatası:', e.message));
    return p;
  };
  const kaydet = () => {
    clearTimeout(zaman);
    zaman = setTimeout(() => kaydetHemen().catch(() => {}), 150);
  };

  const projeVar = (id) => projeler().some((p) => p.id === id);
  const bul = (id) => k.dosyalar.find((d) => d.id === id);
  const klasorBul = (id) => k.klasorler.find((x) => x.id === id);
  const adTemiz = (v, n = 160) => String(v || '').replace(/[\\/\u0000-\u001f]/g, '').trim().slice(0, n);
  // Klasör ancak aynı markadaysa geçerli; değilse dosya markanın ana klasörüne düşer.
  const klasorGecerli = (id, proje) => (id && klasorBul(id)?.proje === proje ? id : null);
  const altKlasorler = (id) => {
    const sonuc = [];
    const gez = (ust) => {
      for (const x of k.klasorler) if (x.ust === ust) {
        sonuc.push(x);
        gez(x.id);
      }
    };
    gez(id);
    return sonuc;
  };
  const kardesAdVar = (proje, ust, ad, haric) =>
    k.klasorler.some((x) => x.id !== haric && x.proje === proje && (x.ust || null) === (ust || null) && x.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'));

  // ZIP: seçilen dosyalar özgün adlarıyla, klasörler kendi yapısıyla. Dosyalar kopyalanmaz (sabit bağlantı), sıkıştırılmaz (görsel/video zaten sıkışık).
  function paketHazirla(dosyaIdler, klasorIdler, ciktiIdler = []) {
    const ogeler = []; // { kaynak, yol }
    const kullanilan = new Set();
    const benzersiz = (dizin, ad) => {
      const temiz = adTemiz(ad).replace(/[:]/g, '-') || 'dosya';
      const uz = path.extname(temiz);
      const kok = temiz.slice(0, temiz.length - uz.length);
      let aday = temiz;
      for (let i = 2; kullanilan.has((dizin + '/' + aday).toLocaleLowerCase('tr')); i++) aday = `${kok} (${i})${uz}`;
      kullanilan.add((dizin + '/' + aday).toLocaleLowerCase('tr'));
      return dizin ? dizin + '/' + aday : aday;
    };
    const dosyaEkle = (d, dizin) => ogeler.push({ kaynak: path.join(MEDYA, d.dosya), yol: benzersiz(dizin, d.ad) });
    const klasorEkle = (x, dizin) => {
      const buraya = benzersiz(dizin, x.ad);
      for (const d of k.dosyalar) if (d.klasor === x.id && !d.silindi) dosyaEkle(d, buraya);
      for (const alt of k.klasorler.filter((y) => y.ust === x.id)) klasorEkle(alt, buraya);
    };
    for (const id of klasorIdler) {
      const x = klasorBul(id);
      if (x) klasorEkle(x, '');
    }
    for (const id of dosyaIdler) {
      const d = bul(id);
      if (d) dosyaEkle(d, '');
    }
    // Paylaşım çıktıları: tek dosyalı çıktı doğrudan, çok dosyalı (carousel) kendi adıyla klasör olur.
    for (const id of ciktiIdler) {
      const c = ciktiBul(id);
      if (!c?.medya.length) continue;
      const dizin = c.medya.length > 1 ? benzersiz('', c.baslik || 'Çıktı') : '';
      for (const m of c.medya) dosyaEkle(m, dizin);
    }
    return ogeler;
  }

  async function paketGonder(res, jeton) {
    const p = paketler.get(jeton);
    if (!p) return json(res, 404, { hata: 'İndirme bağlantısının süresi doldu; yeniden seçip indir.' });
    paketler.delete(jeton);
    const ad = p.ad.replace(/[\\/:"]/g, '-') + '.zip';
    res.writeHead(200, {
      'content-type': 'application/zip',
      'cache-control': 'no-store',
      'content-disposition': `attachment; filename="${ad.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(ad)}`,
    });
    try {
      await zipYaz(res, p.ogeler);
      res.end();
    } catch (e) {
      if (!res.destroyed) res.destroy();
      if (e.message !== 'iptal') console.error('Kasa ZIP hatası:', e.message);
    }
  }
  // Ölçü, süre ve küçük görsel. Hata olursa sessizce boş kalır; dosya yine kasadadır.
  async function hazirla(d) {
    const kucuk = path.join(KUCUK, d.id + '.jpg');
    const buyuk = path.join(KUCUK, d.id + '-buyuk.jpg');
    const o = await onizlemeUret({ kaynak: path.join(MEDYA, d.dosya), tip: d.tip, kucuk, buyuk, ad: d.ad });
    d.en = o.en;
    d.boy = o.boy;
    d.sure = o.sure;
    if (o.sayfa) d.sayfa = o.sayfa;
    d.kucuk = o.kucuk ? 'kucuk/' + d.id + '.jpg' : null;
    d.goruntu = o.buyuk ? 'kucuk/' + d.id + '-buyuk.jpg' : null;
  }

  const ciktiBul = (id) => k.ciktilar.find((c) => c.id === id);
  const CIKTI_DURUM = ['hazir', 'planli', 'paylasildi'];
  const CIKTI_BICIM = ['reels', 'post', 'carousel', 'story', 'video', 'diger'];
  const KANALLAR = ['instagram', 'tiktok', 'youtube', 'linkedin', 'x', 'facebook'];
  const tarihAl = (v) => {
    if (v === null || v === '') return null;
    const t = new Date(String(v));
    return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
  };
  // Biçim tahmini: dosyaların türü ve oranından (elle seçilince dokunulmaz).
  function bicimTahmin(c) {
    const m = c.medya;
    if (!m.length) return 'post';
    if (m.length > 1) return 'carousel';
    const d = m[0];
    if (d.tip === 'pdf' || d.tip === 'ses') return 'diger';
    const dik = d.en && d.boy && d.boy / d.en > 1.5;
    if (d.tip === 'video') return dik || !d.en ? 'reels' : 'video';
    return dik ? 'story' : 'post';
  }

  // Gövdeyi (dosyanın kendisi) geçici ada yazar, bitince yerine koyar; boyutu döndürür.
  async function akisYaz(req, hedef, ad) {
    const gecici = hedef + '.yukleniyor';
    let boyut = 0;
    try {
      await new Promise((coz, reddet) => {
        const ak = createWriteStream(gecici);
        req.on('data', (p) => {
          boyut += p.length;
          if (boyut > SINIR) {
            req.destroy();
            ak.destroy();
            reddet(new Error(`${ad}: dosya çok büyük (en çok 20 GB)`));
          }
        });
        req.pipe(ak);
        ak.on('finish', coz);
        ak.on('error', reddet);
        req.on('error', reddet);
        req.on('aborted', () => reddet(new Error('Yükleme yarıda kesildi')));
      });
      if (!boyut) throw new Error(`${ad}: boş dosya`);
      await rename(gecici, hedef);
      return boyut;
    } catch (e) {
      await unlink(gecici).catch(() => {});
      throw e;
    }
  }

  // Yeni çıktı (Paylaşım Masası kaydı). Listeye eklemek çağıranın işi.
  function ciktiYeni(proje, durum, bicim) {
    const d = CIKTI_DURUM.includes(durum) ? durum : 'hazir';
    return {
      id: kimlik(), proje, baslik: '', bicim: CIKTI_BICIM.includes(bicim) ? bicim : null, bicimElle: CIKTI_BICIM.includes(bicim),
      kanallar: [], medya: [], aciklama: '', not: '', durum: d, planTarih: null, paylasimTarih: d === 'paylasildi' ? simdi() : null, link: '',
      silindi: false, silindiZaman: null, eklendi: simdi(), guncellendi: simdi(),
    };
  }
  // Çıktıya dosya ekler (gövde dosyanın kendisi). Hata fırlatırsa çıktı değişmez.
  async function ciktiyaDosya(req, c, ad) {
    const uz = path.extname(ad).toLowerCase();
    const tur = UZANTI[uz];
    if (!tur) throw new Error(`${ad || 'Dosya'}: ${TUR_HATASI}`);
    if (c.medya.length >= 20) throw new Error('Bir çıktıya en çok 20 dosya eklenir');
    if (Number(req.headers['content-length'] || 0) > SINIR) throw new Error(`${ad}: dosya çok büyük (en çok 20 GB)`);
    const id = kimlik();
    const md = { id, ad, dosya: id + (uz === '.jpeg' ? '.jpg' : uz), tip: tur[0], mime: tur[1], boyut: 0, en: null, boy: null, sure: null, kucuk: null, goruntu: null, eklendi: simdi() };
    md.boyut = await akisYaz(req, path.join(MEDYA, md.dosya), ad);
    await hazirla(md);
    c.medya.push(md);
    if (!c.baslik) c.baslik = ad.replace(/\.[^.]+$/, '').slice(0, 160);
    if (!c.bicimElle) c.bicim = bicimTahmin(c);
    c.guncellendi = simdi();
  }

  // ---------- Paylaşım Simülasyonu ----------
  // Profil: kullanıcı adı, ad, kategori, biyografi, bağlantı, takipçi/takip (elle yazılır), fotoğraf,
  // öne çıkanlar (ad + kapak) ve ızgara. Izgaradaki her gönderi bir kaynağa bağlıdır:
  //   { tur: 'cikti', id }  → Paylaşım Masası çıktısı (açıklaması çıktının açıklamasıdır)
  //   { tur: 'dosya', id }  → Marka Kasası dosyası (açıklaması gönderide durur)
  // Fotoğraf, öne çıkan kapağı ve reels kapağı ayrı küçük jpg olarak saklanır (kucuk/<id>.jpg).
  const IG_TIP = new Set(['gorsel', 'video']);
  const profilBul = (proje) => k.profiller.find((p) => p.proje === proje);
  function profilAl(proje) {
    let p = profilBul(proje);
    if (!p) {
      p = { proje, kullanici: '', ad: '', kategori: '', bio: '', link: '', takipci: '', takip: '', foto: null, oneCikanlar: [], izgara: [], hikayeler: [], eklendi: simdi(), guncellendi: simdi() };
      k.profiller.push(p);
    }
    // Story sırası sonradan geldi: { id, kaynak, eklendi } — dizideki sıra paylaşım sırasıdır.
    p.hikayeler ||= [];
    return p;
  }
  function kaynakGecerli(kay, proje) {
    if (!kay || typeof kay !== 'object') return null;
    const id = String(kay.id || '');
    if (kay.tur === 'cikti') {
      const c = ciktiBul(id);
      return c && c.proje === proje && !c.silindi && c.medya.some((x) => IG_TIP.has(x.tip)) ? { tur: 'cikti', id } : null;
    }
    if (kay.tur === 'dosya') {
      const d = bul(id);
      return d && d.proje === proje && !d.silindi && IG_TIP.has(d.tip) ? { tur: 'dosya', id } : null;
    }
    return null;
  }
  // Kaynağın küçük görseli: çıktıda istenen dosya (medya) ya da ilk görsel/video; kasada dosyanın kendisi.
  function kaynakKucuk(kay) {
    let md = null;
    if (kay?.tur === 'cikti') {
      const c = ciktiBul(String(kay.id || ''));
      md = c && (c.medya.find((x) => x.id === kay.medya) || c.medya.find((x) => IG_TIP.has(x.tip)));
    } else if (kay?.tur === 'dosya') md = bul(String(kay.id || ''));
    return md?.kucuk && IG_TIP.has(md.tip) ? md.kucuk : null;
  }
  async function gorselKaynaktan(kay) {
    const kaynak = kaynakKucuk(kay);
    if (!kaynak || !existsSync(path.join(MEDYA, kaynak))) throw new Error('Bu içeriğin görseli yok; görsel ya da video seç');
    const id = kimlik();
    await copyFile(path.join(MEDYA, kaynak), path.join(KUCUK, id + '.jpg'));
    return { id, dosya: 'kucuk/' + id + '.jpg' };
  }
  async function gorselYuklemeden(req, u) {
    const ad = adTemiz(u.searchParams.get('ad'));
    const uz = path.extname(ad).toLowerCase();
    if (!IG_TIP.has(UZANTI[uz]?.[0])) throw new Error(`${ad || 'Dosya'}: yalnız görsel ya da video kullanılır`);
    const id = kimlik();
    const gecici = path.join(MEDYA, id + '-ham' + uz);
    const kucuk = path.join(KUCUK, id + '.jpg');
    await akisYaz(req, gecici, ad);
    try {
      await onizlemeUret({ kaynak: gecici, tip: UZANTI[uz][0], kucuk, ad });
    } finally {
      await unlink(gecici).catch(() => {});
    }
    if (!existsSync(kucuk)) throw new Error(`${ad}: görsel okunamadı`);
    return { id, dosya: 'kucuk/' + id + '.jpg' };
  }
  // PUT: gövde dosyanın kendisi · POST: { kaynak: { tur, id, medya? } } (soldaki listeden sürüklenen)
  async function gorselAl(req, u, yontem) {
    if (yontem === 'PUT') return gorselYuklemeden(req, u);
    return gorselKaynaktan((await govdeOku(req)).kaynak);
  }
  const gorselSil = async (g) => {
    if (g?.dosya) await unlink(path.join(MEDYA, g.dosya)).catch(() => {});
  };
  function aciklamaYaz(o, metin) {
    const c = o.kaynak.tur === 'cikti' ? ciktiBul(o.kaynak.id) : null;
    if (c) {
      c.aciklama = String(metin).slice(0, 5000);
      c.guncellendi = simdi();
    } else o.aciklama = String(metin).slice(0, 2200);
  }
  const siraUygula = (liste, idler) => {
    const sira = idler.map((id) => liste.find((x) => x.id === id)).filter(Boolean);
    return [...new Set(sira), ...liste.filter((x) => !sira.includes(x))];
  };
  // Kalıcı silinen kaynağın gönderisi ızgaradan düşer (çöpe taşınanlar bekler, geri alınınca döner).
  function profilBuda() {
    for (const p of k.profiller) {
      const kalan = p.izgara.filter((o) => (o.kaynak.tur === 'cikti' ? ciktiBul(o.kaynak.id) : bul(o.kaynak.id)));
      for (const o of p.izgara) if (!kalan.includes(o)) gorselSil(o.kapak);
      p.izgara = kalan;
      if (p.hikayeler) p.hikayeler = p.hikayeler.filter((o) => (o.kaynak.tur === 'cikti' ? ciktiBul(o.kaynak.id) : bul(o.kaynak.id)));
    }
  }

  async function profilYonlendir(req, res, u, proje, alt, yontem) {
    const p = profilAl(proje);
    let m;
    const bitti = (ek = {}) => {
      p.guncellendi = simdi();
      kaydet();
      return json(res, 200, { profil: p, ...ek });
    };
    const hataYaz = (e) => (!res.headersSent && !res.destroyed ? json(res, 400, { hata: String(e.message || e) }) : undefined);
    const gorselIs = async (nesne, alan) => {
      if (yontem === 'DELETE') {
        await gorselSil(nesne[alan]);
        nesne[alan] = null;
        return bitti();
      }
      if (yontem !== 'PUT' && yontem !== 'POST') return json(res, 405, { hata: 'Desteklenmeyen işlem' });
      let g;
      try {
        g = await gorselAl(req, u, yontem);
      } catch (e) {
        return hataYaz(e);
      }
      await gorselSil(nesne[alan]);
      nesne[alan] = g;
      return bitti();
    };

    if (!alt && yontem === 'GET') return json(res, 200, { profil: p });
    if (!alt && yontem === 'PATCH') {
      const g = await govdeOku(req);
      for (const [alan, n] of [['ad', 64], ['kategori', 60], ['link', 300], ['takipci', 20], ['takip', 20]]) {
        if (typeof g[alan] === 'string') p[alan] = g[alan].replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
      }
      // Instagram kullanıcı adı: küçük harf, rakam, nokta, alt çizgi.
      if (typeof g.kullanici === 'string') p.kullanici = g.kullanici.trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 30);
      if (typeof g.bio === 'string') p.bio = g.bio.replace(/\r/g, '').slice(0, 300);
      if (Array.isArray(g.izgaraSira)) p.izgara = siraUygula(p.izgara, g.izgaraSira);
      if (Array.isArray(g.oneCikanSira)) p.oneCikanlar = siraUygula(p.oneCikanlar, g.oneCikanSira);
      if (Array.isArray(g.hikayeSira)) p.hikayeler = siraUygula(p.hikayeler, g.hikayeSira);
      return bitti();
    }
    if (alt === '/foto') return gorselIs(p, 'foto');

    // Izgaraya ekleme. POST: { kaynak, konum?, aciklama? } · PUT ?ad=&konum=&aciklama= : gövde dosyanın kendisi;
    // dosya önce Paylaşım Masası'na "paylaşım öncesi" çıktısı olur, sonra ızgaraya girer.
    if (alt === '/izgara' && (yontem === 'POST' || yontem === 'PUT')) {
      let kaynak;
      let aciklama = null;
      let konum;
      let yeniCikti = null;
      if (yontem === 'PUT') {
        const ad = adTemiz(u.searchParams.get('ad'));
        if (!IG_TIP.has(UZANTI[path.extname(ad).toLowerCase()]?.[0])) return json(res, 400, { hata: `${ad || 'Dosya'}: Instagram'a yalnız görsel ya da video eklenir` });
        yeniCikti = ciktiYeni(proje, 'hazir');
        try {
          await ciktiyaDosya(req, yeniCikti, ad);
        } catch (e) {
          return hataYaz(e);
        }
        k.ciktilar.unshift(yeniCikti);
        kaynak = { tur: 'cikti', id: yeniCikti.id };
        if (u.searchParams.has('aciklama')) aciklama = u.searchParams.get('aciklama');
        konum = u.searchParams.has('konum') ? Number(u.searchParams.get('konum')) : 0;
      } else {
        const g = await govdeOku(req);
        kaynak = kaynakGecerli(g.kaynak, proje);
        if (!kaynak) return json(res, 400, { hata: 'Bu içerik bu markada yok ya da silinmiş (yalnız görsel ve video eklenir)' });
        if (typeof g.aciklama === 'string') aciklama = g.aciklama;
        konum = g.konum == null ? 0 : Number(g.konum);
      }
      if (p.izgara.some((x) => x.kaynak.tur === kaynak.tur && x.kaynak.id === kaynak.id)) return json(res, 400, { hata: 'Bu içerik profilde zaten var' });
      const o = { id: kimlik(), kaynak, aciklama: '', kapak: null, eklendi: simdi() };
      if (aciklama !== null) aciklamaYaz(o, aciklama);
      const i = Number.isInteger(konum) && konum >= 0 ? Math.min(konum, p.izgara.length) : 0;
      p.izgara.splice(i, 0, o);
      return bitti({ gonderi: o, cikti: yeniCikti || (kaynak.tur === 'cikti' ? ciktiBul(kaynak.id) : null) });
    }
    if ((m = alt.match(/^\/izgara\/([\w-]+)(\/kapak)?$/))) {
      const o = p.izgara.find((x) => x.id === m[1]);
      if (!o) return json(res, 404, { hata: 'Gönderi yok' });
      if (m[2]) return gorselIs(o, 'kapak');
      if (yontem === 'PATCH') {
        const g = await govdeOku(req);
        if (typeof g.aciklama === 'string') aciklamaYaz(o, g.aciklama);
        if (Number.isInteger(g.konum)) {
          p.izgara = p.izgara.filter((x) => x !== o);
          p.izgara.splice(Math.max(0, Math.min(g.konum, p.izgara.length)), 0, o);
        }
        return bitti({ cikti: o.kaynak.tur === 'cikti' ? ciktiBul(o.kaynak.id) : null });
      }
      // Profilden kaldırmak kaynağı silmez; çıktı ve kasa dosyası yerinde kalır.
      if (yontem === 'DELETE') {
        await gorselSil(o.kapak);
        p.izgara = p.izgara.filter((x) => x !== o);
        return bitti();
      }
    }

    // Story sırası. POST: { kaynak, konum? } · PUT ?ad=&konum= : dosya → Paylaşım Masası'nda "story" çıktısı + sıraya.
    // konum verilmezse sona eklenir (sıradaki en son story).
    if (alt === '/hikaye' && (yontem === 'POST' || yontem === 'PUT')) {
      let kaynak;
      let konum;
      let yeniCikti = null;
      if (yontem === 'PUT') {
        const ad = adTemiz(u.searchParams.get('ad'));
        if (!IG_TIP.has(UZANTI[path.extname(ad).toLowerCase()]?.[0])) return json(res, 400, { hata: `${ad || 'Dosya'}: story için yalnız görsel ya da video eklenir` });
        yeniCikti = ciktiYeni(proje, 'hazir', 'story');
        try {
          await ciktiyaDosya(req, yeniCikti, ad);
        } catch (e) {
          return hataYaz(e);
        }
        k.ciktilar.unshift(yeniCikti);
        kaynak = { tur: 'cikti', id: yeniCikti.id };
        konum = u.searchParams.has('konum') ? Number(u.searchParams.get('konum')) : null;
      } else {
        const g = await govdeOku(req);
        kaynak = kaynakGecerli(g.kaynak, proje);
        if (!kaynak) return json(res, 400, { hata: 'Bu içerik bu markada yok ya da silinmiş (yalnız görsel ve video eklenir)' });
        konum = g.konum == null ? null : Number(g.konum);
      }
      if (p.hikayeler.some((x) => x.kaynak.tur === kaynak.tur && x.kaynak.id === kaynak.id)) return json(res, 400, { hata: 'Bu içerik story sırasında zaten var' });
      const o = { id: kimlik(), kaynak, eklendi: simdi() };
      const i = Number.isInteger(konum) && konum >= 0 ? Math.min(konum, p.hikayeler.length) : p.hikayeler.length;
      p.hikayeler.splice(i, 0, o);
      return bitti({ hikaye: o, cikti: yeniCikti || (kaynak.tur === 'cikti' ? ciktiBul(kaynak.id) : null) });
    }
    if ((m = alt.match(/^\/hikaye\/([\w-]+)$/)) && yontem === 'DELETE') {
      if (!p.hikayeler.some((x) => x.id === m[1])) return json(res, 404, { hata: 'Story yok' });
      p.hikayeler = p.hikayeler.filter((x) => x.id !== m[1]);
      return bitti();
    }

    // Öne çıkan hikâyeler: { ad, kaynak? } · kapak PUT (dosya) / POST ({ kaynak }) / DELETE
    if (alt === '/one-cikan' && yontem === 'POST') {
      const g = await govdeOku(req);
      const h = { id: kimlik(), ad: adTemiz(g.ad, 30) || 'Öne çıkan', kapak: null };
      if (g.kaynak) {
        try {
          h.kapak = await gorselKaynaktan(g.kaynak);
        } catch (e) {
          return hataYaz(e);
        }
      }
      p.oneCikanlar.push(h);
      return bitti({ oneCikan: h });
    }
    if ((m = alt.match(/^\/one-cikan\/([\w-]+)(\/kapak)?$/))) {
      const h = p.oneCikanlar.find((x) => x.id === m[1]);
      if (!h) return json(res, 404, { hata: 'Öne çıkan yok' });
      if (m[2]) return gorselIs(h, 'kapak');
      if (yontem === 'PATCH') {
        const g = await govdeOku(req);
        if (typeof g.ad === 'string') h.ad = adTemiz(g.ad, 30) || h.ad;
        return bitti();
      }
      if (yontem === 'DELETE') {
        await gorselSil(h.kapak);
        p.oneCikanlar = p.oneCikanlar.filter((x) => x !== h);
        return bitti();
      }
    }
    return json(res, 404, { hata: 'Bulunamadı' });
  }


  async function dosyaSil(d) {
    for (const f of [d.dosya, d.kucuk, d.goruntu].filter(Boolean)) await unlink(path.join(MEDYA, f)).catch(() => {});
  }

  async function medyaGonder(req, res, goreli, indir) {
    const tam = path.resolve(MEDYA, '.' + path.posix.normalize('/' + goreli));
    if (!tam.startsWith(MEDYA + path.sep)) return json(res, 403, { hata: 'Yasak' });
    return dosyaAkit(req, res, tam, { indirAd: indir, json });
  }

  async function yonlendir(req, res, u, yol, yontem) {
    let m;
    if ((m = yol.match(/^\/kasa-paket\/([\w-]{16,40})$/)) && yontem === 'GET') return paketGonder(res, m[1]);
    if (yol.startsWith('/kasa-medya/') && yontem === 'GET') {
      const goreli = yol.slice(12);
      const d = k.dosyalar.find((x) => x.dosya === goreli) || k.ciktilar.flatMap((c) => c.medya).find((x) => x.dosya === goreli);
      return medyaGonder(req, res, goreli, u.searchParams.has('indir') && d ? d.ad : null);
    }
    const y = yol.slice('/api/kasa'.length) || '/';

    if (y === '/' && yontem === 'GET') return json(res, 200, { dosyalar: k.dosyalar, klasorler: k.klasorler, ciktilar: k.ciktilar, profiller: k.profiller });

    // ---------- Paylaşım Simülasyonu (markanın Instagram profili) ----------
    if ((m = y.match(/^\/profil\/([\w-]+)(\/.*)?$/))) {
      if (!projeVar(m[1])) return json(res, 404, { hata: 'Marka bulunamadı' });
      return profilYonlendir(req, res, u, m[1], m[2] || '', yontem);
    }

    // ---------- Paylaşım Masası (çıktılar) ----------
    if (y === '/cikti' && yontem === 'POST') {
      const g = await govdeOku(req);
      const proje = String(g.proje || '');
      if (!projeVar(proje)) return json(res, 400, { hata: 'Önce bir marka seç' });
      const c = ciktiYeni(proje, g.durum, g.bicim);
      c.baslik = adTemiz(g.baslik, 160);
      k.ciktilar.unshift(c);
      kaydet();
      return json(res, 200, { cikti: c });
    }
    if ((m = y.match(/^\/cikti\/([\w-]+)\/medya$/)) && yontem === 'PUT') {
      const c = ciktiBul(m[1]);
      if (!c) return json(res, 404, { hata: 'Çıktı yok' });
      try {
        await ciktiyaDosya(req, c, adTemiz(u.searchParams.get('ad')));
      } catch (e) {
        if (!res.headersSent && !res.destroyed) return json(res, 400, { hata: String(e.message || e) });
        return;
      }
      kaydet();
      return json(res, 200, { cikti: c });
    }
    if ((m = y.match(/^\/cikti\/([\w-]+)\/medya\/([\w-]+)$/)) && yontem === 'DELETE') {
      const c = ciktiBul(m[1]);
      const md = c?.medya.find((x) => x.id === m[2]);
      if (!md) return json(res, 404, { hata: 'Dosya yok' });
      await dosyaSil(md);
      c.medya = c.medya.filter((x) => x.id !== md.id);
      if (!c.bicimElle) c.bicim = bicimTahmin(c);
      c.guncellendi = simdi();
      kaydet();
      return json(res, 200, { cikti: c });
    }
    if ((m = y.match(/^\/cikti\/([\w-]+)$/))) {
      const c = ciktiBul(m[1]);
      if (!c) return json(res, 404, { hata: 'Çıktı yok' });
      if (yontem === 'PATCH') {
        const g = await govdeOku(req);
        if (typeof g.baslik === 'string') c.baslik = adTemiz(g.baslik, 160);
        if (typeof g.proje === 'string' && projeVar(g.proje)) c.proje = g.proje;
        if (CIKTI_BICIM.includes(g.bicim)) {
          c.bicim = g.bicim;
          c.bicimElle = true;
        }
        if (Array.isArray(g.kanallar)) c.kanallar = [...new Set(g.kanallar.filter((x) => KANALLAR.includes(x)))];
        if (typeof g.aciklama === 'string') c.aciklama = g.aciklama.slice(0, 5000);
        if (typeof g.not === 'string') c.not = g.not.slice(0, 4000);
        if (typeof g.link === 'string') c.link = /^https?:\/\//i.test(g.link.trim()) || !g.link.trim() ? g.link.trim().slice(0, 600) : c.link;
        for (const alan of ['planTarih', 'paylasimTarih']) {
          if (!(alan in g)) continue;
          const t = tarihAl(g[alan]);
          if (t === undefined) return json(res, 400, { hata: 'Tarih okunamadı' });
          c[alan] = t;
        }
        if (CIKTI_DURUM.includes(g.durum)) {
          c.durum = g.durum;
          // Paylaşıldı denince tarihi yoksa şimdi yazılır; geri alınınca paylaşım tarihi kalır (kayıt amaçlı).
          if (g.durum === 'paylasildi' && !c.paylasimTarih) c.paylasimTarih = simdi();
        }
        if (Array.isArray(g.medyaSira)) {
          const sira = g.medyaSira.map((id) => c.medya.find((x) => x.id === id)).filter(Boolean);
          if (sira.length === c.medya.length) c.medya = sira;
        }
        if (typeof g.silindi === 'boolean') {
          c.silindi = g.silindi;
          c.silindiZaman = g.silindi ? simdi() : null;
        }
        c.guncellendi = simdi();
        kaydet();
        return json(res, 200, { cikti: c });
      }
      if (yontem === 'DELETE') {
        if (!c.silindi) return json(res, 400, { hata: 'Önce silinenlere taşınmalı' });
        for (const md of c.medya) await dosyaSil(md);
        k.ciktilar = k.ciktilar.filter((x) => x.id !== c.id);
        profilBuda();
        kaydet();
        return json(res, 200, { tamam: true });
      }
    }

    // ---------- Klasörler (markanın içinde, iç içe) ----------
    if (y === '/klasor' && yontem === 'POST') {
      const g = await govdeOku(req);
      const proje = String(g.proje || '');
      if (!projeVar(proje)) return json(res, 400, { hata: 'Önce bir marka seç' });
      const ad = adTemiz(g.ad, 80);
      if (!ad) return json(res, 400, { hata: 'Klasör adı boş' });
      const ust = g.ust ? klasorGecerli(g.ust, proje) : null;
      if (g.ust && !ust) return json(res, 400, { hata: 'Üst klasör bulunamadı' });
      if (kardesAdVar(proje, ust, ad)) return json(res, 400, { hata: `Burada “${ad}” adlı bir klasör zaten var` });
      const x = { id: kimlik(), proje, ust, ad, eklendi: simdi(), guncellendi: simdi() };
      k.klasorler.push(x);
      kaydet();
      return json(res, 200, { klasor: x });
    }
    if ((m = y.match(/^\/klasor\/([\w-]+)$/))) {
      const x = klasorBul(m[1]);
      if (!x) return json(res, 404, { hata: 'Klasör yok' });
      if (yontem === 'PATCH') {
        const g = await govdeOku(req);
        if (typeof g.ad === 'string') {
          const ad = adTemiz(g.ad, 80);
          if (!ad) return json(res, 400, { hata: 'Klasör adı boş' });
          if (kardesAdVar(x.proje, x.ust, ad, x.id)) return json(res, 400, { hata: `Burada “${ad}” adlı bir klasör zaten var` });
          x.ad = ad;
        }
        if ('ust' in g) {
          const ust = g.ust ? klasorGecerli(g.ust, x.proje) : null;
          if (g.ust && !ust) return json(res, 400, { hata: 'Hedef klasör bulunamadı' });
          if (ust === x.id || altKlasorler(x.id).some((a) => a.id === ust)) return json(res, 400, { hata: 'Klasör kendi içine taşınamaz' });
          if (kardesAdVar(x.proje, ust, x.ad, x.id)) return json(res, 400, { hata: `Hedefte “${x.ad}” adlı bir klasör zaten var` });
          x.ust = ust;
        }
        x.guncellendi = simdi();
        kaydet();
        return json(res, 200, { klasor: x });
      }
      // Klasör silinince içindekiler silinmez: dosyalar ve alt klasörler bir üst klasöre çıkar.
      if (yontem === 'DELETE') {
        for (const d of k.dosyalar) if (d.klasor === x.id) d.klasor = x.ust || null;
        for (const a of k.klasorler) if (a.ust === x.id) a.ust = x.ust || null;
        // Üste çıkan alt klasörün adı orada varsa ayırt edilir.
        for (const a of k.klasorler.filter((a) => a.ust === (x.ust || null) && a.proje === x.proje && a.id !== x.id)) {
          let ad = a.ad;
          for (let i = 2; kardesAdVar(a.proje, a.ust, ad, a.id); i++) ad = `${a.ad} (${i})`;
          a.ad = ad;
        }
        k.klasorler = k.klasorler.filter((a) => a.id !== x.id);
        kaydet();
        return json(res, 200, { dosyalar: k.dosyalar, klasorler: k.klasorler });
      }
    }

    // ---------- Toplu işlem (seçilenler) ----------
    if (y === '/toplu' && yontem === 'POST') {
      const g = await govdeOku(req, 5e6);
      const dosyalar = (Array.isArray(g.dosyalar) ? g.dosyalar : []).map(bul).filter(Boolean);
      const klasorler = (Array.isArray(g.klasorler) ? g.klasorler : []).map(klasorBul).filter(Boolean);
      const is = String(g.is || '');
      if (is === 'tasi') {
        for (const d of dosyalar) d.klasor = klasorGecerli(g.hedef, d.proje);
        for (const x of klasorler) {
          const ust = klasorGecerli(g.hedef, x.proje);
          if (ust === x.id || altKlasorler(x.id).some((a) => a.id === ust)) return json(res, 400, { hata: `“${x.ad}” kendi içine taşınamaz` });
          if (kardesAdVar(x.proje, ust, x.ad, x.id)) return json(res, 400, { hata: `Hedefte “${x.ad}” adlı bir klasör zaten var` });
          x.ust = ust;
        }
      } else if (is === 'sinif' && SINIFLAR.includes(g.sinif)) {
        for (const d of dosyalar) d.sinif = g.sinif;
      } else if (is === 'sil' || is === 'geri') {
        for (const d of dosyalar) {
          d.silindi = is === 'sil';
          d.silindiZaman = is === 'sil' ? simdi() : null;
        }
      } else if (is === 'kalici') {
        const gidecek = dosyalar.filter((d) => d.silindi);
        for (const d of gidecek) await dosyaSil(d);
        const idler = new Set(gidecek.map((d) => d.id));
        k.dosyalar = k.dosyalar.filter((d) => !idler.has(d.id));
        profilBuda();
      } else return json(res, 400, { hata: 'Bilinmeyen işlem' });
      for (const d of dosyalar) d.guncellendi = simdi();
      kaydet();
      return json(res, 200, { dosyalar: k.dosyalar, klasorler: k.klasorler });
    }

    // İndirme paketi: önce içerik belirlenir, sonra tarayıcı /kasa-paket/<jeton> adresinden ZIP'i alır (10 dakika geçerli).
    if (y === '/paket' && yontem === 'POST') {
      const g = await govdeOku(req, 5e6);
      const ogeler = paketHazirla(Array.isArray(g.dosyalar) ? g.dosyalar : [], Array.isArray(g.klasorler) ? g.klasorler : [], Array.isArray(g.ciktilar) ? g.ciktilar : []);
      if (!ogeler.length) return json(res, 400, { hata: 'İndirilecek dosya yok (seçilen klasörler boş)' });
      const jeton = kimlik(24);
      const ad = adTemiz(g.ad, 100) || 'Marka Kasası';
      paketler.set(jeton, { ogeler, ad, zaman: Date.now() });
      for (const [j, v] of paketler) if (Date.now() - v.zaman > 600_000) paketler.delete(j);
      return json(res, 200, { url: '/kasa-paket/' + jeton, adet: ogeler.length });
    }

    // Yükleme: gövde dosyanın kendisidir (JSON değil). Önce geçici ada yazılır, bitince yerine konur.
    if (y === '/yukle' && yontem === 'PUT') {
      const ad = String(u.searchParams.get('ad') || '').replace(/[\\/\u0000-\u001f]/g, '').trim().slice(0, 160);
      const uz = path.extname(ad).toLowerCase();
      const tur = UZANTI[uz];
      if (!tur) return json(res, 400, { hata: `${ad || 'Dosya'}: ${TUR_HATASI}` });
      const proje = String(u.searchParams.get('proje') || '');
      if (!projeVar(proje)) return json(res, 400, { hata: 'Önce bir marka seç' });
      const sinif = SINIFLAR.includes(u.searchParams.get('sinif')) ? u.searchParams.get('sinif') : 'ham';
      const klasor = klasorGecerli(u.searchParams.get('klasor'), proje);
      if (Number(req.headers['content-length'] || 0) > SINIR) return json(res, 400, { hata: `${ad}: dosya çok büyük (en çok 20 GB)` });
      const id = kimlik();
      const dosya = id + (uz === '.jpeg' ? '.jpg' : uz);
      const hedef = path.join(MEDYA, dosya);
      const gecici = hedef + '.yukleniyor';
      let boyut = 0;
      try {
        await new Promise((coz, reddet) => {
          const ak = createWriteStream(gecici);
          req.on('data', (p) => {
            boyut += p.length;
            if (boyut > SINIR) {
              req.destroy();
              ak.destroy();
              reddet(new Error(`${ad}: dosya çok büyük (en çok 20 GB)`));
            }
          });
          req.pipe(ak);
          ak.on('finish', coz);
          ak.on('error', reddet);
          req.on('error', reddet);
          req.on('aborted', () => reddet(new Error('Yükleme yarıda kesildi')));
        });
        if (!boyut) throw new Error(`${ad}: boş dosya`);
        await rename(gecici, hedef);
      } catch (e) {
        await unlink(gecici).catch(() => {});
        if (!res.headersSent && !res.destroyed) return json(res, 400, { hata: String(e.message || e) });
        return;
      }
      const d = {
        id, proje, klasor, sinif, tip: tur[0], ad, dosya, mime: tur[1], boyut,
        en: null, boy: null, sure: null, kucuk: null, goruntu: null, not: '',
        silindi: false, silindiZaman: null, eklendi: simdi(), guncellendi: simdi(),
      };
      await hazirla(d);
      k.dosyalar.unshift(d);
      kaydet();
      return json(res, 200, { dosya: d });
    }

    if ((m = y.match(/^\/([\w-]+)$/))) {
      const d = bul(m[1]);
      if (!d) return json(res, 404, { hata: 'Dosya yok' });
      if (yontem === 'PATCH') {
        const g = await govdeOku(req);
        if (typeof g.ad === 'string' && g.ad.trim()) d.ad = g.ad.replace(/[\\/\u0000-\u001f]/g, '').trim().slice(0, 160);
        if (typeof g.not === 'string') d.not = g.not.slice(0, 4000);
        if (SINIFLAR.includes(g.sinif)) d.sinif = g.sinif;
        if (typeof g.proje === 'string' && projeVar(g.proje) && g.proje !== d.proje) {
          d.proje = g.proje;
          d.klasor = null; // başka markaya geçen dosya o markanın ana klasörüne düşer
        }
        if ('klasor' in g) d.klasor = klasorGecerli(g.klasor, d.proje);
        if (typeof g.silindi === 'boolean') {
          d.silindi = g.silindi;
          d.silindiZaman = g.silindi ? simdi() : null;
        }
        d.guncellendi = simdi();
        kaydet();
        return json(res, 200, { dosya: d });
      }
      if (yontem === 'DELETE') {
        if (!d.silindi) return json(res, 400, { hata: 'Önce silinenlere taşınmalı' });
        await dosyaSil(d);
        k.dosyalar = k.dosyalar.filter((x) => x.id !== d.id);
        profilBuda();
        kaydet();
        return json(res, 200, { tamam: true });
      }
    }
    if ((m = y.match(/^\/([\w-]+)\/yenile$/)) && yontem === 'POST') {
      const d = bul(m[1]);
      if (!d) return json(res, 404, { hata: 'Dosya yok' });
      await hazirla(d);
      kaydet();
      return json(res, 200, { dosya: d });
    }
    return json(res, 404, { hata: 'Bulunamadı' });
  }

  const markaAdi = (proje) => projeler().find((p) => p.id === proje)?.ad || 'Marka';

  // ---------- Referans kodu (havuz://kasa|cikti/<id>) ----------
  // Claude'a yapıştırılan kodun karşılığı: başlık, bağlam ve dosyanın bilgisayardaki yeri (yalnız yerelde).
  const medyaBilgi = (x, yerel) => ({
    ad: x.ad, tip: x.tip, mime: x.mime, boyut: x.boyut, en: x.en || null, boy: x.boy || null, sure: x.sure || null,
    ...(yerel ? {
      yol: path.join(MEDYA, x.dosya),
      // HEIC gibi tarayıcının açamadığı görselin JPEG kopyası; video ve PDF'in küçük görseli
      goruntu: x.goruntu ? path.join(MEDYA, x.goruntu) : null,
      onizleme: x.kucuk ? path.join(MEDYA, x.kucuk) : null,
    } : {}),
  });
  function refBul(tur, id, { yerel = false } = {}) {
    if (tur === 'kasa') {
      const d = bul(id);
      if (!d) return null;
      const yol = d.klasor ? (() => {
        const p2 = [];
        for (let x = klasorBul(d.klasor); x; x = x.ust ? klasorBul(x.ust) : null) p2.unshift(x.ad);
        return p2.join(' / ');
      })() : '';
      return { tur: 'Marka Kasası dosyası', baslik: d.ad, marka: d.proje ? markaAdi(d.proje) : 'Markasız', bilgi: { Bölüm: d.sinif === 'ham' ? 'Ham' : 'Düzenlenmiş', Klasör: yol || 'Ana klasör', Not: d.not || '' }, silindi: !!d.silindi, dosyalar: [medyaBilgi(d, yerel)] };
    }
    if (tur === 'cikti') {
      const c = ciktiBul(id);
      if (!c) return null;
      return { tur: 'Paylaşım Masası çıktısı', baslik: c.baslik || 'Adsız çıktı', marka: c.proje ? markaAdi(c.proje) : 'Markasız',
        bilgi: { Biçim: c.bicim || '', Durum: { hazir: 'Paylaşım öncesi', planli: 'Planlandı', paylasildi: 'Paylaşıldı' }[c.durum] || c.durum, Kanallar: (c.kanallar || []).join(', '), 'Plan tarihi': c.planTarih || '', Bağlantı: c.link || '', Not: c.not || '' },
        metin: c.aciklama || '', metinAd: 'Açıklama', silindi: !!c.silindi, dosyalar: c.medya.map((x) => medyaBilgi(x, yerel)) };
    }
    return null;
  }

  return {
    yonlendir,
    refBul,
    // Marka (proje) silinince dosyalar silinmez; markasız kalır, kasada "Markasız" altında görünür.
    projeSilindi(id) {
      let n = 0;
      for (const d of k.dosyalar) if (d.proje === id) {
        d.proje = '';
        d.klasor = null;
        n++;
      }
      const once = k.klasorler.length;
      k.klasorler = k.klasorler.filter((x) => x.proje !== id);
      n += once - k.klasorler.length;
      for (const c of k.ciktilar) if (c.proje === id) {
        c.proje = '';
        n++;
      }
      // Markanın simülasyon profili de markasız kalır (görselleri silinmez).
      for (const p of k.profiller) if (p.proje === id) {
        p.proje = '';
        n++;
      }
      if (n) kaydet();
    },
    async kapat() {
      clearTimeout(zaman);
      await zincir;
      await kaydetHemen().catch(() => {});
    },
  };
}

// ---------- ZIP (sıkıştırmasız, akışla) ----------
// Görsel/video zaten sıkışıktır; dosyalar olduğu gibi eklenir, diske ara kopya yazılmaz.
// Adlar UTF-8 olarak işaretlenir (Türkçe harfler Windows'ta da doğru açılır); 4 GB üstü dosya ve arşiv için ZIP64.
const B32 = 0xffffffff;
function dosTarih(t) {
  const d = new Date(t);
  const yil = Math.max(1980, d.getFullYear());
  return {
    saat: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    gun: ((yil - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}
export async function zipYaz(res, ogeler) {
  let ofs = 0;
  const merkez = [];
  const yaz = (buf) => new Promise((coz, reddet) => {
    if (res.destroyed) return reddet(new Error('iptal'));
    ofs += buf.length;
    if (res.write(buf)) return coz();
    const bitti = () => { res.off('close', kapandi); coz(); };
    const kapandi = () => { res.off('drain', bitti); reddet(new Error('iptal')); };
    res.once('drain', bitti);
    res.once('close', kapandi);
  });
  for (const o of ogeler) {
    const st = await stat(o.kaynak);
    const boy = st.size;
    const ad = Buffer.from(o.yol, 'utf8');
    const { saat, gun } = dosTarih(st.mtimeMs);
    const buyuk = boy >= B32;
    const basOfs = ofs;
    const yerelEk = buyuk ? Buffer.alloc(20) : Buffer.alloc(0);
    if (buyuk) {
      yerelEk.writeUInt16LE(1, 0);
      yerelEk.writeUInt16LE(16, 2);
      yerelEk.writeBigUInt64LE(BigInt(boy), 4);
      yerelEk.writeBigUInt64LE(BigInt(boy), 12);
    }
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(buyuk ? 45 : 20, 4);
    lh.writeUInt16LE(0x0808, 6); // 3: boyut/CRC sonda · 11: UTF-8 ad
    lh.writeUInt16LE(0, 8); // saklama (sıkıştırmasız)
    lh.writeUInt16LE(saat, 10);
    lh.writeUInt16LE(gun, 12);
    lh.writeUInt32LE(0, 14);
    lh.writeUInt32LE(buyuk ? B32 : boy, 18);
    lh.writeUInt32LE(buyuk ? B32 : boy, 22);
    lh.writeUInt16LE(ad.length, 26);
    lh.writeUInt16LE(yerelEk.length, 28);
    await yaz(Buffer.concat([lh, ad, yerelEk]));
    let crc = 0;
    let okunan = 0;
    for await (const parca of createReadStream(o.kaynak)) {
      crc = crc32(parca, crc);
      okunan += parca.length;
      await yaz(parca);
    }
    if (okunan !== boy) throw new Error(`${o.yol} okunurken boyut değişti`);
    const tanim = Buffer.alloc(buyuk ? 24 : 16);
    tanim.writeUInt32LE(0x08074b50, 0);
    tanim.writeUInt32LE(crc >>> 0, 4);
    if (buyuk) {
      tanim.writeBigUInt64LE(BigInt(boy), 8);
      tanim.writeBigUInt64LE(BigInt(boy), 16);
    } else {
      tanim.writeUInt32LE(boy, 8);
      tanim.writeUInt32LE(boy, 12);
    }
    await yaz(tanim);
    merkez.push({ ad, boy, crc: crc >>> 0, saat, gun, ofs: basOfs });
  }
  const mdBas = ofs;
  for (const m of merkez) {
    const ek64 = [];
    if (m.boy >= B32) ek64.push(m.boy, m.boy);
    if (m.ofs >= B32) ek64.push(m.ofs);
    const ek = ek64.length ? Buffer.alloc(4 + ek64.length * 8) : Buffer.alloc(0);
    if (ek64.length) {
      ek.writeUInt16LE(1, 0);
      ek.writeUInt16LE(ek64.length * 8, 2);
      ek64.forEach((v, i) => ek.writeBigUInt64LE(BigInt(v), 4 + i * 8));
    }
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE((3 << 8) | 45, 4); // Unix, sürüm 4.5
    ch.writeUInt16LE(ek64.length ? 45 : 20, 6);
    ch.writeUInt16LE(0x0808, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(m.saat, 12);
    ch.writeUInt16LE(m.gun, 14);
    ch.writeUInt32LE(m.crc, 16);
    ch.writeUInt32LE(m.boy >= B32 ? B32 : m.boy, 20);
    ch.writeUInt32LE(m.boy >= B32 ? B32 : m.boy, 24);
    ch.writeUInt16LE(m.ad.length, 28);
    ch.writeUInt16LE(ek.length, 30);
    ch.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    ch.writeUInt32LE(m.ofs >= B32 ? B32 : m.ofs, 42);
    await yaz(Buffer.concat([ch, m.ad, ek]));
  }
  const mdBoy = ofs - mdBas;
  const adet = merkez.length;
  if (adet >= 0xffff || mdBas >= B32 || mdBoy >= B32) {
    const z64Ofs = ofs;
    const e64 = Buffer.alloc(56);
    e64.writeUInt32LE(0x06064b50, 0);
    e64.writeBigUInt64LE(44n, 4);
    e64.writeUInt16LE((3 << 8) | 45, 12);
    e64.writeUInt16LE(45, 14);
    e64.writeBigUInt64LE(BigInt(adet), 24);
    e64.writeBigUInt64LE(BigInt(adet), 32);
    e64.writeBigUInt64LE(BigInt(mdBoy), 40);
    e64.writeBigUInt64LE(BigInt(mdBas), 48);
    const yer = Buffer.alloc(20);
    yer.writeUInt32LE(0x07064b50, 0);
    yer.writeBigUInt64LE(BigInt(z64Ofs), 8);
    yer.writeUInt32LE(1, 16);
    await yaz(Buffer.concat([e64, yer]));
  }
  const son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0);
  son.writeUInt16LE(Math.min(adet, 0xffff), 8);
  son.writeUInt16LE(Math.min(adet, 0xffff), 10);
  son.writeUInt32LE(Math.min(mdBoy, B32), 12);
  son.writeUInt32LE(Math.min(mdBas, B32), 16);
  await yaz(son);
}
