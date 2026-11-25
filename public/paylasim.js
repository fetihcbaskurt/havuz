// Paylaşım Masası: markalara özel üretilmiş görsel/video çıktıları tek ekranda üç sütun:
// Paylaşım öncesi → Planlandı → Paylaşıldı. Kart sürüklenerek sütun değiştirir; ayrıntıda tarih, kanal, açıklama, link.
// Dosyalar Marka Kasası'nın depolamasını kullanır (/api/kasa/cikti, /kasa-medya/).
import { refKopyala } from './ref.js';
const $ = (s, k = document) => k.querySelector(s);

let ctx; // { veri, ikon, esc, bildir, api }
let C = null; // sunucudaki çıktılar
let acik = false;
let kuruldu = false;
const Y = { marka: '', bicim: 'hepsi', silinenler: false, bakilan: null, sahne: 0 };
const yuklemeler = [];
let yuklemeSuruyor = false;
let bekleyenDosyalar = null; // çok dosya bırakılınca: { dosyalar, durum }

const DURUMLAR = ['hazir', 'planli', 'paylasildi'];
const DURUM_AD = { hazir: 'Paylaşım öncesi', planli: 'Planlandı', paylasildi: 'Paylaşıldı' };
const DURUM_ACIKLAMA = { hazir: 'Hazır, tarih bekliyor', planli: 'Tarihi verildi', paylasildi: 'Yayında' };
const BICIMLER = ['reels', 'post', 'carousel', 'story', 'video', 'diger'];
const BICIM_AD = { reels: 'Reels', post: 'Post', carousel: 'Carousel', story: 'Story', video: 'Video', diger: 'Diğer' };
const BICIM_IKON = { reels: 'reels', post: 'post', carousel: 'carousel', story: 'story', video: 'video', diger: 'dosya' };
const KANALLAR = ['instagram', 'tiktok', 'youtube', 'linkedin', 'x', 'facebook'];
const KANAL_AD = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', x: 'X', facebook: 'Facebook' };
const UZANTILAR = /\.(jpe?g|png|webp|gif|avif|heic|heif|mp4|mov|m4v|webm|mp3|m4a|aac|wav|aiff?|ogg|opus|flac|pdf)$/i;
const SURUKLE_TUR = 'application/x-cikti';
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

const esc = (s) => ctx.esc(s);
const ikon = (a) => ctx.ikon(a);
const api = (yol, sec) => ctx.api('/api/kasa' + yol, sec);
const markaAdi = (id) => ctx.veri.projeler.find((p) => p.id === id)?.ad || 'Markasız';
const ciktiAl = (id) => C.find((x) => x.id === id);
const iki = (n) => String(n).padStart(2, '0');
const saat = (d) => `${iki(d.getHours())}:${iki(d.getMinutes())}`;
const gunAnahtar = (d) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
const yerelGiris = (iso) => (iso ? `${gunAnahtar(new Date(iso))}T${saat(new Date(iso))}` : '');
const kisaTarih = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()} ${AYLAR[d.getMonth()].slice(0, 3)} · ${saat(d)}`;
};
const boyutYaz = (b) => (b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1).replace('.', ',') + ' GB' : b >= 1024 ** 2 ? Math.round(b / 1024 ** 2) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const medyaYol = (m) => '/kasa-medya/' + m.dosya;
const kucukYol = (m) => (m?.kucuk ? '/kasa-medya/' + m.kucuk : null);
// Video, ses ve PDF için oynatıcı/görüntüleyici; görselde özgün (HEIC'te büyük kopya).
function sahneHtml(m, { otomatik = false } = {}) {
  const kapak = kucukYol(m);
  if (m.tip === 'video') return `<video src="${esc(medyaYol(m))}" controls ${otomatik ? 'autoplay ' : ''}playsinline preload="metadata" ${kapak ? `poster="${esc(kapak)}"` : ''}></video>`;
  if (m.tip === 'ses') return `<div class="ses-sahne">${kapak ? `<img src="${esc(kapak)}" alt="">` : ''}<audio src="${esc(medyaYol(m))}" controls preload="metadata"></audio></div>`;
  if (m.tip === 'pdf') return `<iframe class="pdf-sahne kb-pdf" src="${esc(medyaYol(m))}#view=FitH" title="${esc(m.ad)}"></iframe>`;
  return `<img src="${esc(m.goruntu ? '/kasa-medya/' + m.goruntu : medyaYol(m))}" alt="${esc(m.ad)}">`;
}
const TIP_IKON = { gorsel: 'gorsel', video: 'video', ses: 'muzik', pdf: 'pdf' };
const gecti = (c) => c.durum === 'planli' && c.planTarih && new Date(c.planTarih) < new Date();
function gunBasligi(iso) {
  if (!iso) return 'Tarih verilmedi';
  const d = new Date(iso);
  const bugun = new Date();
  const fark = Math.round((new Date(gunAnahtar(d)) - new Date(gunAnahtar(bugun))) / 86400000);
  if (d < bugun) return 'Tarihi geçti';
  if (fark === 0) return 'Bugün';
  if (fark === 1) return 'Yarın';
  return `${d.getDate()} ${AYLAR[d.getMonth()]} ${GUNLER[d.getDay()]}`;
}

// Güvenli olmayan adreste (ağdan http) navigator.clipboard yoktur; eski yöntemle kopyalanır.
async function panoyaKopyala(metin) {
  try {
    if (navigator.clipboard && window.isSecureContext) return await navigator.clipboard.writeText(metin);
  } catch { /* aşağıdaki yönteme geç */ }
  const t = document.createElement('textarea');
  t.value = metin;
  t.setAttribute('readonly', '');
  t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.appendChild(t);
  t.select();
  const tamam = document.execCommand('copy');
  t.remove();
  if (!tamam) throw new Error('Kopyalanamadı; metni seçip elle kopyala');
}

// ---------- Aç / kapat ----------
export async function paylasimAc(c) {
  ctx = c;
  if (!kuruldu) kur();
  const ilk = !acik;
  acik = true;
  if (!C) {
    $('#paylasim').innerHTML = `<p class="kasa-bekle">Paylaşım Masası açılıyor…</p>`;
    try {
      Y.marka = localStorage.getItem('havuz-paylasim-marka') || '';
    } catch { /* depolama kapalı */ }
    try {
      await yukle();
    } catch (e) {
      $('#paylasim').innerHTML = `<p class="kasa-bekle">Açılamadı: ${esc(e.message)}</p>`;
      return;
    }
    ciz();
  } else if (ilk) {
    ciz();
    yukle().then(() => acik && ciz()).catch(() => {});
  } else if (!$('#pmUst')?.contains(document.activeElement)) {
    cizUst();
  }
}
export function paylasimKapat() {
  if (!acik) return;
  acik = false;
  for (const id of ['#pmBak', '#pmSecim']) {
    const d = $(id);
    if (d?.open) d.close();
  }
}

async function yukle() {
  const j = await api('');
  C = j.ciktilar || [];
  if (Y.marka && !ctx.veri.projeler.some((p) => p.id === Y.marka)) Y.marka = '';
}
function markaSec(id) {
  Y.marka = id;
  try {
    localStorage.setItem('havuz-paylasim-marka', id);
  } catch { /* depolama kapalı */ }
}
function yaz(c) {
  const i = C.findIndex((x) => x.id === c.id);
  if (i >= 0) C[i] = c;
  else C.unshift(c);
}

// ---------- Süzme ----------
const markadakiler = () => C.filter((c) => !Y.marka || c.proje === Y.marka);
const gorunenler = ({ bicimHaric = false } = {}) =>
  markadakiler().filter((c) => c.silindi === Y.silinenler).filter((c) => bicimHaric || Y.bicim === 'hepsi' || c.bicim === Y.bicim);
function sutunListesi(durum) {
  const l = gorunenler().filter((c) => c.durum === durum);
  if (durum === 'planli') return l.sort((a, b) => (a.planTarih || '9') < (b.planTarih || '9') ? -1 : 1);
  if (durum === 'paylasildi') return l.sort((a, b) => ((b.paylasimTarih || b.guncellendi) > (a.paylasimTarih || a.guncellendi) ? 1 : -1));
  return l.sort((a, b) => (b.eklendi > a.eklendi ? 1 : -1));
}
// Bakış penceresinde ileri/geri: ekrandaki sırayla (sütun sütun).
const siraliHepsi = () => (Y.silinenler ? gorunenler() : DURUMLAR.flatMap(sutunListesi));
const eklenebilir = () => !!Y.marka && !Y.silinenler;

// ---------- Çizim ----------
function ciz() {
  if (!acik) return;
  $('#paylasim').innerHTML = `<div class="gorunum-ust kasa-ust" id="pmUst"></div><div id="pmGovde"></div><div class="kasa-yukleme" id="pmYukleme" hidden></div>`;
  cizUst();
  cizGovde();
  cizYukleme();
}

function cizUst() {
  const ust = $('#pmUst');
  if (!ust) return;
  const liste = gorunenler({ bicimHaric: true });
  const silinenSayi = markadakiler().filter((c) => c.silindi).length;
  const bicimler = BICIMLER.filter((b) => liste.some((c) => c.bicim === b) || Y.bicim === b);
  const baslik = Y.silinenler ? 'Silinen çıktılar' : 'Paylaşım Masası';
  ust.innerHTML = `
    <div class="baslik-grup">
      ${Y.silinenler ? `<button class="ikon-dugme" type="button" data-pm="silinen-kapat" aria-label="Masaya dön" title="Masaya dön">${ikon('sol')}</button>` : ''}
      <h1>${baslik}</h1>
      <label class="ekle-proje kasa-marka" title="Hangi markanın çıktıları">${ikon('kasa')}<select id="pmMarka" aria-label="Marka">
        <option value="">Tüm markalar</option>
        ${ctx.veri.projeler.map((p) => `<option value="${esc(p.id)}"${Y.marka === p.id ? ' selected' : ''}>${esc(p.ad)}</option>`).join('')}
      </select></label>
      <div class="gorunum-is">
        ${Y.silinenler ? '' : `<button class="dugme birincil" type="button" data-pm="ekle" ${eklenebilir() ? '' : 'disabled title="Önce bir marka seç"'}>${ikon('yukle')}Çıktı ekle</button>`}
        ${!Y.silinenler && silinenSayi ? `<button class="dugme sade" type="button" data-pm="silinenler">${ikon('cop')}Silinenler <span class="sayi">${silinenSayi}</span></button>` : ''}
      </div>
    </div>
    <div class="sekme-grup">
      <div class="sekmeler" role="tablist" aria-label="Biçim">
        <button class="sekme" role="tab" data-pm-bicim="hepsi" aria-selected="${Y.bicim === 'hepsi'}">Hepsi<span class="sayi">${liste.length}</span></button>
        ${bicimler.map((b) => `<button class="sekme" role="tab" data-pm-bicim="${b}" aria-selected="${Y.bicim === b}">${ikon(BICIM_IKON[b])}${BICIM_AD[b]}<span class="sayi">${liste.filter((c) => c.bicim === b).length}</span></button>`).join('')}
      </div>
    </div>`;
  document.title = `${Y.marka ? markaAdi(Y.marka) + ' · ' : ''}Paylaşım Masası · Havuz`;
}

const gorulen = new Set();
function kart(c) {
  const yeni = !gorulen.has(c.id);
  gorulen.add(c.id);
  const ilk = c.medya[0];
  const k = kucukYol(ilk);
  let zaman = '';
  if (c.durum === 'planli') zaman = c.planTarih ? `${gecti(c) ? 'Tarihi geçti · ' : ''}${kisaTarih(c.planTarih)}` : 'Tarih verilmedi';
  if (c.durum === 'paylasildi' && c.paylasimTarih) zaman = kisaTarih(c.paylasimTarih);
  const kanallar = c.kanallar.map((x) => `<span title="${KANAL_AD[x]}">${ikon(x)}</span>`).join('');
  return `<button class="pm-kart${yeni ? ' yeni' : ''}" type="button" data-pm-ac="${esc(c.id)}" draggable="${!Y.silinenler}" title="${esc(c.baslik)}">
    <span class="pm-gorsel">
      ${k ? `<img src="${esc(k)}" alt="" loading="lazy" draggable="false">` : `<span class="kasa-yok">${ikon(c.medya.length ? TIP_IKON[ilk.tip] || 'dosya' : 'gorsel')}</span>`}
      ${ilk && ilk.tip !== 'gorsel' ? `<span class="pm-isaret">${ikon(TIP_IKON[ilk.tip])}</span>` : ''}
      ${c.medya.length > 1 ? `<span class="pm-adet">${c.medya.length}</span>` : ''}
    </span>
    <span class="pm-yazi">
      <span class="pm-baslik">${esc(c.baslik || 'Adsız çıktı')}</span>
      <span class="pm-bilgi">${!Y.marka ? `${esc(markaAdi(c.proje))} · ` : ''}${BICIM_AD[c.bicim] || 'Biçim yok'}</span>
      ${zaman ? `<span class="pm-zaman${gecti(c) ? ' gecti' : ''}">${ikon(c.durum === 'paylasildi' ? 'gonder' : 'saat')}${esc(zaman)}</span>` : ''}
      ${kanallar ? `<span class="pm-kanallar">${kanallar}</span>` : ''}
    </span>
  </button>`;
}

function cizGovde() {
  const g = $('#pmGovde');
  if (!g) return;
  if (Y.silinenler) {
    const l = gorunenler();
    g.innerHTML = l.length ? `<div class="pm-silinen">${l.map(kart).join('')}</div>` : `<div class="bos"><h2>Silinen çıktı yok</h2><p>Sildiğin çıktılar burada bekler; geri alabilir ya da kalıcı silebilirsin.</p></div>`;
    return;
  }
  g.innerHTML = `<div class="pm-sutunlar">${DURUMLAR.map((d) => {
    const l = sutunListesi(d);
    let ic = '';
    if (d === 'planli') {
      let son = null;
      for (const c of l) {
        const b = gunBasligi(c.planTarih);
        if (b !== son) ic += `<div class="pm-gun${b === 'Tarihi geçti' ? ' gecti' : ''}">${esc(b)}</div>`;
        son = b;
        ic += kart(c);
      }
    } else ic = l.map(kart).join('');
    return `<section class="pm-sutun" data-pm-durum="${d}" aria-label="${DURUM_AD[d]}">
      <header class="pm-sutun-ust">
        <h2>${DURUM_AD[d]} <span class="sayi">${l.length}</span></h2>
        <span class="kasa-aciklama">${DURUM_ACIKLAMA[d]}</span>
        ${d === 'hazir' && eklenebilir() ? `<button class="ikon-dugme kucuk" type="button" data-pm="ekle" data-durum="${d}" aria-label="Çıktı ekle" title="Çıktı ekle">${ikon('arti')}</button>` : ''}
      </header>
      <div class="pm-liste">${ic || `<p class="pm-bos">${d === 'hazir' ? (eklenebilir() ? 'Paylaşılacak görsel ve videoları buraya sürükle bırak' : 'Eklemek için yukarıdan marka seç') : d === 'planli' ? 'Tarih verilen çıktıyı buraya sürükle' : 'Paylaştığını buraya sürükle'}</p>`}</div>
    </section>`;
  }).join('')}</div>`;
}

function cizYukleme() {
  const k = $('#pmYukleme');
  if (!k) return;
  const gorunen = yuklemeler.filter((y) => y.durum !== 'bitti' || yuklemeSuruyor);
  k.hidden = !gorunen.length;
  if (!gorunen.length) return;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  const hatali = yuklemeler.filter((y) => y.durum === 'hata');
  k.innerHTML = `
    <div class="ky-ust"><strong>${yuklemeSuruyor ? `Yükleniyor · ${biten}/${yuklemeler.length}` : hatali.length ? `${hatali.length} dosya eklenemedi` : 'Bitti'}</strong>
      ${yuklemeSuruyor ? '' : `<button class="ikon-dugme kucuk" type="button" data-pm="yukleme-kapat" aria-label="Kapat">${ikon('kapat')}</button>`}</div>
    <div class="ky-liste">${gorunen.slice(0, 40).map((y) => `
      <div class="ky-satir ${y.durum}">
        <span class="ky-ad" title="${esc(y.ad)}">${esc(y.ad)}</span>
        <span class="ky-durum">${y.durum === 'hata' ? esc(y.hata) : y.durum === 'bitti' ? ikon('tik') : y.durum === 'yukleniyor' ? `%${y.yuzde}` : 'sırada'}</span>
        ${y.durum === 'yukleniyor' ? `<span class="ky-cubuk"><span style="width:${y.yuzde}%"></span></span>` : ''}
      </div>`).join('')}</div>`;
}

// ---------- Yükleme ----------
function gonder(is) {
  return new Promise((coz, reddet) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `/api/kasa/cikti/${encodeURIComponent(is.cikti)}/medya?ad=${encodeURIComponent(is.f.name)}`);
    x.setRequestHeader('content-type', 'application/octet-stream');
    let son = 0;
    x.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      is.yuzde = Math.min(99, Math.round((e.loaded / e.total) * 100));
      if (Date.now() - son > 250) {
        son = Date.now();
        cizYukleme();
      }
    };
    x.onload = () => {
      let j = {};
      try {
        j = JSON.parse(x.responseText);
      } catch { /* boş yanıt */ }
      if (x.status >= 200 && x.status < 300 && j.cikti) coz(j.cikti);
      else reddet(new Error(j.hata || 'Eklenemedi'));
    };
    x.onerror = () => reddet(new Error('Bağlantı koptu'));
    x.send(is.f);
  });
}

// Dosyalar ya her biri ayrı çıktı olur ya da hepsi tek çıktı (carousel). hedefCikti verilirse ona eklenir.
async function dosyalariEkle(dosyalar, { durum = 'hazir', tek = false, hedefCikti = null } = {}) {
  const uygun = dosyalar.filter((f) => UZANTILAR.test(f.name) && !f.name.startsWith('.'));
  if (!uygun.length) return ctx.bildir('Eklenecek görsel ya da video bulunamadı');
  if (uygun.length < dosyalar.length) ctx.bildir(`${dosyalar.length - uygun.length} dosya görsel/video olmadığı için atlandı`);
  const proje = hedefCikti ? ciktiAl(hedefCikti).proje : Y.marka;
  if (!proje) return ctx.bildir('Önce yukarıdan bir marka seç');
  if (!yuklemeSuruyor) yuklemeler.length = 0;
  try {
    let ortak = hedefCikti;
    if (!ortak && tek) {
      const { cikti } = await api('/cikti', { method: 'POST', body: { proje, durum } });
      yaz(cikti);
      ortak = cikti.id;
    }
    for (const f of uygun) {
      let hedef = ortak;
      if (!hedef) {
        const { cikti } = await api('/cikti', { method: 'POST', body: { proje, durum } });
        yaz(cikti);
        hedef = cikti.id;
      }
      yuklemeler.push({ f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '', cikti: hedef });
    }
  } catch (e) {
    return ctx.bildir(e.message);
  }
  cizYukleme();
  if (yuklemeSuruyor) return;
  yuklemeSuruyor = true;
  // Aynı çıktıya giden dosyalar sırayla gider (carousel sırası korunur); farklı çıktılar ikişer ikişer.
  const isci = async () => {
    for (let is; (is = yuklemeler.find((y) => y.durum === 'bekliyor' && !yuklemeler.some((z) => z.durum === 'yukleniyor' && z.cikti === y.cikti))); ) {
      is.durum = 'yukleniyor';
      cizYukleme();
      try {
        yaz(await gonder(is));
        is.durum = 'bitti';
      } catch (e) {
        is.durum = 'hata';
        is.hata = e.message;
      }
      is.f = null;
      if (acik) {
        cizUst();
        cizGovde();
        if (Y.bakilan === is.cikti) bak(is.cikti, true);
      }
      cizYukleme();
    }
  };
  await Promise.all([isci(), isci()]);
  yuklemeSuruyor = false;
  // Hiç dosyası yüklenemeyen boş çıktılar kalmasın.
  for (const c of C.filter((c) => !c.medya.length && yuklemeler.some((y) => y.cikti === c.id))) {
    await api('/cikti/' + c.id, { method: 'PATCH', body: { silindi: true } }).catch(() => {});
    await api('/cikti/' + c.id, { method: 'DELETE' }).catch(() => {});
    C = C.filter((x) => x.id !== c.id);
  }
  const hata = yuklemeler.filter((y) => y.durum === 'hata').length;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  ctx.bildir(hata ? `${biten} dosya eklendi, ${hata} dosya eklenemedi` : `${biten} dosya eklendi`);
  if (!hata) yuklemeler.length = 0;
  if (acik) {
    cizUst();
    cizGovde();
  }
  cizYukleme();
}

// Birden çok dosya bırakılınca sor: ayrı ayrı mı, tek gönderi (carousel) mi?
function coklusor(dosyalar, durum) {
  const uygun = dosyalar.filter((f) => UZANTILAR.test(f.name) && !f.name.startsWith('.'));
  if (uygun.length <= 1) return dosyalariEkle(dosyalar, { durum });
  bekleyenDosyalar = { dosyalar, durum };
  let d = $('#pmSecim');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'pmSecim';
    d.className = 'ag-pencere pm-secim';
    document.body.appendChild(d);
    d.addEventListener('close', () => {
      const b = bekleyenDosyalar;
      bekleyenDosyalar = null;
      if (b && (d.returnValue === 'ayri' || d.returnValue === 'tek')) dosyalariEkle(b.dosyalar, { durum: b.durum, tek: d.returnValue === 'tek' });
    });
  }
  d.innerHTML = `<form method="dialog">
    <h2>${uygun.length} dosya nasıl eklensin?</h2>
    <p>Her biri ayrı bir paylaşım olabilir ya da hepsi tek gönderi (carousel) olarak birlikte durur.</p>
    <div class="pm-secim-dugmeler">
      <button class="dugme" value="ayri">${ikon('hepsi')}${uygun.length} ayrı çıktı</button>
      <button class="dugme birincil" value="tek">${ikon('carousel')}Tek gönderi (carousel)</button>
    </div>
    <div class="ag-alt"><button class="dugme sade" value="iptal">Vazgeç</button></div>
  </form>`;
  d.returnValue = '';
  d.showModal();
}

function dosyaSec(cb) {
  const g = document.createElement('input');
  g.type = 'file';
  g.multiple = true;
  g.accept = 'image/*,video/*,audio/*,application/pdf,.heic,.heif,.mov,.m4v,.m4a,.aiff,.flac,.opus,.pdf';
  g.addEventListener('change', () => cb([...g.files]));
  g.click();
}

async function surukleneniTopla(dt) {
  const girdiler = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!girdiler.length) return [...dt.files];
  const sonuc = [];
  const gez = async (g) => {
    if (g.name.startsWith('.')) return;
    if (g.isFile) {
      sonuc.push(await new Promise((coz, reddet) => g.file(coz, reddet)).catch(() => null));
      return;
    }
    const okuyucu = g.createReader();
    for (;;) {
      const parca = await new Promise((coz) => okuyucu.readEntries(coz, () => coz([])));
      if (!parca.length) break;
      for (const alt of parca) await gez(alt);
    }
  };
  for (const g of girdiler) await gez(g);
  return sonuc.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
}

// ---------- Durum değiştirme ----------
async function guncelle(id, alanlar) {
  const { cikti } = await api('/cikti/' + id, { method: 'PATCH', body: alanlar });
  yaz(cikti);
  cizUst();
  cizGovde();
  return cikti;
}
async function durumDegistir(id, durum) {
  const c = ciktiAl(id);
  if (!c || c.durum === durum) return;
  try {
    const yeni = await guncelle(id, { durum });
    ctx.bildir(`“${yeni.baslik || 'Çıktı'}” → ${DURUM_AD[durum]}`);
    // Tarihsiz planlananın tarihi hemen sorulur.
    if (durum === 'planli' && !yeni.planTarih) {
      bak(id);
      setTimeout(() => $('#pbPlan')?.focus(), 60);
    }
  } catch (e) {
    ctx.bildir(e.message);
  }
}

// ---------- Bakış penceresi ----------
function pencere() {
  let d = $('#pmBak');
  if (d) return d;
  d = document.createElement('dialog');
  d.className = 'kasa-bak pm-bak';
  d.id = 'pmBak';
  d.setAttribute('aria-label', 'Çıktı ayrıntısı');
  document.body.appendChild(d);
  d.addEventListener('close', () => {
    Y.bakilan = null;
    d.innerHTML = '';
  });
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  return d;
}

function bak(id, yerinde = false) {
  const c = ciktiAl(id);
  if (!c) return;
  if (Y.bakilan !== id) Y.sahne = 0;
  Y.bakilan = id;
  Y.sahne = Math.min(Y.sahne, Math.max(0, c.medya.length - 1));
  const p = pencere();
  const liste = siraliHepsi();
  const sira = liste.findIndex((x) => x.id === id);
  const m = c.medya[Y.sahne];
  const sahne = !m
    ? `<div class="pm-sahne-bos">${ikon('gorsel')}<span>Bu çıktıda dosya yok</span><button class="dugme" type="button" data-pb="dosya-ekle">${ikon('yukle')}Dosya ekle</button></div>`
    : sahneHtml(m);
  const odak = document.activeElement?.id;
  p.innerHTML = `<div class="kb-ic">
    <div class="kb-sahne-kap">
      <div class="kb-sahne-ust">
        <span class="kb-sira">${sira >= 0 ? `${sira + 1} / ${liste.length}` : ''}</span>
        <div class="sahne-gezin">
          <button class="ikon-dugme" type="button" data-pb="onceki" aria-label="Önceki çıktı" ${sira <= 0 ? 'disabled' : ''}>${ikon('sol')}</button>
          <button class="ikon-dugme" type="button" data-pb="sonraki" aria-label="Sonraki çıktı" ${sira < 0 || sira >= liste.length - 1 ? 'disabled' : ''}>${ikon('sag')}</button>
          <button class="ikon-dugme" type="button" data-pb="kapat" aria-label="Kapat">${ikon('kapat')}</button>
        </div>
      </div>
      <div class="kb-sahne"><div class="kb-sahne-ic${m?.tip === 'pdf' ? ' pdf' : ''}">${sahne}</div></div>
      ${c.medya.length ? `<div class="pm-seridi">
        ${c.medya.map((x, i) => `<div class="pm-serit-oge${i === Y.sahne ? ' secili' : ''}">
          <button type="button" data-pb-sahne="${i}" title="${esc(x.ad)} · ${boyutYaz(x.boyut)}">${kucukYol(x) ? `<img src="${esc(kucukYol(x))}" alt="">` : ikon(TIP_IKON[x.tip] || 'dosya')}${x.tip !== 'gorsel' ? `<span class="pm-isaret">${ikon(TIP_IKON[x.tip])}</span>` : ''}</button>
          <a class="ikon-dugme kucuk" href="${esc(medyaYol(x))}?indir" download title="İndir" aria-label="${esc(x.ad)} indir">${ikon('indir')}</a>
          <button class="ikon-dugme kucuk" type="button" data-pb-medya-sil="${esc(x.id)}" title="Çıktıdan çıkar" aria-label="${esc(x.ad)} çıkar">${ikon('kapat')}</button>
        </div>`).join('')}
        <button class="pm-serit-ekle" type="button" data-pb="dosya-ekle" title="Bu çıktıya dosya ekle (carousel)" aria-label="Dosya ekle">${ikon('arti')}</button>
      </div>` : ''}
    </div>
    <div class="kb-panel">
      <label class="kb-alan"><span>Başlık</span><input id="pbBaslik" value="${esc(c.baslik)}" maxlength="160" placeholder="Ör. Yaz kampanyası · tanıtım videosu"></label>
      <div class="pb-iki">
        <label class="kb-alan"><span>Marka</span><select id="pbMarka">${c.proje ? '' : '<option value="" selected>Markasız</option>'}${ctx.veri.projeler.map((x) => `<option value="${esc(x.id)}"${x.id === c.proje ? ' selected' : ''}>${esc(x.ad)}</option>`).join('')}</select></label>
        <label class="kb-alan"><span>Biçim</span><select id="pbBicim">${BICIMLER.map((b) => `<option value="${b}"${b === c.bicim ? ' selected' : ''}>${BICIM_AD[b]}</option>`).join('')}</select></label>
      </div>
      <div class="kb-alan"><span>Durum</span>
        <div class="mod-anahtar" role="radiogroup" aria-label="Durum">
          ${DURUMLAR.map((d) => `<button type="button" role="radio" data-pb-durum="${d}" aria-checked="${c.durum === d}" aria-selected="${c.durum === d}">${DURUM_AD[d]}</button>`).join('')}
        </div>
      </div>
      ${c.durum === 'planli' ? `<label class="kb-alan"><span>Paylaşım zamanı${gecti(c) ? ' · <em class="pm-gecti-yazi">tarihi geçti</em>' : ''}</span><input type="datetime-local" id="pbPlan" value="${yerelGiris(c.planTarih)}"></label>` : ''}
      ${c.durum === 'paylasildi' ? `<label class="kb-alan"><span>Paylaşıldığı zaman</span><input type="datetime-local" id="pbPaylasim" value="${yerelGiris(c.paylasimTarih)}"></label>
        <label class="kb-alan"><span>Gönderi linki</span><span class="pb-link"><input id="pbLink" value="${esc(c.link)}" placeholder="https://instagram.com/p/…" inputmode="url">${c.link ? `<a class="ikon-dugme" href="${esc(c.link)}" target="_blank" rel="noopener noreferrer" title="Gönderiyi aç" aria-label="Gönderiyi aç">${ikon('dis')}</a>` : ''}</span></label>` : ''}
      <div class="kb-alan"><span>Kanallar</span>
        <div class="secenekler">${KANALLAR.map((x) => `<button class="secenek" type="button" data-pb-kanal="${x}" aria-pressed="${c.kanallar.includes(x)}">${ikon(x)}${KANAL_AD[x]}</button>`).join('')}</div>
      </div>
      <label class="kb-alan"><span class="pb-etiket">Gönderi açıklaması ${c.aciklama ? `<button class="dugme sade pb-kopyala" type="button" data-pb="kopyala">${ikon('kopya')}Kopyala</button>` : ''}</span><textarea id="pbAciklama" rows="5" placeholder="Paylaşırken kullanılacak metin, etiketler">${esc(c.aciklama)}</textarea></label>
      <label class="kb-alan"><span>Not</span><textarea id="pbNot" rows="2" placeholder="Ör. Müzik lisanslı, reklam olarak da kullanılacak">${esc(c.not)}</textarea></label>
      <div class="kb-is">
        <button class="dugme" type="button" data-pb="kod" title="Bu çıktının kodunu kopyala; Claude sohbetine yapıştırınca Claude dosyaları ve açıklamayı doğrudan Havuz'dan alır">${ikon('kopya')}Kodu kopyala</button>
        ${c.medya.length ? `<button class="dugme" type="button" data-pb="indir">${ikon('indir')}${c.medya.length > 1 ? `Hepsini indir (${c.medya.length})` : 'Özgün dosyayı indir'}</button>` : ''}
        ${c.silindi
          ? `<button class="dugme" type="button" data-pb="geri">${ikon('geri')}Geri al</button>
             <button class="dugme tehlike" type="button" data-pb="kalici">${ikon('cop')}Kalıcı sil</button>`
          : `<button class="dugme sade tehlike" type="button" data-pb="sil">${ikon('cop')}Sil</button>`}
      </div>
    </div>
  </div>`;
  if (!p.open) p.showModal();
  if (yerinde && odak && $('#' + odak)) $('#' + odak).focus({ preventScroll: true });
  else if (!yerinde) p.querySelector('[data-pb="kapat"]').focus({ preventScroll: true });
}

function gezin(yon) {
  const l = siraliHepsi();
  const i = l.findIndex((x) => x.id === Y.bakilan);
  if (l[i + yon]) bak(l[i + yon].id);
}

function tikla(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------- Olaylar ----------
function kur() {
  kuruldu = true;
  const kok = $('#paylasim');

  kok.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pm]');
    if (b) {
      const ne = b.dataset.pm;
      if (ne === 'ekle') return dosyaSec((f) => coklusor(f, b.dataset.durum || 'hazir'));
      if (ne === 'silinenler' || ne === 'silinen-kapat') {
        Y.silinenler = ne === 'silinenler';
        window.scrollTo({ top: 0 });
        return ciz();
      }
      if (ne === 'yukleme-kapat') {
        yuklemeler.length = 0;
        return cizYukleme();
      }
    }
    const bi = e.target.closest('[data-pm-bicim]');
    if (bi) {
      Y.bicim = bi.dataset.pmBicim;
      cizUst();
      return cizGovde();
    }
    const k = e.target.closest('[data-pm-ac]');
    if (k) bak(k.dataset.pmAc);
  });
  kok.addEventListener('change', (e) => {
    if (e.target.id !== 'pmMarka') return;
    markaSec(e.target.value);
    Y.silinenler = Y.silinenler && markadakiler().some((c) => c.silindi);
    ciz();
  });

  // Sürükle bırak: kart sütundan sütuna taşınır; bilgisayardan gelen dosyalar bırakılan sütuna eklenir.
  let suruklenen = null;
  const temizle = () => kok.querySelectorAll('.birakiyor').forEach((x) => x.classList.remove('birakiyor'));
  kok.addEventListener('dragstart', (e) => {
    const k = e.target.closest?.('[data-pm-ac]');
    if (!k) return;
    suruklenen = k.dataset.pmAc;
    e.dataTransfer.setData(SURUKLE_TUR, suruklenen);
    e.dataTransfer.effectAllowed = 'move';
    k.classList.add('suruklenen');
  });
  kok.addEventListener('dragend', (e) => {
    e.target.closest?.('[data-pm-ac]')?.classList.remove('suruklenen');
    suruklenen = null;
    temizle();
  });
  kok.addEventListener('dragover', (e) => {
    const tipler = [...e.dataTransfer.types];
    const sutun = e.target.closest?.('[data-pm-durum]');
    if (tipler.includes(SURUKLE_TUR)) {
      if (!sutun) return temizle();
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    } else if (tipler.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = eklenebilir() ? 'copy' : 'none';
    } else return;
    const h = sutun || kok;
    if (!h.classList.contains('birakiyor')) {
      temizle();
      h.classList.add('birakiyor');
    }
  });
  kok.addEventListener('dragleave', (e) => {
    if (!kok.contains(e.relatedTarget)) temizle();
  });
  kok.addEventListener('drop', async (e) => {
    const tipler = [...e.dataTransfer.types];
    const sutun = e.target.closest?.('[data-pm-durum]');
    if (tipler.includes(SURUKLE_TUR)) {
      e.preventDefault();
      temizle();
      const id = suruklenen || e.dataTransfer.getData(SURUKLE_TUR);
      suruklenen = null;
      if (sutun && id) durumDegistir(id, sutun.dataset.pmDurum);
      return;
    }
    if (!tipler.includes('Files')) return;
    e.preventDefault();
    temizle();
    if (!eklenebilir()) return ctx.bildir('Önce yukarıdan bir marka seç');
    coklusor(await surukleneniTopla(e.dataTransfer), sutun?.dataset.pmDurum || 'hazir');
  });
  document.addEventListener('drop', (e) => {
    if (acik && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault();
  });

  // Bakış penceresi
  document.addEventListener('click', async (e) => {
    const p = $('#pmBak');
    if (!p?.open || !p.contains(e.target)) return;
    const id = Y.bakilan;
    const c = ciktiAl(id);
    try {
      const sh = e.target.closest('[data-pb-sahne]');
      if (sh) {
        Y.sahne = Number(sh.dataset.pbSahne);
        return bak(id, true);
      }
      const d = e.target.closest('[data-pb-durum]');
      if (d) {
        await durumDegistir(id, d.dataset.pbDurum);
        if (Y.bakilan === id) bak(id, true);
        if (d.dataset.pbDurum === 'planli') setTimeout(() => $('#pbPlan')?.focus(), 60);
        return;
      }
      const kn = e.target.closest('[data-pb-kanal]');
      if (kn) {
        const kanallar = c.kanallar.includes(kn.dataset.pbKanal) ? c.kanallar.filter((x) => x !== kn.dataset.pbKanal) : [...c.kanallar, kn.dataset.pbKanal];
        await guncelle(id, { kanallar });
        return bak(id, true);
      }
      const ms = e.target.closest('[data-pb-medya-sil]');
      if (ms) {
        const md = c.medya.find((x) => x.id === ms.dataset.pbMedyaSil);
        if (!confirm(`“${md.ad}” bu çıktıdan çıkarılsın mı? Dosya silinir.`)) return;
        const { cikti } = await api(`/cikti/${id}/medya/${md.id}`, { method: 'DELETE' });
        yaz(cikti);
        cizUst();
        cizGovde();
        return bak(id, true);
      }
      const b = e.target.closest('[data-pb]');
      if (!b) return;
      const ne = b.dataset.pb;
      if (ne === 'kod') return refKopyala([{ tur: 'cikti', id, baslik: c.baslik || c.medya[0]?.ad || 'Adsız çıktı', baglam: `${c.proje ? markaAdi(c.proje) : 'Markasız'} › Paylaşım Masası` }], ctx.bildir);
      if (ne === 'kapat') return p.close();
      if (ne === 'onceki') return gezin(-1);
      if (ne === 'sonraki') return gezin(1);
      if (ne === 'dosya-ekle') return dosyaSec((f) => dosyalariEkle(f, { hedefCikti: id }));
      if (ne === 'kopyala') {
        await panoyaKopyala(c.aciklama);
        return ctx.bildir('Açıklama kopyalandı');
      }
      if (ne === 'indir') {
        if (c.medya.length === 1) return tikla(medyaYol(c.medya[0]) + '?indir');
        const j = await api('/paket', { method: 'POST', body: { ciktilar: [id], ad: `${markaAdi(c.proje)} - ${c.baslik || 'Çıktı'}` } });
        tikla(j.url);
        return ctx.bildir(`${j.adet} dosya ZIP olarak iniyor`);
      }
      if (ne === 'sil' || ne === 'geri') {
        const l = siraliHepsi();
        const i = l.findIndex((x) => x.id === id);
        await guncelle(id, { silindi: ne === 'sil' });
        ctx.bildir(ne === 'sil' ? 'Silinenlere taşındı; oradan geri alabilirsin' : 'Masaya geri alındı');
        if (Y.silinenler && !markadakiler().some((x) => x.silindi)) {
          Y.silinenler = false;
          ciz();
          return p.close();
        }
        const yeni = siraliHepsi();
        const s = yeni[Math.min(i, yeni.length - 1)];
        return s ? bak(s.id) : p.close();
      }
      if (ne === 'kalici') {
        if (!confirm(`“${c.baslik || 'Çıktı'}” kalıcı olarak silinsin mi? ${c.medya.length} dosya bilgisayardan da silinir, geri alınamaz.`)) return;
        await api('/cikti/' + id, { method: 'DELETE' });
        C = C.filter((x) => x.id !== id);
        p.close();
        if (!markadakiler().some((x) => x.silindi)) Y.silinenler = false;
        ciz();
        ctx.bildir('Kalıcı olarak silindi');
      }
    } catch (err) {
      ctx.bildir(err.message);
    }
  });
  document.addEventListener('change', async (e) => {
    const p = $('#pmBak');
    if (!p?.open || !p.contains(e.target)) return;
    const id = Y.bakilan;
    const t = e.target;
    try {
      if (t.id === 'pbBaslik') await guncelle(id, { baslik: t.value });
      else if (t.id === 'pbAciklama') {
        await guncelle(id, { aciklama: t.value });
        bak(id, true);
      } else if (t.id === 'pbNot') await guncelle(id, { not: t.value });
      else if (t.id === 'pbMarka' && t.value) await guncelle(id, { proje: t.value });
      else if (t.id === 'pbBicim') await guncelle(id, { bicim: t.value });
      else if (t.id === 'pbPlan') {
        await guncelle(id, { planTarih: t.value ? new Date(t.value).toISOString() : null });
        bak(id, true);
      } else if (t.id === 'pbPaylasim') await guncelle(id, { paylasimTarih: t.value ? new Date(t.value).toISOString() : null });
      else if (t.id === 'pbLink') {
        const v = t.value.trim();
        if (v && !/^https?:\/\//i.test(v)) return ctx.bildir('Link https:// ile başlamalı');
        await guncelle(id, { link: v });
        bak(id, true);
      } else return;
      ctx.bildir('Kaydedildi');
    } catch (err) {
      ctx.bildir(err.message);
    }
  });
  document.addEventListener('keydown', (e) => {
    const p = $('#pmBak');
    if (!p?.open || e.target.closest?.('input, textarea, select, video')) return;
    if (e.key === 'ArrowRight') gezin(1);
    if (e.key === 'ArrowLeft') gezin(-1);
  });
  window.addEventListener('beforeunload', (e) => {
    if (yuklemeSuruyor) e.preventDefault();
  });
}
