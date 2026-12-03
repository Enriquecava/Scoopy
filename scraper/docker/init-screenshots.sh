#!/bin/sh
set -eu

SCREENSHOT_DIR="${SCREENSHOT_DIR:-/app/tmp/screenshot}"
mkdir -p "$SCREENSHOT_DIR"
chown 1000:1000 "$SCREENSHOT_DIR"
chmod 2775 "$SCREENSHOT_DIR"
