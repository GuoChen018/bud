#!/bin/bash
# Run Electron in foreground with output visible

cd /Users/guochen/Documents/Code/bud
export NODE_ENV=development

echo "=========================================="
echo "Starting Electron - watch for debug logs"
echo "Press Cmd+/ to test the overlay"
echo "Press Ctrl+C to stop"
echo "=========================================="
echo ""

npm start

