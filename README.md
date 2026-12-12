# Last Harbor: Departure

English · [简体中文](README.zh-CN.md)

**[Play online](https://lastharbor.zhuiguang.tech/)** · [Gameplay video (1:14)](docs/media/gameplay.mp4) · [Run locally](#run-locally) · [v1.1.5 release notes](CHANGELOG.md)

[![Last Harbor: Departure — play the campaign](docs/media/last-harbor-title-en.jpg)](https://lastharbor.zhuiguang.tech/)

**Zijin Harbor, 2029 · Day 7 · 23:47**

You're a maintenance technician, separated from your crew in the dark of a sealed cargo port. The evacuation has stopped. Yet a voice over the loudspeakers keeps announcing one last boat from Berth 7.

*Last Harbor: Departure* is a **five-chapter, single-player survival horror game** played in first person. Find your way through the container yard, get the gates working and reach the water before dawn. Infected dockworkers and the port's security forces will turn on each other. Sometimes the best way through is to wait.

## Your first night

Use a **desktop browser with WebGL 2 and hardware acceleration**, a keyboard and a mouse. Choose **English** or **简体中文** at the top right as the game loads. You can switch again in Settings.

- **Find your bearings.** Move with **WASD**, look with the mouse, press **Q** for light and **E** to interact. **M** opens the map and objective log. Gold diamonds mark objectives and blue crosses mark supplies. You choose the route.
- **Take shelter.** In Chapter 2, look for white guard booths with green crosses. Open the door and step inside to resupply and lose your pursuers. All three booths are optional.
- **Pick up where you left off.** The browser saves your equipment and progress at each chapter entrance. Continue and Retry return you there. Saves are specific to the browser and site. Clearing site data removes them.
- **Tune performance.** Auto graphics targets 30 or 60 FPS. Press **F3** for diagnostics. See [Graphics settings](docs/GRAPHICS.md) to export a local report.

<details>
<summary>All controls and mouse settings</summary>

| Input | Action |
| --- | --- |
| W / A / S / D | Move |
| Mouse | Look |
| Left click | Shoot / attack |
| Right click | Aim |
| 1 / 2 / 3 | Rifle / P12 pistol / knife |
| R | Reload |
| Shift | Sprint |
| Ctrl or C | Crouch |
| Space | Jump |
| Q | Toggle flashlight |
| E | Interact |
| P / Esc | Pause |
| M | Open or close the tactical map and objective log |
| N, [ and ] | Toggle or zoom the minimap |
| Drag or arrow keys on the map | Pan |
| Wheel or + / − on the map | Zoom |
| Space / Esc on the map | Recenter / return to the game |
| F3 | Toggle performance diagnostics |
| ← / → or Space during story screens | Previous / next page. Space advances. |
| Enter on the final story page | Confirm / continue |

Weapons must be picked up separately. Follow the on-screen confirmation prompt for briefings and dialogue.

In Settings, Mouse look defaults to Auto. It uses a free cursor on detected software renderers and pointer lock on supported hardware-accelerated browsers. Choose Free cursor or Capture to override it. With the cursor free, hold it at the edge of the screen to keep turning.

</details>

## What's new in v1.1.5

Quick turns retain mouse movement batched by the browser. The game prepares nearby scenery during idle time and does less repeated work when crowds move through the port. F3 reports now highlight long frames. Thanks to [@Xymxhenry](https://github.com/Xymxhenry) for [PR #2](https://github.com/zhuiguang49/LastHarbor-Departure/pull/2).

## Run locally

**Prebuilt game** · Download the `-web.zip` asset from [GitHub Releases](https://github.com/zhuiguang49/LastHarbor-Departure/releases/latest), extract it and run `python3 -m http.server 4181 --bind 127.0.0.1` in the folder containing `index.html`. Open [the local game](http://127.0.0.1:4181/).

### Build from source

Install **Git, Node.js 20+ and npm**.

```sh
git clone https://github.com/zhuiguang49/LastHarbor-Departure.git
cd LastHarbor-Departure
npm ci
npm run dev
```

Open [http://127.0.0.1:4181/](http://127.0.0.1:4181/) and choose **New game**. Press **Ctrl+C** to stop. Run `npm run dev` again after editing source files. Use `npm start` to serve an existing build. The live site and localhost keep separate saves.

### Static hosting

| Destination | Build command | Mount path |
| --- | --- | --- |
| Local preview or your own host | `npm run build` | `/` |
| Official site | `npm run build:pages` | `/` with the official `CNAME` |
| GitHub Pages project site | `npm run build:pages:project` | `/LastHarbor-Departure/` |

Each build replaces `dist/`. Serve its **entire contents** over HTTP or HTTPS at the matching path, with JavaScript MIME types for `.mjs`. Opening the HTML directly from disk can block the game. Source lives on `main` and the official site serves the published files from `gh-pages`. See the [deployment guide](docs/DEPLOYMENT.md).

<details>
<summary>Testing and development</summary>

Run `npm test` after a build to check gameplay and the static package. With Chrome installed and `npm start` running in a separate terminal, run `npm run test:browser` to check startup, language selection, input, audio and menus. Run `npm run benchmark` for the Chapter 1 sample.

[Navigation](docs/NAVIGATION.md) · [Blackbox Yard](docs/CH2-GAMEPLAY.md) · [Infected AI](docs/INFECTED-AI.md) · [Combat](docs/COMBAT.md) · [Localization](docs/LOCALIZATION.md) · [Performance](docs/PERFORMANCE.md)

</details>

## Credits

This game builds on [Saltline](https://saltline.games/play/index.html), created in [Felix Rieseberg's](https://github.com/felixrieseberg) Claude Fable 5.2 experiment. Its harbor, renderer and core game technology form the foundation of this adaptation. Thanks to **几猫汉化版** for the Chinese localization. Selected 3D assets were made or processed with [Tripo AI](https://www.tripo3d.ai/). Infected sounds from [ElevenLabs](https://elevenlabs.io/) complement the original procedural audio and new synthesized effects. See [full credits](CREDITS.md).

<p><a href="https://threejs.org/"><img src="docs/media/tech-threejs.svg" width="28" height="28" alt="Three.js"></a> Three.js &nbsp; <a href="https://www.khronos.org/webgl/"><img src="docs/media/tech-webgl.svg" width="28" height="28" alt="WebGL"></a> WebGL &nbsp; <a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript"><img src="docs/media/tech-javascript.svg" width="28" height="28" alt="JavaScript"></a> JavaScript</p>

## License

Original LastHarbor contributions are licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). Commercial use requires separate permission. Please retain the attribution in [NOTICE](NOTICE) and review the [third-party notices](THIRD_PARTY_NOTICES.md).
