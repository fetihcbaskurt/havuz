// Sitelerden gelen başlık ve adlarda kalan HTML karakter kodlarını (&#237;, &#8217;, &amp; …) gerçek harfe çevirir.
// Çıktı yine ekrana basılmadan önce kaçırılır; burada yalnız kod çözülür.
const ADLI = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', euro: '€' };
export const KOD_VAR = /&(#x[0-9a-f]+|#\d+|[a-z]+);/i;
export function coz(s) {
  if (typeof s !== 'string' || !KOD_VAR.test(s)) return s;
  // İç içe kodlanmış (&amp;#8217;) metinler için en çok iki tur.
  let m = s;
  for (let tur = 0; tur < 2 && KOD_VAR.test(m); tur++) {
    m = m.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (t, k) => {
      if (k[0] === '#') {
        const n = k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1));
        return Number.isFinite(n) && n > 0 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : t;
      }
      return ADLI[k.toLowerCase()] ?? t;
    });
  }
  return m;
}
