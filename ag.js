// Yerel ağdan erişim (isteğe bağlı): HAVUZ_AG=1 ile açılır.
// Bu Mac'ten gelen istekler bugünkü gibi anahtarsız çalışır; diğer bilgisayarlar bir kez erişim anahtarı girer.
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { readFile, writeFile, chmod } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';

export const AG = process.env.HAVUZ_AG === '1';
const CEREZ = 'havuz_ag';
const HARFLER = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // karışan harfler (0/O, 1/I/L) yok

export function yerelMi(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

// Mac'in ağdaki adı (Bonjour, ör. mac-adim.local). os.hostname() router'ın verdiği adı döndürebilir.
let bonjour = '';
try {
  bonjour = execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', timeout: 3000 }).trim().toLowerCase();
} catch { /* macOS değil */ }
const adlar = () => [...new Set([bonjour && `${bonjour}.local`, os.hostname().toLowerCase(), `${os.hostname().toLowerCase().replace(/\..*$/, '')}.local`].filter(Boolean))];

// Bu bilgisayarın ağdaki adresleri (DHCP değiştirebilir, her istekte yeniden okunur).
export function adresler() {
  const ip = Object.values(os.networkInterfaces()).flat().filter((x) => x && x.family === 'IPv4' && !x.internal).map((x) => x.address);
  return { ip, ad: adlar()[0] };
}

/** İsteğin Host başlığı izinli mi (başka bir alan adının bu adrese yönlendirilmesine karşı). */
export function hostIzinli(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  if (h === '127.0.0.1' || h === 'localhost') return true;
  if (!AG) return false;
  return adresler().ip.includes(h) || adlar().includes(h);
}

/** Yazma isteğinin kaynağı (Origin) sayfanın kendi adresi mi. */
export function kaynakIzinli(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try {
    const u = new URL(o);
    return u.protocol === 'http:' && u.host.toLowerCase() === String(req.headers.host || '').toLowerCase() && hostIzinli(u.host);
  } catch {
    return false;
  }
}

let anahtar = null;
export async function anahtarYukle(veri) {
  if (!AG) return null;
  const dosya = path.join(veri, 'ag-anahtar.txt');
  if (existsSync(dosya)) anahtar = (await readFile(dosya, 'utf8')).trim();
  if (!anahtar) {
    const b = randomBytes(16);
    anahtar = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => HARFLER[b[i * 4 + j] % HARFLER.length]).join('')).join('-');
    await writeFile(dosya, anahtar + '\n', { mode: 0o600 });
  }
  await chmod(dosya, 0o600).catch(() => {});
  return anahtar;
}
export const anahtarAl = () => anahtar;

const ozet = (s) => createHash('sha256').update(String(s)).digest();
const esit = (a, b) => timingSafeEqual(ozet(a), ozet(b));
const normal = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function cerezAl(req) {
  for (const p of String(req.headers.cookie || '').split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === CEREZ) return decodeURIComponent(v.join('='));
  }
  return '';
}
// Çerezde anahtarın kendisi değil, ondan türetilmiş bir değer tutulur.
const cerezDegeri = () => createHash('sha256').update('havuz-ag|' + anahtar).digest('hex');

const girisSayfasi = (hata) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Havuz · Erişim anahtarı</title>
<style>:root{--z:#f3f0ea;--y:#fbfaf7;--m:#1b1a17;--s:#66625a;--c:#e2ddd2;--t:#a3402c}@media (prefers-color-scheme:dark){:root{--z:#0e0e0d;--y:#171715;--m:#ecebe6;--s:#a29e94;--c:#272623;--t:#e08770}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--z);color:var(--m);font:15px/1.5 system-ui,-apple-system,sans-serif;padding:16px}
form{width:min(380px,100%);background:var(--y);border:1px solid var(--c);border-radius:16px;padding:28px}h1{margin:0 0 6px;font-size:20px;letter-spacing:-.01em}p{margin:0 0 18px;color:var(--s);font-size:14px}
input{width:100%;height:46px;border:1px solid var(--c);border-radius:10px;background:var(--z);color:var(--m);font:600 18px/1 ui-monospace,Menlo,monospace;letter-spacing:.08em;text-align:center;text-transform:uppercase;outline:none}input:focus{border-color:var(--s)}
button{margin-top:12px;width:100%;height:44px;border:0;border-radius:10px;background:var(--m);color:var(--z);font:600 15px/1 system-ui,sans-serif;cursor:pointer}.h{color:var(--t);font-size:13.5px;margin:10px 0 0}</style></head>
<body><form method="post" action="/ag/giris" autocomplete="off"><h1>Havuz</h1><p>Bu bilgisayardan ilk kez giriyorsun. Havuz'un açık olduğu Mac'teki erişim anahtarını yaz; bir kez yeterli.</p>
<input name="anahtar" placeholder="XXXX-XXXX-XXXX-XXXX" aria-label="Erişim anahtarı" autofocus spellcheck="false" maxlength="40"><button type="submit">Gir</button>${hata ? `<p class="h">${hata}</p>` : ''}</form></body></html>`;

let sonHata = 0;
/**
 * Ağdan gelen isteği denetler. true dönerse istek yanıtlandı demektir (giriş sayfası, yönlendirme ya da ret).
 * Bu Mac'ten gelen istekler hiç durdurulmaz.
 */
export async function agKapisi(req, res, yol) {
  if (!AG || yerelMi(req)) return false;
  if (yol === '/ag/giris' && req.method === 'POST') {
    let govde = '';
    for await (const p of req) {
      govde += p;
      if (govde.length > 2000) break;
    }
    const girilen = new URLSearchParams(govde).get('anahtar') || '';
    if (normal(girilen) && esit(normal(girilen), normal(anahtar))) {
      res.writeHead(303, { location: '/', 'set-cookie': `${CEREZ}=${cerezDegeri()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`, 'cache-control': 'no-store' });
      res.end();
      return true;
    }
    // Tahmin denemelerini yavaşlat.
    const bekle = Math.max(0, sonHata + 1500 - Date.now());
    sonHata = Date.now() + bekle;
    await new Promise((r) => setTimeout(r, 900 + bekle));
    res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(girisSayfasi('Anahtar yanlış. Mac’teki anahtarla karşılaştır.'));
    return true;
  }
  const c = cerezAl(req);
  if (c && esit(c, cerezDegeri())) return false;
  if (yol.startsWith('/api/') || yol.startsWith('/medya/') || yol.startsWith('/indir/') || yol.startsWith('/pdf/')) {
    res.writeHead(401, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ hata: 'Erişim anahtarı gerekli. Sayfayı yenile ve anahtarı gir.' }));
    return true;
  }
  res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(girisSayfasi(''));
  return true;
}
