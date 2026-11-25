// Referans kodu: Havuz'daki bir içeriğin kopyalanabilir kimliği (havuz://<tür>/<id>).
// Claude ile sohbete yapıştırılınca Claude kodu Havuz'dan çözer; dosyayı indirip yeniden yüklemek gerekmez.
//   oge → Pano referansı · kasa → Marka Kasası dosyası · cikti → Paylaşım Masası çıktısı
export const refKod = (tur, id) => `havuz://${tur}/${id}`;

// Her referans bir satır: kod — başlık (bağlam). Birden çok referansta başa kısa bir açıklama eklenir.
export function refMetni(liste) {
  const satirlar = liste.map(({ tur, id, baslik, baglam }) => {
    const ad = String(baslik || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    return `${refKod(tur, id)}${ad ? ` — ${ad}` : ''}${baglam ? ` (${baglam})` : ''}`;
  });
  return satirlar.length > 1 ? `Havuz referansları:\n${satirlar.join('\n')}` : satirlar[0] || '';
}

// Güvenli olmayan adreste (ağdan http) navigator.clipboard yoktur; eski yöntemle kopyalanır.
export async function panoya(metin) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(metin);
      return true;
    }
  } catch { /* aşağıdaki yönteme geç */ }
  const t = document.createElement('textarea');
  t.value = metin;
  t.setAttribute('readonly', '');
  t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.appendChild(t);
  t.select();
  const tamam = document.execCommand('copy');
  t.remove();
  return tamam;
}

export async function refKopyala(liste, bildir) {
  if (!liste.length) return bildir('Önce bir şey seç');
  const tamam = await panoya(refMetni(liste));
  bildir(tamam
    ? liste.length > 1 ? `${liste.length} referans kodu kopyalandı; Claude sohbetine yapıştır` : 'Referans kodu kopyalandı; Claude sohbetine yapıştır'
    : 'Kopyalanamadı; tarayıcı panoya yazmaya izin vermedi');
}
