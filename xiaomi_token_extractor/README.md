# Xiaomi Cloud Tokens Extractor (docker wrapper)

Code taken from https://github.com/PiotrMachowski/Xiaomi-cloud-tokens-extractor by Piotr Machowski.

This folder only wraps the upstream `token_extractor.py` for local Docker use to extract Xiaomi cloud device tokens. The script may be necessary to extract the token needed to connect Xiaomi Home devices to Home Assistant. See the upstream repository for usage, options, and license.

Home Assistant connection to Xiaomi Home devices:
- Use Xiaomi Home integration
- Set manual connection (skip username/password login)
- Run the token_extractor.py (`pip install -r requirements` + `python token_extractor.py` is enough). Tested with QR mode, region selection is optional.
- Keep note of the IP and the token for the target device.
- Copy the IP and the token into the Home Assistant UI. It might be necessary to select the Xiaomi device name after a connection failure (e.g. chuangmi.plug.hmi206 for Mi Smart Plug).
- If you can't interact with the device even if the connection succeded, retry the same procedure without removing the device.
- After some time you should be able to interact with the device

Tested devices:
- Mi Smart Plug Wifi - chuangmi.plug.hmi206: it works after some retries
- Mi Range Extender AC1200 - chuangmi.plug.v1: device connected, by the entities are not available

The token might change, and you need to reply the procedure in that case. Xiaomi Home app is a more reliable option. 

Note: credentials are passed at runtime (CLI / interactive / QR), never stored in this repo. Do not commit `--output` JSON files.
