#!/bin/zsh
# Havuz'u yerel ağa açar: aynı Wi-Fi'deki diğer bilgisayarlar erişim anahtarıyla girer.
# Çalışan Havuz yalnız bu Mac'e açıksa durdurulur ve ağ moduyla yeniden başlatılır.
# Bağlantı şifresiz http: yalnız güvendiğin ağda kullan. Kapatmak için Havuz-Ag-Kapat.command.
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
if [ -n "$PID" ] && havuz_mu && benim_mi "$PID" && lsof -nP -a -p "$PID" -iTCP:$KAPI -sTCP:LISTEN 2>/dev/null | grep -q '\*:'"$KAPI"; then
  echo "Havuz zaten ağa açık."
else
  if [ -n "$PID" ]; then
    benim_mi "$PID" || { echo "Kapı $KAPI'yi bu klasördeki Havuz kullanmıyor; dokunmadım. Başka kapı: PORT=4525 ./Havuz-Ag-Ac.command"; exit 1; }
    durdur "$PID" || { echo "Havuz durmadı; ağ modu açılamadı."; exit 1; }
  fi
  HAVUZ_AG=1 PORT=$KAPI nohup node server.js >> data/sunucu.log 2>&1 &
  for i in {1..30}; do havuz_mu && break; sleep 0.3; done
fi
echo
curl -s -m 3 "http://127.0.0.1:$KAPI/api/ag" | node -e "
let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{
  let d;try{d=JSON.parse(s)}catch{d=null}
  if(!d||!d.ag){console.log('Ağ modu açılamadı. data/sunucu.log dosyasına bak.');process.exit(2)}
  console.log('Diğer bilgisayarın tarayıcısına şunlardan birini yaz:');
  for(const ip of d.ip)console.log('   http://'+ip+':'+d.kapi);
  console.log('   http://'+d.ad+':'+d.kapi);
  console.log();
  console.log('Erişim anahtarı (her bilgisayarda bir kez):',d.anahtar);
  console.log();
  console.log('macOS \"node gelen bağlantıları kabul etsin mi?\" diye sorarsa İzin Ver de.');
  console.log('Kapatmak için: Havuz-Ag-Kapat.command');
})"
[ "${pipestatus[2]}" = "0" ] || exit 1
open "http://127.0.0.1:$KAPI"
