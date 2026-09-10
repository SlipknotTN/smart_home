# Heater control with Shelly 2PM Gen4 — interlock plan

## System

- Shared flat heater, latching / bistable 230V pilot signal (low current, to contactors).
- `O1 (switch:0) = HEAT_ON wire`, `O2 (switch:1) = HEAT_OFF wire`.
- Heater keeps last state: 230V pulse on one wire latches, stays until opposite wire gets 230V.
- `both OFF = safe hold` (keeps last latched heater state).
- `both ON = FORBIDDEN` — effect unknown, could damage shared system. Must never happen.
- Shelly: `Shelly 2PM Gen4`, Switch profile. One physical input from Shelly Wall Display relay to `S1`.
- Power-on policy: `Restore last state` (requested).

## Why not Cover/Shutter mode

Cover mode has firmware interlock, but forces `Movement Time Limit 0.1–300s` auto-stop.
We need to hold 230V indefinitely for consistency with old thermostat. Rejected.

## Architecture (defense in depth)

```
HA switch.heater (single virtual command)
  -> HA script: turn OFF opposite, delay 1s, turn ON desired
    -> switch.shelly_ch1 / switch.shelly_ch2 (standard Shelly integration)
      -> Shelly 2PM relays O1/O2
        -> Shelly script watchdog (this repo): collapses both-ON to both-OFF in ms
```

- HA alone is NOT safe (WiFi race, offline, Shelly App bypasses HA).
- Shelly script is the safety source of truth, works even if HA offline.
- No HTTP endpoint needed. Use standard HA entities.

## Shelly device settings (on the 2PM that drives the heater, NOT the Wall Display)

- `Device Profile: Switch` (not Cover). Note: changing profile reboots and clears schedules/actions.
- `O1 name: heater_on`, `O2 name: heater_off`.
- `Inputs S1/S2: Detached` — critical. In Switch/Button/Edge mode S1 would directly drive O1 and bypass interlock, allowing both ON. In Detached, S1 only emits events, script decides safely.
- `Auto ON/OFF timers: Disabled`.
- `Action on power on: Restore` (your choice). Script on boot fixes `both ON -> both OFF`.
- Same phase on L1/L2. Signal load only. Breaker OFF, qualified work — shared building system.

Where to put script: Shelly App/Web on the heater 2PM only:
`App -> Devices -> Shelly 2PM Gen4 (heater) -> Settings -> Scripts -> New -> paste shelly_heater_interlock.js -> Save -> enable Active + Run on boot -> Start`.
Do NOT put it on the Wall Display. Wall Display just closes/opens 230V to S1.

## S1 behavior: FOLLOW-ON-PRESS, fallback (not toggle)

- `S1 Detached`, Wall Display relay drives `S1` with maintained level.
- `S1 ON (230V) press -> wants HEAT ON: OFF-wire OFF, 500ms, ON-wire ON`.
- `S1 OFF (0V) press -> wants HEAT OFF: ON-wire OFF, 500ms, OFF-wire ON`.
- Evaluated vs HEATER outputs, not vs last S1: SW/App may misalign between presses, next press re-asserts S1 level or logs `already HEAT ON/OFF, no change`.
- Only duplicate event+status for same edge (<500ms) is ignored. Queued if busy.
- Suits two separate On/Off buttons on Wall Display. Passive boot: outputs untouched, S1 level only remembered; first S1 press aligns.
- Buttons are fallback, last press wins: HA/App direct control works until next S1 press.

## Files

- `shelly_heater_interlock.js` — copy-paste to Shelly. Watchdog + S1 follow driver. No HTTP needed.
- `heater_pilot.yaml` — HA package for Option A below (helpers, scripts, template switch, automations in one file).

## Home Assistant — pick ONE option

Single virtual command in both options: `switch.heater`. Expose only it to dashboards/voice/automations, never the raw Shelly channels.

### Option A: YAML package (recommended)

1. Find your real entity IDs: HA `Settings -> Devices & services -> Shelly -> heater 2PM`. Note which channel is ON-wire (`switch:0`/`O1`) and which is OFF-wire (`switch:1`/`O2`).
2. Copy `heater_pilot.yaml` from this repo into your HA config dir (where `configuration.yaml` lives) as `packages/heater_pilot.yaml`.
3. In that copy, find/replace all `switch.shelly_heater_on_wire` -> your ON channel and `switch.shelly_heater_off_wire` -> your OFF channel.
4. In `configuration.yaml`, ensure packages are enabled (skip if present):
   ```yaml
   homeassistant:
     packages: !include_dir_named packages
   ```
5. `Developer Tools -> YAML -> Check configuration`, then Restart HA (needed once — new helpers come from the package).
6. Verify you have `switch.heater`, `script.heater_turn_on/off`, `input_boolean.heater_cmd/busy`, and 3 automations. Toggle `switch.heater` and check the script trace: OFF opposite -> 1s -> ON target.

### Option B: UI only (no files)

1. Find your real entity IDs as in Option A step 1.
2. Helpers: `Settings -> Devices & services -> Helpers -> Create helper -> Toggle`: `Heater commanded state` (`input_boolean.heater_cmd`) and `Heater sequence lock` (`input_boolean.heater_busy`).
3. Scripts: `Settings -> Automations & scenes -> Scripts -> Add script -> ⋮ -> Edit in YAML`. Create `Heater turn ON` / `Heater turn OFF` by pasting the matching `script.heater_turn_on` / `script.heater_turn_off` sequence from `heater_pilot.yaml` (with your entity IDs). Key points: `mode: queued`, wait for lock, OFF opposite -> 1s -> ON target, verify exclusivity, set `heater_cmd`, always release the lock (notify on failure).
4. Template switch: `Helpers -> Create helper -> Template -> Switch`: Name `Heater`, state `{{ is_state('input_boolean.heater_cmd', 'on') }}`, availability excludes `unavailable` of both Shelly channels, `turn_on: script.heater_turn_on`, `turn_off: script.heater_turn_off`.
5. Automations: `Automations & scenes -> Add automation -> ⋮ -> Edit in YAML`, paste the 3 automations from `heater_pilot.yaml` (watchdog, lock reset on HA start, sync helper).

## What HA shows when outputs change outside HA (App / S1)

HA sees the raw Shelly channels change ~1-2s later via the Shelly integration. The `Heater sync helper from outputs` automation then aligns the virtual state:

| Outputs ON-wire / OFF-wire | Meaning | `switch.heater` shows |
|---|---|---|
| ON / OFF (`1-0`) | Heater ON | ON |
| OFF / ON (`0-1`) | Heater OFF | OFF |
| OFF / OFF (`0-0`) | Safe hold — heater keeps last latch, state not inferable from wires | Keeps last commanded state (correct: physical heater matches it) |
| ON / ON (`1-1`) | Illegal, transient | Watchdog collapses to `0-0` + notify; helper untouched, re-command explicitly |

Notes:
- While a `switch.heater` sequence runs (lock held), sync waits for it instead of fighting it; scripts set the helper themselves.
- After an HA restart the helper restores its persisted value, the lock is cleared, and sync re-evaluates once entities report in — so App/S1 changes made while HA was offline still get reflected.
- `switch.heater` reads the `heater_cmd` helper, not the wires, precisely so `0-0` hold displays correctly. It reports `unavailable` only if a Shelly channel itself is `unavailable`.

## Commissioning (do in order)

1. Wire check, Shelly settings as above, script installed but heater wires disconnected.
2. Multimeter on O1/O2: force both ON from App, verify watchdog collapses to both OFF, log shows `ILLEGAL`.
3. HA single command: toggle `switch.heater` ON/OFF, verify break-before-make in traces (OFF opposite -> 1s -> ON target, helper follows). Test S1 fallback from Wall Display and App-direct changes (sync automation aligns helper).
4. Reconnect heater, pulse ON then OFF, verify.
5. Simulate power cut, WiFi loss, double-command.
