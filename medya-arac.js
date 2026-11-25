// Yüklenen dosyalar için ortak araçlar: tür tanıma, ölçü/süre/sayfa okuma, küçük önizleme görseli, aralıklı (Range) gönderim.
// Pano (yüklenen referanslar), Marka Kasası ve Paylaşım Masası aynı kuralları kullanır.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, createReadStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import path from 'node:path';

const calistir = promisify(execFile);
const arac = (ad) => ['/opt/homebrew/bin/' + ad, '/usr/local/bin/' + ad].find((y) => existsSync(y)) || ad;
const FFMPEG = arac('ffmpeg');
const FFPROBE = arac('ffprobe');

// Uzantı → [tip, içerik türü]. Tarayıcı HEIC ve bazı MOV/ses dosyalarında türü boş gönderir; uzantı esastır.
export const UZANTI = {
  '.jpg': ['gorsel', 'image/jpeg'], '.jpeg': ['gorsel', 'image/jpeg'], '.png': ['gorsel', 'image/png'], '.webp': ['gorsel', 'image/webp'],
  '.gif': ['gorsel', 'image/gif'], '.avif': ['gorsel', 'image/avif'], '.heic': ['gorsel', 'image/heic'], '.heif': ['gorsel', 'image/heif'],
  '.mp4': ['video', 'video/mp4'], '.mov': ['video', 'video/quicktime'], '.m4v': ['video', 'video/x-m4v'], '.webm': ['video', 'video/webm'],
  '.mp3': ['ses', 'audio/mpeg'], '.m4a': ['ses', 'audio/mp4'], '.aac': ['ses', 'audio/aac'], '.wav': ['ses', 'audio/wav'],
  '.aif': ['ses', 'audio/aiff'], '.aiff': ['ses', 'audio/aiff'], '.ogg': ['ses', 'audio/ogg'], '.opus': ['ses', 'audio/ogg'], '.flac': ['ses', 'audio/flac'],
  '.pdf': ['pdf', 'application/pdf'],
};
export const TARAYICI_ACAMAZ = new Set(['.heic', '.heif']);
export const TUR_HATASI = 'yalnız görsel (JPG, PNG, WEBP, GIF, HEIC), video (MP4, MOV, M4V, WEBM), ses (MP3, M4A, WAV, AIFF, AAC, OGG, FLAC) ya da PDF eklenir';
export const turBul = (ad) => {
  const uz = path.extname(String(ad || '')).toLowerCase();
  const t = UZANTI[uz];
  return t ? { uz: uz === '.jpeg' ? '.jpg' : uz, tip: t[0], mime: t[1] } : null;
};

// PDF sayfa sayısı: sayfa nesneleri sayılır (çok büyük dosyada atlanır).
async function pdfSayfa(dosya) {
  const st = await stat(dosya);
  if (st.size > 150 * 1024 ** 2) return null;
  const f = await open(dosya, 'r');
  try {
    const { buffer } = await f.read(Buffer.alloc(st.size), 0, st.size, 0);
    const n = (buffer.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    return n || null;
  } finally {
    await f.close();
  }
}

// Ölçü, süre, sayfa ve küçük görsel. Hata olursa alanlar boş kalır; dosya yine eklenir.
// kucuk: ızgara görseli (jpg) · buyuk: tarayıcının açamadığı görseller (HEIC) için büyük jpg kopya
export async function onizlemeUret({ kaynak, tip, kucuk, buyuk, ad = '' }) {
  const s = { en: null, boy: null, sure: null, sayfa: null, kucuk: false, buyuk: false };
  try {
    if (tip === 'gorsel') {
      const { stdout } = await calistir('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', kaynak], { timeout: 30000 });
      s.en = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]) || null;
      s.boy = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]) || null;
      await calistir('/usr/bin/sips', ['-Z', '900', '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', kaynak, '--out', kucuk], { timeout: 60000 });
      s.kucuk = existsSync(kucuk);
      if (buyuk && TARAYICI_ACAMAZ.has(path.extname(kaynak).toLowerCase())) {
        await calistir('/usr/bin/sips', ['-Z', '2600', '-s', 'format', 'jpeg', '-s', 'formatOptions', '88', kaynak, '--out', buyuk], { timeout: 60000 });
        s.buyuk = existsSync(buyuk);
      }
    } else if (tip === 'video') {
      const { stdout } = await calistir(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation:format=duration', '-of', 'json', kaynak], { timeout: 30000 });
      const j = JSON.parse(stdout);
      const v = j.streams?.[0] || {};
      const donuk = Math.abs(Number(v.side_data_list?.find((x) => 'rotation' in x)?.rotation || 0)) === 90;
      s.en = (donuk ? v.height : v.width) || null;
      s.boy = (donuk ? v.width : v.height) || null;
      s.sure = Number(j.format?.duration) || null;
      await calistir(FFMPEG, ['-y', '-v', 'error', '-ss', s.sure && s.sure > 2 ? '1' : '0', '-i', kaynak, '-frames:v', '1', '-vf', 'scale=900:900:force_original_aspect_ratio=decrease', '-q:v', '4', kucuk], { timeout: 60000 });
      s.kucuk = existsSync(kucuk);
    } else if (tip === 'ses') {
      const { stdout } = await calistir(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', kaynak], { timeout: 30000 });
      s.sure = Number(JSON.parse(stdout).format?.duration) || null;
      // Dosyada kapak görseli varsa o; yoksa ses dalgası.
      await calistir(FFMPEG, ['-y', '-v', 'error', '-i', kaynak, '-an', '-frames:v', '1', '-vf', 'scale=900:900:force_original_aspect_ratio=decrease', '-q:v', '4', kucuk], { timeout: 30000 }).catch(() => {});
      if (!existsSync(kucuk)) {
        await calistir(FFMPEG, ['-y', '-v', 'error', '-i', kaynak, '-f', 'lavfi', '-i', 'color=c=0x1b1a17:s=900x600',
          '-filter_complex', '[0:a]aformat=channel_layouts=mono,showwavespic=s=820x260:colors=0xecebe6:scale=sqrt[w];[1:v][w]overlay=40:170:format=auto',
          '-frames:v', '1', '-q:v', '3', kucuk], { timeout: 120000 });
      }
      s.kucuk = existsSync(kucuk);
      if (s.kucuk) {
        const { stdout: o } = await calistir('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', kucuk], { timeout: 30000 });
        s.en = Number(/pixelWidth: (\d+)/.exec(o)?.[1]) || null;
        s.boy = Number(/pixelHeight: (\d+)/.exec(o)?.[1]) || null;
      }
    } else if (tip === 'pdf') {
      s.sayfa = await pdfSayfa(kaynak).catch(() => null);
      // sips PDF'in ilk sayfasını görsele çevirir.
      await calistir('/usr/bin/sips', ['-Z', '900', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', kaynak, '--out', kucuk], { timeout: 60000 });
      s.kucuk = existsSync(kucuk);
      if (s.kucuk) {
        const { stdout: o } = await calistir('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', kucuk], { timeout: 30000 });
        s.en = Number(/pixelWidth: (\d+)/.exec(o)?.[1]) || null;
        s.boy = Number(/pixelHeight: (\d+)/.exec(o)?.[1]) || null;
      }
    }
  } catch (e) {
    console.error('Önizleme üretilemedi:', ad || path.basename(kaynak), String(e.message || e).slice(0, 160));
  }
  return s;
}

// Aralıklı gönderim: video/ses ileri sarılabilsin. indirAd verilirse "indir" olarak gider; PDF tarayıcıda açılır.
export async function dosyaAkit(req, res, tam, { indirAd = null, json }) {
  let st;
  try {
    st = await stat(tam);
    if (!st.isFile()) throw 0;
  } catch {
    return json(res, 404, { hata: 'Bulunamadı' });
  }
  const tip = UZANTI[path.extname(tam).toLowerCase()]?.[1] || (tam.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream');
  const ek = { 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600' };
  if (indirAd) {
    const ad = indirAd.replace(/[\\/\u0000-\u001f]/g, '') || path.basename(tam);
    ek['content-disposition'] = `attachment; filename="${ad.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(ad)}`;
  }
  const aralik = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (aralik && (aralik[1] || aralik[2])) {
    let bas = aralik[1] ? Number(aralik[1]) : st.size - Number(aralik[2]);
    let son = aralik[1] && aralik[2] ? Number(aralik[2]) : st.size - 1;
    bas = Math.max(0, bas);
    son = Math.min(son, st.size - 1);
    if (bas > son) {
      res.writeHead(416, { 'content-range': `bytes */${st.size}` });
      return res.end();
    }
    res.writeHead(206, { ...ek, 'content-type': tip, 'content-length': son - bas + 1, 'content-range': `bytes ${bas}-${son}/${st.size}` });
    return createReadStream(tam, { start: bas, end: son }).pipe(res);
  }
  res.writeHead(200, { ...ek, 'content-type': tip, 'content-length': st.size });
  return createReadStream(tam).pipe(res);
}
