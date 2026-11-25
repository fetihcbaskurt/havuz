// Havuz tuvali: Excalidraw motoru (MIT, public/vendor/excalidraw-0.17.6).
// Üstüne Havuz katmanı: soldaki çekmeceden içerik bırakma, içerik kartı (gerçek ekran görüntüsü),
// karttan ayrıntı penceresini açma, içeriği tuvalde canlı oynatma, post-it, link yapıştırınca havuza ekleme.
const YOL = '/vendor/excalidraw-0.17.6/';
const NOT_RENK = { sari: '#fff3bf', pembe: '#ffdeeb', mavi: '#d0ebff', yesil: '#d3f9d8', turuncu: '#ffe8cc', gri: '#e9ecef' };
const KART_EN = 280;

const T = {
  id: null, anahtar: null, root: null, api: null, kap: null, ctx: null,
  zaman: null, gonderiliyor: false, bekleyen: false, yuklenenDosya: new Set(), gidenDosya: new Set(),
  yerlestirilecek: [], secim: null, sonImza: '',
};

const rastgele = () => Math.floor(Math.random() * 2 ** 31);
const yeniId = () => 'h' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dosyaKimligi = (o) => 'oge-' + o.id + '~' + String(o.kart?.dosya || '').replace(/\.[a-z]+$/i, '').slice(-14);
const surumle = (el, d) => ({ ...el, ...d, version: (el.version || 1) + 1, versionNonce: rastgele(), updated: Date.now() });

// ---------- Motoru yükle ----------
let yukleniyor = null;
function motorYukle() {
  if (yukleniyor) return yukleniyor;
  window.EXCALIDRAW_ASSET_PATH = YOL;
  const js = (src) =>
    new Promise((ok, red) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = ok;
      s.onerror = () => red(new Error('Yüklenemedi: ' + src));
      document.head.appendChild(s);
    });
  yukleniyor = (window.React ? Promise.resolve() : js(YOL + 'react-18.3.1.production.min.js'))
    .then(() => (window.ReactDOM ? 0 : js(YOL + 'react-dom-18.3.1.production.min.js')))
    .then(() => (window.ExcalidrawLib ? 0 : js(YOL + 'excalidraw.production.min.js')));
  yukleniyor.catch(() => (yukleniyor = null));
  return yukleniyor;
}

// ---------- Öğe iskeletleri ----------
// customData/link motorun iskelet dönüştürmesinden geçmediği için sonradan eklenir.
function olustur(iskelet) {
  const ek = new Map(iskelet.filter((s) => s._ek).map((s) => [s.id, s._ek]));
  const temiz = iskelet.map(({ _ek, ...s }) => s);
  return ExcalidrawLib.convertToExcalidrawElements(temiz, { regenerateIds: false }).map((e) => (ek.has(e.id) ? { ...e, ...ek.get(e.id) } : e));
}

function postit(x, y, metin = '', renk = 'sari', en = 200, boy = 160, ek) {
  return {
    id: yeniId(), type: 'rectangle', x, y, width: en, height: boy,
    backgroundColor: NOT_RENK[renk] || renk, strokeColor: 'transparent', fillStyle: 'solid',
    roughness: 0, strokeWidth: 1, roundness: { type: 3 },
    label: { text: metin || ' ', fontSize: 18, fontFamily: 2, strokeColor: '#1e1e1e', textAlign: 'center', verticalAlign: 'middle' },
    ...(ek ? { _ek: ek } : {}),
  };
}

function platformEtiketi(o, ad) {
  return [ad, o.yazar].filter(Boolean).join(' · ') || 'Link';
}

// İçerik kartı: gerçek ekran görüntüsü + altında küçük etiket; ikisi tek grup.
function icerikKarti(o, x, y, ctx) {
  const ek = { customData: { havuz: 'oge', oge: o.id }, link: '#oge/' + o.id };
  if (!o.kart) {
    const metin = (o.metin || o.baslik || o.url || '').slice(0, 220);
    return [postit(x, y, metin, o.tur === 'fikir' ? 'sari' : 'gri', 240, 180, ek)];
  }
  const grup = yeniId();
  const boy = Math.min(Math.round(KART_EN * (o.kart.boy / o.kart.en)), 900);
  const resim = {
    id: yeniId(), type: 'image', x, y, width: KART_EN, height: boy, fileId: dosyaKimligi(o),
    _ek: { ...ek, groupIds: [grup], status: 'saved', strokeColor: 'transparent', roundness: null },
  };
  const yazi = {
    id: yeniId(), type: 'text', x, y: y + boy + 8, text: platformEtiketi(o, ctx.platformAdi(o)).slice(0, 60),
    fontSize: 14, fontFamily: 2, strokeColor: '#868e96',
    _ek: { groupIds: [grup], customData: { havuz: 'etiket', oge: o.id } },
  };
  return [resim, yazi];
}

// ---------- Dosyalar (görseller) ----------
async function dataUrl(blob) {
  return new Promise((ok, red) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = red;
    r.readAsDataURL(blob);
  });
}

// İçeriğin görüntüsü değişince (ör. Instagram kartı yalnız medyaya indirildi) tuvaldeki kartın oranı da düzelir.
function boyutDuzelt() {
  if (!T.api) return;
  const els = T.api.getSceneElementsIncludingDeleted();
  const yeni = new Map();
  for (const e of els) {
    if (e.isDeleted || e.type !== 'image' || e.customData?.havuz !== 'oge') continue;
    const o = T.ctx.oge(e.customData.oge);
    if (!o?.kart) continue;
    const h = Math.min(Math.round(e.width * (o.kart.boy / o.kart.en)), 900);
    const fid = dosyaKimligi(o);
    if (Math.abs(h - e.height) <= 2 && e.fileId === fid) continue;
    yeni.set(e.id, surumle(e, { height: h, fileId: fid, status: 'saved' }));
    const etiket = els.find((x) => !x.isDeleted && x.customData?.havuz === 'etiket' && x.customData.oge === o.id && x.groupIds?.[0] === e.groupIds?.[0]);
    if (etiket) yeni.set(etiket.id, surumle(etiket, { y: e.y + h + 8 }));
  }
  if (!yeni.size) return;
  T.api.updateScene({ elements: els.map((e) => yeni.get(e.id) || e) });
}

async function dosyalariYukle(zorla = false) {
  if (!T.api) return;
  boyutDuzelt();
  const var_ = T.api.getFiles();
  const istek = [];
  for (const e of T.api.getSceneElements()) {
    if (e.type !== 'image' || !e.fileId || var_[e.fileId] || T.yuklenenDosya.has(e.fileId)) continue;
    T.yuklenenDosya.add(e.fileId);
    istek.push(e.fileId);
  }
  const eklenecek = [];
  await Promise.all(
    istek.map(async (fid) => {
      try {
        if (fid.startsWith('oge-')) {
          const o = T.ctx.oge(fid.slice(4).split('~')[0]);
          if (!o?.kart) return T.yuklenenDosya.delete(fid);
          const r = await fetch('/medya/' + encodeURI(o.kart.dosya));
          if (!r.ok) return;
          const b = await r.blob();
          eklenecek.push({ id: fid, mimeType: b.type || 'image/jpeg', dataURL: await dataUrl(b), created: Date.now() });
        } else {
          const r = await fetch(`/api/tuval/${T.id}/dosya/${encodeURIComponent(fid)}`);
          if (!r.ok) return;
          const f = await r.json();
          T.gidenDosya.add(fid);
          eklenecek.push({ id: f.id, mimeType: f.mimeType, dataURL: f.dataURL, created: Date.now() });
        }
      } catch {
        T.yuklenenDosya.delete(fid);
      }
    }),
  );
  if (eklenecek.length && T.api) T.api.addFiles(eklenecek);
}

async function dosyaGonder(f) {
  try {
    const r = await fetch(`/api/tuval/${T.id}/dosya/${encodeURIComponent(f.id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mimeType: f.mimeType, dataURL: f.dataURL }),
    });
    if (!r.ok) throw 0;
  } catch {
    T.gidenDosya.delete(f.id);
  }
}

// ---------- Kaydetme ----------
function durumYaz(t, hata = false) {
  const e = document.getElementById('tuvalDurum');
  if (e) {
    e.textContent = t;
    e.classList.toggle('hata', hata);
  }
}

function degisti(elements, appState, files) {
  if (!T.api) return;
  if (files)
    for (const [fid, f] of Object.entries(files))
      if (!fid.startsWith('oge-') && !T.gidenDosya.has(fid) && f?.dataURL) {
        T.gidenDosya.add(fid);
        dosyaGonder(f);
      }
  secimGuncelle(elements, appState);
  // Yalnız gerçekten değişince kaydet (seçim ve kaydırma her onChange'i tetikler).
  const imza = elements.reduce((t, e) => t + e.version, 0) + ':' + elements.length;
  const gorus = `${Math.round(appState.scrollX)}:${Math.round(appState.scrollY)}:${appState.zoom?.value}`;
  if (imza === T.sonImza) {
    // Yalnız kaydırma/yakınlaştırma: görünümü daha seyrek kaydet (yeniden açınca aynı yerden başlasın)
    if (gorus !== T.sonGorus && T.sonGorus !== undefined) {
      T.sonGorus = gorus;
      clearTimeout(T.gorusZaman);
      T.gorusZaman = setTimeout(gonder, 1500);
    }
    T.sonGorus ??= gorus;
    return;
  }
  T.sonGorus = gorus;
  T.sonImza = imza;
  durumYaz('Kaydediliyor…');
  clearTimeout(T.zaman);
  T.zaman = setTimeout(gonder, 600);
  T.ctx.tuvaldekilerDegisti?.();
}

async function gonder() {
  if (!T.api || !T.id) return;
  if (T.gonderiliyor) return (T.bekleyen = true);
  T.gonderiliyor = true;
  const id = T.id;
  try {
    const st = T.api.getAppState();
    const govde = JSON.stringify({
      elements: T.api.getSceneElements(),
      appState: { scrollX: st.scrollX, scrollY: st.scrollY, zoom: st.zoom, viewBackgroundColor: st.viewBackgroundColor },
    });
    const r = await fetch(`/api/tuval/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: govde });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).hata || 'Kaydedilemedi');
    if (T.id === id) durumYaz('Kaydedildi');
  } catch (e) {
    durumYaz('Kaydedilemedi · yeniden denenecek', true);
    setTimeout(gonder, 3000);
  } finally {
    T.gonderiliyor = false;
    if (T.bekleyen) {
      T.bekleyen = false;
      setTimeout(gonder, 50);
    }
  }
}

// ---------- Seçili içerik çubuğu ----------
function secimGuncelle(elements, appState) {
  const secili = Object.keys(appState.selectedElementIds || {});
  let ogeId = null;
  if (secili.length && secili.length <= 2) {
    const byId = new Map(elements.map((e) => [e.id, e]));
    const ids = new Set(secili.map((id) => byId.get(id)?.customData?.oge).filter(Boolean));
    if (ids.size === 1) ogeId = [...ids][0];
    var canliSecili = secili.some((id) => byId.get(id)?.customData?.havuz === 'canli');
  }
  const anahtar = ogeId ? ogeId + (canliSecili ? ':c' : '') : null;
  if (anahtar === T.secimAnahtar) return;
  T.secimAnahtar = anahtar;
  T.secim = ogeId;
  const cubuk = document.getElementById('tuvalSecim');
  if (!cubuk) return;
  const o = ogeId && T.ctx.oge(ogeId);
  if (!o) {
    cubuk.hidden = true;
    return;
  }
  const canliVar = !canliSecili && !!(o.gomme && (o.gomme.src || o.gomme.video));
  cubuk.innerHTML = `<span class="ts-ad">${T.ctx.ikon(T.ctx.platformIkon(o))}${esc(o.yazar || T.ctx.platformAdi(o) || 'Fikir')}</span>
    <button class="dugme sade" data-ts="ac">${T.ctx.ikon('dis')}Ayrıntıyı aç</button>
    ${canliVar ? `<button class="dugme sade" data-ts="canli">${T.ctx.ikon('video')}Tuvalde canlı oynat</button>` : ''}`;
  cubuk.hidden = false;
}

function seciliyiCanliYap(ogeId) {
  const o = T.ctx.oge(ogeId);
  if (!o?.gomme || !T.api) return;
  const els = T.api.getSceneElements();
  const kaynak = els.find((e) => e.customData?.oge === ogeId && e.customData?.havuz === 'oge');
  const src = o.gomme.src || o.gomme.video;
  const x = kaynak ? kaynak.x + kaynak.width + 32 : merkez()[0];
  const y = kaynak ? kaynak.y : merkez()[1];
  const [yeni] = olustur([{ id: yeniId(), type: 'rectangle', x, y, width: o.gomme.en, height: o.gomme.boy }]);
  const gomme = surumle(yeni, {
    type: 'embeddable', link: src, validated: true, backgroundColor: 'transparent', strokeColor: 'transparent',
    customData: { havuz: 'canli', oge: ogeId }, roundness: { type: 3 },
  });
  const okEls = kaynak ? olustur([okIskelet(kaynak, gomme)]) : [];
  T.api.updateScene({ elements: [...T.api.getSceneElementsIncludingDeleted(), gomme, ...okEls], appState: { selectedElementIds: { [gomme.id]: true } } });
  T.api.scrollToContent(kaynak ? [kaynak, gomme] : [gomme], { fitToContent: true, animate: true });
}

function okIskelet(a, b) {
  const x1 = a.x + a.width + 6, y1 = a.y + Math.min(a.height, b.height) / 2;
  const x2 = b.x - 6;
  return {
    id: yeniId(), type: 'arrow', x: x1, y: y1, width: x2 - x1, height: 0, points: [[0, 0], [x2 - x1, 0]],
    start: { id: a.id }, end: { id: b.id }, strokeColor: '#adb5bd', strokeWidth: 1, roughness: 0, endArrowhead: 'arrow', strokeStyle: 'dashed',
  };
}

// ---------- Ekleme yardımcıları ----------
function merkez() {
  const st = T.api.getAppState();
  const z = st.zoom.value;
  return [-st.scrollX + st.width / 2 / z, -st.scrollY + st.height / 2 / z];
}

function sahneyeEkle(iskelet, sec = true) {
  const yeni = olustur(iskelet);
  T.api.updateScene({
    elements: [...T.api.getSceneElementsIncludingDeleted(), ...yeni],
    ...(sec ? { appState: { selectedElementIds: Object.fromEntries(yeni.filter((e) => !e.containerId).map((e) => [e.id, true])) } } : {}),
  });
  dosyalariYukle();
  return yeni;
}

export function icerikYerlestir(ogeId, x, y) {
  if (!T.api) return;
  const o = T.ctx.oge(ogeId);
  if (!o) return;
  if (o.durum === 'hazirlaniyor') {
    T.yerlestirilecek.push({ ogeId, x, y });
    T.ctx.bildir('Önizleme hazır olunca tuvale gelecek');
    return;
  }
  if (x == null) {
    [x, y] = merkez();
    x -= KART_EN / 2;
    y -= 160;
  }
  sahneyeEkle(icerikKarti(o, Math.round(x), Math.round(y), T.ctx));
}

// Hazırlanan içerik bitince bekleyen yerleştirmeleri yap (ana uygulama her yenilemede çağırır).
export function tuvalVeriDegisti() {
  if (!T.api) return;
  const kalan = [];
  for (const b of T.yerlestirilecek) {
    const o = T.ctx.oge(b.ogeId);
    if (!o) continue;
    if (o.durum === 'hazirlaniyor') kalan.push(b);
    else icerikYerlestir(b.ogeId, b.x, b.y);
  }
  T.yerlestirilecek = kalan;
  boyutDuzelt();
}

export function postitEkle(renk) {
  if (!T.api) return;
  const [x, y] = merkez();
  const sayi = T.api.getSceneElements().filter((e) => e.type === 'rectangle' && e.backgroundColor === NOT_RENK[renk]).length;
  sahneyeEkle([postit(Math.round(x - 100 + (sayi % 5) * 18), Math.round(y - 80 + (sayi % 5) * 18), '', renk)]);
  // Düğmeden odağı al ve notu hemen yazılabilir aç (motor, seçili notta Enter ile yazmaya geçer)
  const c = T.kap?.querySelector('.excalidraw');
  c?.focus();
  setTimeout(() => c?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })), 60);
}

export function aracSec(tip) {
  T.kap?.querySelector('.excalidraw')?.focus();
  T.api?.setActiveTool({ type: tip });
}

export function tuvaldekiOgeler() {
  if (!T.api) return new Set();
  return new Set(T.api.getSceneElements().filter((e) => e.customData?.havuz === 'oge').map((e) => e.customData.oge));
}

export function ogeyeGit(ogeId) {
  if (!T.api) return false;
  const els = T.api.getSceneElements().filter((e) => e.customData?.oge === ogeId);
  if (!els.length) return false;
  T.api.scrollToContent(els, { fitToContent: false, animate: true });
  T.api.updateScene({ appState: { selectedElementIds: Object.fromEntries(els.map((e) => [e.id, true])) } });
  return true;
}

export function sigdir() {
  if (!T.api) return;
  T.api.scrollToContent(T.api.getSceneElements(), { fitToContent: true, animate: true });
}

// ---------- Aç / kapat ----------
export async function tuvalAc({ kap, anahtar, ctx }) {
  if (T.anahtar === anahtar && T.api && document.body.contains(T.kap)) return;
  await tuvalKapat();
  T.anahtar = anahtar;
  T.kap = kap;
  T.ctx = ctx;
  const ic = kap.querySelector('.xb-kok');
  ic.innerHTML = '<div class="tuval-yuk">Tuval açılıyor…</div>';
  try {
    await motorYukle();
  } catch {
    ic.innerHTML = '<div class="tuval-yuk">Tuval motoru yüklenemedi.</div>';
    return;
  }
  let veri;
  try {
    const r = await fetch('/api/tuval?anahtar=' + encodeURIComponent(anahtar));
    veri = await r.json();
    if (!r.ok) throw new Error(veri.hata);
  } catch (e) {
    ic.innerHTML = `<div class="tuval-yuk">Tuval açılamadı: ${esc(e.message || '')}</div>`;
    return;
  }
  if (T.anahtar !== anahtar) return;
  T.id = veri.tuval.id;
  T.sonImza = '';
  ic.innerHTML = '';
  // Tuval varsayılan açık (beyaz tahta); menüden koyuya geçilirse bu cihazda hatırlanır.
  let tema = 'light';
  try {
    tema = localStorage.getItem('havuz-tuval-tema') === 'dark' ? 'dark' : 'light';
  } catch {}
  const ap = veri.appState || {};
  const { Excalidraw } = ExcalidrawLib;
  kap.classList.toggle('koyu', tema === 'dark');
  T.root = ReactDOM.createRoot(ic);
  T.root.render(
    React.createElement(Excalidraw, {
      excalidrawAPI: (api) => {
        T.api = api;
        setTimeout(dosyalariYukle, 50);
      },
      initialData: {
        elements: veri.elements || [],
        appState: {
          theme: tema,
          currentItemFontFamily: 2,
          currentItemRoughness: 0,
          currentItemRoundness: 'round',
          currentItemStrokeColor: '#495057',
          viewBackgroundColor: ap.viewBackgroundColor || '#ffffff',
          ...(ap.zoom ? { zoom: ap.zoom, scrollX: ap.scrollX, scrollY: ap.scrollY } : {}),
        },
        scrollToContent: !ap.zoom,
      },
      langCode: 'tr-TR',
      name: ctx.ad,
      autoFocus: true,
      validateEmbeddable: true,
      UIOptions: { canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: true, export: { saveFileToDisk: true }, saveAsImage: true } },
      onChange: (els, st, files) => {
        if (st?.theme && st.theme !== tema) {
          tema = st.theme;
          try {
            localStorage.setItem('havuz-tuval-tema', tema);
          } catch {}
          T.kap?.classList.toggle('koyu', tema === 'dark');
        }
        degisti(els, st, files);
      },
      onLinkOpen: (el, e) => {
        const l = el.link || '';
        if (l.startsWith('#oge/')) {
          e.preventDefault();
          ctx.detayAc(l.slice(5));
        }
      },
    }),
  );
  durumYaz(veri.tuval.guncellendi ? 'Kaydedildi' : '');
}

export async function tuvalKapat() {
  clearTimeout(T.zaman);
  if (T.api && T.id) {
    try {
      await gonder();
    } catch {}
  }
  if (T.root) {
    try {
      T.root.unmount();
    } catch {}
  }
  Object.assign(T, { id: null, anahtar: null, root: null, api: null, kap: null, yuklenenDosya: new Set(), gidenDosya: new Set(), yerlestirilecek: [], secim: null, secimAnahtar: null, sonImza: '', sonGorus: undefined });
}

// Sürükle bırak ve yapıştırma: ekran noktasını tuval noktasına çevir.
export function ekrandanTuvale(clientX, clientY) {
  if (!T.api) return [0, 0];
  const st = T.api.getAppState();
  const p = ExcalidrawLib.viewportCoordsToSceneCoords({ clientX, clientY }, st);
  return [p.x, p.y];
}

export function tuvalAcik() {
  return !!T.api;
}

export function seciliOge() {
  return T.secim;
}
export { seciliyiCanliYap };
