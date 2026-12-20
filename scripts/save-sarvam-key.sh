#!/bin/bash
# Saves your Sarvam API key on the CRM server. The key is typed hidden and never stored on this Mac.
read -rsp "Paste your Sarvam key, then press Enter (it stays hidden): " KEY
echo
case "$KEY" in
  "" | *" "*) echo "NOT SAVED: that is empty or a command, not a key. Copy the key again and rerun."; exit 1 ;;
esac
printf '%s\n' "$KEY" | ssh root@200.234.44.216 'read -r K
sed -i "/^SARVAM_API_KEY=/d" /opt/shotlin-crm/.env
printf "SARVAM_API_KEY=%s\n" "$K" >> /opt/shotlin-crm/.env
code=$(curl -s -o /dev/null -w "%{http_code}" -H "api-subscription-key: $K" -H "Content-Type: application/json" -d "{\"text\":\"ok\",\"model\":\"bulbul:v3\",\"target_language_code\":\"hi-IN\",\"speaker\":\"shubh\"}" https://api.sarvam.ai/text-to-speech)
if [ "$code" = 200 ]; then echo "SAVED. Sarvam accepted the key."; else echo "SAVED, but Sarvam answered $code. Check the key."; fi'
unset KEY
