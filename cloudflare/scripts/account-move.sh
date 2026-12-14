#!/usr/bin/env bash
# Cloudflare 계정 이전 (옛 계정 → 새 계정). GitHub Actions 의 '계정 이전' 이 부른다.
#   prepare : 새 계정에 DB · 사진 보관함을 만들고 지금 데이터를 복사해 시험으로 올린다(크론 끔). 사이트는 그대로.
#   cutover : (새벽) 옛 사이트를 점검 화면으로 → 마지막 데이터를 옮기고 → 새 계정에 크론까지 켜서 올린다.
#   finish  : 네임서버 변경이 반영된 뒤, 새 계정 워커에 도메인을 붙인다.
# 필요한 값: OLD_TOKEN OLD_ACCOUNT NEW_TOKEN NEW_ACCOUNT (값은 로그에 찍지 않는다)
set -euo pipefail
STEP="${1:?prepare|secrets|cutover|redirect|finish}"
NEW_ORIGIN="https://app.ur-team.com"   # 새 계정 워커의 주소 (지원님 계정 ur-team.com 하위 주소)
DB=seocho-db; BUCKET=seocho-media; WORKER=website
HOST=xn--bb0bw4x46a2a173sv7g.kr; ZONE_NAME="방배카페골목.kr"
W="npx --yes wrangler@4"
say() { echo "▶ $*"; echo "- $*" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"; }
api() { local tok=$1; shift; curl -sS -H "Authorization: Bearer $tok" "$@"; }
old() { CLOUDFLARE_API_TOKEN=$OLD_TOKEN CLOUDFLARE_ACCOUNT_ID=$OLD_ACCOUNT "$@"; }
new() { CLOUDFLARE_API_TOKEN=$NEW_TOKEN CLOUDFLARE_ACCOUNT_ID=$NEW_ACCOUNT "$@"; }
A=https://api.cloudflare.com/client/v4

if [ -z "${NEW_TOKEN:-}" ] || [ -z "${NEW_ACCOUNT:-}" ]; then
  say "새 계정 열쇠(CF_NEW_API_TOKEN · CF_NEW_ACCOUNT_ID)가 아직 없습니다. 넣은 뒤 다시 돌려 주세요."; exit 1
fi
new_db_id() { api "$NEW_TOKEN" "$A/accounts/$NEW_ACCOUNT/d1/database?name=$DB" | jq -r --arg n "$DB" '[.result[]?|select(.name==$n)][0].uuid // empty'; }

fresh_db() {   # 새 계정 DB 를 비우고 새로 만든다 (리허설을 몇 번 돌려도 같은 결과)
  # 새 계정 쪽은 API 로 번호를 집어 지운다. wrangler 는 저장소의 wrangler.toml(옛 DB 번호)을 읽기 때문.
  local id; id=$(new_db_id)
  if [ -n "$id" ]; then api "$NEW_TOKEN" -X DELETE "$A/accounts/$NEW_ACCOUNT/d1/database/$id" | jq -c '{success, errors}'; fi
  api "$NEW_TOKEN" -X POST -H 'content-type: application/json' "$A/accounts/$NEW_ACCOUNT/d1/database" -d "{\"name\":\"$DB\"}" | jq -c '{success, errors}'
  NEW_DB=$(new_db_id); [ -n "$NEW_DB" ] || { say "새 DB 를 만들지 못했습니다"; exit 1; }
  # 새 DB 만 가리키는 설정 (d1 execute 가 옛 번호로 가지 않게)
  printf 'name = "%s"\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "%s"\ndatabase_id = "%s"\n' "$WORKER" "$DB" "$NEW_DB" > /tmp/new-d1.toml
}
copy_db() {
  old $W d1 export "$DB" --remote --output=/tmp/dump.sql >/dev/null
  say "옛 DB 내보내기: $(du -h /tmp/dump.sql | cut -f1)"
  # D1 한 문장 한도(100KB)를 넘는 줄(광고 보고서 몇 개)은 쪼개서 넣는다
  python3 cloudflare/scripts/split-long-inserts.py /tmp/dump.sql /tmp/dump2.sql
  new $W d1 execute "$DB" --config /tmp/new-d1.toml --remote --yes --file=/tmp/dump2.sql >/dev/null
  # 모든 표의 줄 수를 양쪽에서 세어 대조한다
  local tabs q a b
  tabs=$(grep -oE '^CREATE TABLE (IF NOT EXISTS )?"?[A-Za-z0-9_]+' /tmp/dump.sql | sed -E 's/.* "?//' | grep -v '^_cf_' | sort -u)
  # 표마다 한 칸씩, 40개씩 묶어 센다 (UNION 은 D1 에서 항 수 한도에 걸린다)
  count_all() {   # $1 = old|new
    local out=/tmp/cnt-$1.json; : > $out
    echo "$tabs" | xargs -n 40 | while read -r grp; do
      local q="SELECT "; for t in $grp; do q="$q(SELECT COUNT(*) FROM \"$t\") AS \"$t\","; done; q="${q%,}"
      if [ "$1" = old ]; then old $W d1 execute "$DB" --remote --json --command "$q"; else new $W d1 execute "$DB" --config /tmp/new-d1.toml --remote --json --command "$q"; fi > /tmp/r.json || true
      jq -e 'type=="array"' /tmp/r.json >/dev/null || { echo "세기 실패($1): $(cut -c1-300 /tmp/r.json)" >&2; exit 1; }
      jq -c '.[0].results[0]' /tmp/r.json >> $out
    done
    jq -s -c 'add | to_entries | sort_by(.key) | map({t:.key, n:.value})' $out
  }
  a=$(count_all old); b=$(count_all new)
  [ "$(echo "$a" | jq 'length')" -gt 10 ] || { say "옛 DB 를 세지 못했습니다. 멈춥니다."; exit 1; }
  say "표 $(echo "$tabs" | wc -w)개, 줄 $(echo "$a" | jq '[.[].n]|add')줄 대조: $([ "$a" = "$b" ] && echo 같음 || echo 다름)"
  [ "$a" = "$b" ] || { echo "$a" > /tmp/a.json; echo "$b" > /tmp/b.json; jq -n --slurpfile a /tmp/a.json --slurpfile b /tmp/b.json '[$a[0][] as $x | ($b[0][]|select(.t==$x.t)) as $y | select($x.n!=$y.n) | {t:$x.t, old:$x.n, new:$y.n}]'; say "줄 수가 다릅니다. 멈춥니다."; exit 1; }
}
copy_r2() {   # 새 쪽에 없는 것만 복사 (여러 번 돌려도 된다)
  new $W r2 bucket create "$BUCKET" >/dev/null 2>&1 || true
  list() { local tok=$1 acc=$2 cur="" ; while :; do
      r=$(api "$tok" "$A/accounts/$acc/r2/buckets/$BUCKET/objects?per_page=1000${cur:+&cursor=$cur}")
      echo "$r" | jq -r '.result[]?.key'
      cur=$(echo "$r" | jq -r '.result_info.cursor // empty'); [ -n "$cur" ] && [ "$(echo "$r" | jq -r '.result_info.is_truncated')" = true ] || break; done; }
  list "$OLD_TOKEN" "$OLD_ACCOUNT" | sort > /tmp/old.keys
  list "$NEW_TOKEN" "$NEW_ACCOUNT" | sort > /tmp/new.keys
  comm -23 /tmp/old.keys /tmp/new.keys > /tmp/todo.keys
  local n=0 fail=0
  while IFS= read -r k; do
    e=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe="/"))' "$k")
    ct=$(api "$OLD_TOKEN" -o /tmp/obj -w '%{content_type}' "$A/accounts/$OLD_ACCOUNT/r2/buckets/$BUCKET/objects/$e")
    if api "$NEW_TOKEN" -f -X PUT -H "content-type: ${ct:-application/octet-stream}" --data-binary @/tmp/obj "$A/accounts/$NEW_ACCOUNT/r2/buckets/$BUCKET/objects/$e" >/dev/null; then n=$((n+1)); else fail=$((fail+1)); fi
  done < /tmp/todo.keys
  say "사진 보관함: 옛 $(wc -l </tmp/old.keys)개 중 이번에 $n개 복사, 실패 $fail개"
  [ "$fail" = 0 ] || exit 1
}
config() {   # $1=db id  $2=crons(on|off)  $3=maintenance(0|1)  → /tmp/w.toml
  python3 - "$@" <<'PY'
import re,sys
db,crons,maint=sys.argv[1:4]
s=open('wrangler.toml',encoding='utf-8').read()
s=re.sub(r'database_id = "[^"]*"', f'database_id = "{db}"', s)
if crons=='off': s=re.sub(r'^crons = \[.*$', 'crons = []', s, flags=re.M)
s=re.sub(r'^PUBLIC_ORIGIN = .*$', 'PUBLIC_ORIGIN = "https://app.ur-team.com"', s, flags=re.M)
if maint=='1': s=s.replace('[vars]\n','[vars]\nMAINTENANCE = "1"\n',1)
s=s.replace('main = "cloudflare/src/index.js"','main = "'+__import__('os').getcwd()+'/cloudflare/src/index.js"').replace('directory = "./cloudflare/public"','directory = "'+__import__('os').getcwd()+'/cloudflare/public"')
open('/tmp/w.toml','w',encoding='utf-8').write(s)
PY
}
attach_domain() {
  z=$(api "$NEW_TOKEN" "$A/zones?name=$HOST" | jq -r '.result[0]|"\(.id) \(.status)"')
  set -- $z
  [ "${2:-}" = active ] || { say "새 계정의 $ZONE_NAME 가 아직 '${2:-없음}' 상태입니다(네임서버 반영 대기). 반영되면 finish 를 돌려 주세요."; return 0; }
  api "$NEW_TOKEN" -X PUT -H 'content-type: application/json' "$A/accounts/$NEW_ACCOUNT/workers/domains" \
    -d "{\"hostname\":\"$HOST\",\"service\":\"$WORKER\",\"zone_id\":\"$1\",\"environment\":\"production\"}" | jq -c '{success, errors}'
  say "새 계정 워커에 $ZONE_NAME 연결"
}
need_secrets() {
  have=$(api "$NEW_TOKEN" "$A/accounts/$NEW_ACCOUNT/workers/scripts/$WORKER/secrets" | jq -r '[.result[]?.name]|join(" ")')
  miss=""; for k in SESSION_SECRET SIGN_PRIVATE_KEY ALIGO_API_KEY ALIGO_USER_ID ALIGO_SENDER ALIGO_SENDER_KEY KAKAO_REST_KEY NAVER_SEARCH_ID NAVER_SEARCH_SECRET; do
    case " $have " in *" $k "*) ;; *) miss="$miss $k";; esac; done
  echo "$miss"
}

case "$STEP" in
  prepare)
    fresh_db; copy_db; copy_r2
    config "$NEW_DB" off 0; new $W deploy --config /tmp/w.toml >/dev/null
    say "새 계정에 시험으로 올렸습니다(정기 작업 꺼짐, 도메인 없음). 옛 사이트는 그대로입니다."
    say "새 워커에 아직 없는 비밀값:$(need_secrets)" ;;
  cutover)
    m=$(need_secrets); [ -z "$m" ] || { say "새 워커에 비밀값이 빠져 있어 시작하지 않습니다:$m"; exit 1; }
    OLD_DB=$(api "$OLD_TOKEN" "$A/accounts/$OLD_ACCOUNT/d1/database?name=$DB" | jq -r --arg n "$DB" '[.result[]?|select(.name==$n)][0].uuid')
    config "$OLD_DB" off 1; old $W deploy --config /tmp/w.toml >/dev/null
    say "옛 사이트를 점검 화면으로 바꿨습니다(정기 작업도 멈춤)."
    sleep 60   # 돌던 작업이 끝나게
    fresh_db; copy_db; copy_r2
    config "$NEW_DB" on 0; new $W deploy --config /tmp/w.toml >/dev/null
    say "새 계정에 올렸습니다(정기 작업 켜짐). 새 DB 번호: $NEW_DB"
    attach_domain
    say "이제 도메인 산 곳에서 네임서버를 새 계정 것으로 바꿔 주세요." ;;
  secrets)   # 옛 워커가 비밀값 9개를 새 워커로 직접 건넨다 (일회용, 10분)
    code=$(openssl rand -hex 32); echo "::add-mask::$code"
    h=$(printf '%s' "$code" | sha256sum | cut -d' ' -f1)
    exp=$(( $(date +%s) * 1000 + 600000 ))
    old $W d1 execute "$DB" --remote --yes --command "INSERT INTO settings (key, value) VALUES ('move_secret', json_object('h','$h','exp',$exp)) ON CONFLICT(key) DO UPDATE SET value=excluded.value" >/dev/null
    MOVE_CODE="$code" MOVE_URL="https://$HOST/__move/secrets" node cloudflare/scripts/move-secrets.mjs | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
    # 혹시 남았으면 지운다 (정상이면 옛 워커가 이미 지웠다)
    old $W d1 execute "$DB" --remote --yes --command "DELETE FROM settings WHERE key='move_secret'" >/dev/null
    say "새 워커에 아직 없는 비밀값:$(need_secrets)" ;;
  redirect)   # 옛 계정 워커를 "새 주소로 넘기기"만 하게 바꾼다 (DB 안 씀, 정기 작업 없음)
    code=$(curl -s -o /tmp/app.html -w '%{http_code}' --max-time 30 "$NEW_ORIGIN/")
    say "새 주소 확인: $NEW_ORIGIN → HTTP $code, 글자 $(wc -c </tmp/app.html)"
    { [ "$code" = 200 ] || [ "$code" = 302 ] || [ "$code" = 301 ]; } && ! grep -q "잠시 점검 중" /tmp/app.html || { say "새 주소가 아직 제대로 열리지 않아 넘기기를 하지 않습니다."; exit 1; }
    slug=$(old $W d1 execute "$DB" --remote --json --command "SELECT slug FROM associations WHERE custom_domain='$HOST'" | jq -r '.[0].results[0].slug // empty')
    [ -n "$slug" ] || { say "개별 도메인 상인회를 찾지 못했습니다"; exit 1; }
    OLD_DB=$(api "$OLD_TOKEN" "$A/accounts/$OLD_ACCOUNT/d1/database?name=$DB" | jq -r --arg n "$DB" '[.result[]?|select(.name==$n)][0].uuid')
    config "$OLD_DB" off 0
    python3 - "$NEW_ORIGIN" "/t/$slug" <<'PY2'
import sys
s=open('/tmp/w.toml',encoding='utf-8').read()
s=s.replace('[vars]\n',f'[vars]\nREDIRECT_TO = "{sys.argv[1]}"\nREDIRECT_PREFIX = "{sys.argv[2]}"\n',1)
open('/tmp/w.toml','w',encoding='utf-8').write(s)
PY2
    old $W deploy --config /tmp/w.toml | grep -E "Uploaded|Deployed|Current Version" || true
    for i in 1 2 3 4 5 6; do sleep 15; c=$(curl -s -o /dev/null -w '%{http_code}' https://$HOST/); [ "$c" = 301 ] && break; done
    say "옛 사이트($ZONE_NAME)를 새 주소로 넘기게 바꿨습니다: $(curl -s -o /dev/null -w '%{http_code} → %{redirect_url}' https://$HOST/)" ;;
  finish) attach_domain ;;
esac
