// Görünmez Chrome ile ekran görüntüsü alma.
// Chrome'a ağ kapısı açılmaz; bağlantı yalnız boru (pipe) üzerinden kurulur.
import { spawn } from 'node:child_process';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let tarayici = null;
let aciliyor = null;
let bosZaman = null;
let etkin = 0;

function bekle(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ac(profilDizini) {
  if (tarayici) return tarayici;
  if (aciliyor) return aciliyor;
  aciliyor = new Promise((coz, reddet) => {
    const proc = spawn(
      CHROME,
      [
        '--headless=new',
        '--remote-debugging-pipe',
        `--user-data-dir=${profilDizini}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        '--mute-audio',
        '--disable-features=Translate,MediaRouter',
        '--disable-background-networking',
        '--lang=tr-TR',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
    );
    const t = { proc, seq: 0, bekleyen: new Map(), olay: new Set(), parca: Buffer.alloc(0) };
    t.yaz = (nesne) => proc.stdio[3].write(JSON.stringify(nesne) + '\0');
    proc.stdio[4].on('data', (d) => {
      t.parca = Buffer.concat([t.parca, d]);
      let i;
      while ((i = t.parca.indexOf(0)) >= 0) {
        const metin = t.parca.subarray(0, i).toString('utf8');
        t.parca = t.parca.subarray(i + 1);
        let m;
        try {
          m = JSON.parse(metin);
        } catch {
          continue;
        }
        if (m.id && t.bekleyen.has(m.id)) {
          const { res, rej } = t.bekleyen.get(m.id);
          t.bekleyen.delete(m.id);
          m.error ? rej(new Error(m.error.message)) : res(m.result);
        } else if (m.method) {
          for (const f of t.olay) f(m);
        }
      }
    });
    proc.on('exit', () => {
      for (const { rej } of t.bekleyen.values()) rej(new Error('Chrome kapandı'));
      t.bekleyen.clear();
      if (tarayici === t) tarayici = null;
    });
    proc.on('error', (e) => reddet(e));
    // İlk komutla hazır olup olmadığını dene.
    const dene = async () => {
      for (let i = 0; i < 40; i++) {
        try {
          await gonder(t, 'Browser.getVersion', {}, undefined, 2000);
          tarayici = t;
          return coz(t);
        } catch {
          await bekle(250);
        }
      }
      proc.kill();
      reddet(new Error('Chrome açılamadı'));
    };
    dene();
  }).finally(() => {
    aciliyor = null;
  });
  return aciliyor;
}

function gonder(t, method, params = {}, sessionId, sure = 45000) {
  const id = ++t.seq;
  const mesaj = { id, method, params };
  if (sessionId) mesaj.sessionId = sessionId;
  return new Promise((res, rej) => {
    t.bekleyen.set(id, { res, rej });
    t.yaz(mesaj);
    setTimeout(() => {
      if (t.bekleyen.has(id)) {
        t.bekleyen.delete(id);
        rej(new Error(method + ' zaman aşımı'));
      }
    }, sure);
  });
}

function olayBekle(t, sessionId, ad, sure) {
  return new Promise((res, rej) => {
    const f = (m) => {
      if (m.method === ad && m.sessionId === sessionId) {
        t.olay.delete(f);
        res(m.params);
      }
    };
    t.olay.add(f);
    setTimeout(() => {
      t.olay.delete(f);
      rej(new Error(ad + ' gelmedi'));
    }, sure);
  });
}

function bostaKapat() {
  clearTimeout(bosZaman);
  bosZaman = setTimeout(() => {
    if (etkin === 0 && tarayici) {
      tarayici.proc.kill();
      tarayici = null;
    }
  }, 180000);
}

// Çerez/üyelik pencerelerini görüntüden gizler (tıklama yapmaz).
const GIZLE_CSS = `
[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],
[id*="gdpr" i],[class*="gdpr" i],[id*="onetrust" i],[class*="onetrust" i],
[aria-label*="cookie" i],[class*="CookieBanner" i],#usercentrics-root,#didomi-host
{ display:none !important; }
html,body{ overflow:visible !important; }
`;

/**
 * Bir adresin ekran görüntüsünü alır.
 * kesimler: [{ ad, boy|null(tam sayfa), maks }] — aynı sayfadan birden çok kesim.
 */
export async function ekranAl({
  url,
  en,
  boy = 900,
  olcek = 2,
  bekleMs = 2500,
  olc = true,
  maksBoy = 1800,
  gizle = false,
  kaydir = false,
  tamSayfaMaks = 0,
  profilDizini,
  once = null, // görüntüden önce sayfada çalışan ifade (sonucu döner; {rect} varsa kirp ile kesilir)
  kirp = false,
  sonra = null, // görüntüden sonra çalışan ifade (ör. carousel'i gezmek)
  goruntuYok = false,
}) {
  etkin++;
  clearTimeout(bosZaman);
  const t = await ac(profilDizini);
  let targetId;
  try {
    ({ targetId } = await gonder(t, 'Target.createTarget', { url: 'about:blank' }));
    const { sessionId } = await gonder(t, 'Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => gonder(t, m, p, sessionId);
    await s('Page.enable');
    await s('Network.enable');
    await s('Network.setUserAgentOverride', {
      userAgent: UA,
      acceptLanguage: 'tr-TR,tr;q=0.9,en;q=0.8',
      platform: 'MacIntel',
    });
    await s('Emulation.setDeviceMetricsOverride', {
      width: en,
      height: boy,
      deviceScaleFactor: olcek,
      mobile: false,
    });
    await s('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'light' }],
    });
    const yuklendi = olayBekle(t, sessionId, 'Page.loadEventFired', 25000);
    const gezinti = await s('Page.navigate', { url });
    if (gezinti.errorText) throw new Error('Sayfa açılamadı: ' + gezinti.errorText);
    await yuklendi.catch(() => {});
    if (gizle) {
      await s('Runtime.evaluate', {
        expression: `(()=>{const st=document.createElement('style');st.textContent=${JSON.stringify(GIZLE_CSS)};document.documentElement.appendChild(st)})()`,
      }).catch(() => {});
    }
    await bekle(bekleMs);
    if (kaydir) {
      await s('Runtime.evaluate', {
        expression: `(async()=>{const h=Math.min(document.documentElement.scrollHeight, ${tamSayfaMaks || 9000});for(let y=0;y<h;y+=700){scrollTo(0,y);await new Promise(r=>setTimeout(r,180))}scrollTo(0,0);await new Promise(r=>setTimeout(r,500))})()`,
        awaitPromise: true,
      }).catch(() => {});
    }
    await s('Runtime.evaluate', {
      expression: `new Promise(r=>{const g=[...document.images].filter(i=>!i.complete);if(!g.length)return r(1);let n=g.length;const d=()=>{if(--n<=0)r(1)};g.forEach(i=>{i.addEventListener('load',d,{once:true});i.addEventListener('error',d,{once:true})});setTimeout(()=>r(1),6000)})`,
      awaitPromise: true,
    }).catch(() => {});
    await bekle(400);

    const olcIfade =
      'Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)';
    let icerikBoy;
    if (olc) {
      // Gömme sayfaları çoğu zaman pencere boyunu doldurur; pencereyi küçültüp
      // gerçek içerik boyunu ölç, sonra pencereyi o boya ayarla.
      await s('Emulation.setDeviceMetricsOverride', { width: en, height: 120, deviceScaleFactor: olcek, mobile: false });
      await bekle(350);
      const { result } = await s('Runtime.evaluate', { expression: olcIfade, returnByValue: true });
      icerikBoy = Math.min(Math.max(Number(result?.value) || boy, 80), maksBoy);
      await s('Emulation.setDeviceMetricsOverride', { width: en, height: icerikBoy, deviceScaleFactor: olcek, mobile: false });
      await bekle(500);
    } else {
      const { result } = await s('Runtime.evaluate', { expression: olcIfade, returnByValue: true });
      icerikBoy = Number(result?.value) || boy;
    }
    const kartBoy = olc ? icerikBoy : boy;
    const degerlendir = async (ifade) => {
      try {
        const r = await s('Runtime.evaluate', { expression: ifade, awaitPromise: true, returnByValue: true });
        return r?.result?.value ?? null;
      } catch {
        return null;
      }
    };
    const sonuc = { en, boy: kartBoy, icerikBoy };
    if (once) sonuc.once = await degerlendir(once);
    if (!goruntuYok) {
      const r = sonuc.once?.rect;
      const kes = kirp && r && r.width > 40 && r.height > 40;
      const clip = kes
        ? { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, en), height: r.height, scale: 1 }
        : { x: 0, y: 0, width: en, height: kartBoy, scale: 1 };
      const kart = await s('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip, captureBeyondViewport: true });
      sonuc.kart = Buffer.from(kart.data, 'base64');
      if (kes) {
        sonuc.en = Math.round(clip.width);
        sonuc.boy = Math.round(clip.height);
        sonuc.kirpildi = true;
      }
    }
    if (sonra) sonuc.sonra = await degerlendir(sonra);
    if (tamSayfaMaks) {
      const tamBoy = Math.min(Math.max(icerikBoy, boy), tamSayfaMaks);
      const tam = await s('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 82,
        clip: { x: 0, y: 0, width: en, height: tamBoy, scale: 1 },
        captureBeyondViewport: true,
      });
      sonuc.tam = Buffer.from(tam.data, 'base64');
      sonuc.tamBoy = tamBoy;
    }
    return sonuc;
  } finally {
    if (targetId) gonder(t, 'Target.closeTarget', { targetId }, undefined, 5000).catch(() => {});
    etkin--;
    bostaKapat();
  }
}

export function kapat() {
  if (tarayici) tarayici.proc.kill();
}

/**
 * Yerel bir HTML dosyasını PDF'e basar (görseller dosyadan yüklenir, internete gidilmez).
 * Döner: PDF içeriği (Buffer).
 */
export async function pdfBas({ dosya, profilDizini, altBilgi = '' }) {
  etkin++;
  clearTimeout(bosZaman);
  const t = await ac(profilDizini);
  let targetId;
  try {
    ({ targetId } = await gonder(t, 'Target.createTarget', { url: 'about:blank' }));
    const { sessionId } = await gonder(t, 'Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p, sure) => gonder(t, m, p, sessionId, sure);
    await s('Page.enable');
    await s('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    const yuklendi = olayBekle(t, sessionId, 'Page.loadEventFired', 60000);
    const gezinti = await s('Page.navigate', { url: 'file://' + dosya });
    if (gezinti.errorText) throw new Error('PDF sayfası açılamadı: ' + gezinti.errorText);
    await yuklendi.catch(() => {});
    await s('Runtime.evaluate', {
      expression: `Promise.all([document.fonts ? document.fonts.ready : 1, ...[...document.images].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r}))]).then(()=>1)`,
      awaitPromise: true,
    }).catch(() => {});
    const kac = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const sonuc = await s('Page.printToPDF', {
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `<div style="width:100%;font:8px -apple-system,system-ui,sans-serif;color:#8d887e;padding:0 14mm;display:flex;justify-content:space-between"><span>${kac(altBilgi)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    }, 240000);
    return Buffer.from(sonuc.data, 'base64');
  } finally {
    if (targetId) gonder(t, 'Target.closeTarget', { targetId }, undefined, 5000).catch(() => {});
    etkin--;
    bostaKapat();
  }
}
