// Havuz — referans ve içerik üretim panosu (yerel).
// Gerçek veri: data/   ·  Deneme: HAVUZ_VERI=<başka klasör> ile ayrı veri.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir, readdir, copyFile, stat, unlink } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { hazirla, tani, TURLER, dosyaSil, PAYLASIMLAR, paylasimTahmin, indir } from './onizleme.js';
import { kapat as chromeKapat } from './yakala.js';
import { kasaKur } from './kasa.js';
import { turBul, TUR_HATASI, onizlemeUret, dosyaAkit } from './medya-arac.js';
import { createWriteStream } from 'node:fs';
import { coz, KOD_VAR } from './metin.js';
import { pdfUret, eskiPdfleriSil } from './pdf.js';
import { AG, yerelMi, hostIzinli, kaynakIzinli, agKapisi, anahtarYukle, anahtarAl, adresler } from './ag.js';

const KOK = path.dirname(fileURLToPath(import.meta.url));
const KAPI = Number(process.env.PORT || 4520);
const VERI = path.resolve(process.env.HAVUZ_VERI || path.join(KOK, 'data'));
const MEDYA = path.join(VERI, 'medya');
const YEDEK = path.join(VERI, 'yedek');
const PROFIL = path.join(VERI, '.chrome-profil');
const DOSYA = path.join(VERI, 'havuz.json');
const TUVAL = path.join(VERI, 'tuvaller');
const INDIRILEN = path.join(VERI, 'indirilen');
const PDF_DIZIN = path.join(VERI, 'pdf');
const YUKLENEN = path.join(MEDYA, 'yuklenen'); // panoya bilgisayardan eklenen dosyalar (görsel, video, ses, PDF)
const YUKLEME_SINIR = 20 * 1024 ** 3;
const TIP_TUR = { gorsel: 'gorsel', video: 'video', ses: 'muzik', pdf: 'pdf' };
const ONIZLEME_SURUM = 2; // 2: Instagram kartında yalnız medya + video/görsel ayrımı + paylaşım biçimi
const TUVAL_DOSYA = path.join(TUVAL, 'dosya');
const GENEL = path.join(KOK, 'public');

const VARSAYILAN_PROJELER = []; // boş başlar: projeleri (markaları) sen eklersin

let durum = { surum: 1, projeler: [], ogeler: [] };

// ---------- Kayıt ----------
async function yukle() {
  await mkdir(MEDYA, { recursive: true });
  await mkdir(YEDEK, { recursive: true });
  await mkdir(TUVAL_DOSYA, { recursive: true });
  await mkdir(YUKLENEN, { recursive: true });
  for (const f of await readdir(YUKLENEN)) if (f.endsWith('.yukleniyor')) await unlink(path.join(YUKLENEN, f)).catch(() => {});
  if (existsSync(DOSYA)) {
    durum = JSON.parse(await readFile(DOSYA, 'utf8'));
    // Açılış yedeği (son 30 tutulur)
    const ad = `acilis-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await copyFile(DOSYA, path.join(YEDEK, ad));
    const yedekler = (await readdir(YEDEK)).filter((f) => f.startsWith('acilis-')).sort();
    for (const f of yedekler.slice(0, -30)) await unlink(path.join(YEDEK, f)).catch(() => {});
  } else {
    durum.projeler = VARSAYILAN_PROJELER.map((ad, i) => ({ id: randomUUID().slice(0, 8), ad, sira: i }));
    await kaydetHemen();
  }
  // Biçim yalnız eklenerek değişir: eksik alanları doldur.
  durum.projeler ||= [];
  durum.ogeler ||= [];
  durum.tuvaller ||= [];
  let cozulen = 0;
  for (const o of durum.ogeler) {
    // Eski kayıtlarda sitelerden kalmış karakter kodları (&#237; …) bir kez çözülür; elle yazılan başlığa dokunulmaz.
    for (const alan of ['yazar', 'aciklama', ...(o.baslikElle ? [] : ['baslik'])]) {
      if (typeof o[alan] === 'string' && KOD_VAR.test(o[alan])) {
        o[alan] = coz(o[alan]);
        cozulen++;
      }
    }
    o.projeler ||= [];
    o.notlar ||= [];
    // Yarıda kalan hazırlıklar yeniden kuyruğa girer.
    if (o.durum === 'hazirlaniyor') kuyrugaEkle(o.id);
    // Paylaşım biçimi alanı sonradan geldi: eski kayıtlara linkten tahmin yazılır.
    if (!('paylasim' in o)) o.paylasim = o.url ? paylasimTahmin(tani(o.son || o.url), o.url) : null;
    // Eski Instagram önizlemeleri (tam gömme görüntüsü) ve Pinterest video ayrımı yeni biçimle yeniden hazırlanır.
    if (o.url && ['instagram', 'pinterest'].includes(o.platform) && (o.onizlemeSurum || 1) < ONIZLEME_SURUM && o.durum !== 'hazirlaniyor' && !o.silindi) {
      o.durum = 'hazirlaniyor';
      kuyrugaEkle(o.id);
    }
  }
  if (cozulen) {
    console.log(`Karakter kodu çözüldü: ${cozulen} alan`);
    await kaydetHemen();
  }
}

let kayitZaman = null;
let kayitZinciri = Promise.resolve();
function kaydet() {
  clearTimeout(kayitZaman);
  kayitZaman = setTimeout(() => {
    kayitZinciri = kayitZinciri.then(kaydetHemen).catch((e) => console.error('Kayıt hatası', e));
  }, 150);
}
async function kaydetHemen() {
  const gecici = DOSYA + '.yaziliyor';
  await writeFile(gecici, JSON.stringify(durum, null, 1));
  await rename(gecici, DOSYA);
}

// ---------- Önizleme kuyruğu ----------
const kuyruk = [];
const indirmeler = new Map();
let calisan = 0;
const ESZAMANLI = 2;

function kuyrugaEkle(id) {
  if (!kuyruk.includes(id)) kuyruk.push(id);
  isle();
}
function isle() {
  while (calisan < ESZAMANLI && kuyruk.length) {
    const id = kuyruk.shift();
    calisan++;
    hazirlaOge(id).finally(() => {
      calisan--;
      isle();
    });
  }
}

const goreli = (dosya) => (dosya ? path.relative(MEDYA, dosya) : null);

async function hazirlaOge(id) {
  const o = durum.ogeler.find((x) => x.id === id);
  if (!o || !o.url) return;
  o.durum = 'hazirlaniyor';
  o.hata = null;
  try {
    const eski = [o.kart?.dosya, o.tam?.dosya].filter(Boolean);
    const surumId = `${o.id}-${Date.now().toString(36)}`;
    const r = await hazirla(o.url, { medyaDizini: MEDYA, id: surumId, profilDizini: PROFIL });
    o.son = r.son;
    o.platform = r.platform;
    if (!o.turElle) o.tur = r.tur;
    if (!o.paylasimElle) o.paylasim = r.paylasim || null;
    o.onizlemeSurum = ONIZLEME_SURUM;
    if (!o.baslikElle) o.baslik = coz(r.baslik || '').slice(0, 600);
    o.yazar = coz(r.yazar || o.yazar || '');
    o.aciklama = coz(r.aciklama || '').slice(0, 600);
    o.kart = r.kart ? { dosya: goreli(r.kart.dosya), en: r.kart.en, boy: r.kart.boy } : null;
    o.tam = r.tam ? { dosya: goreli(r.tam.dosya), en: r.tam.en, boy: r.tam.boy } : null;
    o.gomme = r.gomme || null;
    o.durum = o.kart ? 'hazir' : 'hata';
    if (!o.kart) o.hata = 'Önizleme görseli alınamadı';
    for (const f of eski) if (![o.kart?.dosya, o.tam?.dosya].includes(f)) await dosyaSil(path.join(MEDYA, f));
  } catch (e) {
    o.durum = 'hata';
    o.hata = String(e.message || e).slice(0, 200);
    if (!o.platform) {
      const t = tani(o.url);
      o.platform = t?.platform || 'web';
      if (!o.turElle) o.tur = t?.tur || 'web';
    }
  }
  o.guncellendi = new Date().toISOString();
  kaydet();
}

// ---------- Yardımcılar ----------
function urlleriAyikla(metin) {
  const bulunan = metin.match(/https?:\/\/[^\s<>"'`]+/g) || [];
  return [...new Set(bulunan.map((u) => u.replace(/[),.;!?]+$/, '')))];
}

// ---------- Referans kodları ----------
const REF_DESEN = /havuz:\/\/(oge|kasa|cikti)\/([\w-]{4,40})/g;
const REF_DESEN_TEK = /^havuz:\/\/(oge|kasa|cikti)\/([\w-]{4,40})$/;
const refKodlari = (metin) => [...String(metin || '').matchAll(REF_DESEN)].map((m) => `havuz://${m[1]}/${m[2]}`);
const projeAdlari = (ids) => (ids || []).map((id) => durum.projeler.find((p) => p.id === id)?.ad).filter(Boolean);
function ogeRef(id, yerel) {
  const o = durum.ogeler.find((x) => x.id === id);
  if (!o) return null;
  const yolu = (goreli) => (yerel && goreli ? path.join(MEDYA, goreli) : undefined);
  const dosyalar = [];
  if (o.dosya?.yol) dosyalar.push({ ad: o.dosya.ad, tip: o.tur, mime: o.dosya.mime, boyut: o.dosya.boyut, en: o.dosya.en || null, boy: o.dosya.boy || null, sure: o.dosya.sure || null, yol: yolu(o.dosya.yol), onizleme: yolu(o.kart?.dosya) });
  if (o.indirildi?.dosya) dosyalar.push({ ad: o.indirildi.dosya, tip: o.tur, aciklama: 'İndirilmiş özgün içerik', yol: yerel ? path.join(INDIRILEN, o.id, o.indirildi.dosya) : undefined });
  const gorseller = [o.kart?.dosya, o.tam?.dosya].filter((d, i, a) => d && a.indexOf(d) === i && d !== o.dosya?.yol);
  if (!o.dosya?.yol) for (const g of gorseller) dosyalar.push({ ad: path.basename(g), tip: 'gorsel', aciklama: g === o.tam?.dosya ? 'Tam ekran görüntüsü' : 'Kapak / ekran görüntüsü', yol: yolu(g) });
  return {
    tur: o.tur === 'fikir' ? 'Pano fikir kartı' : o.platform === 'yuklenen' ? 'Pano dosyası' : 'Pano referansı',
    baslik: (o.baslik || '').trim() || o.dosya?.ad || o.url || 'Adsız referans',
    marka: projeAdlari(o.projeler).join(', ') || 'Projesiz',
    bilgi: { Bağlantı: o.url || '', Platform: o.platform || '', Hesap: o.yazar || '', Biçim: o.paylasim || '', 'İçerik türü': o.tur || '', Notlar: (o.notlar || []).map((n) => n.metin).filter(Boolean).join('\n') },
    metin: [o.aciklama, o.metin].filter((x) => x?.trim()).join('\n\n'), metinAd: o.tur === 'fikir' ? 'Fikir' : 'Açıklama',
    silindi: !!o.silindi, dosyalar,
  };
}
function refMd(sonuclar, yerel) {
  if (!sonuclar.length) return 'Metinde Havuz referans kodu (havuz://…) bulunamadı.\n';
  const s = [`# Havuz referansları (${sonuclar.length})`];
  for (const r of sonuclar) {
    if (r.bulunamadi) {
      s.push(`\n## ${r.kod}\nBulunamadı (silinmiş ya da başka bir Havuz'a ait olabilir).`);
      continue;
    }
    s.push(`\n## ${r.baslik}\n- Kod: ${r.kod}\n- Tür: ${r.tur} · ${r.marka}${r.silindi ? ' · (Silinenler/çöpte)' : ''}`);
    for (const [ad, v] of Object.entries(r.bilgi || {})) if (String(v || '').trim()) s.push(`- ${ad}: ${String(v).trim().replace(/\n/g, '\n  ')}`);
    for (const d of r.dosyalar || []) {
      const olcu = [d.mime, d.en && d.boy ? `${d.en}×${d.boy}` : '', d.sure ? `${Math.round(d.sure)} sn` : '', d.aciklama].filter(Boolean).join(', ');
      s.push(`- Dosya: ${d.ad}${olcu ? ` (${olcu})` : ''}`);
      if (d.yol) s.push(`  - Yol: ${d.yol}`);
      if (d.goruntu) s.push(`  - Açılabilir kopya (JPEG): ${d.goruntu}`);
      if (d.onizleme) s.push(`  - Küçük görsel: ${d.onizleme}`);
    }
    if (r.metin?.trim()) s.push(`\n${r.metinAd || 'Metin'}:\n\n${r.metin.trim()}`);
  }
  if (!yerel) s.push('\n(Dosya yolları yalnız Havuz\'un çalıştığı bilgisayardan istenince verilir.)');
  return s.join('\n') + '\n';
}

function yeniOge(alanlar) {
  const simdi = new Date().toISOString();
  return {
    id: randomUUID().slice(0, 12),
    url: null,
    son: null,
    platform: null,
    tur: 'fikir',
    paylasim: null,
    baslik: '',
    yazar: '',
    aciklama: '',
    metin: '',
    kart: null,
    tam: null,
    gomme: null,
    projeler: [],
    notlar: [],
    durum: 'hazir',
    hata: null,
    silindi: false,
    eklendi: simdi,
    guncellendi: simdi,
    ...alanlar,
  };
}

async function govdeOku(req, maks = 1e6) {
  let veri = '';
  for await (const parca of req) {
    veri += parca;
    if (veri.length > maks) throw new Error('İstek çok büyük');
  }
  return veri ? JSON.parse(veri) : {};
}

function json(res, kod, nesne) {
  const govde = JSON.stringify(nesne);
  res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(govde);
}

const TIPLER = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon', '.json': 'application/json',
};

async function dosyaGonder(res, kok, goreliYol, onbellek) {
  const tam = path.resolve(kok, '.' + path.posix.normalize('/' + goreliYol));
  if (!tam.startsWith(kok + path.sep)) return json(res, 403, { hata: 'Yasak' });
  try {
    const s = await stat(tam);
    if (!s.isFile()) throw 0;
    res.writeHead(200, {
      'content-type': TIPLER[path.extname(tam).toLowerCase()] || 'application/octet-stream',
      'content-length': s.size,
      'cache-control': onbellek ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    createReadStream(tam).pipe(res);
  } catch {
    json(res, 404, { hata: 'Bulunamadı' });
  }
}

function projeKontrol(liste) {
  const gecerli = new Set(durum.projeler.map((p) => p.id));
  return (Array.isArray(liste) ? liste : []).filter((id) => gecerli.has(id));
}

// ---------- Yönlendirme ----------
async function yonlendir(req, res) {
  const u = new URL(req.url, 'http://yerel');
  const yol = decodeURIComponent(u.pathname);
  const yontem = req.method;

  // Yalnız bu bilgisayarın kendi adlarıyla gelen istekler kabul edilir (başka bir sitenin bu adrese yönlendirilmesi verileri okuyamasın).
  if (!hostIzinli(req.headers.host)) return json(res, 403, { hata: 'Yasak' });

  // Yazma istekleri yalnız Havuz'un kendi sayfasından gelebilir.
  if (yontem !== 'GET' && !kaynakIzinli(req)) return json(res, 403, { hata: 'Yasak kaynak' });

  // Ağ modu: diğer bilgisayarlar erişim anahtarıyla girer; bu Mac anahtarsız.
  if (await agKapisi(req, res, yol)) return;

  // Ağ bilgisi yalnız bu Mac'e gösterilir (adresler ve anahtar).
  if (yol === '/api/ag' && yontem === 'GET') {
    if (!yerelMi(req)) return json(res, 200, { ag: AG, yerel: false });
    return json(res, 200, { ag: AG, yerel: true, kapi: KAPI, ...(AG ? { ...adresler(), anahtar: anahtarAl() } : {}) });
  }

  // Marka Kasası (markaların ham ve düzenlenmiş görsel/videoları) kendi modülünde.
  if (yol === '/api/kasa' || yol.startsWith('/api/kasa/') || yol.startsWith('/kasa-medya/') || yol.startsWith('/kasa-paket/')) return kasa.yonlendir(req, res, u, yol, yontem);

  // Referans kodu: Havuz'daki bir içeriği Claude'a (ya da betiğe) dosyasını indirmeden tanıtır.
  //   GET /api/ref?k=havuz://kasa/<id>&k=havuz://oge/<id>   (bicim=md → Claude'un okuyacağı Markdown)
  if (yol === '/api/ref' && yontem === 'GET') {
    const yerel = yerelMi(req);
    const kodlar = [...new Set(u.searchParams.getAll('k').flatMap((v) => refKodlari(v)))].slice(0, 50);
    const sonuclar = kodlar.map((kod) => {
      const [, tur, id] = kod.match(REF_DESEN_TEK);
      const r = tur === 'oge' ? ogeRef(id, yerel) : kasa.refBul(tur, id, { yerel });
      return r ? { kod, ...r } : { kod, bulunamadi: true };
    });
    if (u.searchParams.get('bicim') === 'md') {
      res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(refMd(sonuclar, yerel));
    }
    return json(res, 200, { sonuclar });
  }

  if (yol === '/api/durum' && yontem === 'GET') {
    return json(res, 200, { projeler: durum.projeler, ogeler: durum.ogeler, tuvaller: durum.tuvaller, turler: TURLER, paylasimlar: PAYLASIMLAR, deneme: !!process.env.HAVUZ_VERI });
  }

  if (yol === '/api/ekle' && yontem === 'POST') {
    const g = await govdeOku(req);
    const metin = String(g.metin || '').trim();
    if (!metin) return json(res, 400, { hata: 'Boş içerik' });
    const projeler = projeKontrol(g.projeler);
    const urller = urlleriAyikla(metin);
    const eklenen = [];
    const yalnizLink = urller.length && metin.replace(/https?:\/\/[^\s<>"'`]+/g, '').trim().length === 0;
    if (urller.length && yalnizLink) {
      for (const url of urller) {
        const var_ = durum.ogeler.find((o) => !o.silindi && (o.url === url || o.son === url));
        if (var_) {
          var_.projeler = [...new Set([...var_.projeler, ...projeler])];
          eklenen.push({ ...var_, zatenVardi: true });
          continue;
        }
        const t = tani(url);
        const o = yeniOge({ url, platform: t?.platform || 'web', tur: t?.tur || 'web', paylasim: paylasimTahmin(t, url), projeler, durum: 'hazirlaniyor' });
        durum.ogeler.unshift(o);
        eklenen.push(o);
        kuyrugaEkle(o.id);
      }
    } else {
      // Link + metin ya da yalnız metin: fikir kartı. İçindeki ilk link saklanır.
      const o = yeniOge({ tur: 'fikir', metin: metin.slice(0, 8000), projeler, bagliUrl: urller[0] || null });
      durum.ogeler.unshift(o);
      eklenen.push(o);
    }
    kaydet();
    return json(res, 200, { eklenen });
  }

  // Bilgisayardan dosya ekleme: gövde dosyanın kendisidir. Önce geçici ada yazılır, bitince yerine konur.
  if (yol === '/api/yukle' && yontem === 'PUT') {
    const ad = String(u.searchParams.get('ad') || '').replace(/[\\/\u0000-\u001f]/g, '').trim().slice(0, 200);
    const t = turBul(ad);
    if (!t) return json(res, 400, { hata: `${ad || 'Dosya'}: ${TUR_HATASI}` });
    if (Number(req.headers['content-length'] || 0) > YUKLEME_SINIR) return json(res, 400, { hata: `${ad}: dosya çok büyük (en çok 20 GB)` });
    const projeler = projeKontrol(String(u.searchParams.get('proje') || '').split(',').filter(Boolean));
    const o = yeniOge({ platform: 'yuklenen', tur: TIP_TUR[t.tip], baslik: ad.replace(/\.[^.]+$/, '').slice(0, 600), projeler });
    const yolu = `yuklenen/${o.id}${t.uz}`;
    const hedef = path.join(MEDYA, yolu);
    let boyut = 0;
    try {
      await new Promise((coz, reddet) => {
        const ak = createWriteStream(hedef + '.yukleniyor');
        req.on('data', (p) => {
          boyut += p.length;
          if (boyut > YUKLEME_SINIR) {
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
      await rename(hedef + '.yukleniyor', hedef);
    } catch (e) {
      await unlink(hedef + '.yukleniyor').catch(() => {});
      if (!res.headersSent && !res.destroyed) return json(res, 400, { hata: String(e.message || e) });
      return;
    }
    const kucuk = `yuklenen/${o.id}-kart.jpg`;
    const buyuk = `yuklenen/${o.id}-buyuk.jpg`;
    const on = await onizlemeUret({ kaynak: hedef, tip: t.tip, kucuk: path.join(MEDYA, kucuk), buyuk: path.join(MEDYA, buyuk), ad });
    o.dosya = { yol: yolu, ad, tip: t.tip, mime: t.mime, boyut, en: t.tip === 'ses' || t.tip === 'pdf' ? null : on.en, boy: t.tip === 'ses' || t.tip === 'pdf' ? null : on.boy, sure: on.sure, sayfa: on.sayfa, goruntu: on.buyuk ? buyuk : null };
    o.kart = on.kucuk ? { dosya: kucuk, en: on.en || 900, boy: on.boy || 900 } : null;
    o.durum = 'hazir';
    durum.ogeler.unshift(o);
    kaydet();
    return json(res, 200, { oge: o });
  }
  // Yüklenen dosyanın kendisi: video/ses ileri sarılabilsin diye aralıklı gönderilir; ?indir ile özgün adıyla iner.
  if (yol.startsWith('/yuklenen/') && yontem === 'GET') {
    const ad = path.basename(yol);
    const o = durum.ogeler.find((x) => x.dosya?.yol === 'yuklenen/' + ad || x.dosya?.goruntu === 'yuklenen/' + ad);
    if (!o) return json(res, 404, { hata: 'Dosya yok' });
    return dosyaAkit(req, res, path.join(YUKLENEN, ad), { indirAd: u.searchParams.has('indir') ? o.dosya.ad : null, json });
  }

  let m;
  if ((m = yol.match(/^\/api\/oge\/([\w-]+)$/))) {
    const o = durum.ogeler.find((x) => x.id === m[1]);
    if (!o) return json(res, 404, { hata: 'Öğe yok' });
    if (yontem === 'PATCH') {
      const g = await govdeOku(req);
      if (typeof g.baslik === 'string') {
        o.baslik = g.baslik.slice(0, 600);
        o.baslikElle = true;
      }
      if (typeof g.metin === 'string' && o.tur === 'fikir') o.metin = g.metin.slice(0, 8000);
      if (TURLER.includes(g.tur)) {
        o.tur = g.tur;
        o.turElle = true;
      }
      if ('paylasim' in g && (g.paylasim === null || PAYLASIMLAR.includes(g.paylasim))) {
        o.paylasim = g.paylasim;
        o.paylasimElle = true;
      }
      if (Array.isArray(g.projeler)) o.projeler = projeKontrol(g.projeler);
      if (typeof g.silindi === 'boolean') {
        o.silindi = g.silindi;
        o.silindiZaman = g.silindi ? new Date().toISOString() : null;
      }
      if (typeof g.sabit === 'boolean') o.sabit = g.sabit;
      o.guncellendi = new Date().toISOString();
      kaydet();
      return json(res, 200, { oge: o });
    }
    if (yontem === 'DELETE') {
      if (!o.silindi) return json(res, 400, { hata: 'Önce çöpe taşınmalı' });
      for (const f of [o.kart?.dosya, o.tam?.dosya, o.dosya?.yol, o.dosya?.goruntu]) if (f) await dosyaSil(path.join(MEDYA, f));
      durum.ogeler = durum.ogeler.filter((x) => x.id !== o.id);
      kaydet();
      return json(res, 200, { tamam: true });
    }
  }

  if ((m = yol.match(/^\/api\/oge\/([\w-]+)\/yenile$/)) && yontem === 'POST') {
    const o = durum.ogeler.find((x) => x.id === m[1]);
    if (!o || !o.url) return json(res, 404, { hata: 'Öğe yok' });
    o.durum = 'hazirlaniyor';
    kuyrugaEkle(o.id);
    kaydet();
    return json(res, 200, { oge: o });
  }

  // Tek tıkla indirme: önce hazırlanır (video indirme sürebilir), sonra tarayıcı dosyayı alır.
  if ((m = yol.match(/^\/api\/oge\/([\w-]+)\/indir$/)) && yontem === 'POST') {
    const o = durum.ogeler.find((x) => x.id === m[1]);
    if (!o) return json(res, 404, { hata: 'Öğe yok' });
    if (!indirmeler.has(o.id)) {
      const is = indir(o, { dizin: path.join(INDIRILEN, o.id), medyaDizini: MEDYA, profilDizini: PROFIL }).finally(() => indirmeler.delete(o.id));
      indirmeler.set(o.id, is);
    }
    try {
      const r = await indirmeler.get(o.id);
      o.indirildi = { dosya: r.dosya, adet: r.adet, zaman: new Date().toISOString() };
      kaydet();
      return json(res, 200, { url: `/indir/${o.id}/${encodeURIComponent(r.dosya)}`, dosya: r.dosya, adet: r.adet });
    } catch (e) {
      return json(res, 500, { hata: 'İndirilemedi: ' + String(e.message || e).slice(0, 160) });
    }
  }
  if ((m = yol.match(/^\/indir\/([\w-]+)\/([^/]+)$/)) && yontem === 'GET') {
    const ad = path.basename(m[2]);
    const f = path.join(INDIRILEN, m[1], ad);
    if (!f.startsWith(INDIRILEN + path.sep) || !existsSync(f)) return json(res, 404, { hata: 'Dosya yok' });
    const st = await stat(f);
    res.writeHead(200, {
      'content-type': TIPLER[path.extname(f).toLowerCase()] || (f.endsWith('.mp4') ? 'video/mp4' : f.endsWith('.zip') ? 'application/zip' : 'application/octet-stream'),
      'content-length': st.size,
      'content-disposition': `attachment; filename="${ad.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(ad)}`,
    });
    return createReadStream(f).pipe(res);
  }

  // ---------- PDF: seçilen referanslar → gönderilebilir PDF ----------
  if (yol === '/api/pdf' && yontem === 'POST') {
    const g = await govdeOku(req);
    const ids = Array.isArray(g.ids) ? g.ids.slice(0, 300) : [];
    const ogeler = ids.map((id) => durum.ogeler.find((o) => o.id === id && !o.silindi)).filter(Boolean);
    if (!ogeler.length) return json(res, 400, { hata: 'PDF için referans seçilmedi' });
    const baslik = String(g.baslik || '').trim().slice(0, 120) || 'Referanslar';
    try {
      const r = await pdfUret({
        ogeler, baslik, mesaj: String(g.mesaj || '').slice(0, 3000),
        secenek: { notlar: g.notlar !== false, link: g.link !== false, aciklama: g.aciklama === true, duzen: g.duzen === 'iki' ? 'iki' : 'tek' },
        medyaDizini: MEDYA, cikisDizini: PDF_DIZIN, profilDizini: PROFIL,
        projeAdi: (id) => durum.projeler.find((p) => p.id === id)?.ad || '',
      });
      eskiPdfleriSil(PDF_DIZIN).catch(() => {});
      return json(res, 200, { url: `/pdf/${r.kimlik}/${encodeURIComponent(r.ad)}`, ad: r.ad, boyut: r.boyut, adet: r.adet });
    } catch (e) {
      return json(res, 500, { hata: 'PDF hazırlanamadı: ' + String(e.message || e).slice(0, 200) });
    }
  }
  if ((m = yol.match(/^\/pdf\/([\w-]{6,20})\/([^/]+)$/)) && yontem === 'GET') {
    const f = path.join(PDF_DIZIN, m[1], path.basename(m[2]));
    if (!f.startsWith(PDF_DIZIN + path.sep) || !existsSync(f)) return json(res, 404, { hata: 'PDF bulunamadı (bir haftadan eskiyse silinmiştir)' });
    const st = await stat(f);
    const ad = path.basename(f);
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-length': st.size,
      'cache-control': 'no-store',
      'content-disposition': `${u.searchParams.has('indir') ? 'attachment' : 'inline'}; filename="${ad.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(ad)}`,
    });
    return createReadStream(f).pipe(res);
  }

  if ((m = yol.match(/^\/api\/oge\/([\w-]+)\/not$/)) && yontem === 'POST') {
    const o = durum.ogeler.find((x) => x.id === m[1]);
    if (!o) return json(res, 404, { hata: 'Öğe yok' });
    const g = await govdeOku(req);
    const metin = String(g.metin || '').trim().slice(0, 4000);
    if (!metin) return json(res, 400, { hata: 'Boş not' });
    const n = { id: randomUUID().slice(0, 8), metin, zaman: new Date().toISOString() };
    o.notlar.push(n);
    o.guncellendi = n.zaman;
    kaydet();
    return json(res, 200, { oge: o });
  }

  if ((m = yol.match(/^\/api\/oge\/([\w-]+)\/not\/([\w-]+)$/))) {
    const o = durum.ogeler.find((x) => x.id === m[1]);
    const n = o?.notlar.find((x) => x.id === m[2]);
    if (!n) return json(res, 404, { hata: 'Not yok' });
    if (yontem === 'PATCH') {
      const g = await govdeOku(req);
      const metin = String(g.metin || '').trim().slice(0, 4000);
      if (!metin) return json(res, 400, { hata: 'Boş not' });
      n.metin = metin;
      n.duzenlendi = new Date().toISOString();
    } else if (yontem === 'DELETE') {
      o.notlar = o.notlar.filter((x) => x.id !== n.id);
    }
    kaydet();
    return json(res, 200, { oge: o });
  }

  // ---------- Tuval (her proje için bir tuval; "genel" = tüm referanslar) ----------
  if (yol === '/api/tuval' && yontem === 'GET') {
    const anahtar = String(u.searchParams.get('anahtar') || 'genel');
    if (anahtar !== 'genel' && !durum.projeler.some((p) => p.id === anahtar)) return json(res, 404, { hata: 'Proje yok' });
    let t = durum.tuvaller.find((x) => x.anahtar === anahtar);
    if (!t) {
      t = { id: randomUUID().slice(0, 12), anahtar, olustu: new Date().toISOString(), guncellendi: null, nesneSayisi: 0 };
      durum.tuvaller.push(t);
      kaydet();
    }
    let sahne = { elements: [], appState: {} };
    const f = path.join(TUVAL, `${t.id}.json`);
    if (existsSync(f)) sahne = JSON.parse(await readFile(f, 'utf8'));
    return json(res, 200, { tuval: t, ...sahne });
  }
  if ((m = yol.match(/^\/api\/tuval\/([\w-]+)$/)) && yontem === 'PUT') {
    const t = durum.tuvaller.find((x) => x.id === m[1]);
    if (!t) return json(res, 404, { hata: 'Tuval yok' });
    const g = await govdeOku(req, 30e6);
    if (!Array.isArray(g.elements)) return json(res, 400, { hata: 'Geçersiz tuval' });
    const ap = g.appState || {};
    const sahne = { elements: g.elements, appState: { scrollX: ap.scrollX, scrollY: ap.scrollY, zoom: ap.zoom, viewBackgroundColor: ap.viewBackgroundColor } };
    const f = path.join(TUVAL, `${t.id}.json`);
    if (existsSync(f)) await copyFile(f, path.join(TUVAL, `${t.id}.onceki.json`)).catch(() => {});
    await writeFile(f + '.yaziliyor', JSON.stringify(sahne));
    await rename(f + '.yaziliyor', f);
    t.guncellendi = new Date().toISOString();
    t.nesneSayisi = g.elements.filter((e) => !e.isDeleted).length;
    kaydet();
    return json(res, 200, { tamam: true, guncellendi: t.guncellendi });
  }
  if ((m = yol.match(/^\/api\/tuval\/([\w-]+)\/dosya\/([\w-]{1,80})$/))) {
    if (!durum.tuvaller.some((x) => x.id === m[1])) return json(res, 404, { hata: 'Tuval yok' });
    const f = path.join(TUVAL_DOSYA, `${m[1]}-${m[2]}.json`);
    if (yontem === 'PUT') {
      const g = await govdeOku(req, 30e6);
      if (!/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/.test(g.dataURL || '')) return json(res, 400, { hata: 'Yalnız görsel' });
      await writeFile(f, JSON.stringify({ id: m[2], mimeType: g.mimeType, dataURL: g.dataURL }));
      return json(res, 200, { tamam: true });
    }
    if (yontem === 'GET') {
      if (!existsSync(f)) return json(res, 404, { hata: 'Dosya yok' });
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' });
      return createReadStream(f).pipe(res);
    }
  }

  if (yol === '/api/proje' && yontem === 'POST') {
    const g = await govdeOku(req);
    const ad = String(g.ad || '').trim().slice(0, 60);
    if (!ad) return json(res, 400, { hata: 'Proje adı boş' });
    if (durum.projeler.some((p) => p.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr')))
      return json(res, 400, { hata: 'Bu adla proje var' });
    const p = { id: randomUUID().slice(0, 8), ad, sira: durum.projeler.length };
    durum.projeler.push(p);
    kaydet();
    return json(res, 200, { proje: p });
  }

  if ((m = yol.match(/^\/api\/proje\/([\w-]+)$/))) {
    const p = durum.projeler.find((x) => x.id === m[1]);
    if (!p) return json(res, 404, { hata: 'Proje yok' });
    if (yontem === 'PATCH') {
      const g = await govdeOku(req);
      const ad = String(g.ad || '').trim().slice(0, 60);
      if (ad) p.ad = ad;
      kaydet();
      return json(res, 200, { proje: p });
    }
    if (yontem === 'DELETE') {
      durum.projeler = durum.projeler.filter((x) => x.id !== p.id);
      for (const o of durum.ogeler) o.projeler = o.projeler.filter((id) => id !== p.id);
      kasa.projeSilindi(p.id);
      kaydet();
      return json(res, 200, { tamam: true });
    }
  }

  if (yol.startsWith('/medya/') && yontem === 'GET') return dosyaGonder(res, MEDYA, yol.slice(7), true);
  if (yontem === 'GET') return dosyaGonder(res, GENEL, yol === '/' ? 'index.html' : yol.slice(1), false);
  json(res, 404, { hata: 'Bulunamadı' });
}

const sunucu = http.createServer((req, res) => {
  yonlendir(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) json(res, 500, { hata: String(e.message || e) });
  });
});

await yukle();
await anahtarYukle(VERI);
const kasa = await kasaKur({ VERI, YEDEK, projeler: () => durum.projeler, json, govdeOku });
// Büyük video yüklemeleri (Wi‑Fi'den birkaç GB) Node'un varsayılan 5 dakikalık istek süresine takılmasın.
sunucu.requestTimeout = 3 * 3600_000;
// Varsayılan yalnız bu Mac (127.0.0.1). HAVUZ_AG=1 ile yerel ağa da açılır.
// Ağ modunda '::' hem IPv4 hem IPv6 dinler: tarayıcı 'localhost'u ::1'e çözse de bağlanır (yerelMi ::1 ve ::ffff:127.0.0.1'i tanır).
sunucu.listen(KAPI, AG ? '::' : '127.0.0.1', () => {
  console.log(`Havuz hazır: http://127.0.0.1:${KAPI}  ·  veri: ${VERI}`);
  if (AG) {
    const { ip, ad } = adresler();
    console.log(`Yerel ağ: ${[...ip.map((x) => `http://${x}:${KAPI}`), `http://${ad}:${KAPI}`].join('  ·  ')}  ·  anahtar: ${anahtarAl()}`);
  }
});

for (const sinyal of ['SIGINT', 'SIGTERM']) {
  process.on(sinyal, async () => {
    clearTimeout(kayitZaman);
    await kayitZinciri;
    await kaydetHemen().catch(() => {});
    await kasa.kapat();
    chromeKapat();
    process.exit(0);
  });
}
