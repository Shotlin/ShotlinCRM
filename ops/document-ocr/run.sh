#!/bin/sh
set -eu
cd "$(dirname "$0")"
ipc=/opt/shotlin-crm/ocr-ipc
install -d -m 700 -o crm -g crm "$ipc"
docker run -d --name shotlin-document-ocr --restart unless-stopped --network none \
  --cpus=2 --memory=4g --pids-limit=128 --cap-drop ALL --security-opt no-new-privileges \
  --user "$(id -u crm):$(id -g crm)" --read-only --tmpfs /tmp:rw,nosuid,nodev,size=512m \
  --mount "type=bind,src=$ipc,dst=/ipc" \
  --mount "type=bind,src=$PWD/worker.py,dst=/opt/ocr/worker.py,readonly" \
  --log-opt max-size=2m --log-opt max-file=2 shotlin-ocr:v6m-1
