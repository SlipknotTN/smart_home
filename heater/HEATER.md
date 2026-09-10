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
- Next (not yet): `packages/heater_pilot.yaml` — HA `script.heater_turn_on/off`, `switch.heater` template, `automation.heater_watchdog`.

## Commissioning (do in order)

1. Wire check, Shelly settings as above, script installed but heater wires disconnected.
2. Multimeter on O1/O2: force both ON from App, verify watchdog collapses to both OFF, log shows `ILLEGAL`.
3. Test HA template break-before-make, test S1 toggle from Wall Display.
4. Reconnect heater, pulse ON then OFF, verify.
5. Simulate power cut, WiFi loss, double-command.
