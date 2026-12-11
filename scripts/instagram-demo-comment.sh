#!/usr/bin/env bash
# Sends the instagram-webhook function a correctly signed "comments" event for a
# real Instagram comment, so the bot answers it exactly as it would for a Meta
# webhook. Used for the App Review screencast, before Meta delivers real events.
#
# Usage: META_APP_SECRET=... META_ACCESS_TOKEN=<page token> scripts/instagram-demo-comment.sh <comment_id>
#        ... scripts/instagram-demo-comment.sh --mention <comment_id> <media_id>
#   --mention: a comment tagging @mindgains_ai under someone else's post.
# The bot only posts the reply publicly while INSTAGRAM_AI_PUBLIC_REPLIES_ENABLED is not "false".
set -euo pipefail

if [ "${1:-}" = "--mention" ]; then
  COMMENT_ID="${2:?usage: $0 --mention <comment_id> <media_id>}"; MEDIA_ID="${3:?media_id required}"
  : "${META_APP_SECRET:?set META_APP_SECRET}"
  BODY=$(printf '{"object":"instagram","entry":[{"id":"%s","time":%s,"changes":[{"field":"mentions","value":{"comment_id":"%s","media_id":"%s"}}]}]}' "${INSTAGRAM_PROFESSIONAL_ACCOUNT_ID:-17841406655625825}" "$(date +%s)" "$COMMENT_ID" "$MEDIA_ID")
  SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$META_APP_SECRET" | sed 's/^.*= //')
  echo "Mention: comment $COMMENT_ID on media $MEDIA_ID"
  curl -s -w ' [HTTP %{http_code}]
' -X POST "${WEBHOOK_URL:-https://yuntwerxahgmaoduxvqc.supabase.co/functions/v1/instagram-webhook}" -H "Content-Type: application/json" -H "X-Hub-Signature-256: sha256=$SIG" -d "$BODY"
  exit 0
fi
COMMENT_ID="${1:?usage: $0 <comment_id>}"
: "${META_APP_SECRET:?set META_APP_SECRET}"
: "${META_ACCESS_TOKEN:?set META_ACCESS_TOKEN (Page token)}"
IG_ACCOUNT_ID="${INSTAGRAM_PROFESSIONAL_ACCOUNT_ID:-17841406655625825}"
WEBHOOK_URL="${WEBHOOK_URL:-https://yuntwerxahgmaoduxvqc.supabase.co/functions/v1/instagram-webhook}"
GRAPH="https://graph.facebook.com/${META_GRAPH_API_VERSION:-v26.0}"

COMMENT_JSON=$(curl -s -G "$GRAPH/$COMMENT_ID" --data-urlencode "fields=id,text,from{id,username},media{id},parent_id" --data-urlencode "access_token=$META_ACCESS_TOKEN")
BODY=$(printf '%s' "$COMMENT_JSON" | IG="$IG_ACCOUNT_ID" python -c '
import json, os, sys, time
c = json.load(sys.stdin)
if "error" in c: sys.exit("Graph API error: " + c["error"].get("message", ""))
value = {"id": c["id"], "text": c["text"], "from": c.get("from", {}), "media": c.get("media", {}), "parent_id": c.get("parent_id")}
print(json.dumps({"object": "instagram", "entry": [{"id": os.environ["IG"], "time": int(time.time()), "changes": [{"field": "comments", "value": value}]}]}, separators=(",", ":")))
')
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$META_APP_SECRET" | sed 's/^.*= //')

echo "Comment: $(printf '%s' "$COMMENT_JSON" | python -c 'import json,sys; c=json.load(sys.stdin); print(c.get("from",{}).get("username","?"), "-", c["text"])')"
curl -s -w ' [HTTP %{http_code}]\n' -X POST "$WEBHOOK_URL" -H "Content-Type: application/json" -H "X-Hub-Signature-256: sha256=$SIG" -d "$BODY"
