#!/bin/bash
# Gravity Sumo on your home Wi-Fi, for Mac (and Linux): double-click this file, or run: bash play-lan.command
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is missing. Install it from python.org, then open this file again."; read -r -p "Press Enter to close."; exit 1
fi
(sleep 1; open http://localhost:8765 2>/dev/null || xdg-open http://localhost:8765 2>/dev/null) &
python3 serve.py 8765
