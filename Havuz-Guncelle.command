#!/bin/zsh
# Havuz'u son sürüme günceller. Verine dokunmaz: data/ klasörü git'te değildir.
# Havuz açıksa yeniden başlatılır (ağ modundaysa ağ moduyla).
cd -P "$(dirname "$0")" || exit 1
command -v git >/dev/null || { echo "git bulunamadı. Kur:  xcode-select --install"; exit 1; }
[ -d .git ] || { echo "Bu klasör git ile indirilmemiş (zip). Yeni sürümü indir, data/ klasörünü yeni klasöre taşı."; exit 1; }
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Havuz dosyalarında senin yaptığın değişiklikler var; üstlerine yazmamak için durdum."
  echo "Neler değişmiş:  git status"
  exit 1
fi
KAPI=${PORT:-$(cat data/kapi.txt 2>/dev/null || echo 4520)}
ACIK=0; AGDA=0
if curl -sf -m 2 "http://127.0.0.1:$KAPI/api/durum" 2>/dev/null | grep -q '"projeler"'; then
  ACIK=1
  curl -sf -m 2 "http://127.0.0.1:$KAPI/api/ag" 2>/dev/null | grep -q '"ag":true' && AGDA=1
fi
ESKI=$(git rev-parse HEAD)
git pull --ff-only || { echo "Güncelleme alınamadı (internet bağlantısını kontrol et)."; exit 1; }
if [ "$(git rev-parse HEAD)" = "$ESKI" ]; then echo "Havuz zaten güncel."; exit 0; fi
echo "Güncellendi:"
git log --oneline "$ESKI"..HEAD | head -20
if [ $ACIK = 1 ]; then
  echo
  ./Havuz-Durdur.command || exit 1
  if [ $AGDA = 1 ]; then ./Havuz-Ag-Ac.command; else ./Havuz-Ac.command; fi
fi
