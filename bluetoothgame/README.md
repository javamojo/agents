# Cat & Mouse — a Bluetooth proximity chase game

Everyone opens the app nearby. One player is secretly the **mouse**; everyone
else is a **cat**. Cats don't know who the mouse is — they only get a
hot/cold proximity reading from Bluetooth signal strength (RSSI) and have to
narrow it down by walking around. The system randomly (and semi-strategically)
reassigns the mouse role mid-game to keep cats from settling on an answer,
and sometimes swaps the whole mission to "chase the food" instead.

There is no backend server. Every device is just a phone running this app;
one of them acts as the session **host** (whoever starts the game), but the
host is a role a phone plays, not separate infrastructure.

## How the game works

- **Roles**: `mouse` (one player), `cat` (everyone else), or `food` during a
  food mission (one designated non-mouse player).
- **Proximity**: each cat's phone scans for BLE advertisements and smooths
  the RSSI of whichever player is currently the target (mouse or food) into
  a 6-step hot/cold reading — see `src/ble/rssi.ts`.
- **Catching**: when a cat's smoothed RSSI to the target crosses a threshold
  (`GameConfig.catchRssiThreshold`, default -55 dBm — close range), that's a
  catch. See `GameEngine.reportRssi`.
- **The "smart" switch**: on a random timer (`min/maxMouseSwitchIntervalMs`)
  or immediately after a catch, the host reassigns the mouse. Selection
  (`pickNextMouse` in `src/game/GameEngine.ts`) is weighted, not uniform:
  - Players who've been mouse less often are strongly favored (fairness +
    unpredictability — nobody can assume they're safe).
  - Among otherwise-equal players, whoever currently has the weakest/least
    recent RSSI reading (hardest for cats to find) is favored, so the switch
    actively works against the cats instead of just being noise.
  - Whoever was just caught is excluded from the very next pick.
- **Food missions**: some scheduled switches (`foodMissionChance`) turn into
  a `chase_food` mission instead of a mouse reassignment — a random player
  becomes "food" for `foodMissionDurationMs`, then the game reverts to
  chasing a (newly picked) mouse.
- All of this logic is transport-agnostic pure TypeScript in
  `src/game/GameEngine.ts`, fully unit-tested with fake timers/RNG in
  `GameEngine.test.ts` — no device or emulator needed to verify game logic.

## Architecture

```
src/
  game/          Pure game logic — GameEngine, types, the "smart" mouse
                 picker. No React/React Native/BLE imports; unit-testable
                 in plain Node.
  ble/           BLE transport layer, behind a BleAdapter interface:
                 - types.ts, constants.ts      shared types + UUIDs
                 - protocol.ts, base64.ts       presence-token + chunked
                                                 message wire format
                 - rssi.ts                      RSSI smoothing + hot/cold
                                                 mapping (unit-tested)
                 - MockBleAdapter.ts            in-process simulator, no
                                                 radio — used for dev/demo,
                                                 including Expo web
                 - RealBleAdapter.ts            on-device adapter; central
                                                 role via react-native-ble-plx
                 - PeripheralBackend.ts         advertising + GATT-server
                                                 role, currently a stub
                                                 (see "BLE reality check")
  state/         GameContext.tsx — wires GameEngine + a BleAdapter into
                 React, exposed via useGame().
  screens/       Home (name entry) → Lobby (player list) → Game (role,
                 proximity meter, alerts).
  components/    RoleBadge, ProximityMeter, PlayerList.
  utils/         Haptics + human-readable copy for each alert type.
```

Why one device is "host" instead of true mesh consensus: someone has to hold
the single authoritative answer to "who is the mouse right now," or two
phones could disagree. The host is just the player whose GameEngine instance
is authoritative for this session; it runs the scheduling/catch logic and
pushes the resulting `GameState` to everyone else. That's "peer-to-peer" in
the sense that matters here — no server, no cloud, nothing but the phones in
the room — the host is simply one of them.

### Never expose the mouse's identity in the UI

`PlayerList` intentionally never renders anyone's role but your own — see
the comment in `src/components/PlayerList.tsx`. The proximity meter reflects
RSSI to *the target*, not to any specific named player, on purpose: the
whole game is having to physically test who's who.

## BLE reality check (read before building on this)

BLE has two logical roles: **central** (scans, connects out) and
**peripheral** (advertises, optionally runs a GATT server others connect
to). Every phone in this game needs to do both — advertise its presence to
be found, and scan to find others.

- **Central/scanning is solid**: `RealBleAdapter` uses
  [`react-native-ble-plx`](https://github.com/dotintent/react-native-ble-plx),
  a mature, widely-used library, for scanning, connecting to the host, and
  reading/writing/monitoring GATT characteristics.
- **Peripheral mode is the hard, unfinished part.** There isn't a single
  well-maintained RN library that does BLE advertising + a GATT server
  cleanly on both iOS and Android today. This is deliberately isolated
  behind `PeripheralBackend` (`src/ble/PeripheralBackend.ts`) so the rest of
  the app doesn't care which library ends up implementing it. Candidates to
  evaluate on real hardware: `react-native-ble-peripheral`, or a small
  custom native module wrapping `CBPeripheralManager` (iOS) /
  `BluetoothGattServer` (Android) directly. `UnimplementedPeripheralBackend`
  is wired in as the default and throws a clear error if you try to
  advertise/host without picking one.
- **iOS advertisement payload limit**: `CBPeripheralManager.startAdvertising`
  only accepts a local name and service UUIDs — no manufacturer/service data
  — so the over-the-air advertisement can only carry a short encoded token
  (`encodePresenceToken` in `protocol.ts`: `"CM:<8-char id prefix>:<role>"`).
  Anything bigger (full game state, RSSI reports) goes over an actual GATT
  connection after a central connects, which both platforms support fully —
  see the chunked message protocol in `protocol.ts` and the wire-format
  contract documented on `PeripheralBackend.notifyState`/`startGattServer`.
- Android also needs runtime permission prompts
  (`ACCESS_FINE_LOCATION` pre-Android 12, `BLUETOOTH_SCAN` /
  `BLUETOOTH_CONNECT` / `BLUETOOTH_ADVERTISE` on Android 12+) that this repo
  doesn't request for you — wire those into your app's permission flow
  before calling `BleAdapter.requestPermissions()`.

## Running it

```bash
npm install

npm run web         # demo the full game loop in a browser using MockBleAdapter
                     # (no Bluetooth involved — see MockBleAdapter.ts)
npm run android      # real device/emulator (needs PeripheralBackend wired up
npm run ios          #  before multiplayer over real BLE will work — see above)

npm test             # GameEngine + rssi unit tests (pure logic, no device needed)
npm run typecheck    # tsc --noEmit
```

`GameContext.tsx` currently always plays this device as host against a few
simulated peers from `MockBleAdapter`, which is enough to develop and demo
the entire game loop (lobby, role alerts, proximity meter, mission
switching) without multiple physical phones. Swapping in `RealBleAdapter`
there (once a `PeripheralBackend` is picked and implemented) and adding a
"join by nearby host" flow to `HomeScreen`/`GameContext` is the remaining
step for real multi-phone play.

## Tuning the game

All of the knobs live in `GameConfig` (`src/game/types.ts`,
`DEFAULT_GAME_CONFIG`): catch distance, min/max time between mouse switches,
how often a switch becomes a food mission instead, and how long a food
mission lasts.
