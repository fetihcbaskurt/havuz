#!/usr/bin/env node
// Havuz referans kodlarını çözer: metindeki havuz://<tür>/<id> kodlarını bulur, Havuz'dan bilgilerini
// ve dosyaların bilgisayardaki yerini Markdown olarak yazar. Claude bu çıktıdaki dosya yollarını doğrudan okur.
//   node araclar/ref.mjs "havuz://kasa/6ef60fb7ade2 — logo.jpg"      (ya da metni stdin'den ver)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DESEN = /havuz:\/\/(oge|kasa|cikti)\/([\w-]{4,40})/g;

let metin = process.argv.slice(2).join('\n');
if (!metin.trim() && !process.stdin.isTTY) metin = readFileSync(0, 'utf8');
const kodlar = [...new Set([...metin.matchAll(DESEN)].map((m) => m[0]))];
if (!kodlar.length) {
  console.log('Metinde Havuz referans kodu (havuz://…) yok.');
  process.exit(1);
}

let kapi = process.env.HAVUZ_KAPI || '';
if (!kapi) try { kapi = readFileSync(path.join(KOK, 'data', 'kapi.txt'), 'utf8').trim(); } catch { /* varsayılan */ }
const adres = `http://127.0.0.1:${kapi || 4520}/api/ref?bicim=md&` + kodlar.map((k) => 'k=' + encodeURIComponent(k)).join('&');

try {
  const r = await fetch(adres, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Havuz ${r.status} döndü`);
  process.stdout.write(await r.text());
} catch (e) {
  console.log(`Havuz'a ulaşılamadı (${e.message}). Havuz kapalı olabilir: ${KOK}/Havuz-Ac.command ile aç ya da\n  cd "${KOK}" && (nohup node server.js >> data/sunucu.log 2>&1 &)\nsonra yeniden dene. Kodlar: ${kodlar.join(', ')}`);
  process.exit(2);
}
