// Marka Kasası arayüzü: markanın ham ve düzenlenmiş görsel/videoları, iç içe klasörler.
// Yükle, bak, seç, indir (tek dosya ya da ZIP), klasöre taşı, not düş.
import { refKopyala } from './ref.js';

const $ = (s, k = document) => k.querySelector(s);

let ctx; // { veri, ikon, esc, bildir, api }
let K = null; // sunucudaki dosyalar
let KL = []; // sunucudaki klasörler
let acik = false;
let kuruldu = false;
const Y = { marka: '', klasor: null, sinif: 'hepsi', tip: 'hepsi', silinenler: false, bakilan: null, secim: null, duzenlenenKlasor: null, birArada: false };
// birArada: bulunduğun yerin (marka ya da klasör) bütün alt klasörlerindeki dosyalar tek ızgarada; kartta klasör yolu yazar.
Y.boyut = 'hepsi';
try {
  Y.birArada = localStorage.getItem('havuz-kasa-birarada') === '1';
  Y.boyut = localStorage.getItem('havuz-kasa-boyut') || 'hepsi';
} catch { /* depolama kapalı */ }
// Boyut süzgeci: ölçü oranı (o:…) ya da dosya boyutu (b:…). Oranı olmayan dosya (ses, PDF) oran süzgecinde görünmez.
const BOYUTLAR = [
  ['hepsi', 'Bütün boyutlar'],
  ['o:916', 'Dikey 9:16 (story, reels)'],
  ['o:45', 'Dikey 4:5 · 3:4 (post)'],
  ['o:11', 'Kare 1:1'],
  ['o:yatay', 'Yatay (16:9 vb.)'],
  ['b:kucuk', '10 MB altı'],
  ['b:orta', '10–100 MB'],
  ['b:buyuk', '100 MB üstü'],
];
function boyutUyar(d, b = Y.boyut) {
  if (b === 'hepsi') return true;
  if (b.startsWith('b:')) {
    const mb = (d.boyut || 0) / 1024 ** 2;
    return b === 'b:kucuk' ? mb < 10 : b === 'b:orta' ? mb >= 10 && mb <= 100 : mb > 100;
  }
  if (!d.en || !d.boy) return false;
  const r = d.boy / d.en;
  if (b === 'o:916') return r >= 1.6;
  if (b === 'o:45') return r >= 1.15 && r < 1.6;
  if (b === 'o:11') return r >= 0.87 && r < 1.15;
  return r < 0.87;
}
// Seçim: dosya kimlikleri ve klasör kimlikleri ayrı tutulur.
const secimYeni = () => ({ dosya: new Set(), klasor: new Set() });
const yuklemeler = []; // { ad, yuzde, durum: 'bekliyor'|'yukleniyor'|'bitti'|'hata', hata }
let yuklemeSuruyor = false;

const SINIF_AD = { ham: 'Ham', duzenlenmis: 'Düzenlenmiş' };
const SINIF_ACIKLAMA = { ham: 'Çekimler, ham görseller ve videolar', duzenlenmis: 'Kurgusu, rengi, edit\'i bitmiş işler' };
const UZANTILAR = /\.(jpe?g|png|webp|gif|avif|heic|heif|mp4|mov|m4v|webm|mp3|m4a|aac|wav|aiff?|ogg|opus|flac|pdf)$/i;
const SURUKLE_TUR = 'application/x-kasa';

const esc = (s) => ctx.esc(s);
const ikon = (a) => ctx.ikon(a);
const api = (yol, sec) => ctx.api('/api/kasa' + yol, sec);
const markaAdi = (id) => ctx.veri.projeler.find((p) => p.id === id)?.ad || 'Markasız';
const boyutYaz = (b) => (b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1).replace('.', ',') + ' GB' : b >= 1024 ** 2 ? Math.round(b / 1024 ** 2) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const sureYaz = (s) => {
  if (!s) return '';
  const t = Math.round(s);
  const sa = Math.floor(t / 3600);
  const dk = Math.floor((t % 3600) / 60);
  const sn = String(t % 60).padStart(2, '0');
  return sa ? `${sa}:${String(dk).padStart(2, '0')}:${sn}` : `${dk}:${sn}`;
};
const tarihYaz = (iso) => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const medyaYol = (d) => '/kasa-medya/' + d.dosya;
const kucukYol = (d) => (d.kucuk ? '/kasa-medya/' + d.kucuk : null);
const klasorBul = (id) => KL.find((x) => x.id === id);
// Video, ses ve PDF için oynatıcı/görüntüleyici; görselde özgün (HEIC'te büyük kopya).
function sahneHtml(m, { otomatik = false } = {}) {
  const kapak = kucukYol(m);
  if (m.tip === 'video') return `<video src="${esc(medyaYol(m))}" controls ${otomatik ? 'autoplay ' : ''}playsinline preload="metadata" ${kapak ? `poster="${esc(kapak)}"` : ''}></video>`;
  if (m.tip === 'ses') return `<div class="ses-sahne">${kapak ? `<img src="${esc(kapak)}" alt="">` : ''}<audio src="${esc(medyaYol(m))}" controls preload="metadata"></audio></div>`;
  if (m.tip === 'pdf') return `<iframe class="pdf-sahne kb-pdf" src="${esc(medyaYol(m))}#view=FitH" title="${esc(m.ad)}"></iframe>`;
  return `<img src="${esc(m.goruntu ? '/kasa-medya/' + m.goruntu : medyaYol(m))}" alt="${esc(m.ad)}">`;
}
const TIP_IKON = { gorsel: 'gorsel', video: 'video', ses: 'muzik', pdf: 'pdf' };

const siraliAd = (a, b) => a.ad.localeCompare(b.ad, 'tr', { numeric: true });

// ---------- Aç / kapat ----------
export async function kasaAc(c) {
  ctx = c;
  if (!kuruldu) kur();
  const ilk = !acik;
  acik = true;
  if (!K) {
    $('#kasa').innerHTML = `<p class="kasa-bekle">Kasa açılıyor…</p>`;
    try {
      Y.marka = localStorage.getItem('havuz-kasa-marka') || '';
    } catch { /* depolama kapalı */ }
    try {
      await yukle();
    } catch (e) {
      $('#kasa').innerHTML = `<p class="kasa-bekle">Kasa açılamadı: ${esc(e.message)}</p>`;
      return;
    }
    ciz();
  } else if (ilk) {
    ciz();
    yukle().then(() => acik && ciz()).catch(() => {});
  } else if (!$('#kasaUst')?.contains(document.activeElement)) {
    cizUst(); // proje adları değişmiş olabilir; marka listesi açıkken yeniden çizilmez
  }
}
export function kasaKapat() {
  if (!acik) return;
  acik = false;
  const d = $('#kasaBak');
  if (d?.open) d.close();
  document.body.classList.remove('kasa-secimde');
}

function veriAl(j) {
  if (j.dosyalar) K = j.dosyalar;
  if (j.klasorler) KL = j.klasorler;
  if (Y.klasor && !klasorBul(Y.klasor)) Y.klasor = null;
}
async function yukle() {
  veriAl(await api(''));
  if (Y.marka && Y.marka !== 'markasiz' && !ctx.veri.projeler.some((p) => p.id === Y.marka)) Y.marka = '';
}

function markaSec(id) {
  Y.marka = id;
  Y.klasor = null;
  Y.secim = null;
  try {
    localStorage.setItem('havuz-kasa-marka', id);
  } catch { /* depolama kapalı */ }
}
function klasoreGit(id) {
  Y.klasor = id || null;
  Y.duzenlenenKlasor = null;
  window.scrollTo({ top: 0 });
  cizUst();
  cizGovde();
  cizSecim();
}

// ---------- Süzme ----------
function markadakiler() {
  return K.filter((d) => {
    if (Y.marka === 'markasiz') return !d.proje;
    return !Y.marka || d.proje === Y.marka;
  });
}
// Tek bir marka açıkken klasör yapısı görünür; "Tüm markalar", "Markasız" ve "Silinenler" düz listedir.
const klasorlu = () => !!Y.marka && Y.marka !== 'markasiz' && !Y.silinenler;
function gorunenler({ sinifHaric = false, tipHaric = false, boyutHaric = false } = {}) {
  const alt = birArada() && Y.klasor ? new Set(altKimlikler(Y.klasor)) : null;
  return markadakiler()
    .filter((d) => d.silindi === Y.silinenler)
    .filter((d) => !klasorlu() || (birArada() ? !alt || alt.has(d.klasor) : (d.klasor || null) === Y.klasor))
    .filter((d) => sinifHaric || Y.sinif === 'hepsi' || d.sinif === Y.sinif)
    .filter((d) => tipHaric || Y.tip === 'hepsi' || d.tip === Y.tip)
    .filter((d) => boyutHaric || boyutUyar(d))
    .sort((a, b) => (b.eklendi > a.eklendi ? 1 : -1));
}
const birArada = () => Y.birArada && klasorlu();
// Dosyanın bulunduğun yere göre klasör yolu ("Çekim / Ham çekimler"); bulunduğun klasördeyse boş.
function goreliYol(d) {
  if (!d.klasor || d.klasor === Y.klasor) return '';
  const yol = klasorYolu(d.klasor);
  const i = Y.klasor ? yol.findIndex((x) => x.id === Y.klasor) : -1;
  return yol.slice(i + 1).map((x) => x.ad).join(' / ');
}
const buradakiKlasorler = () => (klasorlu() && !birArada() ? KL.filter((x) => x.proje === Y.marka && (x.ust || null) === Y.klasor).sort(siraliAd) : []);
const yuklenebilir = () => klasorlu();
function altKimlikler(id) {
  const sonuc = [id];
  for (let i = 0; i < sonuc.length; i++) for (const x of KL) if (x.ust === sonuc[i]) sonuc.push(x.id);
  return sonuc;
}
function klasorIcerigi(id) {
  const idler = new Set(altKimlikler(id));
  return K.filter((d) => !d.silindi && idler.has(d.klasor));
}
function klasorYolu(id) {
  const yol = [];
  for (let x = klasorBul(id); x; x = klasorBul(x.ust)) yol.unshift(x);
  return yol;
}
// Markanın bütün klasörleri, "Üst / Alt" adıyla (taşıma listeleri için).
function klasorSecenekleri(proje, haric = new Set()) {
  const liste = [];
  const gez = (ust, onek) => {
    for (const x of KL.filter((y) => y.proje === proje && (y.ust || null) === ust).sort(siraliAd)) {
      if (haric.has(x.id)) continue;
      liste.push({ id: x.id, ad: onek + x.ad });
      gez(x.id, onek + x.ad + ' / ');
    }
  };
  gez(null, '');
  return liste;
}

// ---------- Çizim ----------
function ciz() {
  if (!acik) return;
  $('#kasa').innerHTML = `<div class="gorunum-ust kasa-ust" id="kasaUst"></div><div id="kasaGovde"></div>
    <div class="secim-cubuk kasa-secim" id="kasaSecim" hidden role="toolbar" aria-label="Seçilenler"></div>
    <div class="kasa-yukleme" id="kasaYukleme" hidden></div>`;
  ustGozle();
  cizUst();
  cizGovde();
  cizSecim();
  cizYukleme();
}
// Yapışkan kasa başlığının yüksekliği (telefonda başlığın altına yapışan öğeler için).
let ustGozcu = null;
function ustGozle() {
  if (!window.ResizeObserver) return;
  ustGozcu ||= new ResizeObserver(([g]) => $('#kasa')?.style.setProperty('--kasa-ust-boy', Math.ceil(g.borderBoxSize?.[0]?.blockSize || g.target.offsetHeight) + 12 + 'px'));
  ustGozcu.disconnect();
  const u = $('#kasaUst');
  if (u) ustGozcu.observe(u);
}

// Referans kodu için başlık ve bağlam: marka › klasör.
const dosyaRefBilgi = (d) => ({ tur: 'kasa', id: d.id, baslik: d.ad, baglam: [d.proje ? markaAdi(d.proje) : 'Markasız', 'Marka Kasası', d.klasor ? klasorYolu(d.klasor).map((x) => x.ad).join(' / ') : ''].filter(Boolean).join(' › ') });

function cizUst() {
  const ust = $('#kasaUst');
  if (!ust) return;
  const markaSecenek = [
    `<option value="">Tüm markalar</option>`,
    ...ctx.veri.projeler.map((p) => `<option value="${esc(p.id)}"${Y.marka === p.id ? ' selected' : ''}>${esc(p.ad)}</option>`),
    ...(K.some((d) => !d.proje) ? [`<option value="markasiz"${Y.marka === 'markasiz' ? ' selected' : ''}>Markasız</option>`] : []),
  ].join('');
  const sinifListe = gorunenler({ sinifHaric: true });
  const tipListe = gorunenler({ tipHaric: true });
  const boyutListe = gorunenler({ boyutHaric: true });
  const silinenSayi = markadakiler().filter((d) => d.silindi).length;
  const sekme = (veri, deger, secili, ad, n, ikonAd) =>
    `<button class="sekme" role="tab" data-${veri}="${deger}" aria-selected="${secili}">${ikonAd ? ikon(ikonAd) : ''}${ad}<span class="sayi">${n}</span></button>`;
  const baslik = Y.silinenler ? 'Silinenler' : Y.marka && Y.marka !== 'markasiz' ? markaAdi(Y.marka) : Y.marka === 'markasiz' ? 'Markasız' : 'Marka Kasası';
  // Yol: Marka / Klasör / Alt klasör. Her parça tıklanır ve üstüne dosya bırakılınca oraya taşınır.
  const yol = klasorlu() ? klasorYolu(Y.klasor) : [];
  const yolHtml = yol.length
    ? `<button type="button" class="kasa-yol-parca" data-kasa-git="" data-tasi-hedef="">${esc(baslik)}</button>` +
      yol.map((x, i) => `<span class="kasa-yol-ayrac" aria-hidden="true">/</span>${i === yol.length - 1
        ? `<span class="kasa-yol-son">${esc(x.ad)}</span>`
        : `<button type="button" class="kasa-yol-parca" data-kasa-git="${esc(x.id)}" data-tasi-hedef="${esc(x.id)}">${esc(x.ad)}</button>`}`).join('')
    : esc(baslik);
  const secimde = !!Y.secim;
  ust.innerHTML = `
    <div class="baslik-grup">
      ${Y.silinenler ? `<button class="ikon-dugme" type="button" data-kasa="silinen-kapat" aria-label="Kasaya dön" title="Kasaya dön">${ikon('sol')}</button>` : ''}
      ${yol.length ? `<button class="ikon-dugme" type="button" data-kasa-git="${esc(yol.length > 1 ? yol[yol.length - 2].id : '')}" aria-label="Üst klasöre çık" title="Üst klasöre çık">${ikon('sol')}</button>` : ''}
      <h1 class="kasa-yol">${yolHtml}</h1>
      <label class="ekle-proje kasa-marka" title="Hangi markanın kasası">${ikon('kasa')}<select id="kasaMarka" aria-label="Marka">${markaSecenek}</select></label>
      <div class="gorunum-is">
        ${Y.silinenler ? '' : `
        <button class="dugme birincil" type="button" data-kasa="yukle" ${yuklenebilir() ? '' : 'disabled title="Önce bir marka seç"'}>${ikon('yukle')}Dosya ekle</button>
        <button class="dugme sade" type="button" data-kasa="klasor-yukle" ${yuklenebilir() ? 'title="Bilgisayardaki bir klasörü alt klasörleriyle olduğu gibi ekle. Birden çok klasörü aynı anda eklemek için klasörleri buraya sürükle bırak."' : 'disabled title="Önce bir marka seç"'}>${ikon('klasor-ac')}Klasör yükle</button>
        <button class="dugme sade" type="button" data-kasa="yeni-klasor" ${yuklenebilir() ? 'title="Burada yeni klasör oluştur"' : 'disabled title="Önce bir marka seç"'}>${ikon('proje')}Yeni klasör</button>`}
        ${klasorlu() ? `<button class="dugme sade" type="button" data-kasa="bir-arada" aria-pressed="${Y.birArada}" title="${Y.birArada ? 'Klasörleri ayrı ayrı göster' : 'Bütün alt klasörlerdeki dosyaları bir arada göster'}">${ikon('hepsi')}${Y.birArada ? 'Klasörlere ayır' : 'Hepsi bir arada'}</button>` : ''}
        <button class="dugme sade" type="button" data-kasa="${secimde ? 'secim-kapat' : 'secim-ac'}" aria-pressed="${secimde}" title="Dosya ve klasörleri seçip indir, taşı ya da sil">${ikon('tik')}${secimde ? 'Seçimi bitir' : 'Seç'}</button>
        ${!Y.silinenler && silinenSayi ? `<button class="dugme sade" type="button" data-kasa="silinenler">${ikon('cop')}Silinenler <span class="sayi">${silinenSayi}</span></button>` : ''}
      </div>
    </div>
    <div class="sekme-grup">
      <div class="sekmeler" role="tablist" aria-label="Bölüm">
        ${sekme('kasa-sinif', 'hepsi', Y.sinif === 'hepsi', 'Tümü', sinifListe.length)}
        ${sekme('kasa-sinif', 'ham', Y.sinif === 'ham', 'Ham', sinifListe.filter((d) => d.sinif === 'ham').length)}
        ${sekme('kasa-sinif', 'duzenlenmis', Y.sinif === 'duzenlenmis', 'Düzenlenmiş', sinifListe.filter((d) => d.sinif === 'duzenlenmis').length)}
      </div>
      <div class="sekmeler" role="tablist" aria-label="Tür">
        ${sekme('kasa-tip', 'hepsi', Y.tip === 'hepsi', 'Hepsi', tipListe.length)}
        ${sekme('kasa-tip', 'gorsel', Y.tip === 'gorsel', 'Görsel', tipListe.filter((d) => d.tip === 'gorsel').length, 'gorsel')}
        ${sekme('kasa-tip', 'video', Y.tip === 'video', 'Video', tipListe.filter((d) => d.tip === 'video').length, 'video')}
        ${[['ses', 'Ses'], ['pdf', 'PDF']].filter(([t]) => Y.tip === t || tipListe.some((d) => d.tip === t)).map(([t, ad]) => sekme('kasa-tip', t, Y.tip === t, ad, tipListe.filter((d) => d.tip === t).length, TIP_IKON[t])).join('')}
      </div>
      <label class="ekle-proje kasa-boyut${Y.boyut !== 'hepsi' ? ' etkin' : ''}" title="Boyuta göre süz">${ikon('sigdir')}<select id="kasaBoyut" aria-label="Boyut">
        ${BOYUTLAR.map(([k, ad], n) => `${n === 1 ? '<optgroup label="Ölçü">' : n === 5 ? '</optgroup><optgroup label="Dosya boyutu">' : ''}<option value="${k}"${Y.boyut === k ? ' selected' : ''}>${ad} (${boyutListe.filter((d) => boyutUyar(d, k)).length})</option>`).join('')}</optgroup>
      </select></label>
    </div>`;
  document.title = `${yol.length ? yol[yol.length - 1].ad : baslik} · Havuz`;
}

const secimIsaret = () => `<span class="secim-isaret" aria-hidden="true">${ikon('tik')}</span>`;
// Kart yalnız ilk göründüğünde belirir; yükleme sürerken ızgara her yenilendiğinde baştan yanıp sönmez.
const gorulen = new Set();
function kart(d) {
  const yeni = !gorulen.has(d.id);
  gorulen.add(d.id);
  const k = kucukYol(d);
  const oran = d.en && d.boy ? `${d.en}×${d.boy}` : '';
  const bilgi = [d.tip === 'video' || d.tip === 'ses' ? sureYaz(d.sure) : d.tip === 'pdf' ? (d.sayfa ? `${d.sayfa} sayfa` : 'PDF') : oran, boyutYaz(d.boyut)].filter(Boolean).join(' · ');
  const secili = Y.secim?.dosya.has(d.id);
  return `<button class="kasa-kart${yeni ? ' yeni' : ''}${secili ? ' secili' : ''}" type="button" data-kasa-ac="${esc(d.id)}" title="${esc(d.ad)}" draggable="${klasorlu()}" ${Y.secim ? `aria-pressed="${!!secili}"` : ''}>
    <span class="kasa-gorsel">
      ${secimIsaret()}
      ${k ? `<img src="${esc(k)}" alt="" loading="lazy" decoding="async" draggable="false">` : `<span class="kasa-yok">${ikon(TIP_IKON[d.tip] || 'dosya')}</span>`}
      ${d.tip !== 'gorsel' ? `<span class="oynat-isaret" title="${d.tip === 'ses' ? 'Ses' : d.tip === 'pdf' ? 'PDF' : 'Video'}">${ikon(TIP_IKON[d.tip])}</span>` : ''}
      ${Y.sinif === 'hepsi' && !bolumlu() ? `<span class="kasa-rozet">${SINIF_AD[d.sinif]}</span>` : ''}
      ${d.not ? `<span class="kasa-not-isaret" title="Notu var">${ikon('not')}</span>` : ''}
    </span>
    <span class="kasa-alt">
      <span class="kasa-ad">${esc(d.ad)}</span>
      <span class="kasa-bilgi">${!Y.marka ? `${esc(markaAdi(d.proje))} · ` : ''}${esc(bilgi)}</span>
      ${birArada() ? (() => {
        const yol = goreliYol(d);
        return `<span class="kasa-klasor-yolu" title="${esc(yol || 'Bu klasörde')}">${ikon('proje')}<span>${esc(yol || (Y.klasor ? 'Bu klasörde' : 'Ana klasörde'))}</span></span>`;
      })() : ''}
    </span>
  </button>`;
}

function klasorKart(x) {
  const icerik = klasorIcerigi(x.id);
  const kapak = icerik.find((d) => d.kucuk);
  const alt = KL.filter((y) => y.ust === x.id).length;
  const secili = Y.secim?.klasor.has(x.id);
  if (Y.duzenlenenKlasor === x.id) {
    return `<form class="kasa-klasor duzenleniyor" data-klasor-form="${esc(x.id)}">
      <span class="kk-simge">${ikon('proje')}</span>
      <input value="${esc(x.ad)}" maxlength="80" aria-label="Klasör adı">
      <button class="ikon-dugme kucuk" type="submit" aria-label="Kaydet">${ikon('tik')}</button>
      <button class="ikon-dugme kucuk" type="button" data-klasor-vazgec aria-label="Vazgeç">${ikon('kapat')}</button>
    </form>`;
  }
  return `<div class="kasa-klasor${secili ? ' secili' : ''}" data-klasor-ac="${esc(x.id)}" data-tasi-hedef="${esc(x.id)}" data-yukle-klasor="${esc(x.id)}" draggable="true" role="button" tabindex="0" ${Y.secim ? `aria-pressed="${!!secili}"` : ''} title="${esc(x.ad)}">
    ${secimIsaret()}
    <span class="kk-kapak">${kapak ? `<img src="${esc(kucukYol(kapak))}" alt="" loading="lazy" draggable="false">` : ikon('proje')}</span>
    <span class="kk-yazi">
      <span class="kk-ad">${esc(x.ad)}</span>
      <span class="kk-bilgi">${icerik.length} dosya${alt ? ` · ${alt} klasör` : ''}</span>
    </span>
    <span class="kk-is">
      <button class="ikon-dugme kucuk" type="button" data-klasor-adlandir="${esc(x.id)}" aria-label="Adını değiştir" title="Adını değiştir">${ikon('not')}</button>
      <button class="ikon-dugme kucuk" type="button" data-klasor-sil="${esc(x.id)}" aria-label="Klasörü sil" title="Klasörü sil">${ikon('cop')}</button>
    </span>
  </div>`;
}

// Tek bir marka açıkken "Tümü" iki bölüm gösterir: Ham ve Düzenlenmiş. Dosya hangi bölüme bırakılırsa oraya girer.
const bolumlu = () => Y.sinif === 'hepsi' && klasorlu();

function cizGovde() {
  const govde = $('#kasaGovde');
  if (!govde) return;
  const liste = gorunenler();
  const klasorler = buradakiKlasorler();
  const klasorHtml = klasorlu() && (klasorler.length || Y.duzenlenenKlasor === 'yeni')
    ? `<section class="kasa-klasorler" aria-label="Klasörler">
        <div class="kasa-bolum-ust"><h2>Klasörler <span class="sayi">${klasorler.length}</span></h2></div>
        <div class="kasa-klasor-izgara">${klasorler.map(klasorKart).join('')}${Y.duzenlenenKlasor === 'yeni' ? yeniKlasorForm() : ''}</div>
      </section>`
    : '';
  if (bolumlu()) {
    govde.innerHTML = klasorHtml + ['ham', 'duzenlenmis'].map((s) => bolum(s, liste.filter((d) => d.sinif === s))).join('');
  } else if (!liste.length && !klasorHtml) {
    govde.innerHTML = bosYaz();
  } else {
    govde.innerHTML = klasorHtml + (liste.length ? `<div class="kasa-izgara" ${Y.sinif !== 'hepsi' && yuklenebilir() ? `data-sinif="${Y.sinif}"` : ''}>${liste.map(kart).join('')}</div>` : '');
  }
  const girdi = govde.querySelector('.kasa-klasor.duzenleniyor input');
  if (girdi && document.activeElement !== girdi) {
    girdi.focus();
    girdi.select();
  }
}
const yeniKlasorForm = () => `<form class="kasa-klasor duzenleniyor" data-klasor-form="yeni">
  <span class="kk-simge">${ikon('proje')}</span>
  <input placeholder="Klasör adı" maxlength="80" aria-label="Yeni klasör adı">
  <button class="ikon-dugme kucuk" type="submit" aria-label="Oluştur">${ikon('tik')}</button>
  <button class="ikon-dugme kucuk" type="button" data-klasor-vazgec aria-label="Vazgeç">${ikon('kapat')}</button>
</form>`;

function bolum(sinif, liste) {
  return `<section class="kasa-bolum" data-sinif="${sinif}" aria-label="${SINIF_AD[sinif]}">
    <div class="kasa-bolum-ust">
      <h2>${SINIF_AD[sinif]} <span class="sayi">${liste.length}</span></h2>
      <span class="kasa-aciklama">${SINIF_ACIKLAMA[sinif]}</span>
      <button class="dugme sade" type="button" data-kasa="yukle" data-sinif="${sinif}">${ikon('arti')}Ekle</button>
    </div>
    ${liste.length
      ? `<div class="kasa-izgara">${liste.map(kart).join('')}</div>`
      : `<button class="kasa-bos-alan" type="button" data-kasa="yukle" data-sinif="${sinif}">${ikon('yukle')}<span>${sinif === 'ham' ? 'Ham görsel ve videoları' : 'Düzenlenmiş işleri'} buraya sürükle ya da tıkla</span></button>`}
  </section>`;
}

function bosYaz() {
  if (Y.silinenler) return `<div class="bos"><h2>Silinen dosya yok</h2><p>Kasadan sildiklerin burada bekler; geri alabilir ya da kalıcı silebilirsin.</p></div>`;
  if (!K.length) return `<div class="bos"><h2>Kasa boş</h2><p>Yukarıdan bir marka seç, görsel ve videolarını sürükle bırak. Ham çekimler ve düzenlenmiş işler ayrı durur.</p></div>`;
  if (!Y.marka) return `<div class="bos"><h2>Bu süzgeçte dosya yok</h2><p>Dosya eklemek için yukarıdan bir marka seç.</p></div>`;
  return `<div class="bos"><h2>Bu süzgeçte dosya yok</h2><p>Dosyaları bu sayfaya sürükleyip bırakabilirsin.</p></div>`;
}

// ---------- Seçim çubuğu ----------
function cizSecim() {
  const c = $('#kasaSecim');
  if (!c) return;
  document.body.classList.toggle('kasa-secimde', !!Y.secim && acik);
  c.hidden = !Y.secim;
  if (!Y.secim) return;
  const nd = Y.secim.dosya.size;
  const nk = Y.secim.klasor.size;
  const parca = [nk && `${nk} klasör`, nd && `${nd} dosya`].filter(Boolean).join(' + ');
  const proje = Y.marka && Y.marka !== 'markasiz' ? Y.marka : null;
  const haric = new Set([...Y.secim.klasor].flatMap(altKimlikler));
  const hedefler = proje ? klasorSecenekleri(proje, haric) : [];
  c.innerHTML = `
    <span class="secim-sayi" aria-live="polite">${parca ? `${parca} seçili` : 'Dosya ya da klasörlere tıklayarak seç'}</span>
    <button class="dugme sade" type="button" data-ks="tumu">Bu görünümdekilerin hepsi</button>
    ${nd + nk ? `<button class="dugme sade" type="button" data-ks="temizle">Temizle</button>` : ''}
    ${Y.silinenler
      ? `<button class="dugme sade" type="button" data-ks="geri" ${nd ? '' : 'disabled'}>${ikon('geri')}Geri al</button>
         <button class="dugme sade tehlike" type="button" data-ks="kalici" ${nd ? '' : 'disabled'}>${ikon('cop')}Kalıcı sil</button>`
      : `${proje ? `<label class="ekle-proje kasa-tasi" title="Seçilenleri bu klasöre taşı">${ikon('proje')}<select data-ks-tasi aria-label="Klasöre taşı" ${nd + nk ? '' : 'disabled'}>
            <option value="" selected disabled>Taşı…</option>
            <option value="__ana">${esc(markaAdi(proje))} (ana klasör)</option>
            ${hedefler.map((h) => `<option value="${esc(h.id)}">${esc(h.ad)}</option>`).join('')}
          </select></label>` : ''}
         <button class="dugme sade tehlike" type="button" data-ks="sil" ${nd ? '' : 'disabled title="Klasörü silmek için klasörün üzerindeki çöp simgesini kullan"'}>${ikon('cop')}Sil</button>`}
    <button class="dugme" type="button" data-ks="kod" ${nd + nk ? '' : 'disabled'} title="Seçilen dosyaların (klasörlerin içindekiler dahil) referans kodlarını kopyala; Claude sohbetine yapıştır">${ikon('kopya')}Kodları kopyala</button>
    <button class="dugme birincil" type="button" data-ks="indir" ${nd + nk ? '' : 'disabled'}>${ikon('indir')}İndir</button>
    <button class="ikon-dugme" type="button" data-ks="kapat" aria-label="Seçimi bitir" title="Seçimi bitir (Esc)">${ikon('kapat')}</button>`;
}
function secimAc() {
  Y.secim ||= secimYeni();
  cizUst();
  cizGovde();
  cizSecim();
}
function secimKapat() {
  Y.secim = null;
  cizUst();
  cizGovde();
  cizSecim();
}
function secimDegistir(tur, id) {
  const s = Y.secim[tur];
  s.has(id) ? s.delete(id) : s.add(id);
  const el = tur === 'dosya' ? $(`[data-kasa-ac="${CSS.escape(id)}"]`) : $(`[data-klasor-ac="${CSS.escape(id)}"]`);
  el?.classList.toggle('secili', s.has(id));
  el?.setAttribute('aria-pressed', String(s.has(id)));
  cizSecim();
}

async function indir(dosyaIdler, klasorIdler) {
  if (dosyaIdler.length === 1 && !klasorIdler.length) {
    const d = K.find((x) => x.id === dosyaIdler[0]);
    return tikla(medyaYol(d) + '?indir');
  }
  const yol = klasorlu() ? klasorYolu(Y.klasor).map((x) => x.ad) : [];
  const ad = [Y.marka && Y.marka !== 'markasiz' ? markaAdi(Y.marka) : 'Marka Kasası', ...yol].join(' - ');
  ctx.bildir('ZIP hazırlanıyor…');
  try {
    const j = await api('/paket', { method: 'POST', body: { dosyalar: dosyaIdler, klasorler: klasorIdler, ad } });
    tikla(j.url);
    ctx.bildir(`${j.adet} dosya ZIP olarak iniyor`);
  } catch (e) {
    ctx.bildir(e.message);
  }
}
function tikla(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function toplu(is, ek = {}) {
  const j = await api('/toplu', { method: 'POST', body: { is, dosyalar: [...(Y.secim?.dosya || [])], klasorler: [...(Y.secim?.klasor || [])], ...ek } });
  veriAl(j);
  return j;
}
async function tasi(dosyaIdler, klasorIdler, hedef) {
  const j = await api('/toplu', { method: 'POST', body: { is: 'tasi', dosyalar: dosyaIdler, klasorler: klasorIdler, hedef } });
  veriAl(j);
  const ad = hedef ? klasorBul(hedef)?.ad : markaAdi(Y.marka) + ' (ana klasör)';
  ctx.bildir(`${dosyaIdler.length + klasorIdler.length} öğe “${ad}” klasörüne taşındı`);
}

function cizYukleme() {
  const k = $('#kasaYukleme');
  if (!k) return;
  const gorunen = yuklemeler.filter((y) => y.durum !== 'bitti' || yuklemeSuruyor);
  k.hidden = !gorunen.length;
  if (!gorunen.length) return;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  const hatali = yuklemeler.filter((y) => y.durum === 'hata');
  k.innerHTML = `
    <div class="ky-ust"><strong>${yuklemeSuruyor ? `Yükleniyor · ${biten}/${yuklemeler.length}` : hatali.length ? `${hatali.length} dosya eklenemedi` : 'Bitti'}</strong>
      ${yuklemeSuruyor ? '' : `<button class="ikon-dugme kucuk" type="button" data-kasa="yukleme-kapat" aria-label="Kapat">${ikon('kapat')}</button>`}</div>
    <div class="ky-liste">${gorunen.slice(0, 40).map((y) => `
      <div class="ky-satir ${y.durum}">
        <span class="ky-ad" title="${esc(y.ad)}">${esc(y.ad)}</span>
        <span class="ky-durum">${y.durum === 'hata' ? esc(y.hata) : y.durum === 'bitti' ? ikon('tik') : y.durum === 'yukleniyor' ? `%${y.yuzde}` : 'sırada'}</span>
        ${y.durum === 'yukleniyor' ? `<span class="ky-cubuk"><span style="width:${y.yuzde}%"></span></span>` : ''}
      </div>`).join('')}</div>`;
}

// ---------- Yükleme ----------
function gonder(dosya, is) {
  return new Promise((coz, reddet) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `/api/kasa/yukle?ad=${encodeURIComponent(dosya.name)}&proje=${encodeURIComponent(is.proje)}&sinif=${is.sinif}${is.klasor ? `&klasor=${encodeURIComponent(is.klasor)}` : ''}`);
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
      if (x.status >= 200 && x.status < 300 && j.dosya) coz(j.dosya);
      else reddet(new Error(j.hata || 'Eklenemedi'));
    };
    x.onerror = () => reddet(new Error('Bağlantı koptu'));
    x.send(dosya);
  });
}

// Bırakılan ya da seçilen klasörler olduğu gibi kurulur: aynı ad, aynı iç içe yapı.
// Hedefte aynı adda klasör varsa yenisi açılmaz, içine eklenir. Dönen: 'A/B' yolu → klasör kimliği.
async function klasorAgaciKur(dizinler, kok) {
  const tum = new Set();
  for (const d of dizinler) {
    const p = d.split('/').filter(Boolean);
    for (let i = 1; i <= p.length; i++) tum.add(p.slice(0, i).join('/'));
  }
  const harita = new Map();
  const sirali = [...tum].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b, 'tr', { numeric: true }));
  for (const yol of sirali) {
    const p = yol.split('/');
    const ad = p.pop().replace(/[\\/\u0000-\u001f]/g, '').trim().slice(0, 80) || 'Klasör';
    const ust = p.length ? harita.get(p.join('/')) : kok || null;
    let x = KL.find((y) => y.proje === Y.marka && (y.ust || null) === (ust || null) && y.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'));
    if (!x) {
      ({ klasor: x } = await api('/klasor', { method: 'POST', body: { proje: Y.marka, ust: ust || null, ad } }));
      KL.push(x);
    }
    harita.set(yol, x.id);
  }
  return harita;
}

// dizinler: bırakılan klasörlerin yolları (boş olanlar dahil). Dosyanın kendi klasörü f.dizin'de ('A/B'); boşsa hedef klasöre düşer.
async function yukleBaslat(dosyalar, sinif, klasor = Y.klasor, dizinler = []) {
  if (!yuklenebilir()) return ctx.bildir('Önce yukarıdan bir marka seç');
  const uygun = dosyalar.filter((f) => UZANTILAR.test(f.name) && !f.name.startsWith('.'));
  const atlanan = dosyalar.length - uygun.length;
  const klasorlu = dizinler.length || uygun.some((f) => f.dizin);
  if (!uygun.length && !klasorlu) return ctx.bildir('Eklenecek görsel, video, ses ya da PDF bulunamadı');
  if (atlanan) ctx.bildir(`${atlanan} dosya desteklenmeyen türde olduğu için atlandı`);
  let harita = new Map();
  if (klasorlu) {
    try {
      harita = await klasorAgaciKur([...dizinler, ...uygun.map((f) => f.dizin).filter(Boolean)], klasor);
    } catch (e) {
      return ctx.bildir('Klasörler kurulamadı: ' + e.message);
    }
    if (acik) {
      cizUst();
      cizGovde();
    }
    const kokSayi = new Set([...harita.keys()].filter((y) => !y.includes('/'))).size;
    if (!uygun.length) return ctx.bildir(`${harita.size} klasör eklendi (içlerinde eklenecek dosya yok)`);
    ctx.bildir(`${kokSayi > 1 ? kokSayi + ' klasör' : 'Klasör'} yapısıyla ekleniyor: ${harita.size} klasör, ${uygun.length} dosya`);
  }
  if (!yuklemeSuruyor) yuklemeler.length = 0;
  const proje = Y.marka;
  const isler = uygun.map((f) => ({ f, ad: f.dizin ? f.dizin + '/' + f.name : f.name, yuzde: 0, durum: 'bekliyor', hata: '', proje, sinif, klasor: f.dizin ? harita.get(f.dizin) || klasor : klasor }));
  yuklemeler.push(...isler);
  cizYukleme();
  if (yuklemeSuruyor) return;
  yuklemeSuruyor = true;
  // Aynı anda üç dosya: küçük görseller hızlı akar, büyük videolar sırayı tıkamaz.
  const isci = async () => {
    for (let is; (is = yuklemeler.find((y) => y.durum === 'bekliyor')); ) {
      is.durum = 'yukleniyor';
      cizYukleme();
      try {
        const d = await gonder(is.f, is);
        K.unshift(d);
        is.durum = 'bitti';
        is.f = null;
        if (acik) {
          cizUst();
          cizGovde();
        }
      } catch (e) {
        is.durum = 'hata';
        is.hata = e.message;
        is.f = null;
      }
      cizYukleme();
    }
  };
  await Promise.all([isci(), isci(), isci()]);
  yuklemeSuruyor = false;
  const hata = yuklemeler.filter((y) => y.durum === 'hata').length;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  ctx.bildir(hata ? `${biten} dosya eklendi, ${hata} dosya eklenemedi` : `${biten} dosya kasaya eklendi`);
  if (!hata) yuklemeler.length = 0;
  cizYukleme();
}

// Sürüklenen klasörlerin içi de taranır (alt klasörler dahil). Her dosya kendi klasör yolunu taşır (f.dizin = 'A/B');
// klasörler (boşlar dahil) dizinler listesinde döner ki yapı olduğu gibi kurulsun.
async function surukleneniTopla(dt) {
  const girdiler = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!girdiler.length) return { dosyalar: [...dt.files], dizinler: [] };
  const sonuc = [];
  const dizinler = [];
  const gez = async (g, yol) => {
    if (g.name.startsWith('.')) return;
    if (g.isFile) {
      const f = await new Promise((coz, reddet) => g.file(coz, reddet)).catch(() => null);
      if (f) {
        f.dizin = yol;
        sonuc.push(f);
      }
      return;
    }
    const buYol = yol ? yol + '/' + g.name : g.name;
    dizinler.push(buYol);
    const okuyucu = g.createReader();
    for (;;) {
      const parca = await new Promise((coz) => okuyucu.readEntries(coz, () => coz([])));
      if (!parca.length) break;
      for (const alt of parca) await gez(alt, buYol);
    }
  };
  for (const g of girdiler) await gez(g, '');
  return { dosyalar: sonuc.sort((a, b) => (a.dizin + '/' + a.name).localeCompare(b.dizin + '/' + b.name, 'tr', { numeric: true })), dizinler };
}

function dosyaSec(sinif, klasor) {
  const g = document.createElement('input');
  g.type = 'file';
  g.multiple = true;
  if (klasor) g.webkitdirectory = true;
  else g.accept = 'image/*,video/*,audio/*,application/pdf,.heic,.heif,.mov,.m4v,.m4a,.aiff,.flac,.opus,.pdf';
  g.addEventListener('change', () => {
    const dosyalar = [...g.files];
    // Klasör seçilince her dosyanın yolu webkitRelativePath'te ('Klasör/Alt/dosya.jpg'): yapı olduğu gibi kurulur.
    for (const f of dosyalar) {
      const p = (f.webkitRelativePath || '').split('/');
      if (p.length > 1 && !p.slice(0, -1).some((x) => x.startsWith('.'))) f.dizin = p.slice(0, -1).join('/');
    }
    yukleBaslat(dosyalar.filter((f) => !(f.webkitRelativePath || '').split('/').slice(0, -1).some((x) => x.startsWith('.'))), sinif);
  });
  g.click();
}
const varsayilanSinif = () => (Y.sinif === 'hepsi' ? 'ham' : Y.sinif);

// ---------- Bakış penceresi ----------
function pencere() {
  let d = $('#kasaBak');
  if (d) return d;
  d = document.createElement('dialog');
  d.className = 'kasa-bak';
  d.id = 'kasaBak';
  d.setAttribute('aria-label', 'Dosya ayrıntısı');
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

function bak(id) {
  const d = K.find((x) => x.id === id);
  if (!d) return;
  Y.bakilan = id;
  const p = pencere();
  const liste = gorunenler();
  const sira = liste.findIndex((x) => x.id === id);
  const sahne = sahneHtml(d, { otomatik: true });
  const marka = ctx.veri.projeler.map((x) => `<option value="${esc(x.id)}"${x.id === d.proje ? ' selected' : ''}>${esc(x.ad)}</option>`).join('');
  const klasorler = d.proje ? klasorSecenekleri(d.proje) : [];
  const bilgi = [
    ['Tür', { video: 'Video', gorsel: 'Görsel', ses: 'Ses', pdf: 'PDF' }[d.tip] || 'Dosya'],
    d.tip !== 'ses' && d.tip !== 'pdf' && d.en && d.boy && ['Ölçü', `${d.en} × ${d.boy}`],
    d.sayfa && ['Sayfa', String(d.sayfa)],
    d.sure && ['Süre', sureYaz(d.sure)],
    ['Boyut', boyutYaz(d.boyut)],
    ['Eklendi', tarihYaz(d.eklendi)],
  ].filter(Boolean);
  p.innerHTML = `<div class="kb-ic">
    <div class="kb-sahne-kap">
      <div class="kb-sahne-ust">
        <span class="kb-sira">${sira >= 0 ? `${sira + 1} / ${liste.length}` : ''}</span>
        <div class="sahne-gezin">
          <button class="ikon-dugme" type="button" data-kb="onceki" aria-label="Önceki" ${sira <= 0 ? 'disabled' : ''}>${ikon('sol')}</button>
          <button class="ikon-dugme" type="button" data-kb="sonraki" aria-label="Sonraki" ${sira < 0 || sira >= liste.length - 1 ? 'disabled' : ''}>${ikon('sag')}</button>
          <button class="ikon-dugme" type="button" data-kb="kapat" aria-label="Kapat">${ikon('kapat')}</button>
        </div>
      </div>
      <div class="kb-sahne"><div class="kb-sahne-ic${d.tip === 'pdf' ? ' pdf' : ''}">${sahne}</div></div>
    </div>
    <div class="kb-panel">
      <label class="kb-alan"><span>Ad</span><input id="kbAd" value="${esc(d.ad)}" maxlength="160"></label>
      <label class="kb-alan"><span>Marka</span><select id="kbMarka">${d.proje ? '' : '<option value="" selected>Markasız</option>'}${marka}</select></label>
      ${d.proje ? `<label class="kb-alan"><span>Klasör</span><select id="kbKlasor">
        <option value=""${d.klasor ? '' : ' selected'}>${esc(markaAdi(d.proje))} (ana klasör)</option>
        ${klasorler.map((h) => `<option value="${esc(h.id)}"${h.id === d.klasor ? ' selected' : ''}>${esc(h.ad)}</option>`).join('')}
      </select></label>` : ''}
      <div class="kb-alan"><span>Bölüm</span>
        <div class="mod-anahtar" role="radiogroup" aria-label="Bölüm">
          ${['ham', 'duzenlenmis'].map((s) => `<button type="button" role="radio" data-kb-sinif="${s}" aria-checked="${d.sinif === s}" aria-selected="${d.sinif === s}">${SINIF_AD[s]}</button>`).join('')}
        </div>
      </div>
      <label class="kb-alan"><span>Not</span><textarea id="kbNot" rows="4" placeholder="Ör. Ana reklam videosu, son kurgu. Müzik lisanslı.">${esc(d.not)}</textarea></label>
      <dl class="kb-bilgi">${bilgi.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
      <div class="kb-is">
        <button class="dugme" type="button" data-kb="kod" title="Bu dosyanın kodunu kopyala; Claude sohbetine yapıştırınca Claude dosyayı doğrudan Havuz'dan alır">${ikon('kopya')}Kodu kopyala</button>
        <a class="dugme" href="${esc(medyaYol(d))}?indir" download>${ikon('indir')}Özgün dosyayı indir</a>
        ${d.silindi
          ? `<button class="dugme" type="button" data-kb="geri">${ikon('geri')}Kasaya geri al</button>
             <button class="dugme tehlike" type="button" data-kb="kalici">${ikon('cop')}Kalıcı sil</button>`
          : `<button class="dugme sade tehlike" type="button" data-kb="sil">${ikon('cop')}Sil</button>`}
      </div>
    </div>
  </div>`;
  if (!p.open) p.showModal();
  p.querySelector('[data-kb="kapat"]').focus({ preventScroll: true });
}

async function guncelle(id, alanlar) {
  const { dosya } = await api('/' + id, { method: 'PATCH', body: alanlar });
  const i = K.findIndex((x) => x.id === id);
  if (i >= 0) K[i] = dosya;
  cizUst();
  cizGovde();
  return dosya;
}

function gezin(yon) {
  const liste = gorunenler();
  const i = liste.findIndex((x) => x.id === Y.bakilan);
  const s = liste[i + yon];
  if (s) bak(s.id);
}

// ---------- Klasör işlemleri ----------
async function klasorKaydet(form) {
  const id = form.dataset.klasorForm;
  const ad = form.querySelector('input').value.trim();
  if (!ad) return ctx.bildir('Klasör adı boş');
  try {
    if (id === 'yeni') {
      const { klasor } = await api('/klasor', { method: 'POST', body: { proje: Y.marka, ust: Y.klasor, ad } });
      KL.push(klasor);
      ctx.bildir(`“${klasor.ad}” klasörü oluşturuldu`);
    } else {
      const { klasor } = await api('/klasor/' + id, { method: 'PATCH', body: { ad } });
      KL[KL.findIndex((x) => x.id === id)] = klasor;
    }
    Y.duzenlenenKlasor = null;
    cizUst();
    cizGovde();
  } catch (e) {
    ctx.bildir(e.message);
  }
}
async function klasorSil(id) {
  const x = klasorBul(id);
  const n = klasorIcerigi(id).length;
  const alt = KL.filter((y) => y.ust === id).length;
  const ust = x.ust ? klasorBul(x.ust).ad : markaAdi(x.proje) + ' ana klasörü';
  const ic = [n && `${n} dosya`, alt && `${alt} alt klasör`].filter(Boolean).join(' ve ');
  if (!confirm(`“${x.ad}” klasörü silinsin mi?${ic ? ` İçindeki ${ic} silinmez, “${ust}” içine çıkar.` : ''}`)) return;
  try {
    veriAl(await api('/klasor/' + id, { method: 'DELETE' }));
    Y.secim?.klasor.delete(id);
    cizUst();
    cizGovde();
    cizSecim();
    ctx.bildir('Klasör silindi');
  } catch (e) {
    ctx.bildir(e.message);
  }
}

// ---------- Olaylar ----------
function kur() {
  kuruldu = true;
  const kok = $('#kasa');

  kok.addEventListener('click', async (e) => {
    // Seçim çubuğu
    const ks = e.target.closest('[data-ks]');
    if (ks && Y.secim) {
      const ne = ks.dataset.ks;
      if (ne === 'kapat') return secimKapat();
      if (ne === 'temizle') {
        Y.secim = secimYeni();
        cizGovde();
        return cizSecim();
      }
      if (ne === 'tumu') {
        for (const d of gorunenler()) Y.secim.dosya.add(d.id);
        for (const x of buradakiKlasorler()) Y.secim.klasor.add(x.id);
        cizGovde();
        return cizSecim();
      }
      if (ne === 'indir') return indir([...Y.secim.dosya], [...Y.secim.klasor]);
      if (ne === 'kod') {
        // Seçilen klasörlerin içindeki dosyalar da (alt klasörler dahil) eklenir.
        const klasorler = new Set([...Y.secim.klasor].flatMap((x) => [...altKimlikler(x)]));
        const dosyalar = K.filter((d) => !d.silindi && (Y.secim.dosya.has(d.id) || klasorler.has(d.klasor)));
        return refKopyala(dosyalar.map(dosyaRefBilgi), ctx.bildir);
      }
      try {
        if (ne === 'sil' || ne === 'geri') {
          const n = Y.secim.dosya.size;
          await toplu(ne);
          ctx.bildir(ne === 'sil' ? `${n} dosya Silinenler'e taşındı; oradan geri alabilirsin` : `${n} dosya kasaya geri alındı`);
        }
        if (ne === 'kalici') {
          const n = Y.secim.dosya.size;
          if (!confirm(`${n} dosya kalıcı olarak silinsin mi? Dosyalar bilgisayardan da silinir, geri alınamaz.`)) return;
          await toplu('kalici');
          ctx.bildir(`${n} dosya kalıcı olarak silindi`);
        }
        Y.secim = secimYeni();
        if (Y.silinenler && !markadakiler().some((x) => x.silindi)) {
          Y.silinenler = false;
          Y.secim = null;
        }
        return ciz();
      } catch (err) {
        return ctx.bildir(err.message);
      }
    }

    // Klasör kartı: adlandır, sil, vazgeç, aç / seç
    const adl = e.target.closest('[data-klasor-adlandir]');
    if (adl) {
      Y.duzenlenenKlasor = adl.dataset.klasorAdlandir;
      return cizGovde();
    }
    const ks2 = e.target.closest('[data-klasor-sil]');
    if (ks2) return klasorSil(ks2.dataset.klasorSil);
    if (e.target.closest('[data-klasor-vazgec]')) {
      Y.duzenlenenKlasor = null;
      return cizGovde();
    }
    const kla = e.target.closest('[data-klasor-ac]');
    if (kla) {
      if (Y.secim || e.metaKey || e.ctrlKey || e.shiftKey) {
        if (!Y.secim) secimAc();
        return secimDegistir('klasor', kla.dataset.klasorAc);
      }
      return klasoreGit(kla.dataset.klasorAc);
    }
    const git = e.target.closest('[data-kasa-git]');
    if (git) return klasoreGit(git.dataset.kasaGit);

    const b = e.target.closest('[data-kasa]');
    if (b) {
      const ne = b.dataset.kasa;
      if (ne === 'bir-arada') {
        Y.birArada = !Y.birArada;
        try {
          localStorage.setItem('havuz-kasa-birarada', Y.birArada ? '1' : '0');
        } catch { /* depolama kapalı */ }
        if (Y.secim) Y.secim = secimYeni();
        cizUst();
        cizGovde();
        return cizSecim();
      }
      if (ne === 'yukle') return dosyaSec(b.dataset.sinif || varsayilanSinif(), false);
      if (ne === 'klasor-yukle') return dosyaSec(varsayilanSinif(), true);
      if (ne === 'yeni-klasor') {
        Y.duzenlenenKlasor = 'yeni';
        return cizGovde();
      }
      if (ne === 'secim-ac') return secimAc();
      if (ne === 'secim-kapat') return secimKapat();
      if (ne === 'silinenler' || ne === 'silinen-kapat') {
        Y.silinenler = ne === 'silinenler';
        Y.secim = Y.secim ? secimYeni() : null;
        window.scrollTo({ top: 0 });
        return ciz();
      }
      if (ne === 'yukleme-kapat') {
        yuklemeler.length = 0;
        return cizYukleme();
      }
    }
    const s = e.target.closest('[data-kasa-sinif]');
    if (s) {
      Y.sinif = s.dataset.kasaSinif;
      cizUst();
      return cizGovde();
    }
    const t = e.target.closest('[data-kasa-tip]');
    if (t) {
      Y.tip = t.dataset.kasaTip;
      cizUst();
      return cizGovde();
    }
    const k = e.target.closest('[data-kasa-ac]');
    if (k) {
      if (Y.secim || e.metaKey || e.ctrlKey || e.shiftKey) {
        e.preventDefault();
        if (!Y.secim) secimAc();
        return secimDegistir('dosya', k.dataset.kasaAc);
      }
      bak(k.dataset.kasaAc);
    }
  });
  kok.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-klasor-ac]')) e.target.click();
    if (e.key === 'Escape' && Y.duzenlenenKlasor) {
      Y.duzenlenenKlasor = null;
      cizGovde();
    }
  });
  kok.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-klasor-form]');
    if (!f) return;
    e.preventDefault();
    klasorKaydet(f);
  });
  kok.addEventListener('change', async (e) => {
    if (e.target.id === 'kasaBoyut') {
      Y.boyut = e.target.value;
      try {
        localStorage.setItem('havuz-kasa-boyut', Y.boyut);
      } catch { /* depolama kapalı */ }
      if (Y.secim) Y.secim = secimYeni();
      cizUst();
      cizGovde();
      return cizSecim();
    }
    if (e.target.id === 'kasaMarka') {
      markaSec(e.target.value);
      Y.silinenler = Y.silinenler && markadakiler().some((d) => d.silindi);
      return ciz();
    }
    if (e.target.matches('[data-ks-tasi]') && Y.secim) {
      const hedef = e.target.value === '__ana' ? null : e.target.value;
      try {
        await tasi([...Y.secim.dosya], [...Y.secim.klasor], hedef);
        Y.secim = secimYeni();
        ciz();
      } catch (err) {
        ctx.bildir(err.message);
        cizSecim();
      }
    }
  });

  // Sürükle bırak:
  // - Bilgisayardan gelen dosyalar imlecin altındaki bölüme (Ham / Düzenlenmiş) ya da klasöre yüklenir.
  // - Kasadaki kartlar bir klasörün ya da üstteki yolun üzerine bırakılınca oraya taşınır.
  let surukleneni = null; // { dosya: [], klasor: [] }
  kok.addEventListener('dragstart', (e) => {
    const kart = e.target.closest?.('[data-kasa-ac], [data-klasor-ac]');
    if (!kart || !klasorlu()) return;
    const tur = kart.dataset.kasaAc ? 'dosya' : 'klasor';
    const id = kart.dataset.kasaAc || kart.dataset.klasorAc;
    surukleneni = Y.secim?.[tur].has(id) ? { dosya: [...Y.secim.dosya], klasor: [...Y.secim.klasor] } : { dosya: tur === 'dosya' ? [id] : [], klasor: tur === 'klasor' ? [id] : [] };
    e.dataTransfer.setData(SURUKLE_TUR, '1');
    e.dataTransfer.effectAllowed = 'move';
  });
  kok.addEventListener('dragend', () => {
    surukleneni = null;
    temizle();
  });
  const temizle = () => kok.querySelectorAll('.birakiyor').forEach((x) => x.classList.remove('birakiyor'));
  const isaretle = (h) => {
    if (!h.classList.contains('birakiyor')) {
      temizle();
      h.classList.add('birakiyor');
    }
  };
  kok.addEventListener('dragover', (e) => {
    const tipler = [...e.dataTransfer.types];
    if (tipler.includes(SURUKLE_TUR)) {
      const h = e.target.closest?.('[data-tasi-hedef]');
      const id = h?.dataset.tasiHedef;
      if (!h || surukleneni?.klasor.includes(id)) return temizle();
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      return isaretle(h);
    }
    if (!tipler.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = yuklenebilir() ? 'copy' : 'none';
    isaretle(e.target.closest?.('[data-yukle-klasor], [data-sinif]') || kok);
  });
  kok.addEventListener('dragleave', (e) => {
    if (!kok.contains(e.relatedTarget)) temizle();
  });
  kok.addEventListener('drop', async (e) => {
    const tipler = [...e.dataTransfer.types];
    if (tipler.includes(SURUKLE_TUR)) {
      e.preventDefault();
      temizle();
      const h = e.target.closest?.('[data-tasi-hedef]');
      const s = surukleneni;
      surukleneni = null;
      if (!h || !s) return;
      try {
        await tasi(s.dosya, s.klasor, h.dataset.tasiHedef || null);
        if (Y.secim) Y.secim = secimYeni();
        ciz();
      } catch (err) {
        ctx.bildir(err.message);
      }
      return;
    }
    if (!tipler.includes('Files')) return;
    e.preventDefault();
    temizle();
    if (!yuklenebilir()) return ctx.bildir('Önce yukarıdan bir marka seç');
    const klasorHedef = e.target.closest?.('[data-yukle-klasor]')?.dataset.yukleKlasor;
    const sinif = e.target.closest?.('[data-sinif]')?.dataset.sinif || varsayilanSinif();
    const { dosyalar, dizinler } = await surukleneniTopla(e.dataTransfer);
    yukleBaslat(dosyalar, sinif, klasorHedef || Y.klasor, dizinler);
  });
  // Kasa açıkken sayfanın dışına (yan menü vb.) bırakılan dosya tarayıcıda açılmasın.
  document.addEventListener('drop', (e) => {
    if (acik && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && acik && Y.secim && !document.querySelector('dialog[open]') && !e.target.closest?.('input, textarea, select')) secimKapat();
  });

  document.addEventListener('click', async (e) => {
    const p = $('#kasaBak');
    if (!p?.open || !p.contains(e.target)) return;
    const s = e.target.closest('[data-kb-sinif]');
    if (s) {
      const d = await guncelle(Y.bakilan, { sinif: s.dataset.kbSinif });
      ctx.bildir(`${SINIF_AD[d.sinif]} bölümüne taşındı`);
      return bak(d.id);
    }
    const b = e.target.closest('[data-kb]');
    if (!b) return;
    const ne = b.dataset.kb;
    const id = Y.bakilan;
    if (ne === 'kod') {
      const d = K.find((x) => x.id === id);
      return d && refKopyala([dosyaRefBilgi(d)], ctx.bildir);
    }
    if (ne === 'kapat') return p.close();
    if (ne === 'onceki') return gezin(-1);
    if (ne === 'sonraki') return gezin(1);
    try {
      if (ne === 'sil' || ne === 'geri') {
        const liste = gorunenler();
        const i = liste.findIndex((x) => x.id === id);
        await guncelle(id, { silindi: ne === 'sil' });
        ctx.bildir(ne === 'sil' ? 'Silinenlere taşındı; oradan geri alabilirsin' : 'Kasaya geri alındı');
        if (Y.silinenler && !markadakiler().some((x) => x.silindi)) {
          Y.silinenler = false;
          ciz();
          return p.close();
        }
        const yeni = gorunenler();
        const sonraki = yeni[Math.min(i, yeni.length - 1)];
        return sonraki ? bak(sonraki.id) : p.close();
      }
      if (ne === 'kalici') {
        const d = K.find((x) => x.id === id);
        if (!confirm(`“${d.ad}” kalıcı olarak silinsin mi? Dosya bilgisayardan da silinir, geri alınamaz.`)) return;
        await api('/' + id, { method: 'DELETE' });
        K = K.filter((x) => x.id !== id);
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
    const p = $('#kasaBak');
    if (!p?.open || !p.contains(e.target)) return;
    try {
      if (e.target.id === 'kbAd') await guncelle(Y.bakilan, { ad: e.target.value });
      if (e.target.id === 'kbNot') await guncelle(Y.bakilan, { not: e.target.value });
      if (e.target.id === 'kbMarka' && e.target.value) {
        const d = await guncelle(Y.bakilan, { proje: e.target.value });
        ctx.bildir(`${markaAdi(d.proje)} kasasına taşındı`);
        return bak(d.id);
      }
      if (e.target.id === 'kbKlasor') {
        const d = await guncelle(Y.bakilan, { klasor: e.target.value || null });
        ctx.bildir(`“${d.klasor ? klasorBul(d.klasor).ad : markaAdi(d.proje) + ' (ana klasör)'}” klasörüne taşındı`);
        return;
      }
      ctx.bildir('Kaydedildi');
    } catch (err) {
      ctx.bildir(err.message);
    }
  });
  document.addEventListener('keydown', (e) => {
    const p = $('#kasaBak');
    if (!p?.open || e.target.closest?.('input, textarea, select, video')) return;
    if (e.key === 'ArrowRight') gezin(1);
    if (e.key === 'ArrowLeft') gezin(-1);
  });

  // Yükleme sürerken sayfadan çıkılırsa uyar (yarım kalan dosya kasaya girmez).
  window.addEventListener('beforeunload', (e) => {
    if (yuklemeSuruyor) e.preventDefault();
  });
}
