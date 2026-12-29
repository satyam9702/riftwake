# RIFTWAKE

[Play RIFTWAKE in a browser](https://riftwake-breakwater.cometpartridge64.chatgpt.site)

## Campaign · Chapter 01 · The Fall

Earth orbit, 2187. You fly Kestrel and carry the codes that can save 87,000 civilians.

1. Choose **Campaign → Start chapter**. Tap **Ark Royal** or press **T** to set your course. Get within 185 m in 40 seconds. Steering takes over from tracking.
2. Destroy both jammers within 46 seconds. Select their names on the objective strip to track and fire, or switch to Fleet to issue squadron orders. Your fighter brakes at rendezvous and resumes thrust when you track a new target.
3. Decide whether to leave or risk the jump window to rescue Valkyrie. During a rescue, stop all three torpedo boats within 42 seconds. **EMP** or **X** clears incoming shots and disables hostile weapons for nine seconds, once. If Valkyrie falls, the boats turn toward Ark Royal.
4. Stay past the jump for an incoming transmission. Your last successful crossing is saved on this browser. Skirmish statistics remain separate.

The radio dialogue is captioned. Sound includes a generated orchestral opening cue, radio effects, combat audio and a procedural score.

## Skirmish · Operation Breakwater

Select **Breakwater** for the original single-player 3D battle in Vesper Reach. Protect the Ark Royal, destroy two external shield generators and finish the dreadnought. Losing the carrier or all eight of its combat ships ends the mission.

## Play

Use a WebGL 2 browser with hardware acceleration. Rotate a phone to landscape. In Settings, choose Performance for lighter rendering or Cinematic for shadows, image-based lighting and bloom. Auto adapts the rendering resolution when frame times rise. Sound starts on interaction.

| Command | Desktop | Touch |
|---|---|---|
| Select Alpha, Bravo or Frigates | 1, 2, 3 or click a group | Tap a group |
| Center on a squadron | Press its number twice or double-click the card | Double-tap the card |
| Engage, defend carrier, regroup | E, D, G | Engage, Defend, Regroup |
| Pick a dreadnought system | X | Systems |
| Choose a specific fighter | Click a fighter | Tap a fighter |
| Attack, move or defend a ship | Right-click target or empty space | Tap enemy, empty space or carrier |
| Center on a ship | Double-click | Double-tap |
| Orbit and zoom | Drag and scroll | Drag and pinch |
| Pan the fleet view | Shift-drag or middle drag | Two-finger drag |
| Reset the fleet view | C | Center button |
| Freeze the battle to issue orders | Space | Pause |
| Take the controls | F | Pilot |
| Steer | Mouse position, arrows or A/D for turns | Left stick |
| Track a target | T or choose a target in Systems | Track, tap an enemy or choose a target in Systems |
| Release tracking | T or steer with keys | Release or move the stick |
| Throttle | W and S | Left slider |
| Fire plasma | Left button or J | Fire |
| Launch a guided missile | Right button or E while locked | Missile while locked |
| Boost | Shift | Boost |
| Return to command | Tab or F | Fleet |
| Options | Escape | Gear |

Tracking turns the fighter toward the selected enemy and slows it on approach. Boost overrides the speed limit. For automatic plasma fire, set **Auto-fire plasma** to **On lock** in Settings. This option starts off. Missiles always require a manual launch.

Let Alpha screen the carrier until the bombers are down, then send Alpha forward with Engage. The frigates draw turret fire at close range. Tap a generator in the objective strip to attack it with the selected group, or to track it during flight. A shielded dreadnought order redirects allies to the nearest generator. Its siege cannon fires every 80 seconds. Pull back after taking damage to let shields recharge. Fighters that survive a return to command rejoin their current orders.

## Run locally

Use Node.js 24 and npm. Install dependencies with `npm ci`. Start the development server with `npm run dev`. Build with `npm run build` and serve the resulting dist folder over HTTP at the root, or use `npm run preview`. No external assets, backend, credentials or account are needed. Settings and career totals use local browser storage under riftwake-v1. Active battles are session-only.

Run `npm run standalone` to generate a second distribution at `dist/Riftwake.html`. This one-file edition embeds all scripts, audio, models, art, fonts and notices. It can be served on its own and needs no network after it loads.

## Verification

- `npm test` runs deterministic 60 Hz simulation tests including full battles.
- `npm run test:story` verifies the campaign on an emulated touch screen, accelerating portions of combat, then switches back to Breakwater.
- `npm run test:browser` starts an isolated Vite server on loopback port 5162 and runs Chromium using Playwright. Set CHROMIUM_PATH if using a different local browser, or use `npx playwright install chromium`. Tests verify keyboard and simultaneous touch input, command handoff, tactical pause, both reports and replay. They accelerate final combat in the test tab. Captures are stored in test-output.
- To regenerate the fleet with Blender 4.3, run `blender -b -t 2 -P tools/fleet.py`. The generated GLB is already included.

## Assets

Ship geometry and reduced-detail variants are original Blender models generated by tools/fleet.py. Menu art and the panoramic environment were generated for this project. The live battle uses real-time Three.js geometry, procedural armor textures, engine shaders and Web Audio synthesis. Fontsource provides the local Orbitron, Barlow Condensed, Rajdhani and Space Grotesk fonts under the SIL Open Font License. See public/licenses for the included notices.

## Dreadnought systems

Choose **Systems** to freeze the battle while picking an attack order for the selected squadron, or track a target while flying. A disabled engine cluster halts the patrol. The launchers fire guided missiles at nearby attackers every 18 seconds. The hangar launches an interceptor every 100 seconds up to four times. Radar loss reduces enemy accuracy and rate of fire. Destroying both shield generators exposes the hull and reactor. A reactor kill removes 40% of maximum hull health.

A **20-second** warning precedes every siege shot. Use the amber alert to target the glowing conduit. Destroy it before launch to cancel the incoming strike. It reopens during the next cycle. The report counts successful interceptions.
