#!/bin/bash
# Saves the company bank details on the CRM server. They are typed here and never stored on this Mac.
read -rp "Account number: " ACC
read -rp "IFSC code: " IFSC
case "$ACC$IFSC" in "" | *" "*) echo "NOT SAVED: empty or has spaces."; exit 1 ;; esac
printf '%s\n%s\n' "$ACC" "$IFSC" | ssh root@200.234.44.216 'read -r A; read -r I
sed -i "/^PAYMENT_BANK_ACCOUNT=/d; /^PAYMENT_BANK_IFSC=/d" /opt/shotlin-crm/.env
printf "PAYMENT_BANK_ACCOUNT=%s\nPAYMENT_BANK_IFSC=%s\n" "$A" "$I" >> /opt/shotlin-crm/.env
systemctl restart crm-web crm-worker crm-voice && echo SAVED.'
