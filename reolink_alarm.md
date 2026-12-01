# Reolink cameras + HA alarm

Goal: cameras are effectively off while the alarm is disarmed and fully active
while it is armed, without using time windows in the Reolink app.
Everything is driven from HA only.

There are two cases:

| Camera | What to switch |
|---|---|
| Supports **Privacy Mode** (indoor E1/E3xx, most battery cameras) | `switch.<camera>_privacy_mode` |
| No Privacy Mode (e.g. outdoor **TrackMix WiFi W760**) | `switch.<camera>_record` + `switch.<camera>_push_notifications` + `switch.<camera>_auto_tracking` |

Privacy Mode is a hardware/firmware feature. Reolink supports it on selected
plug-in Wi-Fi cameras (E1, E1 Pro/Zoom, E321, E330, E331, E340) and most
battery-powered cameras: see the
[Reolink Privacy Mode article](https://support.reolink.com/articles/37046076925209-Introduction-to-Reolink-Privacy-Mode/).
The TrackMix WiFi W760 is not on that list, so no privacy switch will ever
appear for it. For that camera the three switches above are the equivalent.

## Known bug: push notifications on HA 2026.9.1

On Home Assistant **2026.9.1** the Reolink **Push notifications** switch is
broken:

- HA cannot read the current state of `switch.<camera>_push_notifications`.
- Turning it on/off from HA does not change the camera.
- Toggling push in the Reolink app is not reflected in HA.

Until a fixed HA release is installed, the push switch is not effective in
automations. Workaround: leave push enabled in the Reolink app and control it
there if necessary, actually the app notifications are for detections
not triggering alarms (e.g. animal outside). The alarm has its own HA notifications.

## 1. Reolink app: enable everything 24/7

The app schedules still gate recording and push notifications even when the
Home Assistant switches are ON. Set them to all-day and let HA be the only gate.

For each camera in the Reolink app:

- **Recording** → mode **Event / Motion** (not Continuous); schedule **all days,
  00:00–24:00**. There is no dedicated schedule for the AI types you want (person,
  vehicle, animal, pet) just a global selection of the events you want to detect.
- **Push notifications** → ON (and the per-phone toggle in the app).
- **Auto tracking** → ON (PTZ cameras such as TrackMix).
- Optional: siren, floodlight, email and FTP on event.

## 2. Find the entities

**Settings → Devices & services → Reolink → your camera → Entities.** Enable any
disabled entity. Check the real IDs in **Developer Tools → States**.

| Purpose | Typical entity |
|---|---|
| Privacy mode | `switch.<camera>_privacy_mode` |
| Record | `switch.<camera>_record` |
| Push notifications | `switch.<camera>_push_notifications` |
| Auto tracking | `switch.<camera>_auto_tracking` |

`Manual record` is a separate 10-minute recording; keep it OFF.

## 3. Automations

Replace `alarm_control_panel.home` and the entity IDs with yours.

### Indoor camera (privacy mode)

Privacy ON when disarmed, OFF when armed. Leave record/push ON permanently:
privacy mode already blocks capture, recording and push, so there is no need to
toggle them.

```yaml
alias: Indoor camera - privacy follows alarm
description: Privacy ON when disarmed, OFF when armed.
triggers:
  - trigger: state
    entity_id: alarm_control_panel.home
actions:
  - action: "switch.turn_{{ 'off' if trigger.to_state.state.startswith('armed') else 'on' }}"
    target:
      entity_id: switch.indoor_camera_privacy_mode
mode: single
```

Notes:

- While privacy is ON, almost all camera entities are unavailable. Do not put
  the privacy switch in a scene together with other camera settings.
- Turning privacy OFF takes a few seconds for the camera API and streams to
  come back.

### Outdoor camera (no privacy mode)

Explicit values for the three entities: ON when armed, OFF when disarmed.

```yaml
alias: Outdoor camera - record/push/tracking follow alarm
description: All three ON when armed, all three OFF when disarmed.
triggers:
  - trigger: state
    entity_id: alarm_control_panel.home
actions:
  - choose:
      - conditions:
          - condition: template
            value_template: "{{ trigger.to_state.state.startswith('armed') }}"
        sequence:
          - action: switch.turn_on
            target:
              entity_id:
                - switch.outdoor_record
                - switch.outdoor_push_notifications
                - switch.outdoor_auto_tracking
    default:
      - action: switch.turn_off
        target:
          entity_id:
            - switch.outdoor_record
            - switch.outdoor_push_notifications
            - switch.outdoor_auto_tracking
mode: single
```

Notes:

- While disarmed, live view still works and detection still runs; only
  recording, push and auto-tracking stop.
- If you have HA automations that notify from this camera's motion sensors, add
  an alarm-state condition: Reolink push and HA notifications are separate.
- On HA 2026.9.1 the push switch is broken (see **Known bug** above); remove
  `switch.outdoor_push_notifications` from the automation and control push in
  the Reolink app until it is fixed.

## 4. Caveats

- Privacy mode makes entities unavailable; the outdoor switches stay available.
- Auto-tracking OFF does not prevent manual PTZ or guard-return movement.
- App schedules intersect with HA: a window left in the app still limits
  recording and push.
- If a camera has no privacy mode and you need it truly blind, the only real
  options are covering the lens, parking it at a wall preset, or cutting power:
  there is no software equivalent on that model.
