#!/bin/sh
# Rebuilds public/flow-fields/phyzome.wasm, the synth behind /art/flow-fields.
# Not part of the site build: the result is committed, so Vercel needs no Rust.
# Needs Rust 1.100+ with: rustup target add wasm32-unknown-unknown
# The PHYZOME version is pinned in engine/phyzome-wasm/Cargo.toml.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
export PATH="$HOME/.cargo/bin:$PATH"
cd "$root/engine/phyzome-wasm"
# Keep this machine's folder names out of a file that everyone downloads.
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$root=/site"
cargo build --release --locked --target wasm32-unknown-unknown
mkdir -p "$root/public/flow-fields"
cp target/wasm32-unknown-unknown/release/phyzome_wasm.wasm "$root/public/flow-fields/phyzome.wasm"
ls -l "$root/public/flow-fields/phyzome.wasm"
