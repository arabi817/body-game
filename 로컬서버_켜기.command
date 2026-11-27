#!/bin/bash
# 맥에서 두 번 눌러 내 컴퓨터 서버 켜기 (윈도우는 로컬서버_켜기.bat)
# 처음 한 번은 터미널에서: chmod +x "로컬서버_켜기.command"
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then
  (sleep 1 && open "http://localhost:8000/") &
  node tools/serve.mjs 8000
elif command -v python3 >/dev/null 2>&1; then
  echo "Node.js가 없어서 python3로 켜요. (모델 파일 종류가 안 맞으면 Node.js를 설치해 주세요)"
  (sleep 1 && open "http://localhost:8000/") &
  python3 -m http.server 8000 --bind 127.0.0.1
else
  echo "Node.js(https://nodejs.org)를 설치한 뒤 다시 눌러 주세요."
  read -r -p "엔터를 누르면 닫혀요"
fi
