// Linkin türünü tanır, bilgisini toplar, önizlemesini hazırlar.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { writeFile, unlink } from 'node:fs/promises';
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { ekranAl, UA } from './yakala.js';

const calistir = promisify(execFile);

export const TURLER = ['video', 'gorsel', 'yazi', 'muzik', 'web', 'fikir', 'pdf'];

// ---------- Güvenlik: yerel ağ adreslerine gitme ----------
function ozelAdres(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
    );
  }
  const k = ip.toLowerCase();
  return k === '::1' || k.startsWith('fc') || k.startsWith('fd') || k.startsWith('fe80') || k === '::';
}

export async function guvenliMi(adres) {
  let u;
  try {
    u = new URL(adres);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return false;
  try {
    const kayitlar = await lookup(h, { all: true });
    return kayitlar.every((k) => !ozelAdres(k.address));
  } catch {
    return false;
  }
}

// ---------- Ağ yardımcıları ----------
async function getir(url, { ua = UA, sure = 15000, tur = 'text', maks = 4e6 } = {}) {
  if (!(await guvenliMi(url))) throw new Error('Bu adrese gidilmiyor');
  const res = await fetch(url, {
    headers: { 'user-agent': ua, 'accept-language': 'tr-TR,tr;q=0.9,en;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(sure),
  });
  if (!res.ok) throw new Error(`Sunucu ${res.status} döndü`);
  if (tur === 'json') return res.json();
  if (tur === 'buffer') {
    const b = Buffer.from(await res.arrayBuffer());
    if (b.length > maks) throw new Error('Dosya çok büyük');
    return { veri: b, tip: res.headers.get('content-type') || '', son: res.url };
  }
  const metin = await res.text();
  return { metin: metin.slice(0, maks), son: res.url, tip: res.headers.get('content-type') || '' };
}

async function kisaLinkCoz(url) {
  const kisa = /^(https?:\/\/)?(vm\.tiktok\.com|vt\.tiktok\.com|(www\.)?tiktok\.com\/t\/|pin\.it|t\.co|bit\.ly|youtu\.be\/.*si=|on\.soundcloud\.com|spotify\.link|l\.instagram\.com)/i;
  if (!kisa.test(url)) return url;
  try {
    if (!(await guvenliMi(url))) return url;
    const res = await fetch(url, {
      headers: { 'user-agent': UA },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    res.body?.cancel?.();
    return res.url || url;
  } catch {
    return url;
  }
}

function varlik(s) {
  if (!s) return s;
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function metaOku(html) {
  const sonuc = {};
  const re = /<meta\s+([^>]+?)\/?>/gi;
  let m;
  while ((m = re.exec(html))) {
    const ozellik = {};
    m[1].replace(/([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => {
      ozellik[k.toLowerCase()] = a ?? b;
    });
    const ad = (ozellik.property || ozellik.name || '').toLowerCase();
    if (ad && ozellik.content != null && !(ad in sonuc)) sonuc[ad] = varlik(ozellik.content);
  }
  const baslik = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  if (baslik) sonuc._title = varlik(baslik[1].trim());
  return sonuc;
}

async function sayfaBilgisi(url, ua) {
  try {
    const { metin, son } = await getir(url, { ua, maks: 1.5e6 });
    const m = metaOku(metin);
    let gorsel = m['og:image'] || m['twitter:image'] || m['twitter:image:src'];
    if (gorsel) {
      try {
        gorsel = new URL(gorsel, son).href;
      } catch {}
    }
    return {
      baslik: m['og:title'] || m['twitter:title'] || m._title || '',
      aciklama: m['og:description'] || m['twitter:description'] || m.description || '',
      gorsel,
      site: m['og:site_name'] || '',
      ogTur: m['og:type'] || '',
    };
  } catch {
    return {};
  }
}

// ---------- Instagram gömme sayfası incelemesi ----------
// Gömme sayfası istemcide çizilir; görünmez Chrome'da medya alanı, türü ve dosya adresleri okunur.
const IG_ONCE = `(async () => {
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 20 && !document.querySelector('.EmbeddedMedia, .EmbedSidecar, .EmbedVideo, video'); i++) await bekle(250);
  const enIyi = (img) => { if (!img) return null; const ss = img.getAttribute('srcset'); if (ss) { const p = ss.split(',').map((x) => x.trim().split(/\\s+/)).map(([u, w]) => [u, parseInt(w) || 0]).sort((a, b) => b[1] - a[1]); if (p[0] && p[0][0]) return p[0][0]; } return img.currentSrc || img.src || null; };
  const ileri = document.querySelector('button[aria-label="Next"], button[aria-label="İleri"], .coreSpriteRightChevron, [class*="RightChevron"]');
  const sidecar = document.querySelector('.EmbedSidecar, [class*="Sidecar"]');
  const video = !!document.querySelector('.EmbedVideo, .EmbeddedMedia video');
  const kap = document.querySelector('.EmbeddedMedia') || sidecar;
  const r = kap ? kap.getBoundingClientRect() : null;
  return {
    tip: sidecar || ileri ? 'carousel' : video ? 'video' : (document.querySelector('.EmbeddedMediaImage') ? 'gorsel' : null),
    poster: enIyi(document.querySelector('img.EmbeddedMediaImage')),
    rect: r ? { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height } : null,
  };
})()`;
const IG_MEDYA = `(async () => {
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  const enIyi = (img) => { const ss = img.getAttribute('srcset'); if (ss) { const p = ss.split(',').map((x) => x.trim().split(/\\s+/)).map(([u, w]) => [u, parseInt(w) || 0]).sort((a, b) => b[1] - a[1]); if (p[0] && p[0][0]) return p[0][0]; } return img.currentSrc || img.src; };
  const m = new Map();
  const topla = () => {
    document.querySelectorAll('.EmbeddedMedia video, .EmbedSidecar video, .Embed video').forEach((v) => {
      const s = v.currentSrc || v.src || v.querySelector('source')?.src;
      if (s && /^https:/.test(s)) m.set('v:' + s.split('?')[0], { tip: 'video', url: s });
    });
    document.querySelectorAll('img.EmbeddedMediaImage, .EmbeddedMedia img, .EmbedSidecar img, [class*="Sidecar"] img').forEach((i) => {
      const s = enIyi(i);
      if (s && /^https:/.test(s) && !/s150x150|profile_pic/i.test(s)) m.set('g:' + s.split('?')[0], { tip: 'gorsel', url: s });
    });
  };
  topla();
  for (let i = 0; i < 20; i++) {
    const b = document.querySelector('button[aria-label="Next"], button[aria-label="İleri"], .coreSpriteRightChevron, [class*="RightChevron"]');
    if (!b) break;
    (b.closest('button') || b).click();
    await bekle(800);
    topla();
  }
  return [...m.values()];
})()`;

export const PAYLASIMLAR = ['story', 'reels', 'post', 'carousel', 'yazi'];

// Linkten paylaşım biçimi tahmini (kesin bilgi önizleme sırasında gelir)
export function paylasimTahmin(t, url = '') {
  if (!t) return null;
  if (t.platform === 'instagram') return t.story ? 'story' : t.yol === 'reel' ? 'reels' : t.kod ? 'post' : null;
  if (t.platform === 'tiktok') return t.tur === 'gorsel' ? 'carousel' : t.kod ? 'reels' : null;
  if (t.platform === 'youtube') return t.dikey ? 'reels' : null;
  if (t.platform === 'x' || t.platform === 'threads' || t.platform === 'linkedin') return 'yazi';
  if (t.platform === 'pinterest') return 'post';
  if (t.platform === 'facebook' && /\/(reel|reels)\//.test(url)) return 'reels';
  return null;
}

// ---------- Platform tanıma ----------
export function tani(ham) {
  let u;
  try {
    u = new URL(ham);
  } catch {
    return null;
  }
  const h = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  const p = u.pathname;
  const uzanti = p.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1];

  if (h.endsWith('instagram.com')) {
    if (/^\/stories\//.test(p)) return { platform: 'instagram', tur: 'video', story: true };
    const m = p.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    if (m) return { platform: 'instagram', tur: m[1] === 'p' ? 'gorsel' : 'video', kod: m[2], yol: m[1] === 'p' ? 'p' : 'reel' };
    return { platform: 'instagram', tur: 'web' };
  }
  if (h.endsWith('tiktok.com')) {
    const m = p.match(/\/(video|photo)\/(\d+)/);
    if (m) return { platform: 'tiktok', tur: m[1] === 'photo' ? 'gorsel' : 'video', kod: m[2] };
    return { platform: 'tiktok', tur: 'web' };
  }
  if (h === 'youtu.be' || h.endsWith('youtube.com') || h === 'youtube-nocookie.com') {
    let kod = null;
    let dikey = false;
    if (h === 'youtu.be') kod = p.slice(1).split('/')[0];
    else if (u.searchParams.get('v')) kod = u.searchParams.get('v');
    else {
      const m = p.match(/^\/(shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/);
      if (m) {
        kod = m[2];
        dikey = m[1] === 'shorts';
      }
    }
    if (kod) return { platform: 'youtube', tur: h.startsWith('music.') ? 'muzik' : 'video', kod, dikey };
    return { platform: 'youtube', tur: 'web' };
  }
  if (h === 'x.com' || h === 'twitter.com' || h === 'fxtwitter.com' || h === 'vxtwitter.com') {
    const m = p.match(/\/status(?:es)?\/(\d+)/);
    if (m) return { platform: 'x', tur: 'yazi', kod: m[1] };
    return { platform: 'x', tur: 'web' };
  }
  if (h.endsWith('threads.net') || h.endsWith('threads.com')) {
    const m = p.match(/^\/(@[^/]+)\/post\/([A-Za-z0-9_-]+)/);
    if (m) return { platform: 'threads', tur: 'yazi', kullanici: m[1], kod: m[2] };
    return { platform: 'threads', tur: 'web' };
  }
  if (/(^|\.)pinterest\.[a-z.]+$/.test(h)) {
    const m = p.match(/\/pin\/(?:[^/]*--)?(\d+)/);
    if (m) return { platform: 'pinterest', tur: 'gorsel', kod: m[1] };
    return { platform: 'pinterest', tur: 'gorsel' };
  }
  if (h === 'open.spotify.com') {
    const m = p.match(/^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/);
    if (m) return { platform: 'spotify', tur: 'muzik', tip: m[1], kod: m[2] };
  }
  if (h.endsWith('soundcloud.com')) return { platform: 'soundcloud', tur: 'muzik' };
  if (h === 'music.apple.com') return { platform: 'applemusic', tur: 'muzik' };
  if (h.endsWith('vimeo.com')) {
    const m = p.match(/\/(\d{5,})/);
    if (m) return { platform: 'vimeo', tur: 'video', kod: m[1] };
  }
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'].includes(uzanti)) return { platform: 'gorsel', tur: 'gorsel' };
  if (['mp4', 'mov', 'webm', 'm4v'].includes(uzanti)) return { platform: 'dosya', tur: 'video' };
  if (['mp3', 'wav', 'm4a', 'ogg'].includes(uzanti)) return { platform: 'dosya', tur: 'muzik' };
  if (h.endsWith('behance.net') || h.endsWith('dribbble.com') || h.endsWith('unsplash.com') || h === 'are.na')
    return { platform: 'web', tur: 'gorsel' };
  if (h.endsWith('linkedin.com')) return { platform: 'linkedin', tur: 'yazi' };
  if (h.endsWith('facebook.com') || h === 'fb.watch') return { platform: 'facebook', tur: 'web' };
  return { platform: 'web', tur: 'web' };
}

// ---------- yt-dlp ile bilgi (yalnız bilgi, video indirmez) ----------
// Apple Silicon (/opt/homebrew) ve Intel (/usr/local) Homebrew konumları, yoksa PATH.
const YTDLP = ['/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp'].find((y) => existsSync(y)) || 'yt-dlp';
const FFMPEG_DIZIN = ['/opt/homebrew/bin', '/usr/local/bin'].find((d) => existsSync(d + '/ffmpeg')) || '/opt/homebrew/bin';
export async function ytdlpBilgi(url) {
  try {
    const { stdout } = await calistir(
      YTDLP,
      ['--skip-download', '--no-playlist', '--no-warnings', '--socket-timeout', '20', '-j', url],
      { timeout: 60000, maxBuffer: 30e6 },
    );
    const d = JSON.parse(stdout.trim().split('\n').pop());
    const kapaklar = d.thumbnails || [];
    const sec = kapaklar.find((k) => k.id === 'originCover') || kapaklar.find((k) => k.id === 'cover') || kapaklar[kapaklar.length - 1];
    return {
      baslik: varlik(d.description || d.title || ''),
      yazar: varlik(d.uploader || d.channel || d.uploader_id || ''),
      kapak: sec?.url || d.thumbnail || null,
      en: d.width,
      boy: d.height,
      video: !!(d.duration || (d.vcodec && d.vcodec !== 'none')),
    };
  } catch {
    return null;
  }
}

// ---------- Görsel dosya yardımcıları ----------
async function boyutOku(dosya) {
  try {
    const { stdout } = await calistir('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', dosya]);
    const en = Number(stdout.match(/pixelWidth:\s*(\d+)/)?.[1]);
    const boy = Number(stdout.match(/pixelHeight:\s*(\d+)/)?.[1]);
    if (en && boy) return { en, boy };
  } catch {}
  return null;
}

async function gorselIndir(url, hedefKok, ua) {
  const { veri, tip } = await getir(url, { tur: 'buffer', ua, maks: 25e6 });
  if (!/^image\//.test(tip) && !/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url)) throw new Error('Görsel değil');
  const uz = tip.includes('png') ? 'png' : tip.includes('webp') ? 'webp' : tip.includes('gif') ? 'gif' : tip.includes('avif') ? 'avif' : 'jpg';
  const dosya = `${hedefKok}.${uz}`;
  await writeFile(dosya, veri);
  const b = await boyutOku(dosya);
  return { dosya, ...(b || { en: 1000, boy: 1000 }) };
}

// ---------- Ana iş: önizleme hazırla ----------
/**
 * @returns {{ son, platform, tur, baslik, yazar, aciklama, kart:{dosya,en,boy}, tam?, gomme? }}
 */
export async function hazirla(hamUrl, { medyaDizini, id, profilDizini }) {
  const son = await kisaLinkCoz(hamUrl.trim());
  if (!(await guvenliMi(son))) throw new Error('Bu adres açılamıyor (yerel ağ ya da geçersiz)');
  const t = tani(son) || { platform: 'web', tur: 'web' };
  const kok = path.join(medyaDizini, id);
  const sonuc = { son, platform: t.platform, tur: t.tur, paylasim: paylasimTahmin(t, son), baslik: '', yazar: '', aciklama: '' };

  const ekran = async (secenek, ad = 'kart') => {
    const r = await ekranAl({ profilDizini, ...secenek });
    const dosya = `${kok}-${ad}.jpg`;
    await writeFile(dosya, r.kart);
    const cikti = { dosya, en: r.en, boy: r.boy };
    if (r.tam) {
      const tamDosya = `${kok}-tam.jpg`;
      await writeFile(tamDosya, r.tam);
      cikti.tam = { dosya: tamDosya, en: r.en, boy: r.tamBoy };
    }
    return cikti;
  };
  const yedekGorsel = async (url, ua) => {
    if (!url) return null;
    try {
      return await gorselIndir(url, `${kok}-kapak`, ua);
    } catch {
      return null;
    }
  };

  switch (t.platform) {
    case 'instagram': {
      if (!t.kod) break;
      const gommeSrc = `https://www.instagram.com/${t.yol}/${t.kod}/embed/captioned/`;
      const bilgi = await sayfaBilgisi(`https://www.instagram.com/${t.yol}/${t.kod}/`, 'facebookexternalhit/1.1');
      const ac = bilgi.aciklama || '';
      sonuc.yazar = ac.match(/-\s*([A-Za-z0-9._]+)\s*(?:,|on\b|tarihinde)/)?.[1] || '';
      sonuc.baslik = ac.match(/:\s*["“]([\s\S]*?)["”]\s*\.?\s*$/)?.[1] || (bilgi.baslik || '').replace(/^.*?Instagram:\s*/, '').replace(/^["“]|["”]$/g, '') || ac;
      try {
        // Yalnız medya alanı: gönderi başlığı, yazı ve yorumlar karta girmez.
        const r = await ekranAl({ profilDizini, url: gommeSrc, en: 540, boy: 900, olcek: 2, bekleMs: 3000, maksBoy: 1500, once: IG_ONCE, kirp: true });
        const i = r.once || {};
        sonuc.gomme = { src: gommeSrc, en: 540, boy: r.icerikBoy || 900 };
        if (i.tip === 'video') sonuc.tur = 'video';
        else if (i.tip === 'gorsel' || i.tip === 'carousel') sonuc.tur = 'gorsel';
        sonuc.paylasim = i.tip === 'carousel' ? 'carousel' : i.tip === 'video' ? 'reels' : i.tip === 'gorsel' ? 'post' : paylasimTahmin(t);
        // Kapak: Instagram'ın kendi oynat simgesi olmadan, tam çözünürlüklü kapak görseli; olmazsa kesilmiş görüntü
        const kapak = i.poster ? await yedekGorsel(i.poster) : null;
        if (kapak) sonuc.kart = kapak;
        else {
          const dosya = `${kok}-kart.jpg`;
          await writeFile(dosya, r.kart);
          sonuc.kart = { dosya, en: r.en, boy: r.boy };
        }
      } catch (e) {
        sonuc.kart = await yedekGorsel(bilgi.gorsel, 'facebookexternalhit/1.1');
        if (!sonuc.kart) throw e;
        sonuc.gomme = { src: gommeSrc, en: 540, boy: 760 };
      }
      return sonuc;
    }
    case 'tiktok': {
      if (!t.kod) break;
      const b = await ytdlpBilgi(son);
      sonuc.baslik = b?.baslik || '';
      sonuc.yazar = b?.yazar || '';
      if (b?.kapak) sonuc.kart = await yedekGorsel(b.kapak);
      if (!sonuc.kart) {
        const bilgi = await sayfaBilgisi(son, 'facebookexternalhit/1.1');
        sonuc.baslik ||= bilgi.aciklama || '';
        sonuc.kart = await yedekGorsel(bilgi.gorsel);
      }
      if (!sonuc.kart) throw new Error('TikTok önizlemesi alınamadı');
      sonuc.gomme = { src: `https://www.tiktok.com/player/v1/${t.kod}?description=1&music_info=1&rel=0`, en: 340, boy: 604 };
      return sonuc;
    }
    case 'youtube': {
      if (!t.kod) break;
      let o = {};
      try {
        o = await getir(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${t.kod}`)}`, { tur: 'json' });
      } catch {}
      sonuc.baslik = o.title || '';
      sonuc.yazar = o.author_name || '';
      const adaylar = t.dikey
        ? [`https://i.ytimg.com/vi/${t.kod}/oar2.jpg`, `https://i.ytimg.com/vi/${t.kod}/hq720.jpg`, `https://i.ytimg.com/vi/${t.kod}/hqdefault.jpg`]
        : [`https://i.ytimg.com/vi/${t.kod}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${t.kod}/hq720.jpg`, `https://i.ytimg.com/vi/${t.kod}/hqdefault.jpg`];
      for (const a of adaylar) {
        const g = await yedekGorsel(a);
        // YouTube'un "görsel yok" yer tutucusu 120x90 gelir.
        if (g && g.en > 200) {
          sonuc.kart = g;
          break;
        }
      }
      if (!sonuc.kart) throw new Error('YouTube kapağı alınamadı');
      sonuc.gomme = t.dikey
        ? { src: `https://www.youtube-nocookie.com/embed/${t.kod}?rel=0`, en: 340, boy: 604 }
        : { src: `https://www.youtube-nocookie.com/embed/${t.kod}?rel=0`, en: 800, boy: 450 };
      return sonuc;
    }
    case 'vimeo': {
      let o = {};
      try {
        o = await getir(`https://vimeo.com/api/oembed.json?width=1280&url=${encodeURIComponent(son)}`, { tur: 'json' });
      } catch {}
      sonuc.baslik = o.title || '';
      sonuc.yazar = o.author_name || '';
      sonuc.kart = await yedekGorsel(o.thumbnail_url_with_play_button ? o.thumbnail_url : o.thumbnail_url);
      if (!sonuc.kart) break;
      const oran = o.width && o.height ? o.height / o.width : 9 / 16;
      sonuc.gomme = { src: `https://player.vimeo.com/video/${t.kod}?dnt=1`, en: 800, boy: Math.round(800 * oran) };
      return sonuc;
    }
    case 'x': {
      if (!t.kod) break;
      let o = {};
      try {
        o = await getir(`https://publish.twitter.com/oembed?omit_script=1&dnt=1&url=${encodeURIComponent(`https://twitter.com/i/status/${t.kod}`)}`, { tur: 'json' });
      } catch {}
      sonuc.yazar = o.author_name || '';
      sonuc.baslik = varlik((o.html || '').replace(/<a [^>]*>pic\.twitter[^<]*<\/a>/g, '').match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1]?.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '') || '');
      const src = `https://platform.twitter.com/embed/Tweet.html?id=${t.kod}&dnt=true&theme=light&lang=tr`;
      sonuc.kart = await ekran({ url: src, en: 550, boy: 700, olcek: 2, bekleMs: 4000, maksBoy: 1400 });
      sonuc.gomme = { src, en: 550, boy: sonuc.kart.boy };
      return sonuc;
    }
    case 'threads': {
      if (!t.kod) break;
      const src = `https://www.threads.net/${t.kullanici}/post/${t.kod}/embed`;
      sonuc.yazar = t.kullanici;
      const bilgi = await sayfaBilgisi(son, 'facebookexternalhit/1.1');
      sonuc.baslik = bilgi.aciklama || '';
      sonuc.kart = await ekran({ url: src, en: 540, boy: 700, olcek: 2, bekleMs: 3500, maksBoy: 1400 });
      sonuc.gomme = { src, en: 540, boy: sonuc.kart.boy };
      return sonuc;
    }
    case 'pinterest': {
      if (!t.kod) break;
      let gorsel;
      try {
        const j = await getir(`https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${t.kod}`, { tur: 'json' });
        const pin = j?.data?.[0];
        gorsel = pin?.images?.orig?.url || pin?.images?.['736x']?.url || pin?.images?.['564x']?.url;
        sonuc.baslik = pin?.title || pin?.description || '';
        sonuc.yazar = pin?.pinner?.full_name || '';
        if (pin?.is_video) {
          sonuc.tur = 'video';
          sonuc.paylasim = 'reels';
        }
      } catch {}
      if (!gorsel) gorsel = (await sayfaBilgisi(son)).gorsel;
      // Pinterest'in bilgi servisi video pinlerini her zaman bildirmiyor; yt-dlp ile doğrula.
      if (sonuc.tur !== 'video') {
        const y = await ytdlpBilgi(son);
        if (y?.video) {
          sonuc.tur = 'video';
          sonuc.paylasim = 'reels';
          if (!gorsel) gorsel = y.kapak;
        }
      }
      sonuc.kart = await yedekGorsel(gorsel);
      if (!sonuc.kart) break;
      sonuc.gomme = { src: `https://assets.pinterest.com/ext/embed.html?id=${t.kod}`, en: 345, boy: Math.min(900, Math.round(345 * (sonuc.kart.boy / sonuc.kart.en)) + 120) };
      return sonuc;
    }
    case 'spotify': {
      let o = {};
      try {
        o = await getir(`https://open.spotify.com/oembed?url=${encodeURIComponent(son)}`, { tur: 'json' });
      } catch {}
      sonuc.baslik = o.title || '';
      sonuc.yazar = 'Spotify';
      // Spotify oynatıcısı görünmez tarayıcıda açılmıyor; kapak görseli kullanılır.
      sonuc.kart = await yedekGorsel(o.thumbnail_url);
      if (!sonuc.kart) break;
      const yukseklik = ['track', 'episode'].includes(t.tip) ? 152 : 352;
      sonuc.gomme = { src: `https://open.spotify.com/embed/${t.tip}/${t.kod}?utm_source=generator`, en: 520, boy: yukseklik };
      return sonuc;
    }
    case 'soundcloud': {
      const o = await getir(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(son)}`, { tur: 'json' });
      sonuc.baslik = o.title || '';
      sonuc.yazar = o.author_name || '';
      const src = (o.html || '').match(/src="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&');
      if (!src) break;
      const tekParca = !/sets\//.test(son);
      const yukseklik = tekParca ? 166 : 360;
      const gs = src.replace(/visual=true/, 'visual=false');
      sonuc.kart = await ekran({ url: gs, en: 520, boy: yukseklik, olcek: 2, bekleMs: 4000, olc: false });
      sonuc.gomme = { src: gs, en: 520, boy: yukseklik };
      return sonuc;
    }
    case 'applemusic': {
      const src = son.replace('://music.apple.com', '://embed.music.apple.com');
      const tekParca = /[?&]i=\d+/.test(son) || /\/song\//.test(son);
      const yukseklik = tekParca ? 175 : 450;
      const bilgi = await sayfaBilgisi(son);
      sonuc.baslik = bilgi.baslik || '';
      sonuc.kart = await ekran({ url: src, en: 520, boy: yukseklik, olcek: 2, bekleMs: 4000, olc: false });
      sonuc.gomme = { src, en: 520, boy: yukseklik };
      return sonuc;
    }
    case 'gorsel': {
      sonuc.kart = await gorselIndir(son, `${kok}-kapak`);
      sonuc.baslik = decodeURIComponent(new URL(son).pathname.split('/').pop() || '');
      return sonuc;
    }
    case 'dosya': {
      sonuc.baslik = decodeURIComponent(new URL(son).pathname.split('/').pop() || '');
      if (sonuc.tur === 'video') {
        const dosya = `${kok}-kart.jpg`;
        await calistir('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1', '-i', son, '-frames:v', '1', '-q:v', '3', dosya], { timeout: 40000 });
        const b = await boyutOku(dosya);
        sonuc.kart = { dosya, ...(b || { en: 1080, boy: 1920 }) };
        sonuc.gomme = { video: son, en: Math.min(540, b?.en || 540), boy: Math.round(Math.min(540, b?.en || 540) * ((b?.boy || 16) / (b?.en || 9))) };
      } else {
        sonuc.gomme = { ses: son, en: 520, boy: 60 };
      }
      return sonuc;
    }
  }

  // Genel web sayfası (ya da tanınan platformun tanınmayan sayfası)
  const bilgi = await sayfaBilgisi(son);
  sonuc.baslik = bilgi.baslik || '';
  sonuc.aciklama = bilgi.aciklama || '';
  sonuc.yazar = bilgi.site || new URL(son).hostname.replace(/^www\./, '');
  try {
    const r = await ekran({ url: son, en: 1440, boy: 900, olcek: 1, bekleMs: 3000, olc: false, gizle: true, kaydir: true, tamSayfaMaks: 9000 });
    sonuc.kart = r;
    if (r.tam) sonuc.tam = r.tam;
  } catch (e) {
    sonuc.kart = await yedekGorsel(bilgi.gorsel);
    if (!sonuc.kart) throw e;
  }
  return sonuc;
}

export async function dosyaSil(dosya) {
  try {
    await unlink(dosya);
  } catch {}
}


// ---------- İndirme (tek tık) ----------
// Görsel ve videoları data/indirilen/<öğe>/ içine indirir; birden çok dosya ise zip yapar.
async function dosyaIndir(url, hedefKok) {
  const { veri, tip } = await getir(url, { tur: 'buffer', maks: 600e6, sure: 120000 });
  const uz = /mp4|video/.test(tip) ? 'mp4' : /png/.test(tip) ? 'png' : /webp/.test(tip) ? 'webp' : /gif/.test(tip) ? 'gif' : 'jpg';
  const dosya = `${hedefKok}.${uz}`;
  await writeFile(dosya, veri);
  return dosya;
}

async function ytdlpIndir(url, dizin, ad) {
  await calistir(
    YTDLP,
    ['--no-playlist', '--no-warnings', '--socket-timeout', '30', '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b',
      '--merge-output-format', 'mp4', '--ffmpeg-location', FFMPEG_DIZIN, '-o', path.join(dizin, `${ad}.%(ext)s`), url],
    { timeout: 600000, maxBuffer: 20e6 },
  );
}

export async function indir(o, { dizin, medyaDizini, profilDizini }) {
  const { mkdir, readdir, rm } = await import('node:fs/promises');
  await rm(dizin, { recursive: true, force: true });
  await mkdir(dizin, { recursive: true });
  const ad = (o.yazar || o.platform || 'havuz').replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 40) + '-' + o.id.slice(0, 6);
  const t = tani(o.son || o.url) || {};
  const url = o.son || o.url;

  if (o.platform === 'instagram' && t.kod) {
    const r = await ekranAl({
      profilDizini, url: `https://www.instagram.com/${t.yol}/${t.kod}/embed/captioned/`, en: 540, boy: 900, olcek: 1,
      bekleMs: 2500, olc: false, once: IG_ONCE, sonra: IG_MEDYA, goruntuYok: true,
    });
    let medya = r.sonra || [];
    const videolar = medya.filter((m) => m.tip === 'video');
    const tip = r.once?.tip;
    if (tip === 'video') medya = videolar.length ? videolar.slice(0, 1) : [];
    let n = 0;
    for (const m of medya.slice(0, 20)) {
      n++;
      try {
        await dosyaIndir(m.url, path.join(dizin, medya.length > 1 ? `${ad}-${String(n).padStart(2, '0')}` : ad));
      } catch {}
    }
    if (!(await readdir(dizin)).length) await ytdlpIndir(url, dizin, ad).catch(() => {});
  } else if (o.platform === 'pinterest' && o.tur !== 'video' && o.kart) {
    const { copyFile } = await import('node:fs/promises');
    await copyFile(path.join(medyaDizini, o.kart.dosya), path.join(dizin, ad + path.extname(o.kart.dosya)));
  } else if (o.platform === 'gorsel') {
    await dosyaIndir(url, path.join(dizin, ad));
  } else if (o.platform === 'dosya' && o.tur === 'video') {
    await dosyaIndir(url, path.join(dizin, ad));
  } else if (url && o.tur !== 'web') {
    await ytdlpIndir(url, dizin, ad).catch(() => {});
  }

  // Video bulunamadıysa (yazı gönderisi, site…) kayıtlı görüntü indirilir.
  if (!(await readdir(dizin)).length) {
    const { copyFile } = await import('node:fs/promises');
    const kaynak = o.tam || o.kart;
    if (!kaynak) throw new Error('İndirilecek görsel ya da video bulunamadı');
    await copyFile(path.join(medyaDizini, kaynak.dosya), path.join(dizin, ad + path.extname(kaynak.dosya)));
  }
  const dosyalar = (await readdir(dizin)).filter((f) => !f.startsWith('.') && !f.endsWith('.part') && !f.endsWith('.zip'));
  if (dosyalar.length > 1) {
    await calistir('/usr/bin/zip', ['-j', '-q', path.join(dizin, `${ad}.zip`), ...dosyalar.map((f) => path.join(dizin, f))]);
    return { dosya: `${ad}.zip`, adet: dosyalar.length };
  }
  return { dosya: dosyalar[0], adet: 1 };
}
