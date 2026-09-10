// shelly_heater_interlock.js v3 - Shelly 2PM Gen4, Switch profile, S1 Detached FOLLOW mode
// Copy-paste to: heater 2PM -> Scripts -> New -> Save + Run on boot + Start
// O0 (switch:0) = HEAT_ON wire, O1 (switch:1) = HEAT_OFF wire
// Rules: both OFF = safe hold, both ON = forbidden -> collapse to both OFF.
// S1 FOLLOW: S1 physically ON (230V) -> Heater ON, S1 physically OFF (0V) -> Heater OFF.
// Callers (HA/App) MUST do break-before-make: OFF opposite, wait 500ms-1s, ON desired.
// This script is the safety net + S1 follow driver. No HTTP needed.
//
// LIMITATION (software interlock only, NOT a veto):
//   Shelly scripts CANNOT intercept or refuse Switch.Set. They only react AFTER
//   the relays have already moved. So if App/HA/API forces O1 ON while O2 is ON,
//   the outputs ARE really ON-ON (both wires live) for ~100-300ms
//   (50ms defer + RPC + relay operate time), THEN this script detects 1+1 and
//   collapses to OFF-OFF. Normal flows must therefore use break-before-make and
//   never command ON-ON. If the load cannot tolerate even a brief ON-ON overlap,
//   add a hardware interlock (e.g. mechanical changeover contactor with NC
//   auxiliaries fed by O1/O2) so Shelly ON-ON still yields only one live wire out.

let ON_ID = 0;
let OFF_ID = 1;
let busy = false;
let pendingTarget = null; // null / true=HEAT ON / false=HEAT OFF
let lastCmd = null; // 0 = heater ON wire active, 1 = heater OFF wire active
let lastS1State = null;
let lastS1Ms = 0;

function log(m) { print("[heater-interlock] " + m); }

function isOn(id) {
  try { return Shelly.getComponentStatus("switch:" + id).output === true; }
  catch (e) { return false; }
}

function fixBothOn() {
  if (!isOn(ON_ID) || !isOn(OFF_ID)) return;
  if (busy) return;
  busy = true;
  log("ILLEGAL both ON -> both OFF, waiting explicit command");
  Shelly.call("Switch.Set", { id: ON_ID, on: false });
  Shelly.call("Switch.Set", { id: OFF_ID, on: false }, function (r, c, m) {
    busy = false;
    // Do NOT auto-restore. Heater is latching so both OFF holds last state safely.
  });
}

// Safe S1 FOLLOW driver with break-before-make + idempotence + queueing
// targetOn=true  -> OFF-wire OFF, 500ms, ON-wire ON  (Heater ON)
// targetOn=false -> ON-wire OFF, 500ms, OFF-wire ON (Heater OFF)
// Idempotence is vs HEATER outputs (not vs last S1): if heater already in the
// requested state it logs no-op and returns, so SW/App overrides are kept until
// the next S1 press re-asserts the fallback level.
function driveTo(targetOn) {
  // Idempotent vs heater state -> no change if already there (still logs, so a
  // re-press with same S1 visibly confirms "already HEAT ON/OFF").
  if (targetOn && isOn(ON_ID) && !isOn(OFF_ID)) { lastCmd = ON_ID; log("S1 follow: already HEAT ON, no change"); return; }
  if (!targetOn && !isOn(ON_ID) && isOn(OFF_ID)) { lastCmd = OFF_ID; log("S1 follow: already HEAT OFF, no change"); return; }
  if (busy) { pendingTarget = targetOn; log("busy, queued " + (targetOn ? "HEAT ON" : "HEAT OFF")); return; }
  busy = true;
  pendingTarget = null;
  let offId = targetOn ? OFF_ID : ON_ID;
  let onId = targetOn ? ON_ID : OFF_ID;
  lastCmd = onId;
  log("S1 follow -> " + (targetOn ? "HEAT ON" : "HEAT OFF") + " seq");
  Shelly.call("Switch.Set", { id: offId, on: false }, function (r, c, m) {
    Timer.set(500, false, function () {
      Shelly.call("Switch.Set", { id: onId, on: true }, function (rr, cc, mm) {
        busy = false;
        if (pendingTarget !== null) {
          let t = pendingTarget;
          pendingTarget = null;
          driveTo(t);
        }
      });
    }, null);
  });
}

// Track last explicit single-ON, log single-output changes, catch illegal state
let lastReport = "";
Shelly.addStatusHandler(function (st) {
  if (st.component !== "switch:0" && st.component !== "switch:1") return;
  // Defer a tick so getComponentStatus is fresh
  Timer.set(50, false, function () {
    let s0 = isOn(ON_ID);
    let s1 = isOn(OFF_ID);
    let key = (s0 ? "1" : "0") + (s1 ? "1" : "0");
    if (s0 && s1) { log("output: ILLEGAL both ON -> collapsing to both OFF"); fixBothOn(); lastReport = key; return; }
    if (key === lastReport) return; // deduplicate the two events of one sequence step
    lastReport = key;
    if (s0 && !s1) { log("output: HEAT ON (switch:0 ON, switch:1 OFF)"); lastCmd = ON_ID; }
    else if (!s0 && s1) { log("output: HEAT OFF (switch:0 OFF, switch:1 ON)"); lastCmd = OFF_ID; }
    else { log("output: both OFF (safe hold, heater keeps last latch)"); }
  }, null);
});

// S1 in Detached mode only emits events, does not drive relays (this is why Detached).
// FOLLOW-ON-PRESS mode: every S1 press is evaluated against HEATER state, not against
// previous S1. S1 true (230V) wants HEAT ON, S1 false (0V) wants HEAT OFF. Buttons are
// a fallback: SW/App may misalign heater between presses; the next press re-asserts
// the S1 level (or logs already-there no-op). Only the duplicate event+status callback
// for the SAME physical edge (<500ms, same level) is ignored.
function handleS1(state, src) {
  if (typeof state !== "boolean") return;
  let now = Date.now();
  if (state === lastS1State && (now - lastS1Ms) < 500) return; // same edge via event+status
  lastS1State = state;
  lastS1Ms = now;
  log("S1 " + (src || "press") + ": " + (state ? "ON->HEAT ON" : "OFF->HEAT OFF"));
  driveTo(state);
}

Shelly.addEventHandler(function (ev) {
  if (ev.component !== "input:0") return;
  let info = ev.info || {};
  if (typeof info.state === "boolean") handleS1(info.state, "event");
  else if (info.event === "on") handleS1(true, "event");
  else if (info.event === "off") handleS1(false, "event");
  // ignore bare "toggle" without state: wait for state status update below
});

Shelly.addStatusHandler(function (st) {
  if (st.component !== "input:0") return;
  let s = null;
  try {
    if (st.delta && typeof st.delta.state === "boolean") s = st.delta.state;
    else s = Shelly.getComponentStatus("input:0").state;
  } catch (e) {}
  if (typeof s === "boolean") handleS1(s, "status");
});

// Boot: init from restored state, fix illegal both-ON, remember S1 level WITHOUT driving.
// Passive boot: outputs untouched on restart. driveTo() runs only on future S1 CHANGES.
// This respects "Restore last state" + "no edge, no action". First S1 ON->1-0, OFF->0-1 aligns.
Timer.set(1000, false, function () {
  log("started. ON=switch:0 OFF=switch:1 S1=detached follow");
  if (isOn(ON_ID) && !isOn(OFF_ID)) lastCmd = ON_ID;
  else if (!isOn(ON_ID) && isOn(OFF_ID)) lastCmd = OFF_ID;
  fixBothOn();
  try {
    let s1 = Shelly.getComponentStatus("input:0").state;
    if (typeof s1 === "boolean") {
      lastS1State = s1;
      lastS1Ms = Date.now();
      log("boot S1=" + (s1 ? "ON" : "OFF") + " remembered, waiting for press (outputs untouched)");
    } else {
      log("boot S1 read non-boolean, waiting for first S1 event");
    }
  } catch (e) { log("boot S1 read failed, waiting for first S1 event"); }
}, null);
