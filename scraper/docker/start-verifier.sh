#!/bin/sh
set -eu

. ./docker/init-screenshots.sh

exec ./docker/with-xvfb.sh node dist/function/verifierServer.js
