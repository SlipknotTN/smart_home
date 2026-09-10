# Xiaomi Cloud Tokens Extractor (docker wrapper)

Code taken from https://github.com/PiotrMachowski/Xiaomi-cloud-tokens-extractor by Piotr Machowski.

This folder only wraps the upstream `token_extractor.py` for local Docker use to extract Xiaomi cloud device tokens. The script may be necessary to extract the token needed to connect Xiaomi devices to Home Assistant. See the upstream repository for usage, options, and license.

Note: credentials are passed at runtime (CLI / interactive / QR), never stored in this repo. Do not commit `--output` JSON files.
