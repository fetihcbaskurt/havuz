#!/bin/zsh
# Havuz'un ağ erişimini kapatır: Havuz yalnız bu Mac'te açık kalır.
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
if [ -n "$PID" ]; then
  benim_mi "$PID" || { echo "Kapı $KAPI'yi bu klasördeki Havuz kullanmıyor; dokunmadım."; exit 1; }
  durdur "$PID" || { echo "Havuz durmadı; ağ erişimi hâlâ açık olabilir. Bilgisayarı yeniden başlatmak kesin çözümdür."; exit 1; }
fi
env -u HAVUZ_AG PORT=$KAPI nohup node server.js >> data/sunucu.log 2>&1 &
for i in {1..30}; do havuz_mu && break; sleep 0.3; done
if curl -sf -m 3 "http://127.0.0.1:$KAPI/api/ag" | grep -q '"ag":false'; then
  echo "Havuz yalnız bu Mac'te açık: http://127.0.0.1:$KAPI"
else
  echo "Havuz açılamadı ya da ağ modu kapanmadı. data/sunucu.log dosyasına bak."; exit 1
fi
