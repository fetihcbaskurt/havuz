// Paylaşım Simülasyonu: markanın Instagram profili sağda telefon görünümünde, markanın içerikleri solda.
// Soldan (Paylaşım Masası çıktıları, Marka Kasası dosyaları) sürükle bırak → ızgaraya girer; ızgarada sürükleyerek sıra değişir.
// Profil fotoğrafı, biyografi, öne çıkan hikâyeler (ad + kapak), gönderi ve reels açıklamaları telefonda düzenlenir.
// Sunucu: /api/kasa/profil/<marka> (kasa.js). Izgara kaynağa bağlıdır; çıktı açıklaması Paylaşım Masası ile ortaktır.
const $ = (s, k = document) => k.querySelector(s);

let ctx; // { veri, ikon, esc, bildir, api }
let K = null; // { dosyalar, ciktilar, profiller }
let acik = false;
let kuruldu = false;
const Y = { marka: '', kaynak: 'cikti', sinif: 'hepsi', arama: '', sekme: 'izgara', ekran: null, sayfa: null, acikYazi: new Set(), bicim: 'hepsi', story: 0 };
// bicim: üstteki sekme — 'hepsi' | 'story' | 'post' | 'reels' | 'carousel'. Soldaki içerikleri ve telefonu süzer; 'story' telefonda story sırasını oynatır.
// ekran: null (profil) | { tur: 'akis', id } | { tur: 'reels', id } | { tur: 'duzenle' }
// sayfa (telefonda alttan açılan çekmece): { tur: 'menu' | 'aciklama' | 'one' | 'one-yeni' | 'coklu', ... }
const yuklemeler = [];
let yuklemeSuruyor = false;
let suruklenen = null; // soldan: { tur, id } · ızgaradan: { izgara: id } · story şeridinden: { hikaye: id }
let aramaZaman = null;

const IG_TIP = new Set(['gorsel', 'video']);
const UZANTILAR = /\.(jpe?g|png|webp|gif|avif|heic|heif|mp4|mov|m4v|webm)$/i;
const KAYNAK_TUR = 'application/x-profil';
const DURUM_AD = { hazir: 'Paylaşım öncesi', planli: 'Planlandı', paylasildi: 'Paylaşıldı' };
const SINIF_AD = { ham: 'Ham', duzenlenmis: 'Düzenlenmiş' };
const BICIMLER = ['hepsi', 'story', 'post', 'reels', 'carousel'];
const BICIM_AD = { hepsi: 'Tümü', story: 'Story', post: 'Post', reels: 'Reels', carousel: 'Carousel' };
const BICIM_IKON = { hepsi: 'hepsi', story: 'story', post: 'post', reels: 'reels', carousel: 'carousel' };
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const esc = (s) => ctx.esc(s);
const ikon = (a) => ctx.ikon(a);
const api = (yol, sec) => ctx.api('/api/kasa' + yol, sec);
const papi = (yol, sec) => api(`/profil/${encodeURIComponent(Y.marka)}${yol}`, sec);
const medyaYol = (m) => '/kasa-medya/' + m.dosya;
const kucukYol = (m) => (m?.kucuk ? '/kasa-medya/' + m.kucuk : null);
const gorselYol = (m) => (m.tip === 'gorsel' ? '/kasa-medya/' + (m.goruntu || m.dosya) : kucukYol(m));

// Instagram simgeleri (telefonun içi): tek çizgi kalınlığında, kendi çizimimiz.
const IG = {
  izgara: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  reels: '<rect x="3" y="3" width="18" height="18" rx="4.5"/><path d="M3 8.5h18M8.5 3l3 5.5M14.5 3l3 5.5"/><path d="M10.2 12v5.2l4.4-2.6z" fill="currentColor" stroke="none"/>',
  etiket: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M6.6 21c.9-2.9 2.9-4.4 5.4-4.4s4.5 1.5 5.4 4.4"/>',
  kalp: '<path d="M12 20.3s-7.4-4.5-9.1-9.1C1.8 8 3.7 4.6 7.1 4.6c2 0 3.5 1.1 4.9 3 1.4-1.9 2.9-3 4.9-3 3.4 0 5.3 3.4 4.2 6.6-1.7 4.6-9.1 9.1-9.1 9.1z"/>',
  yorum: '<path d="M20.4 15.4A8.6 8.6 0 1 0 17 19.2l4 1.3z"/>',
  gonder: '<path d="M21.5 3 10.2 13.6M21.5 3 15 21l-4.8-7.4L2.5 9.2z"/>',
  kaydet: '<path d="M18.8 21 12 16.2 5.2 21V4.6c0-.9.7-1.6 1.6-1.6h10.4c.9 0 1.6.7 1.6 1.6z"/>',
  ekle: '<rect x="3" y="3" width="18" height="18" rx="5.5"/><path d="M12 8v8M8 12h8"/>',
  menu: '<path d="M3.5 6.5h17M3.5 12h17M3.5 17.5h17"/>',
  asagi: '<path d="m7.5 10 4.5 4.5 4.5-4.5"/>',
  geri: '<path d="M15 4.5 7.5 12l7.5 7.5"/>',
  nokta: '<circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  ev: '<path d="M3.5 10.3 12 3.5l8.5 6.8V20c0 .6-.4 1-1 1h-4.8v-6.2H9.3V21H4.5c-.6 0-1-.4-1-1z"/>',
  ara: '<circle cx="10.8" cy="10.8" r="7"/><path d="m16 16 5 5"/>',
  link: '<path d="M10 14.1a4.2 4.2 0 0 0 5.9 0l3-3a4.2 4.2 0 0 0-5.9-5.9l-1.1 1.1M14 9.9a4.2 4.2 0 0 0-5.9 0l-3 3a4.2 4.2 0 0 0 5.9 5.9l1.1-1.1"/>',
  kisi: '<circle cx="10" cy="8" r="4"/><path d="M2.6 20.5c.8-3.5 3.8-5.5 7.4-5.5s6.6 2 7.4 5.5M19 7.5v6M16 10.5h6"/>',
  carousel: '<rect x="7.5" y="2.5" width="14" height="14" rx="2.5" fill="currentColor" stroke="none"/><path d="M17.5 21.5H5a2.5 2.5 0 0 1-2.5-2.5V6.5"/>',
  kamera: '<rect x="2.5" y="6.5" width="19" height="13.5" rx="3"/><circle cx="12" cy="13.2" r="3.7"/><path d="M8.4 6.5 9.9 4h4.2l1.5 2.5"/>',
  sabit: '<path d="M9 3.5h6M10 3.5v6l-3 3.5h10l-3-3.5v-6M12 13v7.5"/>',
  arti: '<path d="M12 5v14M5 12h14"/>',
  kopya: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  tik: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  muzik: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
};
const igIkon = (ad, s = 24) => `<svg class="igs" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IG[ad]}</svg>`;

// ---------- Veri ----------
const bosProfil = () => ({ proje: Y.marka, kullanici: '', ad: '', kategori: '', bio: '', link: '', takipci: '', takip: '', foto: null, oneCikanlar: [], izgara: [], hikayeler: [] });
const profil = () => K.profiller.find((p) => p.proje === Y.marka) || bosProfil();
function profilYaz(p) {
  const i = K.profiller.findIndex((x) => x.proje === p.proje);
  if (i >= 0) K.profiller[i] = p;
  else K.profiller.push(p);
}
function ciktiYaz(c) {
  if (!c) return;
  const i = K.ciktilar.findIndex((x) => x.id === c.id);
  if (i >= 0) K.ciktilar[i] = c;
  else K.ciktilar.unshift(c);
}
const markaAdi = () => ctx.veri.projeler.find((p) => p.id === Y.marka)?.ad || '';
const kullanici = () => profil().kullanici || markaAdi().toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9._]/g, '') || 'kullanici_adi';

// Izgaradaki gönderinin kaynağı: silinmiş, başka markaya geçmiş ya da kalıcı silinmiş olanlar görünmez.
function coz(o) {
  if (o.kaynak.tur === 'cikti') {
    const c = K.ciktilar.find((x) => x.id === o.kaynak.id);
    if (!c || c.silindi || c.proje !== Y.marka) return null;
    const medya = c.medya.filter((m) => IG_TIP.has(m.tip));
    if (!medya.length) return null;
    return { ...o, medya, aciklama: c.aciklama || '', baslik: c.baslik, tarih: c.paylasimTarih || c.planTarih || o.eklendi, cikti: c };
  }
  const d = K.dosyalar.find((x) => x.id === o.kaynak.id);
  if (!d || d.silindi || d.proje !== Y.marka || !IG_TIP.has(d.tip)) return null;
  return { ...o, medya: [d], aciklama: o.aciklama || '', baslik: d.ad, tarih: o.eklendi, dosya: d };
}
const gonderiler = () => profil().izgara.map(coz).filter(Boolean);
const bicim = (g) => (g.medya.length > 1 ? 'carousel' : g.medya[0].tip === 'video' ? 'reels' : 'post');
const kapak = (g) => (g.kapak ? '/kasa-medya/' + g.kapak.dosya : kucukYol(g.medya[0]));
const profilde = (tur, id) => profil().izgara.some((o) => o.kaynak.tur === tur && o.kaynak.id === id);
// Story sırası (paylaşım sırası). Eski profillerde alan yok.
const hikayeler = () => (profil().hikayeler || []).map(coz).filter(Boolean);
const storyde = (tur, id) => (profil().hikayeler || []).some((o) => o.kaynak.tur === tur && o.kaynak.id === id);
// Story sekmesinde kart "story sırasında mı", diğerlerinde "profilde mi" diye işaretlenir.
const yerde = (tur, id) => (Y.bicim === 'story' ? storyde(tur, id) : profilde(tur, id));
const yerAd = () => (Y.bicim === 'story' ? 'Story’de' : 'Profilde');
const ekleAd = () => (Y.bicim === 'story' ? 'Story sırasının sonuna ekle' : 'Profilin başına ekle');

// İçeriğin hangi biçimlere uyduğu. Paylaşım Masası'nda biçim seçilmişse o geçerlidir;
// değilse dosyadan tahmin: çok dosya → carousel, video → reels (dikeyse story de), dikey görsel → story, diğeri → post.
function bicimleri(medya, secilen) {
  if (['story', 'post', 'reels', 'carousel'].includes(secilen)) return [secilen];
  if (secilen === 'video') return ['reels'];
  if (medya.length > 1) return ['carousel'];
  const m = medya[0];
  const dik = m.en && m.boy && m.boy / m.en >= 1.6;
  if (m.tip === 'video') return dik ? ['reels', 'story'] : ['reels'];
  return dik ? ['story'] : ['post'];
}
const kaynakBicimleri = (x) => (x.medya ? bicimleri(x.medya.filter((m) => IG_TIP.has(m.tip)), x.bicim) : bicimleri([x]));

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
const kopyaDugme = (id, sinif = 'ig-kopya') => `<button type="button" class="${sinif}" data-ig-kopya="${esc(id)}" title="Açıklamayı kopyala">${igIkon('kopya', 14)}<span>Kopyala</span></button>`;

// Soldaki içerikler
function kaynaklar() {
  const ara = Y.arama.trim().toLocaleLowerCase('tr');
  const uyar = (t) => !ara || String(t || '').toLocaleLowerCase('tr').includes(ara);
  if (Y.kaynak === 'cikti') {
    return K.ciktilar
      .filter((c) => c.proje === Y.marka && !c.silindi && c.medya.some((m) => IG_TIP.has(m.tip)) && (uyar(c.baslik) || uyar(c.aciklama)) && bicimUyar(c))
      .sort((a, b) => (b.eklendi > a.eklendi ? 1 : -1));
  }
  return K.dosyalar
    .filter((d) => d.proje === Y.marka && !d.silindi && IG_TIP.has(d.tip) && (Y.sinif === 'hepsi' || d.sinif === Y.sinif) && uyar(d.ad) && bicimUyar(d))
    .sort((a, b) => (a.sinif === b.sinif ? (b.eklendi > a.eklendi ? 1 : -1) : a.sinif === 'duzenlenmis' ? -1 : 1));
}
const bicimUyar = (x, b = Y.bicim) => b === 'hepsi' || kaynakBicimleri(x).includes(b);
const markaCiktilari = () => K.ciktilar.filter((c) => c.proje === Y.marka && !c.silindi && c.medya.some((m) => IG_TIP.has(m.tip)));
const markaDosyalari = () => K.dosyalar.filter((d) => d.proje === Y.marka && !d.silindi && IG_TIP.has(d.tip));
const ciktiSayi = (b = Y.bicim) => markaCiktilari().filter((c) => bicimUyar(c, b)).length;
const kasaSayi = (b = Y.bicim) => markaDosyalari().filter((d) => bicimUyar(d, b)).length;

// ---------- Aç / kapat ----------
export async function profilAc(c) {
  ctx = c;
  if (!kuruldu) kur();
  const ilk = !acik;
  acik = true;
  if (!K || ilk) {
    if (!K) $('#profil').innerHTML = `<p class="kasa-bekle">Simülasyon açılıyor…</p>`;
    try {
      if (!Y.marka) Y.marka = localStorage.getItem('havuz-profil-marka') || '';
    } catch { /* depolama kapalı */ }
    try {
      await yukle();
    } catch (e) {
      $('#profil').innerHTML = `<p class="kasa-bekle">Açılamadı: ${esc(e.message)}</p>`;
      return;
    }
    return ciz();
  }
  if (!$('#prUst')?.contains(document.activeElement)) cizUst();
}
export function profilKapat() {
  if (!acik) return;
  acik = false;
  Y.sayfa = null;
  for (const v of document.querySelectorAll('#profil video')) v.pause();
}

async function yukle() {
  const j = await api('');
  K = { dosyalar: j.dosyalar || [], ciktilar: j.ciktilar || [], profiller: j.profiller || [] };
  if (!ctx.veri.projeler.some((p) => p.id === Y.marka)) Y.marka = ctx.veri.projeler[0]?.id || '';
  kaynakVarsayilan();
}
// Markanın Paylaşım Masası boş ama kasasında içerik varsa liste kasa sekmesiyle açılır.
function kaynakVarsayilan() {
  Y.kaynak = !ciktiSayi('hepsi') && kasaSayi('hepsi') ? 'kasa' : 'cikti';
}
function markaSec(id) {
  Y.marka = id;
  Y.ekran = null;
  Y.sayfa = null;
  Y.arama = '';
  Y.story = 0;
  kaynakVarsayilan();
  try {
    localStorage.setItem('havuz-profil-marka', id);
  } catch { /* depolama kapalı */ }
}

// ---------- Çizim ----------
function ciz() {
  if (!acik) return;
  $('#profil').innerHTML = `<div class="gorunum-ust kasa-ust" id="prUst"></div>
    <div class="pr-govde">
      <aside class="pr-sol" id="prSol" aria-label="Markanın içerikleri"></aside>
      <div class="pr-sag"><div class="pr-telefon" id="prTel"></div></div>
    </div>
    <div class="kasa-yukleme" id="prYukleme" hidden></div>`;
  cizUst();
  cizSol();
  cizTelefon();
  cizYukleme();
  // Telefon, yapışkan başlığın altına sığacak boyda olur.
  ustGozcu?.disconnect();
  ustGozcu = new ResizeObserver(() => $('#profil').style.setProperty('--pr-ust', ($('#prUst')?.offsetHeight || 0) + 'px'));
  ustGozcu.observe($('#prUst'));
}
let ustGozcu = null;

function cizUst() {
  const ust = $('#prUst');
  if (!ust) return;
  ust.innerHTML = `
    <div class="baslik-grup">
      <h1>Paylaşım Simülasyonu</h1>
      <label class="ekle-proje kasa-marka" title="Hangi markanın profili">${ikon('kasa')}<select id="prMarka" aria-label="Marka">
        ${ctx.veri.projeler.length ? '' : '<option value="">Önce bir proje oluştur</option>'}
        ${ctx.veri.projeler.map((p) => `<option value="${esc(p.id)}"${Y.marka === p.id ? ' selected' : ''}>${esc(p.ad)}</option>`).join('')}
      </select></label>
      <div class="gorunum-is">
        <button class="dugme birincil" type="button" data-pr="yukle-profil" ${Y.marka ? '' : 'disabled'}>${ikon('yukle')}${Y.bicim === 'story' ? 'Story ekle' : 'Profile dosya ekle'}</button>
      </div>
    </div>
    ${Y.marka ? `<div class="sekme-grup"><div class="sekmeler pr-bicimler" role="tablist" aria-label="Biçim">
      ${BICIMLER.map((b) => {
        const n = b === 'story' ? (profil().hikayeler || []).map(coz).filter(Boolean).length : b === 'hepsi' ? gonderiler().length : gonderiler().filter((g) => bicim(g) === b).length;
        return `<button class="sekme" role="tab" data-pr-bicim="${b}" aria-selected="${Y.bicim === b}" title="${b === 'story' ? 'Story sırası' : b === 'hepsi' ? 'Profilin tamamı' : 'Profildeki ' + BICIM_AD[b]}">${ikon(BICIM_IKON[b])}${BICIM_AD[b]}<span class="sayi">${n}</span></button>`;
      }).join('')}
    </div></div>` : ''}`;
  document.title = `${markaAdi() ? markaAdi() + ' · ' : ''}Paylaşım Simülasyonu · Havuz`;
}

function cizSol() {
  const s = $('#prSol');
  if (!s) return;
  if (!Y.marka) {
    s.innerHTML = `<div class="bos"><h2>Marka yok</h2><p>Simülasyon için önce soldaki menüden bir proje (marka) oluştur.</p></div>`;
    return;
  }
  const liste = kaynaklar();
  const kart = Y.kaynak === 'cikti' ? kaynakKartCikti : kaynakKartDosya;
  s.innerHTML = `
    <div class="pr-sol-ust">
      <div class="sekmeler" role="tablist" aria-label="İçerik kaynağı">
        <button class="sekme" role="tab" data-pr-kaynak="cikti" aria-selected="${Y.kaynak === 'cikti'}">${ikon('gonder')}Paylaşım Masası<span class="sayi">${ciktiSayi()}</span></button>
        <button class="sekme" role="tab" data-pr-kaynak="kasa" aria-selected="${Y.kaynak === 'kasa'}">${ikon('kasa')}Marka Kasası<span class="sayi">${kasaSayi()}</span></button>
      </div>
      <div class="pr-suz">
        ${Y.kaynak === 'kasa' ? `<div class="mod-anahtar" role="group" aria-label="Bölüm">${['hepsi', 'duzenlenmis', 'ham'].map((k) => `<button type="button" data-pr-sinif="${k}" aria-pressed="${Y.sinif === k}">${k === 'hepsi' ? 'Hepsi' : SINIF_AD[k]}</button>`).join('')}</div>` : ''}
        <label class="pr-ara">${ikon('ara')}<input id="prAra" type="search" placeholder="Ara" value="${esc(Y.arama)}" autocomplete="off"></label>
      </div>
      <p class="kasa-aciklama pr-ipucu">${Y.bicim === 'story'
        ? 'Story sırasına ya da telefona sürükle bırak; artı sıranın sonuna ekler. Sıradaki kareleri sürükleyerek paylaşım sırasını değiştir.'
        : 'Telefondaki ızgaraya sürükle bırak ya da kartın üstündeki artıya bas. Bilgisayardan dosya bırakırsan Paylaşım Masası’na eklenir.'}</p>
    </div>
    ${Y.bicim === 'story' ? storySiraHtml() : ''}
    <div class="pr-kaynaklar" id="prKaynaklar">${liste.length ? liste.map(kart).join('') : `<p class="pm-bos pr-bos">${Y.arama ? 'Aramaya uyan içerik yok' : Y.bicim !== 'hepsi' ? `Bu kaynakta ${BICIM_AD[Y.bicim]} biçiminde içerik yok. Paylaşım Masası’nda çıktının biçimini “${BICIM_AD[Y.bicim]}” seçersen burada görünür.` : Y.kaynak === 'cikti' ? 'Bu markanın Paylaşım Masası’nda görsel ya da video çıktısı yok. Dosyaları buraya bırakarak ekleyebilirsin.' : 'Bu markanın kasasında görsel ya da video yok.'}</p>`}</div>`;
}
// Story sırası: soldan sağa paylaşım sırası. Kareye tıklayınca telefonda o story açılır.
function storySiraHtml() {
  const l = hikayeler();
  return `<section class="pr-st-sira" data-st-birak="sira" aria-label="Story sırası">
    <header><h2>Story sırası <span class="sayi">${l.length}</span></h2><span class="kasa-aciklama">Soldan sağa paylaşım sırası</span></header>
    <div class="pr-st-liste">${l.length ? l.map((g, i) => {
      const m = g.medya[0];
      const plan = g.cikti?.planTarih;
      return `<div class="pr-st${i === Y.story ? ' secili' : ''}" draggable="true" data-st="${esc(g.id)}" title="${esc(g.baslik || '')}">
        <button type="button" class="pr-st-gorsel" data-st-ac="${i}" aria-label="${i + 1}. story’yi aç">
          ${kucukYol(m) ? `<img src="${esc(kucukYol(m))}" alt="" loading="lazy" draggable="false">` : `<span class="kasa-yok">${ikon('gorsel')}</span>`}
          ${m.tip === 'video' ? `<span class="pr-st-tip">${ikon('video')}</span>` : ''}
        </button>
        <span class="pr-st-no">${i + 1}</span>
        <button type="button" class="pr-st-sil" data-st-sil="${esc(g.id)}" aria-label="Sıradan çıkar" title="Sıradan çıkar">${ikon('kapat')}</button>
        ${plan ? `<span class="pr-st-zaman">${esc(kisaTarih(plan))}</span>` : ''}
      </div>`;
    }).join('') : `<p class="pr-st-bos">Story’leri buraya sürükle. İlk bıraktığın ilk paylaşılır.</p>`}</div>
  </section>`;
}
function kaynakKart({ tur, id, kucuk, baslik, alt, video, adet }) {
  const var_ = yerde(tur, id);
  return `<div class="pr-kaynak${var_ ? ' profilde' : ''}" draggable="true" data-pr-tur="${tur}" data-pr-id="${esc(id)}" title="${esc(baslik)}">
    <span class="pr-k-gorsel">
      ${kucuk ? `<img src="${esc(kucuk)}" alt="" loading="lazy" draggable="false">` : `<span class="kasa-yok">${ikon(video ? 'video' : 'gorsel')}</span>`}
      ${adet > 1 ? `<span class="pr-rozet">${igIkon('carousel', 14)}</span>` : video ? `<span class="pr-rozet">${igIkon('reels', 14)}</span>` : ''}
      ${var_ ? `<span class="pr-profilde">${ikon('tik')}${yerAd()}</span>` : `<button class="pr-ekle" type="button" data-pr="ekle" aria-label="${ekleAd()}" title="${ekleAd()}">${ikon('arti')}</button>`}
    </span>
    <span class="pr-k-ad">${esc(baslik || 'Adsız')}</span>
    <span class="pr-k-alt">${esc(alt)}</span>
  </div>`;
}
function kaynakKartCikti(c) {
  const m = c.medya.filter((x) => IG_TIP.has(x.tip));
  return kaynakKart({ tur: 'cikti', id: c.id, kucuk: kucukYol(m[0]), baslik: c.baslik, alt: DURUM_AD[c.durum] + (m.length > 1 ? ` · ${m.length} dosya` : ''), video: m[0].tip === 'video', adet: m.length });
}
// Izgara değişince listedeki "Profilde" işaretleri yerinde güncellenir (yüzlerce kart baştan çizilmez).
function solIsaretle() {
  for (const k of document.querySelectorAll('#prKaynaklar .pr-kaynak')) {
    const var_ = yerde(k.dataset.prTur, k.dataset.prId);
    if (k.classList.contains('profilde') === var_) continue;
    k.classList.toggle('profilde', var_);
    k.querySelector('.pr-profilde, .pr-ekle')?.remove();
    k.querySelector('.pr-k-gorsel').insertAdjacentHTML('beforeend', var_
      ? `<span class="pr-profilde">${ikon('tik')}${yerAd()}</span>`
      : `<button class="pr-ekle" type="button" data-pr="ekle" aria-label="${ekleAd()}" title="${ekleAd()}">${ikon('arti')}</button>`);
  }
}
function kaynakKartDosya(d) {
  return kaynakKart({ tur: 'dosya', id: d.id, kucuk: kucukYol(d), baslik: d.ad, alt: SINIF_AD[d.sinif] || '', video: d.tip === 'video', adet: 1 });
}

// ---------- Telefon ----------
const avatar = (p, s) => (p.foto ? `<img src="${esc('/kasa-medya/' + p.foto.dosya)}" alt="" draggable="false">` : `<span class="ig-avatar-bos" style="--s:${s}px">${igIkon('kisi', Math.round(s * 0.42))}</span>`);
const sayiYaz = (v) => esc(v || '—');
// Biyografi: #etiket ve @hesap mavi; satır sonları korunur.
const zengin = (t) => esc(t).replace(/(^|[\s(])([#@][\p{L}\p{N}_.]+)/gu, '$1<span class="ig-mavi">$2</span>');
const iki = (n) => String(n).padStart(2, '0');
const kisaTarih = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()} ${AYLAR[d.getMonth()].slice(0, 3)} · ${iki(d.getHours())}:${iki(d.getMinutes())}`;
};
const tarihYaz = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()} ${AYLAR[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
};

function cizTelefon() {
  const t = $('#prTel');
  if (!t) return;
  for (const v of t.querySelectorAll('video')) v.pause();
  if (!Y.marka) {
    t.innerHTML = '';
    return;
  }
  clearTimeout(storyZaman);
  const storyModu = Y.bicim === 'story';
  const ekran = storyModu ? 'story' : Y.ekran?.tur;
  const koyu = ekran === 'reels' || storyModu;
  t.innerHTML = `<div class="ig${koyu ? ' ig-gece' : ''}" id="ig">
    <div class="ig-durum" aria-hidden="true"><span>9:41</span><span class="ig-durum-sag">
      <svg viewBox="0 0 18 12" width="17" height="11"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
      <svg viewBox="0 0 16 12" width="15" height="11"><path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0zM3.6 7A6.3 6.3 0 0 1 12.4 7l-1.4 1.4a4.3 4.3 0 0 0-6 0zM1.2 4.6a9.7 9.7 0 0 1 13.6 0l-1.4 1.4a7.7 7.7 0 0 0-10.8 0z"/></svg>
      <svg viewBox="0 0 27 13" width="25" height="12"><rect x=".5" y=".5" width="22" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="17" height="9" rx="2"/><path d="M24.5 4.5v4c.9-.3 1.5-1.1 1.5-2s-.6-1.7-1.5-2z" opacity=".45"/></svg>
    </span></div>
    <div class="ig-ekran" id="igEkran">${ekran === 'story' ? storyHtml() : ekran === 'akis' ? akisHtml() : ekran === 'reels' ? reelsHtml() : ekran === 'duzenle' ? duzenleHtml() : profilHtml()}</div>
    ${ekran === 'duzenle' || ekran === 'story' ? '' : altCubuk()}
    ${Y.sayfa ? sayfaHtml() : ''}
  </div>`;
  if (ekran === 'akis' || ekran === 'reels') {
    const hedef = $(`#ig-g-${CSS.escape(Y.ekran.id)}`);
    const ek = $('#igEkran');
    if (hedef) ek.scrollTop += hedef.getBoundingClientRect().top - ek.getBoundingClientRect().top - (ekran === 'akis' ? ek.querySelector('.ig-ust')?.offsetHeight || 0 : 0);
    if (ekran === 'reels') reelsOynat();
  }
  if (ekran === 'story') storyOynat();
  if (Y.sayfa) setTimeout(() => $('#ig .ig-cekmece [autofocus]')?.focus(), 30);
}

// Story görünümü: sıradaki story tam ekran, üstte sıra çubukları. Görsel 5 sn, video sonuna kadar oynar, sonra sıradakine geçer.
let storyZaman = null;
function storyHtml() {
  const l = hikayeler();
  const p = profil();
  if (!l.length) {
    return `<div class="ig-story ig-story-bos" data-st-birak="sira"><span class="ig-izgara-bos-ik">${igIkon('arti', 30)}</span><b>Story sırası boş</b>
      <span>Soldan görsel ya da video sürükle; bıraktığın sırayla paylaşılacak gibi oynar.</span></div>`;
  }
  const i = Math.min(Math.max(0, Y.story), l.length - 1);
  Y.story = i;
  const g = l[i];
  const m = g.medya[0];
  const plan = g.cikti?.planTarih;
  return `<div class="ig-story" data-st-birak="sira">
    <div class="ig-st-cubuklar">${l.map((_, j) => `<i class="${j < i ? 'dolu' : j === i ? 'simdi' : ''}"><b></b></i>`).join('')}</div>
    <header class="ig-st-ust"><span class="ig-mini-avatar">${avatar(p, 32)}</span><b>${esc(kullanici())}</b>
      <span class="ig-st-bilgi">${i + 1}/${l.length}${plan ? ' · ' + esc(kisaTarih(plan)) : ''}</span>
      <button type="button" class="ig-st-kapat" data-ig-bicim="hepsi" aria-label="Profile dön">${igIkon('arti', 26).replace('<path', '<path transform="rotate(45 12 12)"')}</button></header>
    <div class="ig-st-medya">${m.tip === 'video'
      ? `<video src="${esc(medyaYol(m))}" poster="${esc(kucukYol(m) || '')}" muted autoplay playsinline preload="auto" data-ig-st-video></video>`
      : `<img src="${esc(gorselYol(m))}" alt="" draggable="false">`}</div>
    <button type="button" class="ig-st-onceki" data-ig-st="-1" aria-label="Önceki story"></button>
    <button type="button" class="ig-st-sonraki" data-ig-st="1" aria-label="Sonraki story"></button>
    <footer class="ig-st-alt"><span class="ig-st-mesaj">Mesaj gönder</span>${igIkon('kalp', 25)}${igIkon('gonder', 25)}</footer>
  </div>`;
}
function storyGit(adim) {
  const n = hikayeler().length;
  if (!n) return;
  const yeni = Y.story + adim;
  if (yeni < 0 || yeni >= n) return;
  Y.story = yeni;
  tazele({ sol: false });
  for (const x of document.querySelectorAll('#prSol .pr-st')) x.classList.toggle('secili', x.querySelector('[data-st-ac]')?.dataset.stAc === String(Y.story));
}
function storyOynat() {
  const cubuk = $('#ig .ig-st-cubuklar .simdi b');
  const v = $('#ig [data-ig-st-video]');
  const sure = v ? null : 5000;
  const ilerle = () => {
    if (!acik || Y.bicim !== 'story' || Y.sayfa) return;
    if (Y.story < hikayeler().length - 1) storyGit(1);
  };
  if (sure) {
    if (cubuk) cubuk.style.animation = `igStCubuk ${sure}ms linear forwards`;
    storyZaman = setTimeout(ilerle, sure);
  } else if (v) {
    v.addEventListener('loadedmetadata', () => { if (cubuk && v.duration) cubuk.style.animation = `igStCubuk ${v.duration * 1000}ms linear forwards`; }, { once: true });
    v.addEventListener('ended', ilerle, { once: true });
    v.play().catch(() => {});
  }
}

function altCubuk() {
  const p = profil();
  return `<nav class="ig-alt" aria-hidden="true">${igIkon('ev', 25)}${igIkon('ara', 25)}${igIkon('ekle', 25)}${igIkon('reels', 25)}<span class="ig-alt-avatar">${avatar(p, 26)}</span></nav>`;
}

function profilHtml() {
  const p = profil();
  const g = gonderiler();
  const suz = Y.sekme === 'reels' ? 'reels' : ['post', 'carousel'].includes(Y.bicim) ? Y.bicim : null;
  const goster = suz ? g.filter((x) => bicim(x) === suz) : g;
  const bosAd = suz ? BICIM_AD[suz] : 'gönderi';
  return `
    <header class="ig-ust">
      <button class="ig-kul" type="button" data-ig="duzenle" title="Profili düzenle">${p.kullanici ? '' : '<span class="ig-silik">'}${esc(kullanici())}${p.kullanici ? '' : '</span>'}${igIkon('asagi', 18)}</button>
      <span class="ig-ust-ik">${igIkon('ekle', 25)}${igIkon('menu', 25)}</span>
    </header>
    <section class="ig-bas">
      <button class="ig-foto${p.foto ? '' : ' bos'}" type="button" data-ig="foto" data-ig-birak="foto" title="Profil fotoğrafı: bir görseli buraya sürükle ya da tıklayıp seç">${avatar(p, 86)}${p.foto ? '' : `<span class="ig-foto-arti">${igIkon('arti', 14)}</span>`}</button>
      <div class="ig-sayilar">
        <div><b>${g.length}</b><span>gönderi</span></div>
        <button type="button" data-ig="duzenle"><b>${sayiYaz(p.takipci)}</b><span>takipçi</span></button>
        <button type="button" data-ig="duzenle"><b>${sayiYaz(p.takip)}</b><span>takip</span></button>
      </div>
    </section>
    <div class="ig-bilgi">
      ${p.ad ? `<b class="ig-ad">${esc(p.ad)}</b>` : ''}
      ${p.kategori ? `<span class="ig-kat">${esc(p.kategori)}</span>` : ''}
      ${p.bio ? `<p class="ig-bio">${zengin(p.bio)}</p>` : `<button class="ig-bio-ekle" type="button" data-ig="duzenle">Ad ve biyografi ekle</button>`}
      ${p.link ? `<span class="ig-link">${igIkon('link', 14)}<span>${esc(p.link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</span></span>` : ''}
    </div>
    <div class="ig-dugmeler">
      <button type="button" data-ig="duzenle">Profili düzenle</button>
      <button type="button" tabindex="-1">Profili paylaş</button>
      <button type="button" class="kare" tabindex="-1" aria-label="Kişi öner">${igIkon('kisi', 16)}</button>
    </div>
    <div class="ig-oneler" role="list" aria-label="Öne çıkan hikâyeler">
      ${p.oneCikanlar.map((h) => `<button class="ig-one" type="button" role="listitem" draggable="true" data-ig-one="${esc(h.id)}" data-ig-birak="one" title="${esc(h.ad)}: kapak için görsel sürükle">
        <span class="ig-one-halka">${h.kapak ? `<img src="${esc('/kasa-medya/' + h.kapak.dosya)}" alt="" draggable="false">` : `<span class="ig-one-bos"></span>`}</span>
        <span class="ig-one-ad">${esc(h.ad)}</span></button>`).join('')}
      <button class="ig-one yeni" type="button" role="listitem" data-ig="one-yeni" data-ig-birak="one-yeni" title="Yeni öne çıkan">
        <span class="ig-one-halka">${igIkon('arti', 26)}</span>
        <span class="ig-one-ad">Yeni</span></button>
    </div>
    <div class="ig-sekmeler" role="tablist">
      <button type="button" role="tab" data-ig-sekme="izgara" aria-selected="${Y.sekme === 'izgara'}" aria-label="Gönderiler">${igIkon('izgara', 24)}</button>
      <button type="button" role="tab" data-ig-sekme="reels" aria-selected="${Y.sekme === 'reels'}" aria-label="Reels">${igIkon('reels', 24)}</button>
      <button type="button" role="tab" tabindex="-1" aria-selected="false" aria-label="Etiketlenenler" disabled>${igIkon('etiket', 24)}</button>
    </div>
    <div class="ig-izgara${Y.sekme === 'reels' ? ' reels' : ''}" id="igIzgara" data-ig-birak="izgara">
      ${goster.map(kareHtml).join('')}
      ${goster.length ? '' : `<div class="ig-izgara-bos">
        <span class="ig-izgara-bos-ik">${igIkon(suz === 'reels' ? 'reels' : suz === 'carousel' ? 'carousel' : 'kamera', 34)}</span>
        <b>Henüz ${esc(bosAd.toLocaleLowerCase('tr'))} yok</b>
        <span>Soldaki içerikleri buraya sürükle ya da bilgisayardan dosya bırak.</span></div>`}
    </div>`;
}
function kareHtml(g) {
  const b = bicim(g);
  const k = kapak(g);
  return `<button class="ig-kare" type="button" draggable="true" data-ig-g="${esc(g.id)}" title="${esc(g.baslik || '')}">
    ${k ? `<img src="${esc(k)}" alt="" loading="lazy" draggable="false">` : `<span class="kasa-yok">${ikon(b === 'reels' ? 'video' : 'gorsel')}</span>`}
    ${b === 'carousel' ? `<span class="ig-kare-rozet">${igIkon('carousel', 17)}</span>` : b === 'reels' && Y.sekme !== 'reels' ? `<span class="ig-kare-rozet">${igIkon('reels', 17)}</span>` : ''}
  </button>`;
}

// Gönderi akışı: tıklanan gönderiden başlayarak bütün gönderiler alt alta (Instagram'daki gibi).
function akisHtml() {
  const p = profil();
  const kul = esc(kullanici());
  return `<header class="ig-ust ig-ust-ic"><button type="button" class="ig-geri" data-ig="geri" aria-label="Profile dön">${igIkon('geri', 26)}</button>
      <span class="ig-ust-baslik"><small>${kul}</small>Gönderiler</span><span class="ig-ust-bosluk"></span></header>
    ${gonderiler().map((g) => {
      const ilk = g.medya[0];
      const oran = ilk.en && ilk.boy ? Math.min(1.91, Math.max(0.8, ilk.en / ilk.boy)) : 0.8;
      const acikYazi = Y.acikYazi.has(g.id);
      return `<article class="ig-gonderi" id="ig-g-${esc(g.id)}">
        <header><span class="ig-mini-avatar">${avatar(p, 32)}</span><b>${kul}</b><button type="button" class="ig-gonderi-menu" data-ig-menu="${esc(g.id)}" aria-label="Gönderi seçenekleri">${igIkon('nokta', 22)}</button></header>
        <div class="ig-medya" style="aspect-ratio:${oran}">
          <div class="ig-kaydir" data-ig-kaydir="${esc(g.id)}">${g.medya.map((m) => `<div class="ig-slayt">${m.tip === 'video'
            ? `<video src="${esc(medyaYol(m))}" ${kucukYol(m) ? `poster="${esc(g.kapak && g.medya.length === 1 ? kapak(g) : kucukYol(m))}"` : ''} muted loop playsinline preload="metadata" data-ig-video></video>`
            : `<img src="${esc(gorselYol(m))}" alt="" loading="lazy" draggable="false">`}</div>`).join('')}</div>
          ${g.medya.length > 1 ? `<span class="ig-sayac" data-ig-sayac>1/${g.medya.length}</span>` : ''}
          ${bicim(g) === 'reels' ? `<span class="ig-medya-rozet">${igIkon('reels', 18)}</span>` : ''}
        </div>
        <div class="ig-eylem">${igIkon('kalp', 25)}${igIkon('yorum', 25)}${igIkon('gonder', 25)}
          ${g.medya.length > 1 ? `<span class="ig-noktalar" data-ig-noktalar>${g.medya.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</span>` : '<span class="ig-noktalar"></span>'}
          ${igIkon('kaydet', 25)}</div>
        ${g.aciklama
          ? `<p class="ig-yazi${acikYazi ? ' acik' : ''}"><b>${kul}</b> ${zengin(g.aciklama)}</p>${acikYazi || g.aciklama.length < 90 && !g.aciklama.includes('\n') ? '' : `<button type="button" class="ig-devam" data-ig-devam="${esc(g.id)}">devamı</button>`}`
          : `<button type="button" class="ig-yazi-ekle" data-ig-aciklama="${esc(g.id)}">Açıklama ekle</button>`}
        <div class="ig-tarih-satir"><time class="ig-tarih">${tarihYaz(g.tarih)}</time>${g.aciklama ? kopyaDugme(g.id) : ''}</div>
      </article>`;
    }).join('')}<div class="ig-akis-son"></div>`;
}

// Reels: tam ekran, dikey kaydırma; açıklamaya dokununca açılır.
function reelsHtml() {
  const p = profil();
  const kul = esc(kullanici());
  const l = gonderiler().filter((g) => bicim(g) === 'reels');
  return `<header class="ig-reels-ust"><button type="button" class="ig-geri" data-ig="geri" aria-label="Profile dön">${igIkon('geri', 26)}</button><b>Reels</b></header>
    ${l.map((g) => {
      const m = g.medya[0];
      const acikYazi = Y.acikYazi.has(g.id);
      return `<section class="ig-reel" id="ig-g-${esc(g.id)}">
        <video src="${esc(medyaYol(m))}" poster="${esc(kapak(g) || '')}" loop playsinline preload="metadata" data-ig-reel></video>
        <div class="ig-reel-sag">
          <span>${igIkon('kalp', 27)}<small>Beğen</small></span><span>${igIkon('yorum', 27)}<small>Yorum</small></span><span>${igIkon('gonder', 27)}</span>
          <button type="button" data-ig-menu="${esc(g.id)}" aria-label="Reels seçenekleri">${igIkon('nokta', 24)}</button>
          <span class="ig-reel-kapak">${p.foto ? `<img src="${esc('/kasa-medya/' + p.foto.dosya)}" alt="">` : ''}</span>
        </div>
        <div class="ig-reel-alt">
          <div class="ig-reel-kim"><span class="ig-mini-avatar">${avatar(p, 30)}</span><b>${kul}</b><span class="ig-takip">Takip et</span></div>
          ${g.aciklama
            ? `<button type="button" class="ig-reel-yazi${acikYazi ? ' acik' : ''}" data-ig-devam="${esc(g.id)}">${zengin(g.aciklama)}</button>`
            : `<button type="button" class="ig-reel-yazi ig-yazi-yok" data-ig-aciklama="${esc(g.id)}">Açıklama ekle</button>`}
          <span class="ig-reel-ses">${igIkon('muzik', 13)}${kul} · Orijinal ses${g.aciklama ? kopyaDugme(g.id, 'ig-kopya acik') : ''}</span>
        </div>
      </section>`;
    }).join('')}`;
}
let reelGozcu = null;
function reelsOynat() {
  reelGozcu?.disconnect();
  const ekran = $('#igEkran');
  reelGozcu = new IntersectionObserver((girdiler) => {
    for (const g of girdiler) {
      const v = g.target.querySelector('video');
      if (g.isIntersecting && g.intersectionRatio > 0.6) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
      else v.pause();
    }
  }, { root: ekran, threshold: [0, 0.6, 1] });
  for (const r of ekran.querySelectorAll('.ig-reel')) reelGozcu.observe(r);
}

function duzenleHtml() {
  const p = profil();
  const alan = (ad, etiket, deger, ek = '') => `<label class="ig-alan"><span>${etiket}</span><input name="${ad}" value="${esc(deger)}" autocomplete="off" ${ek}></label>`;
  return `<form class="ig-duzenle" id="igDuzenle">
    <header class="ig-ust ig-ust-ic"><button type="button" class="ig-metin-dugme" data-ig="geri">İptal</button><span class="ig-ust-baslik">Profili düzenle</span><button type="submit" class="ig-metin-dugme mavi">Bitti</button></header>
    <div class="ig-duzenle-foto">
      <button type="button" class="ig-foto${p.foto ? '' : ' bos'}" data-ig="foto" data-ig-birak="foto">${avatar(p, 86)}</button>
      <span><button type="button" class="ig-metin-dugme mavi" data-ig="foto">Fotoğrafı düzenle</button>${p.foto ? `<button type="button" class="ig-metin-dugme kirmizi" data-ig="foto-kaldir">Kaldır</button>` : ''}</span>
    </div>
    ${alan('ad', 'Ad', p.ad, 'maxlength="64" autofocus')}
    ${alan('kullanici', 'Kullanıcı adı', p.kullanici || kullanici(), 'maxlength="30" spellcheck="false" autocapitalize="none"')}
    ${alan('kategori', 'Kategori', p.kategori, 'maxlength="60" placeholder="ör. Kafe"')}
    <label class="ig-alan"><span>Biyografi <em id="igBioSayi">${[...p.bio].length}/150</em></span><textarea name="bio" rows="4" maxlength="150">${esc(p.bio)}</textarea></label>
    ${alan('link', 'Bağlantı', p.link, 'maxlength="300" placeholder="ör. markam.com" spellcheck="false"')}
    <div class="ig-iki">${alan('takipci', 'Takipçi', p.takipci, 'maxlength="20" placeholder="ör. 12,4 B"')}${alan('takip', 'Takip', p.takip, 'maxlength="20" placeholder="ör. 312"')}</div>
    <p class="ig-not">Takipçi ve takip sayılarını sen yazarsın; gönderi sayısı ızgaradan hesaplanır.</p>
  </form>`;
}

// Alttan açılan çekmeceler
function sayfaHtml() {
  const s = Y.sayfa;
  let ic = '';
  if (s.tur === 'menu') {
    const g = gonderiler().find((x) => x.id === s.id);
    if (!g) return '';
    ic = `<div class="ig-liste">
      ${g.aciklama ? `<button type="button" data-ig-is="kopyala">Açıklamayı kopyala</button>` : ''}
      <button type="button" data-ig-is="aciklama">Açıklamayı düzenle</button>
      ${g.medya.some((m) => m.tip === 'video') || g.kapak ? `<button type="button" data-ig-is="kapak">${g.kapak ? 'Kapağı değiştir' : 'Kapak görseli seç'}</button>` : ''}
      ${g.kapak ? `<button type="button" data-ig-is="kapak-kaldir">Kapağı videodan al</button>` : ''}
      <button type="button" class="kirmizi" data-ig-is="kaldir">Profilden kaldır</button>
    </div>
    <p class="ig-not">Profilden kaldırmak dosyayı silmez; ${g.cikti ? 'çıktı Paylaşım Masası’nda' : 'dosya Marka Kasası’nda'} kalır.</p>`;
  } else if (s.tur === 'aciklama') {
    const g = gonderiler().find((x) => x.id === s.id);
    if (!g) return '';
    ic = `<form class="ig-form" data-ig-form="aciklama">
      <h3>Açıklama</h3>
      <textarea name="aciklama" rows="7" maxlength="2200" autofocus placeholder="Açıklama yaz… #etiket @hesap">${esc(g.aciklama)}</textarea>
      <p class="ig-not">${g.cikti ? 'Paylaşım Masası’ndaki çıktının açıklaması da değişir. ' : ''}<span data-ig-sayi>${[...g.aciklama].length}</span>/2200</p>
      <div class="ig-form-alt"><button type="button" class="ig-ikinci" data-ig="sayfa-kapat">Vazgeç</button><button type="submit" class="ig-birinci">Kaydet</button></div>
    </form>`;
  } else if (s.tur === 'one' || s.tur === 'one-yeni') {
    const h = s.tur === 'one' ? profil().oneCikanlar.find((x) => x.id === s.id) : null;
    if (s.tur === 'one' && !h) return '';
    ic = `<form class="ig-form" data-ig-form="${s.tur}">
      <h3>${h ? 'Öne çıkanı düzenle' : 'Yeni öne çıkan'}</h3>
      <div class="ig-one-duzen">
        <span class="ig-one-halka buyuk">${h?.kapak ? `<img src="${esc('/kasa-medya/' + h.kapak.dosya)}" alt="">` : s.onizleme ? `<img src="${esc(s.onizleme)}" alt="">` : '<span class="ig-one-bos"></span>'}</span>
        <button type="button" class="ig-metin-dugme mavi" data-ig-is="one-kapak">${h?.kapak || s.onizleme ? 'Kapağı değiştir' : 'Kapak seç'}</button>
      </div>
      <input name="ad" value="${esc(h?.ad || '')}" maxlength="30" placeholder="Ad (ör. Yorumlar)" autofocus autocomplete="off">
      <p class="ig-not">Kapak için soldan bir görseli halkanın üstüne de sürükleyebilirsin.</p>
      <div class="ig-form-alt">${h ? `<button type="button" class="ig-ikinci kirmizi" data-ig-is="one-sil">Sil</button>` : `<button type="button" class="ig-ikinci" data-ig="sayfa-kapat">Vazgeç</button>`}<button type="submit" class="ig-birinci">${h ? 'Kaydet' : 'Ekle'}</button></div>
    </form>`;
  } else if (s.tur === 'coklu') {
    ic = `<h3>${s.dosyalar.length} dosya</h3>
      <div class="ig-liste">
        <button type="button" data-ig-is="coklu-ayri">Her biri ayrı gönderi</button>
        <button type="button" data-ig-is="coklu-tek">Tek gönderi (carousel)</button>
      </div>`;
  }
  return `<div class="ig-perde" data-ig="sayfa-kapat"></div><div class="ig-cekmece" role="dialog" aria-modal="true"><span class="ig-tutamak"></span>${ic}</div>`;
}

function cizYukleme() {
  const k = $('#prYukleme');
  if (!k) return;
  const gorunen = yuklemeler.filter((y) => y.durum !== 'bitti' || yuklemeSuruyor);
  k.hidden = !gorunen.length;
  if (!gorunen.length) return;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  const hatali = yuklemeler.filter((y) => y.durum === 'hata');
  k.innerHTML = `
    <div class="ky-ust"><strong>${yuklemeSuruyor ? `Yükleniyor · ${biten}/${yuklemeler.length}` : hatali.length ? `${hatali.length} dosya eklenemedi` : 'Bitti'}</strong>
      ${yuklemeSuruyor ? '' : `<button class="ikon-dugme kucuk" type="button" data-pr="yukleme-kapat" aria-label="Kapat">${ikon('kapat')}</button>`}</div>
    <div class="ky-liste">${gorunen.slice(0, 40).map((y) => `
      <div class="ky-satir ${y.durum}">
        <span class="ky-ad" title="${esc(y.ad)}">${esc(y.ad)}</span>
        <span class="ky-durum">${y.durum === 'hata' ? esc(y.hata) : y.durum === 'bitti' ? ikon('tik') : y.durum === 'yukleniyor' ? `%${y.yuzde}` : 'sırada'}</span>
        ${y.durum === 'yukleniyor' ? `<span class="ky-cubuk"><span style="width:${y.yuzde}%"></span></span>` : ''}
      </div>`).join('')}</div>`;
}

// Yeniden çizimler: kaydırma yeri korunur (telefon ekranı ve sol liste).
// sol: true → liste baştan · 'isaret' → yalnız "Profilde" işaretleri · false → dokunma
function tazele({ sol = true, tel = true } = {}) {
  const e = $('#igEkran');
  const st = e?.scrollTop;
  const ayni = Y.ekran?.tur;
  const kl = $('#prKaynaklar');
  const kst = kl?.scrollTop;
  // Telefonda açık formun kaydedilmemiş yazıları (profil düzenleme, açıklama, öne çıkan adı)
  const formlar = tel ? [...document.querySelectorAll('#ig form')].map((f) => [f.id || f.dataset.igForm, Object.fromEntries(new FormData(f))]) : [];
  if (sol === 'isaret') solIsaretle();
  else if (sol) cizSol();
  if (tel) {
    const ekranId = Y.ekran?.id;
    if (Y.ekran) Y.ekran.id = null; // kaydırma yerini geri koyacağız, hedefe atlamasın
    cizTelefon();
    if (Y.ekran) Y.ekran.id = ekranId;
    const yeni = $('#igEkran');
    if (yeni && st != null && Y.ekran?.tur === ayni) yeni.scrollTop = st;
    for (const [anahtar, degerler] of formlar) {
      const f = anahtar && [...document.querySelectorAll('#ig form')].find((x) => (x.id || x.dataset.igForm) === anahtar);
      if (!f) continue;
      for (const [ad, deger] of Object.entries(degerler)) if (f.elements[ad] && typeof deger === 'string') f.elements[ad].value = deger;
      if (f.elements.bio && $('#igBioSayi')) $('#igBioSayi').textContent = `${[...f.elements.bio.value].length}/150`;
    }
  }
  if (sol && kst != null && $('#prKaynaklar')) $('#prKaynaklar').scrollTop = kst;
}

// ---------- İşlemler ----------
async function profilIs(yol, sec, { sol = true } = {}) {
  try {
    const j = await papi(yol, sec);
    if (j.profil) profilYaz(j.profil);
    if (j.cikti) ciktiYaz(j.cikti);
    tazele({ sol });
    if (!$('#prUst')?.contains(document.activeElement)) cizUst();
    return j;
  } catch (e) {
    ctx.bildir(e.message);
    return null;
  }
}
// konumId: bu gönderinin önüne girer; yoksa en başa (Instagram'da yeni gönderi sol üste gelir).
const konumBul = (konumId) => {
  const i = konumId ? profil().izgara.findIndex((o) => o.id === konumId) : -1;
  return i < 0 ? 0 : i;
};
async function izgarayaEkle(kaynak, konumId) {
  if (profilde(kaynak.tur, kaynak.id)) return ctx.bildir('Bu içerik profilde zaten var');
  const j = await profilIs('/izgara', { method: 'POST', body: { kaynak, konum: konumBul(konumId) } }, { sol: 'isaret' });
  if (j) ctx.bildir('Profile eklendi');
}
async function siraDegistir(id, onceId) {
  if (id === onceId) return;
  const sira = profil().izgara.map((o) => o.id).filter((x) => x !== id);
  const i = onceId ? sira.indexOf(onceId) : 0;
  sira.splice(i < 0 ? 0 : i, 0, id);
  // Arayüzde hemen yerine koy, sonra sunucuya yaz.
  const p = profil();
  p.izgara = sira.map((x) => p.izgara.find((o) => o.id === x));
  tazele({ sol: false });
  await profilIs('', { method: 'PATCH', body: { izgaraSira: sira } }, { sol: false });
}
// Story sırası: onceId verilirse onun önüne, yoksa sona.
const hikayeKonum = (onceId) => {
  const l = profil().hikayeler || [];
  const i = onceId ? l.findIndex((o) => o.id === onceId) : -1;
  return i < 0 ? null : i;
};
async function hikayeyeEkle(kaynak, onceId) {
  if (storyde(kaynak.tur, kaynak.id)) return ctx.bildir('Bu içerik story sırasında zaten var');
  const j = await profilIs('/hikaye', { method: 'POST', body: { kaynak, konum: hikayeKonum(onceId) } }, { sol: false });
  if (!j) return;
  Y.story = Math.max(0, (profil().hikayeler || []).findIndex((o) => o.id === j.hikaye?.id));
  cizUst();
  cizSol();
  tazele({ sol: false });
}
async function hikayeSiraDegistir(id, onceId) {
  if (id === onceId) return;
  const p = profil();
  const sira = (p.hikayeler || []).map((o) => o.id).filter((x) => x !== id);
  const i = onceId ? sira.indexOf(onceId) : sira.length;
  sira.splice(i < 0 ? sira.length : i, 0, id);
  p.hikayeler = sira.map((x) => p.hikayeler.find((o) => o.id === x));
  Y.story = sira.indexOf(id);
  cizSol();
  tazele({ sol: false });
  await profilIs('', { method: 'PATCH', body: { hikayeSira: sira } }, { sol: false });
  cizSol();
}
function hikayeYukle(dosyalar, onceId) {
  const uygun = uygunlar(dosyalar);
  if (!uygun.length || !Y.marka) return;
  if (!yuklemeSuruyor) yuklemeler.length = 0;
  const marka = Y.marka;
  // Dosyalar seçim sırasıyla art arda girer (ilki ilk paylaşılır).
  let sonId = null;
  const konum = () => {
    const l = (K.profiller.find((p) => p.proje === marka) || {}).hikayeler || [];
    if (sonId) return l.findIndex((o) => o.id === sonId) + 1;
    const i = onceId ? l.findIndex((o) => o.id === onceId) : -1;
    return i < 0 ? l.length : i;
  };
  for (const f of uygun) yuklemeler.push({
    f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '',
    url: () => `/api/kasa/profil/${encodeURIComponent(marka)}/hikaye?ad=${encodeURIComponent(f.name)}&konum=${konum()}`,
    sonra: (j) => { sonId = j.hikaye?.id || sonId; },
  });
  cizYukleme();
  kuyrukCalistir();
}
async function gorselBirak(hedef, kaynak) {
  const yol = hedef.tur === 'foto' ? '/foto' : `/one-cikan/${encodeURIComponent(hedef.id)}/kapak`;
  await profilIs(yol, { method: 'POST', body: { kaynak } }, { sol: false });
}

// ---------- Yükleme ----------
function xhrGonder(is) {
  return new Promise((coz, reddet) => {
    const x = new XMLHttpRequest();
    x.open('PUT', is.url);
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
      if (x.status >= 200 && x.status < 300) coz(j);
      else reddet(new Error(j.hata || 'Eklenemedi'));
    };
    x.onerror = () => reddet(new Error('Bağlantı koptu'));
    x.send(is.f);
  });
}
// İşler sırayla gider (carousel'in sırası korunur). Her işin url'si ya sabittir ya da öncekinin sonucuna göre hesaplanır.
async function kuyrukCalistir() {
  if (yuklemeSuruyor) return;
  yuklemeSuruyor = true;
  for (let is; (is = yuklemeler.find((y) => y.durum === 'bekliyor')); ) {
    is.durum = 'yukleniyor';
    cizYukleme();
    try {
      if (typeof is.url === 'function') is.url = is.url();
      if (!is.url) throw new Error('Carousel’in ilk dosyası eklenemedi');
      const j = await xhrGonder(is);
      if (j.profil) profilYaz(j.profil);
      if (j.cikti) ciktiYaz(j.cikti);
      is.sonra?.(j);
      is.durum = 'bitti';
    } catch (e) {
      is.durum = 'hata';
      is.hata = e.message;
    }
    is.f = null;
    if (acik) {
      tazele();
      cizUst();
    }
    cizYukleme();
  }
  yuklemeSuruyor = false;
  cizYukleme();
  const hatali = yuklemeler.filter((y) => y.durum === 'hata').length;
  if (!hatali) {
    setTimeout(() => {
      if (!yuklemeSuruyor) {
        yuklemeler.length = 0;
        cizYukleme();
      }
    }, 2500);
  }
}
function uygunlar(dosyalar) {
  const uygun = dosyalar.filter((f) => UZANTILAR.test(f.name) && !f.name.startsWith('.'));
  if (!uygun.length) ctx.bildir('Instagram için görsel ya da video bulunamadı');
  else if (uygun.length < dosyalar.length) ctx.bildir(`${dosyalar.length - uygun.length} dosya görsel/video olmadığı için atlandı`);
  return uygun;
}
// Profile: her dosya Paylaşım Masası'nda çıktı olur ve ızgaraya girer. tek=true → hepsi tek carousel.
function profileYukle(dosyalar, { tek = false, konumId = null } = {}) {
  const uygun = uygunlar(dosyalar);
  if (!uygun.length || !Y.marka) return;
  if (!yuklemeSuruyor) yuklemeler.length = 0;
  const marka = Y.marka;
  // Birden çok dosya aynı yere sırayla girer: her biri bir öncekinin arkasına (seçim sırası korunur).
  let sonId = null;
  const konum = () => {
    const iz = (K.profiller.find((p) => p.proje === marka) || { izgara: [] }).izgara;
    if (sonId) return iz.findIndex((o) => o.id === sonId) + 1;
    const i = konumId ? iz.findIndex((o) => o.id === konumId) : -1;
    return i < 0 ? 0 : i;
  };
  if (tek) {
    let ciktiId = null;
    uygun.forEach((f, i) => yuklemeler.push({
      f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '',
      url: i === 0 ? () => `/api/kasa/profil/${encodeURIComponent(marka)}/izgara?ad=${encodeURIComponent(f.name)}&konum=${konum()}` : () => (ciktiId ? `/api/kasa/cikti/${encodeURIComponent(ciktiId)}/medya?ad=${encodeURIComponent(f.name)}` : null),
      sonra: i === 0 ? (j) => { ciktiId = j.cikti?.id; } : null,
    }));
  } else {
    for (const f of uygun) yuklemeler.push({
      f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '',
      url: () => `/api/kasa/profil/${encodeURIComponent(marka)}/izgara?ad=${encodeURIComponent(f.name)}&konum=${konum()}`,
      sonra: (j) => { sonId = j.gonderi?.id || sonId; },
    });
  }
  cizYukleme();
  kuyrukCalistir();
}
// Sola: Paylaşım Masası'na "paylaşım öncesi" çıktısı olarak (ızgaraya girmez).
async function masayaYukle(dosyalar) {
  const uygun = uygunlar(dosyalar);
  if (!uygun.length || !Y.marka) return;
  if (!yuklemeSuruyor) yuklemeler.length = 0;
  for (const f of uygun) {
    try {
      const { cikti } = await api('/cikti', { method: 'POST', body: { proje: Y.marka, durum: 'hazir' } });
      ciktiYaz(cikti);
      yuklemeler.push({ f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '', url: `/api/kasa/cikti/${encodeURIComponent(cikti.id)}/medya?ad=${encodeURIComponent(f.name)}` });
    } catch (e) {
      ctx.bildir(e.message);
      break;
    }
  }
  Y.kaynak = 'cikti';
  cizYukleme();
  kuyrukCalistir();
}
function tekGorselYukle(yol) {
  dosyaSec((d) => {
    const f = uygunlar(d)[0];
    if (!f) return;
    if (!yuklemeSuruyor) yuklemeler.length = 0;
    yuklemeler.push({ f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '', url: `/api/kasa/profil/${encodeURIComponent(Y.marka)}${yol}?ad=${encodeURIComponent(f.name)}` });
    cizYukleme();
    kuyrukCalistir();
  }, false);
}
function dosyaSec(cb, coklu = true) {
  const g = document.createElement('input');
  g.type = 'file';
  g.multiple = coklu;
  g.accept = 'image/*,video/*,.heic,.heif,.mov,.m4v';
  g.addEventListener('change', () => cb([...g.files]));
  g.click();
}
async function surukleneniTopla(dt) {
  const girdiler = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!girdiler.length) return [...dt.files];
  const sonuc = [];
  const gez = async (g) => {
    if (g.isFile) return sonuc.push(await new Promise((coz, red) => g.file(coz, red)));
    const okuyucu = g.createReader();
    for (let parca; (parca = await new Promise((coz, red) => okuyucu.readEntries(coz, red))).length; ) for (const a of parca) await gez(a);
  };
  for (const g of girdiler) await gez(g);
  return sonuc.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
}
function profileDosyaBirak(dosyalar, konumId) {
  if (dosyalar.length > 1) {
    Y.sayfa = { tur: 'coklu', dosyalar, konumId };
    return tazele({ sol: false });
  }
  profileYukle(dosyalar, { konumId });
}

// ---------- Olaylar ----------
function sayfaKapat() {
  Y.sayfa = null;
  tazele({ sol: false });
}
function kur() {
  kuruldu = true;
  const kok = $('#profil');

  kok.addEventListener('click', async (e) => {
    const t = e.target;
    const b = t.closest('[data-pr]');
    if (b) {
      const ne = b.dataset.pr;
      if (ne === 'yukle-profil') return dosyaSec((d) => (Y.bicim === 'story' ? hikayeYukle(d, null) : profileDosyaBirak(d, null)));
      if (ne === 'yukleme-kapat') {
        yuklemeler.length = 0;
        return cizYukleme();
      }
      if (ne === 'ekle') {
        const k = b.closest('[data-pr-id]');
        const kaynak = { tur: k.dataset.prTur, id: k.dataset.prId };
        return Y.bicim === 'story' ? hikayeyeEkle(kaynak, null) : izgarayaEkle(kaynak, null);
      }
    }
    const bc = t.closest('[data-pr-bicim], [data-ig-bicim]');
    if (bc) return bicimSec(bc.dataset.prBicim || bc.dataset.igBicim);
    const stAc = t.closest('[data-st-ac]');
    if (stAc) {
      Y.story = Number(stAc.dataset.stAc);
      for (const x of document.querySelectorAll('#prSol .pr-st')) x.classList.toggle('secili', x.contains(stAc));
      return tazele({ sol: false });
    }
    const stSil = t.closest('[data-st-sil]');
    if (stSil) {
      const j = await profilIs(`/hikaye/${encodeURIComponent(stSil.dataset.stSil)}`, { method: 'DELETE' }, { sol: false });
      if (j) {
        Y.story = Math.min(Y.story, Math.max(0, hikayeler().length - 1));
        cizUst();
        cizSol();
        tazele({ sol: false });
      }
      return;
    }
    const kopya = t.closest('[data-ig-kopya]');
    if (kopya) return aciklamaKopyala(kopya.dataset.igKopya, kopya);
    const kay = t.closest('[data-pr-kaynak]');
    if (kay) {
      Y.kaynak = kay.dataset.prKaynak;
      return cizSol();
    }
    const sn = t.closest('[data-pr-sinif]');
    if (sn) {
      Y.sinif = sn.dataset.prSinif;
      return cizSol();
    }

    // Telefonun içi
    if (!t.closest('#ig')) return;
    const ig = t.closest('[data-ig]');
    if (ig) {
      const ne = ig.dataset.ig;
      if (ne === 'sayfa-kapat') return sayfaKapat();
      if (ne === 'duzenle') {
        Y.ekran = { tur: 'duzenle' };
        return tazele({ sol: false });
      }
      if (ne === 'geri') {
        Y.ekran = null;
        Y.sayfa = null;
        return tazele({ sol: false });
      }
      if (ne === 'foto') return tekGorselYukle('/foto');
      if (ne === 'foto-kaldir') return profilIs('/foto', { method: 'DELETE' }, { sol: false });
      if (ne === 'one-yeni') {
        Y.sayfa = { tur: 'one-yeni' };
        return tazele({ sol: false });
      }
    }
    const stGit = t.closest('[data-ig-st]');
    if (stGit) return storyGit(Number(stGit.dataset.igSt));
    const sek = t.closest('[data-ig-sekme]');
    if (sek) return bicimSec(sek.dataset.igSekme === 'reels' ? 'reels' : 'hepsi');
    const kare = t.closest('[data-ig-g]');
    if (kare) {
      const g = gonderiler().find((x) => x.id === kare.dataset.igG);
      Y.ekran = { tur: Y.sekme === 'reels' && g && bicim(g) === 'reels' ? 'reels' : 'akis', id: kare.dataset.igG };
      return cizTelefon();
    }
    const one = t.closest('[data-ig-one]');
    if (one) {
      Y.sayfa = { tur: 'one', id: one.dataset.igOne };
      return tazele({ sol: false });
    }
    const menu = t.closest('[data-ig-menu]');
    if (menu) {
      Y.sayfa = { tur: 'menu', id: menu.dataset.igMenu };
      return tazele({ sol: false });
    }
    const dev = t.closest('[data-ig-devam]');
    if (dev) {
      const id = dev.dataset.igDevam;
      if (Y.acikYazi.has(id)) Y.acikYazi.delete(id);
      else Y.acikYazi.add(id);
      return tazele({ sol: false });
    }
    const ac = t.closest('[data-ig-aciklama]');
    if (ac) {
      Y.sayfa = { tur: 'aciklama', id: ac.dataset.igAciklama };
      return tazele({ sol: false });
    }
    const v = t.closest('[data-ig-video], [data-ig-reel]');
    if (v) return v.paused ? v.play().catch(() => {}) : v.pause();
    const is = t.closest('[data-ig-is]');
    if (is) return cekmeceIsi(is.dataset.igIs);
  });

  kok.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const v = Object.fromEntries(new FormData(f));
    if (f.id === 'igDuzenle') {
      const j = await profilIs('', { method: 'PATCH', body: v }, { sol: false });
      if (j) {
        Y.ekran = null;
        tazele({ sol: false });
      }
      return;
    }
    const tur = f.dataset.igForm;
    const s = Y.sayfa;
    if (tur === 'aciklama') {
      const j = await profilIs(`/izgara/${encodeURIComponent(s.id)}`, { method: 'PATCH', body: { aciklama: v.aciklama } }, { sol: false });
      if (j) sayfaKapat();
    } else if (tur === 'one') {
      const j = await profilIs(`/one-cikan/${encodeURIComponent(s.id)}`, { method: 'PATCH', body: { ad: v.ad } }, { sol: false });
      if (j) sayfaKapat();
    } else if (tur === 'one-yeni') {
      const j = await profilIs('/one-cikan', { method: 'POST', body: { ad: v.ad, kaynak: s.kaynak || undefined } }, { sol: false });
      if (j?.oneCikan && s.dosya) {
        yuklemeler.push({ f: s.dosya, ad: s.dosya.name, yuzde: 0, durum: 'bekliyor', hata: '', url: `/api/kasa/profil/${encodeURIComponent(Y.marka)}/one-cikan/${encodeURIComponent(j.oneCikan.id)}/kapak?ad=${encodeURIComponent(s.dosya.name)}` });
        cizYukleme();
        kuyrukCalistir();
      }
      if (j) sayfaKapat();
    }
  });

  kok.addEventListener('input', (e) => {
    if (e.target.id === 'prAra') {
      Y.arama = e.target.value;
      clearTimeout(aramaZaman);
      aramaZaman = setTimeout(() => {
        const a = $('#prAra');
        const secim = [a?.selectionStart, a?.selectionEnd];
        cizSol();
        const b = $('#prAra');
        b.focus();
        b.setSelectionRange(secim[0] ?? b.value.length, secim[1] ?? b.value.length);
      }, 140);
      return;
    }
    if (e.target.name === 'bio' && $('#igBioSayi')) $('#igBioSayi').textContent = `${[...e.target.value].length}/150`;
    if (e.target.name === 'aciklama') {
      const s = e.target.closest('form')?.querySelector('[data-ig-sayi]');
      if (s) s.textContent = [...e.target.value].length;
    }
  });
  kok.addEventListener('change', (e) => {
    if (e.target.id !== 'prMarka') return;
    markaSec(e.target.value);
    ciz();
  });

  // Carousel: kaydırınca sayaç ve noktalar güncellenir.
  kok.addEventListener('scroll', (e) => {
    const k = e.target.closest?.('[data-ig-kaydir]');
    if (!k) return;
    const i = Math.round(k.scrollLeft / k.clientWidth);
    const kap = k.closest('.ig-gonderi');
    const sayac = kap.querySelector('[data-ig-sayac]');
    if (sayac) sayac.textContent = `${i + 1}/${k.children.length}`;
    kap.querySelectorAll('[data-ig-noktalar] i').forEach((n, j) => n.classList.toggle('on', i === j));
  }, true);

  // ---------- Sürükle bırak ----------
  const temizle = () => {
    for (const x of kok.querySelectorAll('.ig-hedef, .ig-hedef-once, .pr-sol-birak')) x.classList.remove('ig-hedef', 'ig-hedef-once', 'pr-sol-birak');
  };
  kok.addEventListener('dragstart', (e) => {
    const kay = e.target.closest?.('[data-pr-id]');
    const kare = e.target.closest?.('[data-ig-g]');
    const st = e.target.closest?.('[data-st]');
    if (st) {
      suruklenen = { hikaye: st.dataset.st };
      e.dataTransfer.setData(KAYNAK_TUR, JSON.stringify(suruklenen));
      e.dataTransfer.effectAllowed = 'move';
      st.classList.add('suruklenen');
    } else if (kay) {
      suruklenen = { tur: kay.dataset.prTur, id: kay.dataset.prId };
      e.dataTransfer.setData(KAYNAK_TUR, JSON.stringify(suruklenen));
      e.dataTransfer.effectAllowed = 'copy';
      kay.classList.add('suruklenen');
    } else if (kare) {
      suruklenen = { izgara: kare.dataset.igG };
      e.dataTransfer.setData(KAYNAK_TUR, JSON.stringify(suruklenen));
      e.dataTransfer.effectAllowed = 'move';
      kare.classList.add('suruklenen');
    } else if (e.target.closest?.('[data-ig-one]')) e.preventDefault();
  });
  kok.addEventListener('dragend', () => {
    suruklenen = null;
    temizle();
    for (const x of kok.querySelectorAll('.suruklenen')) x.classList.remove('suruklenen');
  });
  // Bırakılacak yer: profil fotoğrafı, öne çıkan halkası, "Yeni" halkası, ızgaradaki bir kare (önüne) ya da telefonun geri kalanı (en başa).
  const hedefBul = (e) => {
    const t = e.target;
    if (t.closest?.('.ig-cekmece')) return null;
    // Story sekmesi: sıradaki bir karenin önüne ya da şeride/telefona (sona)
    if (Y.bicim === 'story') {
      const st = t.closest?.('[data-st]');
      if (st) return { tur: 'st', id: st.dataset.st, el: st };
      if (t.closest?.('[data-st-birak]') || t.closest?.('#prTel')) return { tur: 'sira', el: $('#prSol .pr-st-sira') };
      if (t.closest?.('#prSol')) return { tur: 'sol', el: $('#prSol') };
      return null;
    }
    const foto = t.closest?.('[data-ig-birak="foto"]');
    if (foto) return { tur: 'foto', el: foto };
    const one = t.closest?.('[data-ig-birak="one"]');
    if (one) return { tur: 'one', id: one.dataset.igOne, el: one };
    const yeni = t.closest?.('[data-ig-birak="one-yeni"]');
    if (yeni) return { tur: 'one-yeni', el: yeni };
    const kare = t.closest?.('[data-ig-g]');
    if (kare) return { tur: 'kare', id: kare.dataset.igG, el: kare };
    if (t.closest?.('#prTel')) return { tur: 'izgara', el: $('#igIzgara') };
    if (t.closest?.('#prSol')) return { tur: 'sol', el: $('#prSol') };
    return null;
  };
  // Bırakmaya izin var mı? dragover ve drop aynı kuralı kullanır (Havuz her dragover'ı kabul ettiği için drop her yerde gelir).
  const izinliHedef = (e) => {
    const tipler = [...e.dataTransfer.types];
    const dosya = tipler.includes('Files');
    if (!dosya && !tipler.includes(KAYNAK_TUR)) return null;
    const h = hedefBul(e);
    if (!h || !Y.marka) return null;
    // Izgaradaki kare yalnız ızgaraya bırakılır; soldaki listeye yalnız bilgisayardan dosya bırakılır.
    if (suruklenen?.izgara && !['kare', 'izgara'].includes(h.tur)) return null;
    if (suruklenen?.hikaye && !['st', 'sira'].includes(h.tur)) return null;
    if (h.tur === 'sol' && !dosya) return null;
    if (Y.ekran && h.tur !== 'sol' && h.tur !== 'foto') return null; // akış/reels/düzenleme ekranında ızgara yok
    return h;
  };
  kok.addEventListener('dragover', (e) => {
    temizle();
    const h = izinliHedef(e);
    if (!h) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = suruklenen?.izgara ? 'move' : 'copy';
    if (h.tur === 'sol') h.el?.classList.add('pr-sol-birak');
    else if (h.tur === 'kare' || h.tur === 'st') h.el.classList.add('ig-hedef-once');
    else h.el?.classList.add('ig-hedef');
  });
  kok.addEventListener('dragleave', (e) => {
    if (!kok.contains(e.relatedTarget)) temizle();
  });
  kok.addEventListener('drop', async (e) => {
    const tipler = [...e.dataTransfer.types];
    const h = izinliHedef(e);
    temizle();
    if (!h) {
      suruklenen = null;
      return;
    }
    e.preventDefault();
    let s = suruklenen;
    if (!s && tipler.includes(KAYNAK_TUR)) {
      try {
        s = JSON.parse(e.dataTransfer.getData(KAYNAK_TUR));
      } catch { s = null; }
    }
    suruklenen = null;
    if (s?.izgara) return siraDegistir(s.izgara, h.tur === 'kare' ? h.id : null);
    if (s?.hikaye) return hikayeSiraDegistir(s.hikaye, h.tur === 'st' ? h.id : null);
    if (s?.tur && (h.tur === 'st' || h.tur === 'sira')) return hikayeyeEkle(s, h.tur === 'st' ? h.id : null);
    if (s?.tur) {
      if (h.tur === 'foto' || h.tur === 'one') return gorselBirak(h, s);
      if (h.tur === 'one-yeni') {
        const kaynakOge = s.tur === 'cikti' ? K.ciktilar.find((c) => c.id === s.id)?.medya.find((m) => IG_TIP.has(m.tip)) : K.dosyalar.find((d) => d.id === s.id);
        Y.sayfa = { tur: 'one-yeni', kaynak: s, onizleme: kucukYol(kaynakOge) };
        return tazele({ sol: false });
      }
      return izgarayaEkle(s, h.tur === 'kare' ? h.id : null);
    }
    if (!tipler.includes('Files')) return;
    const dosyalar = await surukleneniTopla(e.dataTransfer);
    if (h.tur === 'sol') return masayaYukle(dosyalar);
    if (h.tur === 'st' || h.tur === 'sira') return hikayeYukle(dosyalar, h.tur === 'st' ? h.id : null);
    if (h.tur === 'foto' || h.tur === 'one') {
      const f = uygunlar(dosyalar)[0];
      if (!f) return;
      if (!yuklemeSuruyor) yuklemeler.length = 0;
      const yol = h.tur === 'foto' ? '/foto' : `/one-cikan/${encodeURIComponent(h.id)}/kapak`;
      yuklemeler.push({ f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '', url: `/api/kasa/profil/${encodeURIComponent(Y.marka)}${yol}?ad=${encodeURIComponent(f.name)}` });
      cizYukleme();
      return kuyrukCalistir();
    }
    if (h.tur === 'one-yeni') {
      const f = uygunlar(dosyalar)[0];
      if (!f) return;
      Y.sayfa = { tur: 'one-yeni', dosya: f, onizleme: URL.createObjectURL(f) };
      return tazele({ sol: false });
    }
    profileDosyaBirak(dosyalar, h.tur === 'kare' ? h.id : null);
  });
  // Bölüm açıkken dışarı bırakılan dosya tarayıcıda açılmasın.
  document.addEventListener('drop', (e) => {
    if (acik && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (acik && Y.bicim === 'story' && !Y.sayfa && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.target.closest?.('input, textarea, select')) {
      e.preventDefault();
      return storyGit(e.key === 'ArrowRight' ? 1 : -1);
    }
    if (!acik || e.key !== 'Escape') return;
    if (Y.sayfa) {
      e.preventDefault();
      return sayfaKapat();
    }
    if (Y.ekran && !e.target.closest?.('input, textarea')) {
      Y.ekran = null;
      tazele({ sol: false });
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (yuklemeSuruyor) e.preventDefault();
  });
}

// Üst sekme: soldaki içerikler ve telefon o biçime geçer.
function bicimSec(b) {
  if (!BICIMLER.includes(b)) return;
  Y.bicim = b;
  Y.sekme = b === 'reels' ? 'reels' : 'izgara';
  Y.ekran = null;
  Y.sayfa = null;
  if (b === 'story') Y.story = 0;
  cizUst();
  cizSol();
  cizTelefon();
}
async function aciklamaKopyala(id, dugme) {
  const g = gonderiler().find((x) => x.id === id);
  if (!g?.aciklama) return ctx.bildir('Bu gönderinin açıklaması yok');
  try {
    await panoyaKopyala(g.aciklama);
  } catch (e) {
    return ctx.bildir(e.message);
  }
  ctx.bildir('Açıklama kopyalandı');
  const yazi = dugme?.querySelector('span');
  if (yazi) {
    dugme.classList.add('tamam');
    dugme.querySelector('svg').outerHTML = igIkon('tik', 14);
    yazi.textContent = 'Kopyalandı';
    setTimeout(() => {
      if (!dugme.isConnected) return;
      dugme.classList.remove('tamam');
      dugme.querySelector('svg').outerHTML = igIkon('kopya', 14);
      yazi.textContent = 'Kopyala';
    }, 1600);
  }
}
async function cekmeceIsi(ne) {
  const s = Y.sayfa;
  if (ne === 'kopyala') {
    sayfaKapat();
    return aciklamaKopyala(s.id, null);
  }
  if (ne === 'aciklama') {
    Y.sayfa = { tur: 'aciklama', id: s.id };
    return tazele({ sol: false });
  }
  if (ne === 'kapak') {
    const id = s.id;
    sayfaKapat();
    return tekGorselYukle(`/izgara/${encodeURIComponent(id)}/kapak`);
  }
  if (ne === 'kapak-kaldir') {
    const j = await profilIs(`/izgara/${encodeURIComponent(s.id)}/kapak`, { method: 'DELETE' }, { sol: false });
    if (j) sayfaKapat();
    return;
  }
  if (ne === 'kaldir') {
    const id = s.id;
    const j = await profilIs(`/izgara/${encodeURIComponent(id)}`, { method: 'DELETE' }, { sol: 'isaret' });
    if (!j) return;
    Y.sayfa = null;
    if (Y.ekran && !gonderiler().some((g) => g.id !== id)) Y.ekran = null;
    tazele({ sol: false });
    return ctx.bildir('Profilden kaldırıldı');
  }
  if (ne === 'one-kapak') {
    if (s.tur === 'one') {
      const id = s.id;
      return tekGorselYukle(`/one-cikan/${encodeURIComponent(id)}/kapak`);
    }
    return dosyaSec((d) => {
      const f = uygunlar(d)[0];
      if (!f) return;
      const ad = $('#ig .ig-cekmece input[name="ad"]')?.value || '';
      Y.sayfa = { tur: 'one-yeni', dosya: f, onizleme: URL.createObjectURL(f), kaynak: null };
      tazele({ sol: false });
      const a = $('#ig .ig-cekmece input[name="ad"]');
      if (a) a.value = ad;
    }, false);
  }
  if (ne === 'one-sil') {
    const j = await profilIs(`/one-cikan/${encodeURIComponent(s.id)}`, { method: 'DELETE' }, { sol: false });
    if (j) sayfaKapat();
    return;
  }
  if (ne === 'coklu-ayri' || ne === 'coklu-tek') {
    const { dosyalar, konumId } = s;
    sayfaKapat();
    return profileYukle(dosyalar, { tek: ne === 'coklu-tek', konumId });
  }
}
