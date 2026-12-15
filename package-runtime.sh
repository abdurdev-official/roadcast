#!/bin/bash
set -eu
mkdir -p runtime
read url hash < runtime.lock
[ -f runtime/linux.tgz ] || curl -fsSL "$url" -o runtime/linux.tgz
echo "${hash#sha256:}  runtime/linux.tgz" | shasum -a 256 -c -
tar xzf runtime/linux.tgz -C runtime --exclude='*/site-packages/*' --exclude='*/include/*' --exclude='*/share/*'
python3 -m pip install --target runtime/python/lib/python3.12/site-packages --no-compile --platform manylinux2014_x86_64 --python-version 3.12 --only-binary=:all: -r requirements.txt
tar czf runtime/server.tgz -C runtime python
