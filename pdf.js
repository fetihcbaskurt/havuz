// Havuz › PDF: seçilen referanslardan gönderilebilir bir PDF hazırlar.
// Her referans: önce görsel, altında başlık, link ve notlar. Görseller küçültülüp yerelden basılır.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, rm, stat, readdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pdfBas } from './yakala.js';
import { coz } from './metin.js';

const calistir = promisify(execFile);
const kac = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const guvenliLink = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
const tarihUzun = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const tarihKisa = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });

const PLATFORM_ADI = {
  yuklenen: 'Yüklenen dosya',
  instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', x: 'X', threads: 'Threads', pinterest: 'Pinterest', spotify: 'Spotify',
  soundcloud: 'SoundCloud', applemusic: 'Apple Music', vimeo: 'Vimeo', linkedin: 'LinkedIn', facebook: 'Facebook', web: 'Web', gorsel: 'Görsel', video: 'Video',
};
const TUR_ADI = { video: 'Video', gorsel: 'Görsel', yazi: 'Yazı', muzik: 'Ses', web: 'Web', fikir: 'Fikir', pdf: 'PDF' };
const PAYLASIM_ADI = { reels: 'Reels', post: 'Post', carousel: 'Carousel', story: 'Story', yazi: 'Yazı' };
const alanAdi = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** Görseli PDF için küçültür (A4 genişliğinde ~160 dpi; e-postaya sığsın diye). Olmazsa aslını kullanır. */
async function kucult(kaynak, hedef, enCok = 1100) {
  try {
    await calistir('/usr/bin/sips', ['-Z', String(enCok), '-s', 'format', 'jpeg', '-s', 'formatOptions', '72', kaynak, '--out', hedef], { timeout: 30000 });
    return existsSync(hedef) ? hedef : kaynak;
  } catch {
    return kaynak;
  }
}

function ogeHtml(oHam, i, { gorsel, notlar, link, aciklama, projeAdi }) {
  const o = { ...oHam, baslik: coz(oHam.baslik), yazar: coz(oHam.yazar), aciklama: coz(oHam.aciklama) };
  const url = guvenliLink(o.url || o.bagliUrl);
  const kaynak = [PLATFORM_ADI[o.platform] || (o.url ? alanAdi(o.url) : 'Fikir'), o.yazar].filter(Boolean).join(' · ');
  const etiket = [PAYLASIM_ADI[o.paylasim] || (o.tur && o.tur !== 'web' ? TUR_ADI[o.tur] : ''), ...(o.projeler || []).map(projeAdi).filter(Boolean)].filter(Boolean);
  const baslik = o.tur === 'fikir' && !o.url ? '' : o.baslik;
  const notListe = notlar ? (o.notlar || []).filter((n) => n.metin?.trim()) : [];
  const govde = !gorsel && o.tur === 'fikir' ? `<div class="fikir">${kac(o.metin)}</div>` : '';
  const medya = gorsel
    ? `<figure class="medya${o.kart && o.kart.boy / o.kart.en > 1.15 ? ' dikey' : ''}"><img src="${kac('file://' + gorsel)}" alt="">${o.tur === 'video' ? '<span class="isaret">Video</span>' : ''}</figure>`
    : o.tur === 'fikir' ? '' : `<div class="medya-yok">Görsel yok</div>`;
  return `<article class="oge">
    <header class="oge-ust"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="kaynak">${kac(kaynak)}</span>${etiket.length ? `<span class="etiket">${kac(etiket.join(' · '))}</span>` : ''}</header>
    ${medya}${govde}
    <div class="bilgi">
      ${baslik ? `<h2>${kac(baslik.slice(0, 300))}</h2>` : ''}
      ${link && url ? `<p class="link"><a href="${kac(url)}">${kac(url.length > 110 ? url.slice(0, 107) + '…' : url)}</a></p>` : ''}
      ${aciklama && o.aciklama && o.aciklama !== o.baslik ? `<p class="aciklama">${kac(o.aciklama.slice(0, 600))}</p>` : ''}
      ${o.tur === 'fikir' && o.url == null && gorsel && o.metin ? `<p class="aciklama">${kac(o.metin)}</p>` : ''}
      ${notListe.length ? `<div class="notlar"><div class="notlar-baslik">Notlar</div>${notListe.map((n) => `<p>${kac(n.metin)}${n.zaman ? `<span class="tarih">${tarihKisa.format(new Date(n.zaman))}</span>` : ''}</p>`).join('')}</div>` : ''}
    </div>
  </article>`;
}

const STIL = `
@page { size: A4; margin: 16mm 18mm 14mm; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; color: #1b1a17; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 10.5pt/1.5 -apple-system, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif; }
a { color: inherit; }
.kapak { height: 266mm; padding: 18mm 4mm 0; display: flex; flex-direction: column; break-after: page; }
.kapak .ust { font-size: 9pt; color: #8d887e; letter-spacing: .02em; }
.kapak h1 { font: 700 34pt/1.05 -apple-system, "SF Pro Display", system-ui, sans-serif; letter-spacing: -0.03em; margin: 18mm 0 6mm; max-width: 150mm; text-wrap: balance; }
.kapak .ozet { font-size: 11pt; color: #66625a; }
.kapak .mesaj { margin-top: 14mm; max-width: 140mm; font-size: 12pt; line-height: 1.6; white-space: pre-wrap; border-top: 1px solid #e2ddd2; padding-top: 8mm; }
.kapak .icindekiler { margin-top: auto; border-top: 1px solid #e2ddd2; padding-top: 6mm; columns: 2; column-gap: 10mm; font-size: 8.5pt; color: #66625a; }
.kapak .icindekiler div { break-inside: avoid; padding: 1mm 0; display: flex; gap: 3mm; }
.kapak .icindekiler b { color: #1b1a17; font-weight: 600; font-variant-numeric: tabular-nums; }
.sayfa { padding: 0; }
.oge { break-inside: avoid; display: flex; flex-direction: column; }
.tek .oge { break-after: page; }
.tek .oge:last-child { break-after: auto; }
/* Sayfada iki: yükseklik sabit değil, uzun notlar kesilmez; Chrome sayfaları kendisi böler. */
.iki .oge { min-height: 118mm; padding-bottom: 6mm; margin-bottom: 6mm; border-bottom: 1px solid #ece8e0; display: grid; grid-template-columns: 70mm 1fr; grid-template-rows: auto 1fr; column-gap: 8mm; }
.iki .oge:last-child { border-bottom: 0; }
.iki .oge-ust { grid-column: 1 / -1; }
.oge-ust { display: flex; align-items: baseline; gap: 3mm; font-size: 8.5pt; color: #8d887e; margin-bottom: 4mm; }
.oge-ust .no { font-weight: 700; color: #1b1a17; font-variant-numeric: tabular-nums; }
.oge-ust .etiket { margin-left: auto; }
.medya { margin: 0; position: relative; border-radius: 3mm; overflow: hidden; border: 1px solid #ece8e0; background: #f6f4ef; display: flex; justify-content: center; }
.medya img { display: block; max-width: 100%; max-height: 165mm; object-fit: contain; }
.medya.dikey img { max-height: 196mm; }
.iki .medya { align-self: start; }
.iki .medya img, .iki .medya.dikey img { max-height: 112mm; }
.medya .isaret { position: absolute; top: 3mm; right: 3mm; font-size: 7.5pt; font-weight: 600; background: rgba(20,19,17,.72); color: #fff; padding: 1mm 2.4mm; border-radius: 2mm; }
.medya-yok { border: 1px dashed #cbc4b5; border-radius: 3mm; padding: 14mm; text-align: center; color: #8d887e; font-size: 9pt; }
.fikir { border: 1px solid #e2ddd2; border-radius: 3mm; background: #faf8f3; padding: 8mm; font-size: 13pt; line-height: 1.55; white-space: pre-wrap; }
.bilgi { padding-top: 5mm; }
.iki .bilgi { padding-top: 0; min-width: 0; }
.bilgi h2 { font: 600 13pt/1.3 -apple-system, "SF Pro Display", system-ui, sans-serif; letter-spacing: -0.01em; margin: 0 0 2.5mm; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.notlar { break-inside: auto; }
.link { margin: 0 0 3mm; font-size: 9pt; word-break: break-all; }
.link a { color: #3b5bdb; text-decoration: underline; text-underline-offset: 2px; }
.aciklama { margin: 0 0 3mm; font-size: 9.5pt; color: #4a463f; white-space: pre-wrap; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
.notlar { margin-top: 4mm; border-top: 1px solid #ece8e0; padding-top: 3mm; }
.notlar-baslik { font-size: 8pt; font-weight: 600; color: #8d887e; margin-bottom: 1.5mm; }
.notlar p { margin: 0 0 2mm; font-size: 10.5pt; line-height: 1.5; white-space: pre-wrap; }
.notlar .tarih { color: #a8a397; font-size: 8pt; margin-left: 2mm; }
`;

/**
 * PDF üretir. ogeler: Havuz öğeleri (sıra korunur). Döner: { dosya (tam yol), ad, boyut, adet }.
 */
export async function pdfUret({ ogeler, baslik, mesaj, secenek, medyaDizini, cikisDizini, profilDizini, projeAdi }) {
  const is = path.join(cikisDizini, '.is-' + randomUUID().slice(0, 8));
  await mkdir(is, { recursive: true });
  try {
    // Görseller paralel küçültülür (4'erli).
    const gorseller = new Array(ogeler.length).fill(null);
    let sira = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (sira < ogeler.length) {
        const i = sira++;
        const o = ogeler[i];
        const kaynak = o.kart?.dosya && path.join(medyaDizini, o.kart.dosya);
        if (kaynak && kaynak.startsWith(medyaDizini + path.sep) && existsSync(kaynak)) gorseller[i] = await kucult(kaynak, path.join(is, `g${i}.jpg`), secenek.duzen === 'iki' ? 700 : 1100);
      }
    }));
    const tarih = tarihUzun.format(new Date());
    const kapak = `<section class="kapak">
      <div class="ust">${kac(tarih)}</div>
      <h1>${kac(baslik)}</h1>
      <div class="ozet">${ogeler.length} referans</div>
      ${mesaj?.trim() ? `<div class="mesaj">${kac(mesaj.trim())}</div>` : ''}
      ${ogeler.length > 1 ? `<div class="icindekiler">${ogeler.map((o, i) => `<div><b>${String(i + 1).padStart(2, '0')}</b><span>${kac(coz([o.baslik, o.metin, o.yazar, alanAdi(o.url)].find((x) => String(x || '').trim()) || 'Referans').replace(/\s+/g, ' ').slice(0, 70))}</span></div>`).join('')}</div>` : ''}
    </section>`;
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${kac(baslik)}</title><style>${STIL}</style></head>
      <body>${kapak}<main class="sayfa ${secenek.duzen === 'iki' ? 'iki' : 'tek'}">${ogeler.map((o, i) => ogeHtml(o, i, { gorsel: gorseller[i], ...secenek, projeAdi })).join('')}</main></body></html>`;
    const sayfa = path.join(is, 'sayfa.html');
    await writeFile(sayfa, html);
    const pdf = await pdfBas({ dosya: sayfa, profilDizini, altBilgi: baslik });
    const ad = `${baslik.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Havuz'} - ${new Date().toISOString().slice(0, 10)}.pdf`;
    const kimlik = randomUUID().slice(0, 10);
    await mkdir(path.join(cikisDizini, kimlik), { recursive: true });
    const dosya = path.join(cikisDizini, kimlik, ad);
    await writeFile(dosya, pdf);
    return { dosya, kimlik, ad, boyut: pdf.length, adet: ogeler.length };
  } finally {
    await rm(is, { recursive: true, force: true }).catch(() => {});
  }
}

/** Bir haftadan eski PDF'leri temizler. */
export async function eskiPdfleriSil(cikisDizini) {
  if (!existsSync(cikisDizini)) return;
  for (const k of await readdir(cikisDizini)) {
    const p = path.join(cikisDizini, k);
    try {
      const s = await stat(p);
      if (Date.now() - s.mtimeMs > 7 * 86400e3) await rm(p, { recursive: true, force: true });
    } catch { /* geç */ }
  }
}
