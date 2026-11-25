#!/bin/zsh
# Havuz'u tamamen durdurur (sunucu kapanır). Yeniden açmak için Havuz-Ac.command.
cd -P "$(dirname "$0")" || exit 1
DIR="$PWD"
mkdir -p data
KAPI=${PORT:-$(cat data/kapi.txt 2>/dev/null || echo 4520)}
havuz_mu() { curl -sf -m 2 "http://127.0.0.1:$KAPI/api/durum" 2>/dev/null | grep -q '"projeler"'; }
dinleyen() { lsof -nP -iTCP:$KAPI -sTCP:LISTEN -t 2>/dev/null | head -1; }
benim_mi() { # süreç: bu klasördeki "node server.js" mi, ve Havuz gibi yanıt veriyor mu?
  local c k; c=$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n "s/^n//p"); k=$(ps -o command= -p "$1" 2>/dev/null)
  [ "$c" = "$DIR" ] && [[ "$k" == *node*server.js* ]] && havuz_mu
}
durdur() { # doğrulanmış Havuz sürecini durdurur; kapı boşalmazsa 1 döner
  kill "$1" 2>/dev/null
  for i in {1..25}; do [ -z "$(dinleyen)" ] && return 0; sleep 0.3; done
  return 1
}
PID=$(dinleyen)
if [ -z "$PID" ]; then echo "Havuz zaten kapalı."; exit 0; fi
benim_mi "$PID" || { echo "Kapı $KAPI'yi bu klasördeki Havuz kullanmıyor; dokunmadım."; exit 1; }
durdur "$PID" && echo "Havuz durduruldu." || { echo "Havuz durmadı."; exit 1; }
