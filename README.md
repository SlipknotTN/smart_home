# Smart Home utilities

Personal utilities for smart home: scripts for Home Assistant, Shelly, Xiaomi, etc.

## Contents

- `heater/` — Shelly 2PM Gen4 interlock script + docs to drive a latching 230V heater pilot (ON-wire / OFF-wire) with mutual exclusion, S1 fallback, and a single virtual switch in Home Assistant.
- `xiaomi_token_extractor/` — Docker wrapper around upstream [Xiaomi-cloud-tokens-extractor](https://github.com/PiotrMachowski/Xiaomi-cloud-tokens-extractor) to extract tokens needed to connect Xiaomi devices to Home Assistant.
