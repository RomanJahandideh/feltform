# Optional actuator protocol (future work, not implemented)

A local WebSocket stream could drive fans, lights, thermal pads or haptics as **actuator representations** of proxy values
at the walkthrough probe. These are representations, never validated temperature or wind commands.

## Messages

```json
{ "type": "wind", "source": "windExposureProxy", "normalized": 0.42, "directionDeg": 120, "timestamp": "session-relative" }
```

```json
{ "type": "thermalRepresentation", "source": "humanHeatStressProxy", "normalized": 0.68, "timestamp": "session-relative" }
```

`normalized` is the proxy value in 0..1. `timestamp` is milliseconds since session start (no wall clock). Additional
control messages: `{ "type": "enable" }`, `{ "type": "disable" }`, `{ "type": "heartbeat" }`, `{ "type": "stop" }`.

## Safety requirements (mandatory before any device is connected)

- **Explicit enable**: devices start disabled; the participant and researcher must both enable output in the UI.
- **Emergency stop**: a visible stop control and a keyboard shortcut send `stop`; the device bridge must also have a
  physical stop.
- **Bounds**: the bridge maps 0..1 to a device range set by the researcher well inside the manufacturer's safe limits;
  thermal devices need a hard temperature cap enforced in firmware, not in FeltForm.
- **Rate limit**: at most 2 messages per second per channel; changes are slew-limited.
- **Watchdog**: the device returns to a neutral state if no heartbeat arrives for 2 seconds or the socket closes.
- **Local only**: `ws://localhost`, no remote control.
- **Ethics**: any participant use requires REB/IRB approval covering the device.
