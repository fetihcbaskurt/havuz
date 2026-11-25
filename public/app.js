// Havuz arayüzü
import { tuvalAc, tuvalKapat, icerikYerlestir, tuvalVeriDegisti, postitEkle, aracSec, tuvaldekiOgeler, ogeyeGit, sigdir, ekrandanTuvale, tuvalAcik, seciliOge, seciliyiCanliYap } from './tuval.js';
import { kasaAc, kasaKapat } from './kasa.js';
import { paylasimAc, paylasimKapat } from './paylasim.js';
import { profilAc, profilKapat } from './profil.js';
import { refKopyala } from './ref.js';
const $ = (s, k = document) => k.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ikon = (ad) => `<svg aria-hidden="true"><use href="#i-${ad}"/></svg>`;

const TUR_ADI = { hepsi: 'Hepsi', video: 'Video', gorsel: 'Görsel', yazi: 'Yazı', muzik: 'Ses', pdf: 'PDF', web: 'Web', fikir: 'Fikir' };
const TUR_SIRA = ['hepsi', 'video', 'gorsel', 'muzik', 'pdf', 'yazi', 'web', 'fikir'];
const PAYLASIM_ADI = { reels: 'Reels', post: 'Post', carousel: 'Carousel', story: 'Story', yazi: 'Yazı' };
const PAYLASIM_SIRA = ['reels', 'post', 'carousel', 'story', 'yazi'];
const PAYLASIM_IKON = { reels: 'reels', post: 'post', carousel: 'carousel', story: 'story', yazi: 'yazi' };
const PLATFORM_ADI = {
  instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', x: 'X', threads: 'Threads', pinterest: 'Pinterest',
  spotify: 'Spotify', soundcloud: 'SoundCloud', applemusic: 'Apple Music', vimeo: 'Vimeo', linkedin: 'LinkedIn',
  facebook: 'Facebook', gorsel: 'Görsel', dosya: 'Dosya', web: 'Web', yuklenen: 'Dosya',
};
const PLATFORM_IKON = new Set(['instagram', 'tiktok', 'youtube', 'x', 'threads', 'pinterest', 'spotify', 'soundcloud', 'applemusic', 'vimeo', 'linkedin', 'facebook', 'gorsel', 'dosya', 'web']);

const veri = { projeler: [], ogeler: [], deneme: false };
const durum = { secim: null, gorunum: 'hepsi', tur: 'hepsi', paylasim: 'hepsi', indiriliyor: new Set(), arama: '', acikId: null, sahneMod: null, mod: 'pano', cekmeceTum: false, cekmeceArama: '' };

// Adres çubuğu: #hepsi, #p:<id>, #p:<id>/tuval … (yenileyince aynı yer açılır)
function adresOku() {
  const [g, m] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (g) durum.gorunum = g.split('?')[0];
  // Bilinmeyen adres (ör. eski sürümden kalan #studyo) panoya düşer.
  if (!['hepsi', 'projesiz', 'cop', 'kasa', 'paylasim', 'profil'].includes(durum.gorunum) && !durum.gorunum.startsWith('p:')) durum.gorunum = 'hepsi';
  durum.mod = m === 'tuval' ? 'tuval' : 'pano';
}
function adresYaz() {
  if (ozelBolum()) {
    if (!location.hash.startsWith('#' + durum.gorunum)) history.replaceState(null, '', '#' + durum.gorunum);
    return;
  }
  const h = '#' + durum.gorunum + (durum.mod === 'tuval' ? '/tuval' : '');
  if (location.hash !== h) history.replaceState(null, '', h);
}
// Marka Kasası ve paylaşım ekranları kendi ekranlarıdır: link ekleme, seçim, yapıştırma ve arama kısayolu orada çalışmaz.
const ozelBolum = () => ['kasa', 'paylasim', 'profil'].includes(durum.gorunum);
const tuvalOlur = () => durum.gorunum === 'hepsi' || durum.gorunum.startsWith('p:');

// ---------- Sunucu ----------
async function api(yol, secenek = {}) {
  const res = await fetch(yol, {
    ...secenek,
    headers: { 'content-type': 'application/json', ...(secenek.headers || {}) },
    body: secenek.body ? JSON.stringify(secenek.body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.hata || 'İşlem yapılamadı');
  return j;
}

async function yenile() {
  const j = await api('/api/durum');
  veri.projeler = j.projeler;
  veri.ogeler = j.ogeler;
  veri.deneme = j.deneme;
  if (durum.gorunum.startsWith('p:') && !veri.projeler.some((p) => 'p:' + p.id === durum.gorunum)) durum.gorunum = 'hepsi';
  ciz(false);
  tuvalVeriDegisti();
  izlemeyiAyarla();
}

let izleme = null;
function izlemeyiAyarla() {
  const bekleyen = veri.ogeler.some((o) => o.durum === 'hazirlaniyor');
  if (bekleyen && !izleme) izleme = setInterval(yenile, 2000);
  if (!bekleyen && izleme) {
    clearInterval(izleme);
    izleme = null;
  }
}

function ogeGuncelle(o) {
  const i = veri.ogeler.findIndex((x) => x.id === o.id);
  if (i >= 0) veri.ogeler[i] = o;
  else veri.ogeler.unshift(o);
}

// ---------- Süzme ----------
function gorunumdekiler({ turHaric = false, paylasimHaric = false } = {}) {
  const q = durum.arama.trim().toLocaleLowerCase('tr');
  return veri.ogeler
    .filter((o) => {
      if (durum.gorunum === 'cop') return o.silindi;
      if (o.silindi) return false;
      if (durum.gorunum === 'projesiz') return !o.projeler.length;
      if (durum.gorunum.startsWith('p:')) return o.projeler.includes(durum.gorunum.slice(2));
      return true;
    })
    .filter((o) => turHaric || durum.tur === 'hepsi' || o.tur === durum.tur)
    .filter((o) => paylasimHaric || durum.paylasim === 'hepsi' || o.paylasim === durum.paylasim)
    .filter((o) => {
      if (!q) return true;
      const alanlar = [o.baslik, o.yazar, o.metin, o.url, o.aciklama, o.dosya?.ad, PLATFORM_ADI[o.platform], ...o.notlar.map((n) => n.metin), ...o.projeler.map(projeAdi)];
      return alanlar.join(' ').toLocaleLowerCase('tr').includes(q);
    })
    .sort((a, b) => (b.eklendi > a.eklendi ? 1 : -1));
}
const projeAdi = (id) => veri.projeler.find((p) => p.id === id)?.ad || '';

// ---------- Çizim ----------
function ciz(panelZorla = true) {
  $('#denemeRozet').hidden = !veri.deneme;
  cizYan();
  // Simülasyon dışındaki her ekranda simülasyon bölümü kapalıdır.
  if (durum.gorunum !== 'profil') {
    $('#profil').hidden = true;
    document.body.classList.remove('profil-modu');
    profilKapat();
  }
  const kasada = durum.gorunum === 'kasa';
  document.body.classList.toggle('kasa-modu', kasada);
  $('#kasa').hidden = !kasada;
  if (kasada) {
    if (durum.mod === 'tuval') {
      durum.mod = 'pano';
      cizMod();
    }
    adresYaz();
    document.title = 'Marka Kasası · Havuz';
    secimCiz();
    kasaAc({ veri, ikon, esc, bildir, api });
    return;
  }
  kasaKapat();
  const masada = durum.gorunum === 'paylasim';
  document.body.classList.toggle('paylasim-modu', masada);
  $('#paylasim').hidden = !masada;
  if (masada) {
    if (durum.mod === 'tuval') {
      durum.mod = 'pano';
      cizMod();
    }
    adresYaz();
    document.title = 'Paylaşım Masası · Havuz';
    secimCiz();
    paylasimAc({ veri, ikon, esc, bildir, api });
    return;
  }
  paylasimKapat();
  const simde = durum.gorunum === 'profil';
  document.body.classList.toggle('profil-modu', simde);
  $('#profil').hidden = !simde;
  if (simde) {
    if (durum.mod === 'tuval') {
      durum.mod = 'pano';
      cizMod();
    }
    adresYaz();
    document.title = 'Paylaşım Simülasyonu · Havuz';
    secimCiz();
    profilAc({ veri, ikon, esc, bildir, api });
    return;
  }
  profilKapat();
  cizEkleProje();
  cizSekmeler();
  cizMod();
  if (durum.mod === 'tuval') cizCekmece();
  else cizIzgara();
  secimCiz();
  adresYaz();
  if (durum.acikId && (panelZorla || !$('#panel').contains(document.activeElement))) cizDetay(false);
}

function sayi(fn) {
  return veri.ogeler.filter((o) => !o.silindi && fn(o)).length;
}

// Daraltılmış menüde aynı klasör simgeleri ayırt edilemez: projeler baş harfleriyle görünür.
const basHarf = (ad) => String(ad || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((k) => [...k][0]).join('').toLocaleUpperCase('tr') || '·';
function yanOge({ anahtar, ad, ikonAd, adet, duzenle }) {
  return `<button class="yan-oge" data-gorunum="${esc(anahtar)}" aria-current="${durum.gorunum === anahtar}" title="${esc(ad)}${adet ? ` · ${adet}` : ''}">
    ${ikon(ikonAd)}${ikonAd === 'proje' ? `<span class="bas-harf" aria-hidden="true">${esc(basHarf(ad))}</span>` : ''}<span class="ad">${esc(ad)}</span>
    ${duzenle ? `<span class="duzenle" role="button" tabindex="0" data-duzenle="${esc(duzenle)}" aria-label="Projeyi düzenle">${ikon('not')}</span>` : ''}
    <span class="sayi">${adet || ''}</span></button>`;
}

let duzenlenenProje = null;
function cizYan() {
  $('#anaListe').innerHTML = yanOge({ anahtar: 'hepsi', ad: 'Tüm referanslar', ikonAd: 'hepsi', adet: sayi(() => true) }) + yanOge({ anahtar: 'kasa', ad: 'Marka Kasası', ikonAd: 'kasa' }) + yanOge({ anahtar: 'paylasim', ad: 'Paylaşım Masası', ikonAd: 'gonder' }) + yanOge({ anahtar: 'profil', ad: 'Paylaşım Simülasyonu', ikonAd: 'telefon' });
  $('#projeListe').innerHTML =
    veri.projeler
      .map((p) =>
        duzenlenenProje === p.id
          ? `<form class="proje-girdi" data-proje-form="${p.id}"><input value="${esc(p.ad)}" aria-label="Proje adı" maxlength="60">
             <button class="ikon-dugme kucuk" type="submit" aria-label="Kaydet">${ikon('tik')}</button>
             <button class="ikon-dugme kucuk" type="button" data-proje-sil="${p.id}" aria-label="Projeyi sil">${ikon('cop')}</button></form>`
          : yanOge({ anahtar: 'p:' + p.id, ad: p.ad, ikonAd: 'proje', adet: sayi((o) => o.projeler.includes(p.id)), duzenle: p.id }),
      )
      .join('') +
    (duzenlenenProje === 'yeni'
      ? `<form class="proje-girdi" data-proje-form="yeni"><input placeholder="Proje adı" aria-label="Yeni proje adı" maxlength="60">
         <button class="ikon-dugme kucuk" type="submit" aria-label="Ekle">${ikon('tik')}</button></form>`
      : '');
  const copSayi = veri.ogeler.filter((o) => o.silindi).length;
  $('#altListe').innerHTML = (agBilgi?.ag && agBilgi.yerel ? `<button class="yan-oge" type="button" id="agDugme" title="Diğer bilgisayarlardan aç">${ikon('web')}<span class="ad">Ağda açık</span><span class="sayi"></span></button>` : '') +
    yanOge({ anahtar: 'projesiz', ad: 'Projesiz', ikonAd: 'projesiz', adet: sayi((o) => !o.projeler.length) }) +
    yanOge({ anahtar: 'cop', ad: 'Çöp', ikonAd: 'cop', adet: copSayi });
  const girdi = $('#projeListe .proje-girdi input');
  if (girdi && document.activeElement !== girdi) {
    girdi.focus();
    girdi.select();
  }
}

function cizEkleProje() {
  const sec = $('#ekleProje');
  const hedef = durum.gorunum.startsWith('p:') ? durum.gorunum.slice(2) : sec.value || '';
  sec.innerHTML = `<option value="">Projesiz</option>` + veri.projeler.map((p) => `<option value="${p.id}">${esc(p.ad)}</option>`).join('');
  sec.value = veri.projeler.some((p) => p.id === hedef) ? hedef : '';
}

function cizSekmeler() {
  const bicimListe = gorunumdekiler({ paylasimHaric: true });
  const bicimler = PAYLASIM_SIRA.map((k) => [k, bicimListe.filter((o) => o.paylasim === k).length]).filter(([k, n]) => n || durum.paylasim === k);
  $('#bicimSekme').hidden = !bicimler.length || durum.mod === 'tuval';
  $('#bicimSekme').innerHTML = bicimler.length
    ? `<button class="sekme" role="tab" data-paylasim="hepsi" aria-selected="${durum.paylasim === 'hepsi'}" title="Tüm biçimler">Tüm biçimler</button>` +
      bicimler.map(([k, n]) => `<button class="sekme" role="tab" data-paylasim="${k}" aria-selected="${durum.paylasim === k}">${ikon(PAYLASIM_IKON[k])}${PAYLASIM_ADI[k]}<span class="sayi">${n}</span></button>`).join('')
    : '';
  const liste = gorunumdekiler({ turHaric: true });
  $('#sekmeler').innerHTML = TUR_SIRA.map((t) => {
    const n = t === 'hepsi' ? liste.length : liste.filter((o) => o.tur === t).length;
    if (t !== 'hepsi' && !n && durum.tur !== t) return '';
    return `<button class="sekme" role="tab" data-tur="${t}" aria-selected="${durum.tur === t}">${t === 'hepsi' ? '' : ikon(t)}${TUR_ADI[t]}<span class="sayi">${n}</span></button>`;
  }).join('');
  let baslik = 'Tüm referanslar';
  if (durum.gorunum === 'projesiz') baslik = 'Projesiz';
  else if (durum.gorunum === 'cop') baslik = 'Çöp';
  else if (durum.gorunum.startsWith('p:')) baslik = projeAdi(durum.gorunum.slice(2));
  const altlar = [durum.tur !== 'hepsi' && TUR_ADI[durum.tur], durum.paylasim !== 'hepsi' && PAYLASIM_ADI[durum.paylasim]].filter(Boolean);
  const isGoster = durum.mod !== 'tuval' && durum.gorunum !== 'cop' && !ozelBolum();
  $('#gorunumIs').hidden = !isGoster;
  $('#gorunumIs').innerHTML = isGoster
    ? `<button class="dugme sade" type="button" data-secim="${durum.secim ? 'kapat' : 'ac'}" aria-pressed="${!!durum.secim}" title="Referansları seçip PDF yap">${ikon('tik')}${durum.secim ? 'Seçimi bitir' : 'Seç'}</button>
       <button class="dugme sade" type="button" data-pdf="gorunum" title="Bu görünümdeki bütün referansları PDF yap">${ikon('dosya')}PDF</button>`
    : '';
  $('#gorunumBaslik').innerHTML = esc(baslik) + (altlar.length ? ` <span class="alt">· ${altlar.join(' · ')}</span>` : '');
  document.title = `${baslik} · Havuz`;
}

const ALT_BOY = 46;
function tahminiBoy(o, genislik) {
  if (o.tur === 'fikir' && !o.kart) return 120 + Math.min(o.metin.length, 500) * 0.35 + (o.notlar.length ? 70 : 0);
  let medya = genislik * 1.25;
  if (o.kart) medya = Math.min(genislik * (o.kart.boy / o.kart.en), 560);
  if (o.durum === 'hata') medya = genislik * 0.75;
  return medya + ALT_BOY + (o.notlar.length ? 70 : 0) + (o.projeler.length && durum.gorunum === 'hepsi' ? 30 : 0);
}

// Referans kodu için başlık ve bağlam (proje adları).
const ogeRefBilgi = (o) => ({
  tur: 'oge', id: o.id,
  baslik: (o.baslik || '').trim() || o.dosya?.ad || o.yazar || o.url || (o.metin || '').slice(0, 60),
  baglam: o.projeler.map((id) => veri.projeler.find((p) => p.id === id)?.ad).filter(Boolean).join(', ') || 'Pano',
});

// ---------- Seçim (PDF için) ----------
const secimEtkin = () => !!durum.secim && durum.mod !== 'tuval' && !ozelBolum() && durum.gorunum !== 'cop';
const secildi = (id) => (durum.secim?.has(id) ? ' secili' : '');
const secimIsaret = `<span class="secim-isaret" aria-hidden="true">${ikon('tik')}</span>`;
function secimCiz() {
  // Seçim yalnız panoda geçerli (tuvalde çubuk gizlenir, seçim saklanır).
  const acik = secimEtkin();
  document.body.classList.toggle('secim-modu', acik);
  $('#secimCubuk').hidden = !acik;
  if (acik) {
    const n = durum.secim.size;
    $('#secimSayi').textContent = n ? `${n} referans seçili` : 'Referanslara tıklayarak seç';
    $('#secimCubuk [data-secim="pdf"]').disabled = !n;
    $('#secimCubuk [data-secim="kod"]').disabled = !n;
  }
  for (const k of document.querySelectorAll('#izgara .kart[data-id]')) {
    const s = !!durum.secim?.has(k.dataset.id);
    k.classList.toggle('secili', s);
    k.setAttribute('aria-pressed', acik ? String(s) : 'false');
  }
}
function secimAc(ilk) {
  durum.secim ||= new Set();
  if (ilk) durum.secim.add(ilk);
  cizSekmeler();
  secimCiz();
}
function secimKapat() {
  durum.secim = null;
  cizSekmeler();
  secimCiz();
}
const pdfeUygun = (o) => !o.silindi && o.durum !== 'hazirlaniyor';

// ---------- PDF penceresi ----------
let pdfIdler = [];
let pdfDosya = null;
function pdfAc(idler) {
  pdfIdler = idler;
  const n = idler.length;
  if (!n) return bildir('Bu görünümde PDF yapılacak referans yok');
  $('#pdfOzet').textContent = `${n} referans PDF'e girecek. Her biri: önce görsel, altında başlık, link ve notların.`;
  $('#pdfBaslik').value = $('#gorunumBaslik').textContent.replace(/\s*·.*$/, '').trim() || 'Referanslar';
  $('#pdfSonuc').hidden = true;
  $('#pdfSonuc').innerHTML = '';
  $('#pdfOlustur').disabled = false;
  $('#pdfOlustur').innerHTML = `${ikon('dosya')}PDF oluştur`;
  $('#pdfPencere').showModal();
  $('#pdfBaslik').select();
}
async function pdfOlustur() {
  const d = $('#pdfOlustur');
  d.disabled = true;
  d.innerHTML = `<span class="donen"></span>Hazırlanıyor…`;
  const sonuc = $('#pdfSonuc');
  sonuc.hidden = false;
  sonuc.innerHTML = `<p>${pdfIdler.length} referansın görselleri hazırlanıyor ve PDF basılıyor. ${pdfIdler.length > 30 ? 'Bir dakika kadar sürebilir.' : 'Birkaç saniye sürer.'}</p>`;
  try {
    const j = await api('/api/pdf', {
      method: 'POST',
      body: {
        ids: pdfIdler, baslik: $('#pdfBaslik').value, mesaj: $('#pdfMesaj').value,
        notlar: $('#pdfNot').checked, link: $('#pdfLink').checked, aciklama: $('#pdfAciklama').checked,
        duzen: document.querySelector('input[name="pdfDuzen"]:checked')?.value || 'tek',
      },
    });
    const mb = (j.boyut / 1048576).toFixed(j.boyut > 10485760 ? 0 : 1).replace('.', ',');
    sonuc.innerHTML = `<p class="pdf-hazir">${ikon('tik')}<span><strong>${esc(j.ad)}</strong> hazır · ${j.adet} referans · ${mb} MB</span></p>
      <div class="pdf-dugmeler">
        <a class="dugme" href="${esc(j.url)}" target="_blank" rel="noopener">${ikon('dis')}Aç</a>
        <a class="dugme" href="${esc(j.url)}?indir=1" download="${esc(j.ad)}">${ikon('indir')}İndir</a>
        <button class="dugme birincil" type="button" id="pdfPaylas" data-url="${esc(j.url)}" data-ad="${esc(j.ad)}" hidden>${ikon('gonder')}Gönder…</button>
      </div>
      <p class="pdf-ipucu" id="pdfIpucu">İndirdiğin PDF'i WhatsApp, e-posta ya da AirDrop ile gönderebilirsin.</p>`;
    d.innerHTML = `${ikon('yenile')}Yeniden oluştur`;
    d.disabled = false;
    // Paylaşım menüsü (Mesajlar, Mail, AirDrop, WhatsApp…): dosya önceden alınır ki tıklama anında hazır olsun.
    pdfDosya = null;
    if (navigator.canShare && window.isSecureContext) {
      fetch(j.url).then((r) => r.blob()).then((blob) => {
        const f = new File([blob], j.ad, { type: 'application/pdf' });
        if (!navigator.canShare({ files: [f] })) return;
        pdfDosya = f;
        const b = $('#pdfPaylas');
        if (!b) return;
        b.hidden = false;
        $('#pdfIpucu').textContent = '“Gönder…” bilgisayarın paylaşım menüsünü açar: Mesajlar, Mail, AirDrop, WhatsApp.';
      }).catch(() => {});
    }
  } catch (e) {
    sonuc.innerHTML = `<p class="pdf-hata">${ikon('kapat')}<span>${esc(e.message)}</span></p>`;
    d.innerHTML = `${ikon('dosya')}Yeniden dene`;
    d.disabled = false;
  }
}

function kartHtml(o) {
  const platformIkon = PLATFORM_IKON.has(o.platform) ? o.platform : o.tur;
  const ilkNot = o.notlar.at(-1);
  const notHtml = ilkNot ? `<p class="kart-not">${esc(ilkNot.metin)}</p>` : '';
  const projeHtml =
    durum.gorunum === 'hepsi' && o.projeler.length
      ? `<div class="kart-projeler">${o.projeler.map((id) => `<span>${esc(projeAdi(id))}</span>`).join('')}</div>`
      : '';
  const notSayi = o.notlar.length ? `<span class="bilgi" title="${o.notlar.length} not">${ikon('not')}${o.notlar.length}</span>` : '';

  if (o.tur === 'fikir' && !o.url) {
    return `<button class="kart fikir${secildi(o.id)}" data-id="${o.id}">${secimIsaret}
      <p class="fikir-metin">${esc(o.metin)}</p>
      ${o.bagliUrl ? `<span class="fikir-link">${ikon('dis')}<span>${esc(alanAdi(o.bagliUrl))}</span></span>` : ''}
      ${notHtml}${projeHtml}
      <div class="kart-alt">${ikon('fikir')}<span class="yazar">Fikir</span><span class="bilgi">${kisaTarih(o.eklendi)}</span>${notSayi}</div>
    </button>`;
  }
  if (o.durum === 'hazirlaniyor') {
    return `<div class="kart bekliyor" data-id="${o.id}">
      <div class="kart-medya"><div class="bekliyor-yazi"><span class="donen"></span>Önizleme hazırlanıyor<br>${esc(alanAdi(o.url))}</div></div>
      <div class="kart-alt">${ikon(platformIkon)}<span class="yazar">${esc(PLATFORM_ADI[o.platform] || 'Link')}</span></div>
    </div>`;
  }
  if (o.durum === 'hata' && !o.kart) {
    return `<div class="kart hata${secildi(o.id)}" data-id="${o.id}" role="button" tabindex="0">${secimIsaret}
      <div class="kart-medya"><div class="hata-yazi"><strong>${esc(alanAdi(o.url))}</strong>Önizleme alınamadı.<br>${esc(o.hata || '')}
        <button class="dugme" data-yeniden="${o.id}">${ikon('yenile')}Yeniden dene</button></div></div>
      ${notHtml}
      <div class="kart-alt">${ikon(platformIkon)}<span class="yazar">${esc(o.yazar || PLATFORM_ADI[o.platform] || 'Link')}</span>${notSayi}</div>
    </div>`;
  }
  const oran = o.kart ? `${o.kart.en} / ${o.kart.boy}` : '4 / 5';
  const uzun = o.kart && o.kart.boy / o.kart.en > 2.2;
  const oynat = o.paylasim
    ? `<span class="oynat-isaret" title="${PAYLASIM_ADI[o.paylasim]}">${ikon(PAYLASIM_IKON[o.paylasim])}</span>`
    : o.tur === 'video' ? `<span class="oynat-isaret" title="Video">${ikon('video')}</span>` : '';
  const baslikGoster = ['youtube', 'vimeo', 'tiktok', 'pinterest', 'web', 'gorsel', 'linkedin', 'facebook', 'spotify', 'yuklenen'].includes(o.platform) && o.baslik;
  // Bilgisayardan eklenen dosya: altta tür + süre/sayfa, ses ve PDF'te köşede tür işareti.
  const yuklenen = o.platform === 'yuklenen' && o.dosya;
  const dosyaIsaret = yuklenen && (o.dosya.tip === 'ses' || o.dosya.tip === 'pdf')
    ? `<span class="oynat-isaret" title="${o.dosya.tip === 'ses' ? 'Ses' : 'PDF'}">${ikon(o.dosya.tip === 'ses' ? 'muzik' : 'pdf')}</span>` : '';
  const altYazi = yuklenen ? dosyaOzet(o.dosya) : o.yazar || PLATFORM_ADI[o.platform] || alanAdi(o.url);
  return `<button class="kart${secildi(o.id)}" data-id="${o.id}">${secimIsaret}
    <div class="kart-medya${uzun ? ' kirp' : ''}" style="aspect-ratio:${oran}">
      ${o.kart ? `<img src="/medya/${encodeURI(o.kart.dosya)}" alt="${esc(o.baslik || alanAdi(o.url))}" loading="lazy" decoding="async">` : ''}${dosyaIsaret || oynat}
    </div>
    <div class="kart-alt">${ikon(platformIkon)}<span class="yazar">${esc(altYazi)}</span>${notSayi}</div>
    ${baslikGoster ? `<p class="kart-baslik">${esc(o.baslik)}</p>` : ''}
    ${notHtml}${projeHtml}
  </button>`;
}

let sonSutun = 0;
function cizIzgara() {
  const liste = gorunumdekiler();
  const izgara = $('#izgara');
  const bos = $('#bos');
  if (!liste.length) {
    izgara.innerHTML = '';
    bos.hidden = false;
    bos.innerHTML = bosHtml();
    return;
  }
  bos.hidden = true;
  const genislik = izgara.clientWidth || 1000;
  const sutunSayi = Math.max(1, Math.floor((genislik + 18) / (genislik < 700 ? 200 : 268)));
  const sutunEn = (genislik - (sutunSayi - 1) * 18) / sutunSayi;
  const sutunlar = Array.from({ length: sutunSayi }, () => ({ boy: 0, html: [] }));
  for (const o of liste) {
    const hedef = sutunlar.reduce((a, b) => (b.boy < a.boy - 1 ? b : a));
    hedef.html.push(kartHtml(o));
    hedef.boy += tahminiBoy(o, sutunEn) + 18;
  }
  sonSutun = sutunSayi;
  izgara.innerHTML = sutunlar.map((s) => `<div class="sutun">${s.html.join('')}</div>`).join('');
}

function bosHtml() {
  if (durum.arama) return `<h2>Sonuç yok</h2><p>“${esc(durum.arama)}” için eşleşen referans bulunamadı.</p>`;
  if (durum.gorunum === 'cop') return `<h2>Çöp boş</h2><p>Sildiğin referanslar burada bekler, istersen geri alırsın.</p>`;
  return `<h2>Havuz boş</h2><p>Beğendiğin içeriğin linkini yukarıya yapıştır.</p>
    <div class="ipucu">
      <div>${ikon('instagram')}Instagram, TikTok, YouTube, X, Pinterest, Spotify ve her site</div>
      <div>${ikon('fikir')}Link olmayan bir yazı fikir kartı olur</div>
      <div>${ikon('hepsi')}Sayfanın herhangi bir yerinde ⌘V ile de eklenir</div>
    </div>`;
}

// ---------- Tuval modu ----------
function cizMod() {
  const olur = tuvalOlur();
  if (!olur && durum.mod === 'tuval') durum.mod = 'pano';
  const tuvalde = durum.mod === 'tuval';
  $('#modAnahtar').hidden = !olur;
  $('#modAnahtar').innerHTML = [['pano', 'hepsi', 'Pano'], ['tuval', 'tuval', 'Tuval']]
    .map(([k, i, ad]) => `<button role="tab" data-mod-sec="${k}" aria-selected="${durum.mod === k}">${ikon(i)}${ad}</button>`).join('');
  document.body.classList.toggle('tuval-modu', tuvalde);
  $('#tuvalAlan').hidden = !tuvalde;
  $('#izgara').hidden = tuvalde;
  $('#sekmeler').hidden = tuvalde;
  $('#bicimSekme').hidden = tuvalde || !$('#bicimSekme').innerHTML;
  if (tuvalde) {
    $('#bos').hidden = true;
    const anahtar = durum.gorunum === 'hepsi' ? 'genel' : durum.gorunum.slice(2);
    tuvalAc({
      kap: $('#tuvalAlan .xb-kap'),
      anahtar,
      ctx: {
        oge: (id) => veri.ogeler.find((o) => o.id === id),
        platformAdi: (o) => (o.url ? PLATFORM_ADI[o.platform] || alanAdi(o.url) : 'Fikir'),
        platformIkon: (o) => (o.url ? (PLATFORM_IKON.has(o.platform) ? o.platform : o.tur) : 'fikir'),
        ikon,
        bildir,
        detayAc,
        ad: durum.gorunum === 'hepsi' ? 'Havuz' : projeAdi(anahtar),
        tuvaldekilerDegisti: () => {
          clearTimeout(cekmeceZaman);
          cekmeceZaman = setTimeout(cizCekmece, 400);
        },
      },
    }).then(() => cizCekmece());
  } else tuvalKapat();
}

let cekmeceZaman;
function cekmeceListesi() {
  const q = durum.cekmeceArama.trim().toLocaleLowerCase('tr');
  return veri.ogeler
    .filter((o) => !o.silindi)
    .filter((o) => durum.cekmeceTum || durum.gorunum === 'hepsi' || o.projeler.includes(durum.gorunum.slice(2)))
    .filter((o) => !q || [o.baslik, o.yazar, o.metin, o.url, PLATFORM_ADI[o.platform], ...o.notlar.map((n) => n.metin)].join(' ').toLocaleLowerCase('tr').includes(q))
    .sort((a, b) => (b.eklendi > a.eklendi ? 1 : -1));
}
function cizCekmece() {
  if (durum.mod !== 'tuval') return;
  const tuvalde = tuvaldekiOgeler();
  const liste = cekmeceListesi();
  const projede = durum.gorunum.startsWith('p:');
  $('#cekmeceSec').hidden = !projede;
  $('#cekmeceSec').innerHTML = projede
    ? `<button data-cekmece-tum="0" aria-selected="${!durum.cekmeceTum}">Bu proje</button><button data-cekmece-tum="1" aria-selected="${durum.cekmeceTum}">Tüm havuz</button>`
    : '';
  const sutun = [[], []], boy = [0, 0];
  $('#cekmeceListe').innerHTML = liste.length
    ? liste
        .map((o) => {
          const ik = o.url ? (PLATFORM_IKON.has(o.platform) ? o.platform : o.tur) : 'fikir';
          const gorsel = o.kart
            ? `<img src="/medya/${encodeURI(o.kart.dosya)}" alt="" loading="lazy" draggable="false" style="aspect-ratio:${o.kart.en}/${Math.min(o.kart.boy, o.kart.en * 1.6)}">`
            : o.durum === 'hazirlaniyor'
              ? `<span class="cm-bekle"><span class="donen"></span></span>`
              : `<span class="cm-metin">${esc((o.metin || o.baslik || alanAdi(o.url)).slice(0, 120))}</span>`;
          return `<button class="cm-oge${tuvalde.has(o.id) ? ' tuvalde' : ''}" draggable="true" data-cm="${o.id}" title="Tuvale sürükle ya da tıkla">
            ${gorsel}<span class="cm-alt">${ikon(ik)}<span>${esc(o.yazar || (o.url ? PLATFORM_ADI[o.platform] || alanAdi(o.url) : 'Fikir'))}</span>${tuvalde.has(o.id) ? `<em title="Tuvalde var">${ikon('tik')}</em>` : ''}</span></button>`;
        })
        .reduce((_, html, i) => {
          const o = liste[i];
          const h = (o.kart ? Math.min(o.kart.boy / o.kart.en, 1.6) : 0.9) + 0.2;
          const k = boy[0] <= boy[1] ? 0 : 1;
          sutun[k].push(html);
          boy[k] += h;
          return '';
        }, '') + sutun.map((c) => `<div class="cm-sutun">${c.join('')}</div>`).join('')
    : `<p class="cm-bos">${durum.cekmeceArama ? 'Eşleşen içerik yok.' : projede && !durum.cekmeceTum ? 'Bu projede içerik yok. “Tüm havuz”dan seçebilir ya da yukarıdan link ekleyebilirsin.' : 'Havuz boş. Yukarıdan link ekle.'}</p>`;
}

// ---------- Ayrıntı ----------
function acikOge() {
  return veri.ogeler.find((o) => o.id === durum.acikId);
}

function detayAc(id) {
  durum.acikId = id;
  durum.sahneMod = null;
  cizDetay(true);
  const d = $('#detay');
  if (!d.open) d.showModal();
}

function sahneModlari(o) {
  if (o.platform === 'yuklenen') return [['dosya', 'Dosya']];
  const m = [];
  if (o.gomme) m.push(['canli', 'Canlı']);
  if (o.tam) m.push(['tam', 'Tam sayfa']);
  if (o.kart) m.push(['goruntu', 'Görüntü']);
  return m;
}

function cizDetay(sahneyiDeYenile) {
  const o = acikOge();
  if (!o) {
    $('#detay').close();
    return;
  }
  const modlar = sahneModlari(o);
  if (!durum.sahneMod || !modlar.some(([k]) => k === durum.sahneMod)) durum.sahneMod = modlar[0]?.[0] || 'fikir';
  $('#sahneAnahtar').innerHTML = modlar.length > 1 ? modlar.map(([k, ad]) => `<button role="tab" data-mod="${k}" aria-selected="${durum.sahneMod === k}">${ad}</button>`).join('') : '';
  if (sahneyiDeYenile) cizSahne(o);
  cizPanel(o);
}

function cizSahne(o) {
  const sahne = $('#sahne');
  const m = durum.sahneMod;
  if (o.tur === 'fikir' && !o.url) {
    sahne.innerHTML = `<div class="fikir-buyuk"><textarea id="fikirMetin" aria-label="Fikir metni">${esc(o.metin)}</textarea></div>`;
    return;
  }
  if (o.durum === 'hazirlaniyor') {
    sahne.innerHTML = `<div class="bekliyor-yazi" style="margin-top:20vh"><span class="donen"></span>Önizleme hazırlanıyor</div>`;
    return;
  }
  // Bilgisayardan eklenen dosya kendi oynatıcısıyla açılır: video, ses, PDF, görsel.
  if (o.platform === 'yuklenen' && o.dosya) {
    const d = o.dosya;
    const kaynak = '/' + encodeURI(d.yol);
    const kapak = o.kart ? `/medya/${encodeURI(o.kart.dosya)}` : '';
    sahne.classList.toggle('dosya-sahne', d.tip === 'pdf');
    if (d.tip === 'video') sahne.innerHTML = `<video class="dosya-video" src="${esc(kaynak)}" controls playsinline preload="metadata" ${kapak ? `poster="${esc(kapak)}"` : ''}></video>`;
    else if (d.tip === 'ses') sahne.innerHTML = `<div class="ses-sahne">${kapak ? `<img src="${esc(kapak)}" alt="">` : ''}<audio src="${esc(kaynak)}" controls preload="metadata"></audio></div>`;
    else if (d.tip === 'pdf') sahne.innerHTML = `<iframe class="pdf-sahne" src="${esc(kaynak)}#view=FitH" title="${esc(d.ad)}"></iframe>`;
    else sahne.innerHTML = `<img src="${esc(d.goruntu ? '/' + encodeURI(d.goruntu) : kaynak)}" alt="" style="width:min(100%, ${Math.min(d.en || 1200, 1400)}px)">`;
    return;
  }
  sahne.classList.remove('dosya-sahne');
  if (m === 'canli' && o.gomme) {
    const g = o.gomme;
    if (g.video) sahne.innerHTML = `<video src="${esc(g.video)}" controls playsinline style="width:${g.en}px"></video>`;
    else if (g.ses) sahne.innerHTML = `<audio src="${esc(g.ses)}" controls style="width:${g.en}px"></audio>`;
    else
      sahne.innerHTML = `<iframe src="${esc(g.src)}" width="${g.en}" height="${g.boy}" loading="lazy"
        allow="autoplay; encrypted-media; picture-in-picture; clipboard-write; fullscreen; web-share"
        allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${esc(o.baslik || 'Önizleme')}"></iframe>`;
    return;
  }
  if (m === 'tam' && o.tam) {
    sahne.innerHTML = `<img src="/medya/${encodeURI(o.tam.dosya)}" alt="" style="width:min(100%, ${Math.min(o.tam.en, 1200)}px)">`;
    return;
  }
  if (o.kart) {
    const olcek = o.kart.en > 1000 ? 1 : 0.5;
    sahne.innerHTML = `<img src="/medya/${encodeURI(o.kart.dosya)}" alt="" style="width:min(100%, ${Math.round(o.kart.en * olcek)}px)">`;
    return;
  }
  sahne.innerHTML = `<div class="hata-yazi" style="margin-top:20vh">Önizleme yok.</div>`;
}

function cizPanel(o) {
  const panel = $('#panel');
  const odak = document.activeElement?.id;
  const notTaslak = $('#notYaz')?.value || '';
  const platformIkon = PLATFORM_IKON.has(o.platform) ? o.platform : o.tur;
  const kaynakUrl = o.url || o.bagliUrl;
  const yd = o.platform === 'yuklenen' ? o.dosya : null;
  panel.innerHTML = `
    <div class="panel-ust">
      ${yd
        ? `<div class="kaynak">${ikon(platformIkon)}<span class="yazar" title="${esc(yd.ad)}">${esc(yd.ad)}</span>
            ${yd.tip === 'pdf' ? `<a href="/${esc(encodeURI(yd.yol))}" target="_blank" rel="noopener">Yeni sekmede aç${ikon('dis')}</a>` : ''}</div>
          <a class="dugme indir-dugme" href="/${esc(encodeURI(yd.yol))}?indir" download>${ikon('indir')}Dosyayı indir</a>
          <div class="dosya-bilgi">${esc(dosyaOzet(yd, true))}</div>`
        : `<div class="kaynak">${ikon(o.url ? platformIkon : 'fikir')}<span class="yazar">${esc(o.url ? o.yazar || PLATFORM_ADI[o.platform] || alanAdi(o.url) : 'Fikir')}</span>
        ${kaynakUrl ? `<a href="${esc(kaynakUrl)}" target="_blank" rel="noopener noreferrer">Kaynağı aç${ikon('dis')}</a>` : ''}</div>`}
      ${o.url && !o.silindi ? `<button class="dugme indir-dugme" data-islem="indir" ${durum.indiriliyor.has(o.id) || o.durum === 'hazirlaniyor' ? 'disabled' : ''}>
        ${durum.indiriliyor.has(o.id) ? '<span class="donen"></span>İndiriliyor…' : `${ikon('indir')}${o.tur === 'video' ? 'Videoyu indir' : o.paylasim === 'carousel' ? 'Tüm görselleri indir' : 'Görseli indir'}`}</button>` : ''}
      ${o.url || yd ? `<textarea class="baslik-alan" id="baslikAlan" rows="1" placeholder="Başlık ekle" aria-label="Başlık">${esc(o.baslik)}</textarea>` : ''}
      <div class="zaman">${uzunTarih(o.eklendi)} eklendi</div>
      ${o.durum === 'hata' ? `<div class="hata-not">Önizleme alınamadı: ${esc(o.hata || '')}</div>` : ''}
    </div>
    <div class="bolum">
      <h3>Notlar</h3>
      <div class="not-yaz">
        <textarea id="notYaz" placeholder="Ben bunu nasıl kullanırım? Kısa bir not…" aria-label="Not yaz">${esc(notTaslak)}</textarea>
        <div class="not-yaz-alt"><span>Enter kaydeder · Shift+Enter yeni satır</span><button class="dugme birincil" id="notKaydet">Kaydet</button></div>
      </div>
      <ul class="notlar">${[...o.notlar].reverse().map(notHtml).join('')}</ul>
    </div>
    <div class="bolum">
      <h3>Projeler</h3>
      <div class="secenekler">
        ${veri.projeler.map((p) => `<button class="secenek" data-proje-sec="${p.id}" aria-pressed="${o.projeler.includes(p.id)}">${o.projeler.includes(p.id) ? ikon('tik') : ''}${esc(p.ad)}</button>`).join('')}
      </div>
    </div>
    <div class="bolum">
      <h3>Paylaşım biçimi</h3>
      <div class="secenekler">
        ${PAYLASIM_SIRA.map((k) => `<button class="secenek" data-paylasim-sec="${k}" aria-pressed="${o.paylasim === k}">${ikon(PAYLASIM_IKON[k])}${PAYLASIM_ADI[k]}</button>`).join('')}
      </div>
    </div>
    <div class="bolum">
      <h3>Tür</h3>
      <div class="secenekler">
        ${TUR_SIRA.filter((t) => t !== 'hepsi').map((t) => `<button class="secenek" data-tur-sec="${t}" aria-pressed="${o.tur === t}">${ikon(t)}${TUR_ADI[t]}</button>`).join('')}
      </div>
    </div>
    <div class="panel-alt">
      ${o.silindi
        ? `<button class="dugme" data-islem="geri">${ikon('geri')}Geri al</button><button class="dugme tehlike" data-islem="kalici">${ikon('cop')}Kalıcı sil</button>`
        : `<button class="dugme sade" data-islem="kod" title="Bu referansın kodunu kopyala; Claude sohbetine yapıştırınca Claude içeriği doğrudan Havuz'dan alır">${ikon('kopya')}Kodu kopyala</button>${o.url ? `<button class="dugme sade" data-islem="yenile">${ikon('yenile')}Önizlemeyi yenile</button>` : ''}<button class="dugme sade" data-islem="cop">${ikon('cop')}Çöpe taşı</button>`}
    </div>`;
  if (odak) $('#' + odak)?.focus();
}

let duzenlenenNot = null;
function notHtml(n) {
  if (duzenlenenNot === n.id)
    return `<li class="not"><textarea data-not-alan="${n.id}" aria-label="Notu düzenle">${esc(n.metin)}</textarea>
      <div class="not-alt"><span>Enter kaydeder</span><span class="not-islem" style="opacity:1"><button data-not-iptal>Vazgeç</button><button data-not-kaydet="${n.id}">Kaydet</button></span></div></li>`;
  return `<li class="not"><p>${esc(n.metin)}</p><div class="not-alt"><span>${uzunTarih(n.zaman)}</span>
    <span class="not-islem"><button data-not-duzenle="${n.id}">Düzenle</button><button data-not-sil="${n.id}">Sil</button></span></div></li>`;
}

// ---------- Yardımcılar ----------
const boyutYaz = (b) => (b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1).replace('.', ',') + ' GB' : b >= 1024 ** 2 ? Math.round(b / 1024 ** 2) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const sureYaz = (s) => {
  const t = Math.round(s || 0);
  const sa = Math.floor(t / 3600);
  const dk = Math.floor((t % 3600) / 60);
  return sa ? `${sa}:${String(dk).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` : `${dk}:${String(t % 60).padStart(2, '0')}`;
};
// Yüklenen dosyanın kısa özeti: "PDF · 12 sayfa", "Ses · 3:24", "Video · 0:42 · 1080×1920".
function dosyaOzet(d, uzun = false) {
  const tur = { gorsel: 'Görsel', video: 'Video', ses: 'Ses', pdf: 'PDF' }[d.tip] || 'Dosya';
  const parca = [tur];
  if (d.tip === 'pdf' && d.sayfa) parca.push(`${d.sayfa} sayfa`);
  if ((d.tip === 'ses' || d.tip === 'video') && d.sure) parca.push(sureYaz(d.sure));
  if (uzun && d.en && d.boy) parca.push(`${d.en}×${d.boy}`);
  if (uzun) parca.push(boyutYaz(d.boyut));
  return parca.join(' · ');
}
function alanAdi(u) {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u || '';
  }
}
const kisaBicim = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const uzunBicim = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const kisaTarih = (s) => kisaBicim.format(new Date(s));
const uzunTarih = (s) => uzunBicim.format(new Date(s));

let bildirimZaman;
function bildir(metin) {
  const b = $('#bildirim');
  b.textContent = metin;
  b.classList.add('goster');
  clearTimeout(bildirimZaman);
  bildirimZaman = setTimeout(() => b.classList.remove('goster'), 2600);
}

async function ekle(metin) {
  metin = metin.trim();
  if (!metin) return;
  const proje = $('#ekleProje').value;
  try {
    const j = await api('/api/ekle', { method: 'POST', body: { metin, projeler: proje ? [proje] : [] } });
    for (const o of j.eklenen) {
      const { zatenVardi, ...temiz } = o;
      ogeGuncelle(temiz);
    }
    const tekrar = j.eklenen.filter((o) => o.zatenVardi).length;
    const yeni = j.eklenen.length - tekrar;
    if (durum.gorunum === 'cop') durum.gorunum = 'hepsi';
    if (durum.tur !== 'hepsi' && !j.eklenen.every((o) => o.tur === durum.tur)) durum.tur = 'hepsi';
    ciz();
    izlemeyiAyarla();
    if (j.eklenen.length === 1 && j.eklenen[0].tur === 'fikir' && !j.eklenen[0].url) bildir('Fikir havuza eklendi');
    else bildir([yeni && `${yeni} link eklendi, önizleme hazırlanıyor`, tekrar && `${tekrar} link zaten havuzdaydı`].filter(Boolean).join(' · '));
    return j.eklenen;
  } catch (e) {
    bildir(e.message);
    return false;
  }
}

async function ogeDegistir(id, alanlar) {
  const j = await api(`/api/oge/${id}`, { method: 'PATCH', body: alanlar });
  ogeGuncelle(j.oge);
  ciz();
}

// ---------- Olaylar ----------
const ekleAlan = $('#ekleAlan');
function alanBoyu() {
  if (!ekleAlan.value) return (ekleAlan.style.height = '');
  ekleAlan.style.height = 'auto';
  ekleAlan.style.height = Math.min(ekleAlan.scrollHeight, 220) + 'px';
}
ekleAlan.addEventListener('input', alanBoyu);
ekleAlan.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('#ekleForm').requestSubmit();
  }
});
$('#ekleForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = $('#ekleDugme');
  b.disabled = true;
  if (await ekle(ekleAlan.value)) {
    ekleAlan.value = '';
    alanBoyu();
  }
  b.disabled = false;
});

// Sayfada herhangi bir yerde ⌘V: link doğrudan eklenir.
document.addEventListener('paste', (e) => {
  const hedef = e.target;
  if (durum.mod === 'tuval' || ozelBolum() || hedef.closest?.('input, textarea, [contenteditable]') || $('#detay').open) return;
  const metin = e.clipboardData.getData('text');
  if (!metin.trim()) return;
  e.preventDefault();
  if (/^\s*https?:\/\//.test(metin)) ekle(metin);
  else {
    ekleAlan.value = metin;
    alanBoyu();
    ekleAlan.focus();
  }
});

// Sürükle bırak
let surukleSayac = 0;
document.addEventListener('dragenter', (e) => {
  const tipler = [...e.dataTransfer.types];
  const dosya = tipler.includes('Files');
  if (tipler.includes('application/x-havuz') || (!dosya && !tipler.some((t) => t === 'text/uri-list' || t === 'text/plain'))) return;
  if (durum.mod === 'tuval' && e.target.closest?.('.xb-kap')) return;
  if (ozelBolum() || durum.gorunum === 'cop') return;
  surukleSayac++;
  $('#birakYazi').textContent = dosya ? 'Dosyaları bırak, havuza eklensin (görsel, video, ses, PDF)' : 'Linki bırak, havuza eklensin';
  $('#birak').hidden = false;
});
document.addEventListener('dragleave', () => {
  if (--surukleSayac <= 0) {
    surukleSayac = 0;
    $('#birak').hidden = true;
  }
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  if (ozelBolum()) return;
  if ([...e.dataTransfer.types].includes('application/x-havuz')) return;
  surukleSayac = 0;
  $('#birak').hidden = true;
  if ([...e.dataTransfer.types].includes('Files')) {
    if (durum.gorunum === 'cop') return;
    return dosyalariTopla(e.dataTransfer).then(dosyaYukle);
  }
  const metin = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (metin) ekle(metin.split('\n').filter((s) => !s.startsWith('#')).join('\n'));
});

$('#araAlan').addEventListener('input', (e) => {
  durum.arama = e.target.value;
  cizSekmeler();
  cizIzgara();
});
document.addEventListener('keydown', (e) => {
  if (durum.mod === 'tuval' && e.target.closest?.('.xb-kap')) return;
  const yaziyor = e.target.closest?.('input, textarea, select');
  if (e.key === '/' && !yaziyor && !$('#detay').open && !ozelBolum()) {
    e.preventDefault();
    $('#araAlan').focus();
  }
  if ($('#detay').open && !yaziyor) {
    if (e.key === 'ArrowRight') gezin(1);
    if (e.key === 'ArrowLeft') gezin(-1);
  }
});

// Yan menü
$('#yan').addEventListener('click', async (e) => {
  const duz = e.target.closest('[data-duzenle]');
  if (duz) {
    e.stopPropagation();
    duzenlenenProje = duz.dataset.duzenle;
    cizYan();
    return;
  }
  const sil = e.target.closest('[data-proje-sil]');
  if (sil) {
    const p = veri.projeler.find((x) => x.id === sil.dataset.projeSil);
    const n = sayi((o) => o.projeler.includes(p.id));
    if (!confirm(`“${p.ad}” projesi silinsin mi?${n ? ` İçindeki ${n} referans silinmez, yalnız bu projeden çıkar.` : ''}`)) return;
    await api(`/api/proje/${p.id}`, { method: 'DELETE' });
    duzenlenenProje = null;
    if (durum.gorunum === 'p:' + p.id) durum.gorunum = 'hepsi';
    await yenile();
    return;
  }
  const b = e.target.closest('[data-gorunum]');
  if (b) {
    durum.gorunum = b.dataset.gorunum;
    durum.tur = 'hepsi';
    durum.paylasim = 'hepsi';
    duzenlenenProje = null;
    ciz();
    window.scrollTo({ top: 0 });
  }
});
$('#yan').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('[data-duzenle]')) e.target.click();
  if (e.key === 'Escape' && duzenlenenProje) {
    duzenlenenProje = null;
    cizYan();
  }
});
$('#yan').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target.closest('[data-proje-form]');
  const ad = form.querySelector('input').value.trim();
  const id = form.dataset.projeForm;
  try {
    if (id === 'yeni') {
      if (ad) {
        const j = await api('/api/proje', { method: 'POST', body: { ad } });
        durum.gorunum = 'p:' + j.proje.id;
      }
    } else if (ad) await api(`/api/proje/${id}`, { method: 'PATCH', body: { ad } });
    duzenlenenProje = null;
    await yenile();
  } catch (err) {
    bildir(err.message);
  }
});
$('#projeEkleDugme').addEventListener('click', () => {
  duzenlenenProje = 'yeni';
  cizYan();
});

// Kartı projeye sürükleyerek ekleme
$('#izgara').addEventListener('dragstart', (e) => {
  const k = e.target.closest('.kart[data-id]');
  if (!k) return;
  e.dataTransfer.clearData();
  e.dataTransfer.setData('application/x-havuz', k.dataset.id);
});
$('#projeListe').addEventListener('dragover', (e) => {
  const h = e.target.closest('[data-gorunum^="p:"]');
  document.querySelectorAll('.birakma-hedef').forEach((x) => x !== h && x.classList.remove('birakma-hedef'));
  if (h && e.dataTransfer.types.includes('application/x-havuz')) h.classList.add('birakma-hedef');
});
$('#projeListe').addEventListener('drop', async (e) => {
  const id = e.dataTransfer.getData('application/x-havuz');
  const h = e.target.closest('[data-gorunum^="p:"]');
  document.querySelectorAll('.birakma-hedef').forEach((x) => x.classList.remove('birakma-hedef'));
  if (!id || !h) return;
  e.stopPropagation();
  const o = veri.ogeler.find((x) => x.id === id);
  const pid = h.dataset.gorunum.slice(2);
  if (!o.projeler.includes(pid)) {
    await ogeDegistir(id, { projeler: [...o.projeler, pid] });
    bildir(`${projeAdi(pid)} projesine eklendi`);
  }
});

$('#bicimSekme').addEventListener('click', (e) => {
  const b = e.target.closest('[data-paylasim]');
  if (!b) return;
  durum.paylasim = b.dataset.paylasim;
  cizSekmeler();
  cizIzgara();
});
$('#sekmeler').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tur]');
  if (!b) return;
  durum.tur = b.dataset.tur;
  cizSekmeler();
  cizIzgara();
});

$('#izgara').addEventListener('click', async (e) => {
  const y = e.target.closest('[data-yeniden]');
  if (y) {
    e.stopPropagation();
    const j = await api(`/api/oge/${y.dataset.yeniden}/yenile`, { method: 'POST' });
    ogeGuncelle(j.oge);
    ciz();
    izlemeyiAyarla();
    return;
  }
  const k = e.target.closest('.kart[data-id]');
  if (!k || k.classList.contains('bekliyor')) return;
  // Seçim modunda ya da ⌘/Shift ile tıklanınca kart seçilir.
  if (secimEtkin() || ((e.metaKey || e.ctrlKey || e.shiftKey) && durum.gorunum !== 'cop')) {
    e.preventDefault();
    if (!secimEtkin()) return secimAc(k.dataset.id);
    durum.secim.has(k.dataset.id) ? durum.secim.delete(k.dataset.id) : durum.secim.add(k.dataset.id);
    return secimCiz();
  }
  detayAc(k.dataset.id);
});
document.addEventListener('click', (e) => {
  const s = e.target.closest('[data-secim]');
  if (s) {
    const ne = s.dataset.secim;
    if (ne === 'ac') return secimAc();
    if (ne === 'kapat') return secimKapat();
    if (ne === 'temizle') {
      durum.secim.clear();
      return secimCiz();
    }
    if (ne === 'tumu') {
      for (const o of gorunumdekiler()) if (pdfeUygun(o)) durum.secim.add(o.id);
      return secimCiz();
    }
    if (ne === 'kod') {
      const sira = gorunumdekiler().filter((o) => durum.secim.has(o.id));
      const diger = veri.ogeler.filter((o) => durum.secim.has(o.id) && !sira.includes(o));
      return refKopyala([...sira, ...diger].map(ogeRefBilgi), bildir);
    }
    if (ne === 'pdf') {
      // Seçim sırası ızgaradaki sıradır; başka görünümlerden seçilenler sona eklenir.
      const sira = gorunumdekiler().map((o) => o.id).filter((id) => durum.secim.has(id));
      const diger = veri.ogeler.filter((o) => durum.secim.has(o.id) && !sira.includes(o.id) && pdfeUygun(o)).map((o) => o.id);
      return pdfAc([...sira, ...diger]);
    }
  }
  if (e.target.closest('[data-pdf="gorunum"]')) return pdfAc(gorunumdekiler().filter(pdfeUygun).map((o) => o.id));
  if (e.target.closest('#pdfKapat')) return $('#pdfPencere').close();
  const p = e.target.closest('#pdfPaylas');
  if (p && pdfDosya) {
    navigator.share({ files: [pdfDosya], title: pdfDosya.name }).catch((err) => {
      if (err.name !== 'AbortError') bildir('Paylaşılamadı; “İndir” ile kaydedip gönder');
    });
  }
});
$('#pdfForm').addEventListener('submit', (e) => {
  e.preventDefault();
  pdfOlustur();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && durum.secim && !document.querySelector('dialog[open]')) secimKapat();
});
$('#izgara').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('.kart.hata')) detayAc(e.target.dataset.id);
});
// Kartlar sürüklenebilir (projeye bırakmak için)
new MutationObserver(() => document.querySelectorAll('#izgara .kart').forEach((k) => (k.draggable = true))).observe($('#izgara'), { childList: true, subtree: true });

let boyutZaman;
window.addEventListener('resize', () => {
  clearTimeout(boyutZaman);
  boyutZaman = setTimeout(() => {
    const g = $('#izgara').clientWidth;
    const n = Math.max(1, Math.floor((g + 18) / (g < 700 ? 200 : 268)));
    if (n !== sonSutun) cizIzgara();
  }, 120);
});

// Ayrıntı olayları
function gezin(yon) {
  const liste = gorunumdekiler().filter((o) => o.durum !== 'hazirlaniyor');
  const i = liste.findIndex((o) => o.id === durum.acikId);
  const s = liste[i + yon];
  if (s) detayAc(s.id);
}
$('#oncekiDugme').addEventListener('click', () => gezin(-1));
$('#sonrakiDugme').addEventListener('click', () => gezin(1));
$('#detayKapat').addEventListener('click', () => $('#detay').close());
$('#detay').addEventListener('close', () => {
  durum.acikId = null;
  duzenlenenNot = null;
  $('#sahne').innerHTML = '';
  $('#panel').innerHTML = '';
});
$('#detay').addEventListener('click', (e) => {
  if (e.target === $('#detay')) $('#detay').close();
});
$('#sahneAnahtar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mod]');
  if (!b) return;
  durum.sahneMod = b.dataset.mod;
  cizDetay(true);
});
$('#sahne').addEventListener(
  'blur',
  async (e) => {
    if (e.target.id !== 'fikirMetin') return;
    const o = acikOge();
    const v = e.target.value.trim();
    if (o && v && v !== o.metin) await ogeDegistir(o.id, { metin: v });
  },
  true,
);

async function notKaydet() {
  const alan = $('#notYaz');
  const metin = alan.value.trim();
  if (!metin) return;
  const o = acikOge();
  alan.value = '';
  const j = await api(`/api/oge/${o.id}/not`, { method: 'POST', body: { metin } });
  ogeGuncelle(j.oge);
  ciz();
  $('#notYaz')?.focus();
}

$('#panel').addEventListener('keydown', async (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    if (e.target.id === 'notYaz') {
      e.preventDefault();
      notKaydet();
    } else if (e.target.dataset.notAlan) {
      e.preventDefault();
      $(`[data-not-kaydet="${e.target.dataset.notAlan}"]`).click();
    } else if (e.target.id === 'baslikAlan') {
      e.preventDefault();
      e.target.blur();
    }
  }
  if (e.key === 'Escape' && duzenlenenNot) {
    e.preventDefault();
    duzenlenenNot = null;
    cizPanel(acikOge());
  }
});
$('#panel').addEventListener(
  'blur',
  async (e) => {
    if (e.target.id !== 'baslikAlan') return;
    const o = acikOge();
    const v = e.target.value.trim();
    if (o && v !== (o.baslik || '')) await ogeDegistir(o.id, { baslik: v });
  },
  true,
);
$('#panel').addEventListener('click', async (e) => {
  const o = acikOge();
  if (!o) return;
  const t = e.target.closest('button');
  if (!t) return;
  try {
    if (t.id === 'notKaydet') return notKaydet();
    if (t.dataset.projeSec) {
      const pid = t.dataset.projeSec;
      const yeni = o.projeler.includes(pid) ? o.projeler.filter((x) => x !== pid) : [...o.projeler, pid];
      return ogeDegistir(o.id, { projeler: yeni });
    }
    if (t.dataset.turSec) return ogeDegistir(o.id, { tur: t.dataset.turSec });
    if (t.dataset.paylasimSec) return ogeDegistir(o.id, { paylasim: o.paylasim === t.dataset.paylasimSec ? null : t.dataset.paylasimSec });
    if (t.dataset.notDuzenle) {
      duzenlenenNot = t.dataset.notDuzenle;
      cizPanel(o);
      const a = $(`[data-not-alan="${duzenlenenNot}"]`);
      a.focus();
      a.setSelectionRange(a.value.length, a.value.length);
      return;
    }
    if (t.hasAttribute('data-not-iptal')) {
      duzenlenenNot = null;
      return cizPanel(o);
    }
    if (t.dataset.notKaydet) {
      const metin = $(`[data-not-alan="${t.dataset.notKaydet}"]`).value.trim();
      if (!metin) return;
      const j = await api(`/api/oge/${o.id}/not/${t.dataset.notKaydet}`, { method: 'PATCH', body: { metin } });
      duzenlenenNot = null;
      ogeGuncelle(j.oge);
      return ciz();
    }
    if (t.dataset.notSil) {
      const j = await api(`/api/oge/${o.id}/not/${t.dataset.notSil}`, { method: 'DELETE' });
      ogeGuncelle(j.oge);
      return ciz();
    }
    const islem = t.dataset.islem;
    if (islem === 'kod') return refKopyala([ogeRefBilgi(o)], bildir);
    if (islem === 'indir') {
      durum.indiriliyor.add(o.id);
      cizPanel(o);
      bildir(o.tur === 'video' ? 'Video indiriliyor, biraz sürebilir…' : 'İndiriliyor…');
      try {
        const j = await api(`/api/oge/${o.id}/indir`, { method: 'POST' });
        const a = document.createElement('a');
        a.href = j.url;
        a.download = j.dosya;
        document.body.appendChild(a);
        a.click();
        a.remove();
        bildir(j.adet > 1 ? `${j.adet} dosya tek zip olarak indirildi` : 'İndirildi · İndirilenler klasörüne bak');
      } finally {
        durum.indiriliyor.delete(o.id);
        if (acikOge()?.id === o.id) cizPanel(acikOge());
      }
      return;
    }
    if (islem === 'yenile') {
      const j = await api(`/api/oge/${o.id}/yenile`, { method: 'POST' });
      ogeGuncelle(j.oge);
      ciz();
      cizSahne(j.oge);
      izlemeyiAyarla();
      bildir('Önizleme yeniden hazırlanıyor');
    } else if (islem === 'cop') {
      await ogeDegistir(o.id, { silindi: true });
      $('#detay').close();
      bildir('Çöpe taşındı');
    } else if (islem === 'geri') {
      await ogeDegistir(o.id, { silindi: false });
      $('#detay').close();
      bildir('Geri alındı');
    } else if (islem === 'kalici') {
      if (!confirm('Bu referans ve notları kalıcı olarak silinsin mi? Geri alınamaz.')) return;
      await api(`/api/oge/${o.id}`, { method: 'DELETE' });
      veri.ogeler = veri.ogeler.filter((x) => x.id !== o.id);
      $('#detay').close();
      ciz();
      bildir('Kalıcı olarak silindi');
    }
  } catch (err) {
    bildir(err.message);
  }
});

// Bekleyen öğe hazır olunca açık ayrıntı sahnesini tazele
let oncekiDurum = null;
setInterval(() => {
  const o = acikOge();
  if (!o) return (oncekiDurum = null);
  if (oncekiDurum === 'hazirlaniyor' && o.durum !== 'hazirlaniyor') cizDetay(true);
  oncekiDurum = o.durum;
}, 1000);

// ---------- Tuval olayları ----------
$('#modAnahtar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mod-sec]');
  if (!b || b.dataset.modSec === durum.mod) return;
  durum.mod = b.dataset.modSec;
  ciz();
});
$('#cekmeceSec').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cekmece-tum]');
  if (!b) return;
  durum.cekmeceTum = b.dataset.cekmeceTum === '1';
  cizCekmece();
});
$('#cekmeceAra').addEventListener('input', (e) => {
  durum.cekmeceArama = e.target.value;
  cizCekmece();
});
$('#cekmeceListe').addEventListener('dragstart', (e) => {
  const b = e.target.closest('[data-cm]');
  if (!b) return;
  e.dataTransfer.clearData();
  e.dataTransfer.setData('application/x-havuz', b.dataset.cm);
  e.dataTransfer.effectAllowed = 'copy';
});
$('#cekmeceListe').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cm]');
  if (!b) return;
  if (!ogeyeGit(b.dataset.cm)) icerikYerlestir(b.dataset.cm);
});
$('#cekmeceListe').addEventListener('dblclick', (e) => {
  const b = e.target.closest('[data-cm]');
  if (b) detayAc(b.dataset.cm);
});

// Çekmeceden tuvale bırakma (motorun kendi bırakma işleyicisinden önce yakalanır)
const xbKap = $('#tuvalAlan .xb-kap');
xbKap.addEventListener('dragover', (e) => {
  if (![...e.dataTransfer.types].includes('application/x-havuz')) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  xbKap.classList.add('birakiyor');
}, true);
xbKap.addEventListener('dragleave', (e) => {
  if (!xbKap.contains(e.relatedTarget)) xbKap.classList.remove('birakiyor');
}, true);
xbKap.addEventListener('drop', async (e) => {
  xbKap.classList.remove('birakiyor');
  const tipler = [...e.dataTransfer.types];
  if (tipler.includes('application/x-havuz')) {
    e.preventDefault();
    e.stopPropagation();
    const [x, y] = ekrandanTuvale(e.clientX, e.clientY);
    icerikYerlestir(e.dataTransfer.getData('application/x-havuz'), x - 140, y - 60);
    return;
  }
  // Dışarıdan link bırakıldı: havuza ekle, hazır olunca bırakılan yere koy
  const metin = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').trim();
  if (!tipler.includes('Files') && /^https?:\/\//.test(metin)) {
    e.preventDefault();
    e.stopPropagation();
    const [x, y] = ekrandanTuvale(e.clientX, e.clientY);
    const eklenen = await ekle(metin.split('\n').filter((s) => !s.startsWith('#')).join('\n'));
    eklenen?.forEach((o, i) => icerikYerlestir(o.id, x - 140 + i * 310, y - 60));
  }
}, true);

// Tuvaldeyken link yapıştırma: havuza girer ve tuvale gelir. Diğer yapıştırmaları motor yapar.
window.addEventListener('paste', async (e) => {
  if (durum.mod !== 'tuval' || !tuvalAcik() || $('#detay').open) return;
  if (e.target.closest?.('input, textarea, [contenteditable]') && !e.target.closest('.xb-kap')) return;
  if (document.querySelector('.excalidraw-textEditorContainer textarea, .excalidraw-wysiwyg')) return;
  const metin = e.clipboardData?.getData('text') || '';
  if (!/^\s*https?:\/\/\S+\s*$/.test(metin) && !/^(\s*https?:\/\/\S+\s*\n?)+$/.test(metin)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const eklenen = await ekle(metin);
  eklenen?.forEach((o, i) => setTimeout(() => icerikYerlestir(o.id), i * 30));
}, true);

$('#tuvalArac').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.postit) postitEkle(b.dataset.postit);
  else if (b.dataset.arac) aracSec(b.dataset.arac);
  else if (b.dataset.sigdir != null) sigdir();
  b.blur();
});
$('#tuvalSecim').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ts]');
  const id = seciliOge();
  if (!b || !id) return;
  if (b.dataset.ts === 'ac') detayAc(id);
  if (b.dataset.ts === 'canli') seciliyiCanliYap(id);
});

window.addEventListener('hashchange', () => {
  adresOku();
  ciz();
});

// Ağ modu: bu Mac'te adresleri ve erişim anahtarını gösteren pencere.
let agBilgi = null;
fetch('/api/ag').then((r) => r.json()).then((j) => {
  agBilgi = j;
  cizYan();
}).catch(() => {});
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('#agDugme') || !agBilgi?.ag) return;
  const satir = (ad, deger) => `<div class="ag-satir"><span>${esc(ad)}</span><code>${esc(deger)}</code></div>`;
  $('#agSatirlar').innerHTML = [
    ...agBilgi.ip.map((ip) => satir('Adres', `http://${ip}:${agBilgi.kapi}`)),
    satir('Mac adıyla', `http://${agBilgi.ad}:${agBilgi.kapi}`),
    satir('Erişim anahtarı', agBilgi.anahtar),
  ].join('');
  $('#agPencere').showModal();
});

// Sol menü açılır kapanır; tercih bu tarayıcıda hatırlanır.
function yanAyarla(dar) {
  document.body.classList.toggle('yan-dar', dar);
  const d = $('#yanDugme');
  d.setAttribute('aria-expanded', String(!dar));
  d.title = d.ariaLabel = dar ? 'Menüyü aç' : 'Menüyü daralt';
  try {
    localStorage.setItem('havuz-yan-dar', dar ? '1' : '');
  } catch { /* depolama kapalı */ }
  window.dispatchEvent(new Event('resize'));
}
$('#yanDugme').addEventListener('click', () => yanAyarla(!document.body.classList.contains('yan-dar')));
// Telefonda menü tam ekran açılır; bir bölüm ya da proje seçilince kapanır.
function yanMenuAc(ac) {
  document.body.classList.toggle('yan-acik', ac);
  const d = $('#yanMenu');
  d.setAttribute('aria-expanded', String(ac));
  d.ariaLabel = ac ? 'Menüyü kapat' : 'Menüyü aç';
  d.innerHTML = ikon(ac ? 'kapat' : 'menu');
}
$('#yanMenu').addEventListener('click', () => yanMenuAc(!document.body.classList.contains('yan-acik')));
$('#yan').addEventListener('click', (e) => {
  if (document.body.classList.contains('yan-acik') && e.target.closest('[data-gorunum]') && !e.target.closest('[data-duzenle]')) yanMenuAc(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('yan-acik')) yanMenuAc(false);
});
matchMedia('(min-width: 901px)').addEventListener('change', (e) => e.matches && yanMenuAc(false));
try {
  if (localStorage.getItem('havuz-yan-dar')) yanAyarla(true);
} catch { /* depolama kapalı */ }

// ---------- Bilgisayardan dosya ekleme (görsel, video, ses, PDF) ----------
const DOSYA_UZANTI = /\.(jpe?g|png|webp|gif|avif|heic|heif|mp4|mov|m4v|webm|mp3|m4a|aac|wav|aiff?|ogg|opus|flac|pdf)$/i;
const yuklemeler = [];
let yuklemeSuruyor = false;
function yuklemeCiz() {
  let k = $('#havuzYukleme');
  if (!k) {
    k = document.createElement('div');
    k.id = 'havuzYukleme';
    k.className = 'kasa-yukleme';
    document.body.appendChild(k);
    k.addEventListener('click', (e) => {
      if (!e.target.closest('[data-yukleme-kapat]')) return;
      yuklemeler.length = 0;
      yuklemeCiz();
    });
  }
  const gorunen = yuklemeler.filter((y) => y.durum !== 'bitti' || yuklemeSuruyor);
  k.hidden = !gorunen.length;
  if (!gorunen.length) return;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  const hatali = yuklemeler.filter((y) => y.durum === 'hata').length;
  k.innerHTML = `<div class="ky-ust"><strong>${yuklemeSuruyor ? `Yükleniyor · ${biten}/${yuklemeler.length}` : hatali ? `${hatali} dosya eklenemedi` : 'Bitti'}</strong>
      ${yuklemeSuruyor ? '' : `<button class="ikon-dugme kucuk" type="button" data-yukleme-kapat aria-label="Kapat">${ikon('kapat')}</button>`}</div>
    <div class="ky-liste">${gorunen.slice(0, 40).map((y) => `<div class="ky-satir ${y.durum}">
      <span class="ky-ad" title="${esc(y.ad)}">${esc(y.ad)}</span>
      <span class="ky-durum">${y.durum === 'hata' ? esc(y.hata) : y.durum === 'bitti' ? ikon('tik') : y.durum === 'yukleniyor' ? (y.yuzde >= 99 ? 'hazırlanıyor' : `%${y.yuzde}`) : 'sırada'}</span>
      ${y.durum === 'yukleniyor' ? `<span class="ky-cubuk"><span style="width:${y.yuzde}%"></span></span>` : ''}</div>`).join('')}</div>`;
}
function dosyaGonderXhr(is) {
  return new Promise((coz, reddet) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `/api/yukle?ad=${encodeURIComponent(is.f.name)}&proje=${encodeURIComponent(is.proje)}`);
    x.setRequestHeader('content-type', 'application/octet-stream');
    let son = 0;
    x.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      is.yuzde = Math.min(99, Math.round((e.loaded / e.total) * 100));
      if (Date.now() - son > 250) {
        son = Date.now();
        yuklemeCiz();
      }
    };
    x.onload = () => {
      let j = {};
      try {
        j = JSON.parse(x.responseText);
      } catch { /* boş yanıt */ }
      if (x.status >= 200 && x.status < 300 && j.oge) coz(j.oge);
      else reddet(new Error(j.hata || 'Eklenemedi'));
    };
    x.onerror = () => reddet(new Error('Bağlantı koptu'));
    x.send(is.f);
  });
}
async function dosyalariTopla(dt) {
  const girdiler = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!girdiler.length) return [...dt.files];
  const sonuc = [];
  const gez = async (g) => {
    if (g.name.startsWith('.')) return;
    if (g.isFile) return sonuc.push(await new Promise((coz, reddet) => g.file(coz, reddet)).catch(() => null));
    const okuyucu = g.createReader();
    for (;;) {
      const parca = await new Promise((coz) => okuyucu.readEntries(coz, () => coz([])));
      if (!parca.length) break;
      for (const alt of parca) await gez(alt);
    }
  };
  for (const g of girdiler) await gez(g);
  return sonuc.filter(Boolean);
}
async function dosyaYukle(dosyalar) {
  const uygun = dosyalar.filter((f) => DOSYA_UZANTI.test(f.name) && !f.name.startsWith('.'));
  if (!uygun.length) return bildir('Eklenecek dosya yok: görsel, video, ses ya da PDF bırak');
  if (uygun.length < dosyalar.length) bildir(`${dosyalar.length - uygun.length} dosya desteklenmediği için atlandı`);
  // Proje görünümündeyken o projeye, değilse üstte seçili projeye eklenir.
  const proje = durum.gorunum.startsWith('p:') ? durum.gorunum.slice(2) : $('#ekleProje').value || '';
  if (!yuklemeSuruyor) yuklemeler.length = 0;
  yuklemeler.push(...uygun.map((f) => ({ f, ad: f.name, yuzde: 0, durum: 'bekliyor', hata: '', proje })));
  if (durum.mod !== 'tuval' && durum.tur !== 'hepsi') durum.tur = 'hepsi';
  yuklemeCiz();
  if (yuklemeSuruyor) return;
  yuklemeSuruyor = true;
  const isci = async () => {
    for (let is; (is = yuklemeler.find((y) => y.durum === 'bekliyor')); ) {
      is.durum = 'yukleniyor';
      yuklemeCiz();
      try {
        ogeGuncelle(await dosyaGonderXhr(is));
        is.durum = 'bitti';
        if (!ozelBolum()) ciz(false);
        else cizYan();
      } catch (e) {
        is.durum = 'hata';
        is.hata = e.message;
      }
      is.f = null;
      yuklemeCiz();
    }
  };
  await Promise.all([isci(), isci()]);
  yuklemeSuruyor = false;
  const hata = yuklemeler.filter((y) => y.durum === 'hata').length;
  const biten = yuklemeler.filter((y) => y.durum === 'bitti').length;
  bildir(hata ? `${biten} dosya eklendi, ${hata} dosya eklenemedi` : `${biten} dosya havuza eklendi`);
  if (!hata) yuklemeler.length = 0;
  yuklemeCiz();
}
$('#dosyaEkleDugme').addEventListener('click', () => {
  const g = document.createElement('input');
  g.type = 'file';
  g.multiple = true;
  g.accept = 'image/*,video/*,audio/*,application/pdf,.heic,.heif,.mov,.m4v,.m4a,.aiff,.flac,.opus,.pdf';
  g.addEventListener('change', () => dosyaYukle([...g.files]));
  g.click();
});
window.addEventListener('beforeunload', (e) => {
  if (yuklemeSuruyor) e.preventDefault();
});

// Görünüm başlığı kaydırırken üstte sabit kalır: üst çubuğun (link alanı büyüyebilir) yüksekliği ölçülür.
{
  const ust = $('.ust');
  let ustBoy = 0;
  const yapisikMi = () => {
    for (const gu of document.querySelectorAll('.gorunum-ust')) gu.classList.toggle('yapisik', window.scrollY > 0 && gu.getBoundingClientRect().top <= ustBoy + 1);
  };
  new ResizeObserver(() => {
    ustBoy = ust.offsetHeight;
    document.documentElement.style.setProperty('--ust-boy', ustBoy + 'px');
    yapisikMi();
  }).observe(ust);
  window.addEventListener('scroll', yapisikMi, { passive: true });
}

adresOku();
yenile().catch((e) => bildir(e.message));
