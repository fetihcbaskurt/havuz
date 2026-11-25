#!/bin/zsh
# Havuz'u açar: sunucu çalışmıyorsa başlatır, sonra tarayıcıda açar.
# Kapı: 4520. Başka kapı için: PORT=4525 ./Havuz-Ac.command (seçim data/kapi.txt içinde hatırlanır).
cd -P "$(dirname "$0")" || exit 1
DIR="$PWD"
mkdir -p data
NODE_ANA=$(node -p 'process.versions.node' 2>/dev/null)
if [ -z "$NODE_ANA" ]; then echo "Node.js bulunamadı. nodejs.org'dan 22 ya da daha yeni sürümü kur (ya da: brew install node)."; exit 1; fi
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=2)?0:1)' || { echo "Node.js $NODE_ANA eski; Havuz 22.2 ya da daha yenisini ister (nodejs.org)."; exit 1; }
[ -n "$PORT" ] && echo "$PORT" > data/kapi.txt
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
if [ -n "$PID" ] && havuz_mu && ! benim_mi "$PID"; then
  echo "Kapı $KAPI'de başka bir Havuz kurulumu çalışıyor (başka klasör, başka veri). Dokunmadım. Bu kurulumu başka kapıda aç:  PORT=4525 ./Havuz-Ac.command"
  exit 1
fi
if ! havuz_mu; then
  if [ -n "$(dinleyen)" ]; then
    echo "Kapı $KAPI başka bir program tarafından kullanılıyor. Boş bir kapıyla aç:  PORT=4525 ./Havuz-Ac.command"
    exit 1
  fi
  PORT=$KAPI nohup node server.js >> data/sunucu.log 2>&1 &
  for i in {1..30}; do havuz_mu && break; sleep 0.3; done
  havuz_mu || { echo "Havuz açılamadı. data/sunucu.log dosyasının son satırlarına bak."; exit 1; }
fi
open "http://127.0.0.1:$KAPI"
