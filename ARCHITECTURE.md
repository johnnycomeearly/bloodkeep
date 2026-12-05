# Bloodkeep architecture

## The one rule
- **Gameplay** (`src/game/*`, `src/input`, `src/audio`, `src/components`) only manages positions, rotations, hitboxes and states.
- **Visuals** (`src/visuals.js`) is the ONLY file with textures, materials, shaders, lighting, sky, meshes and effects.
- `src/config.js` has `export const GREYBOX_MODE = false;`
  - `true`  = no textures, flat-coloured boxes/capsules/points, simple lights (best for working on mechanics)
  - `false` = the full detailed look, exactly as before.

Gameplay never imports `visuals.js`, except `App.js`, which calls `createVisuals` / `disposeVisuals`.

## How existing things get drawn (automatic)
Gameplay emits events on `world.bus`; `visuals.js` listens. Gameplay does nothing visual itself.
Enemies (`enemy:spawn`, `enemy:wound`, `enemy:sever`, `enemy:armorBreak`, `enemy:die`, `enemy:gib`),
projectiles (`projectile:spawn/remove`), shockwaves, pickups (`pickup:spawn/take`), gibs (`gib:spawn/remove`),
blood (`blood:splat`, `blood:wallsplat`, `blood:footprint`), `pellet:wall`, `weapon:fire`, `exec:hit`, `player:hurt`, `player:land`, `level:loaded`, `world:reset`.
Enemy visuals read the enemy object each frame: `x, y, z, yaw, pitch, alive, removed, hurtFlash, parts[name].severed`.
In greybox each enemy is one box per hitbox part, so what you see IS the hitbox.

## Hook functions exported by `visuals.js` (for NEW entities)
```js
import { createEntityVisual, updateVisualTransform, setVisualColor,
         setVisualVisible, removeVisual } from "./visuals.js";

createEntityVisual(type, id, opts)   // type: "box" | "sphere" | "cylinder" | "capsule"
   // opts: { size: 1 or [w,h,d], radius, height, color: 0xff0000, pos:{x,y,z}, rot, visible }
updateVisualTransform(id, pos, rot)  // pos {x,y,z}; rot = yaw number, or {x,y,z} radians, or {yaw,pitch,roll}
setVisualColor(id, 0x00ff00)         // e.g. flash when hit
setVisualVisible(id, false)
removeVisual(id)                     // safe with unknown ids
```
Ids can be any number or string you choose. Visuals made this way are cleared on `world:reset`.
They look the same in both modes (flat colour).

Example (a trap):
```js
createEntityVisual("cylinder", "trap1", { radius: 0.6, height: 0.2, color: 0xff3300, pos: {x:10,y:0.1,z:5} });
updateVisualTransform("trap1", {x:10,y:0.1,z:5}, trap.angle);
removeVisual("trap1");
```
Other exports: `createVisuals(canvas, world, opts)`, `disposeVisuals()`, `GREYBOX_MODE`.

## Build
`npm install`, then `node build.mjs` (one file: `bloodkeep.html`) or `node build.mjs --greybox`
(also writes the test-only `bloodkeep-greybox.html`). `node build.mjs --dist` builds the
served `dist/` version used by the desktop app and `npm run dev`.

## Notes
- This project was rebuilt into real ES modules from the compiled files; three.js now comes from npm.
- Physics is custom (`src/game/physics.js`); there is no Rapier.

## Harpoon (gameplay, `src/game/world.js`)
- Hit a torso: enemy is hooked. Hold Harpoon to reel in. When fully reeled in, press Harpoon again to fling them out (`_flingReeled`).
- Hit a head/limb: it is severed and caught on the harpoon (`harpoon.carry`). Press Harpoon again to throw it (`harpoon.thrown`); it injures the enemy it hits (`HARPOON_CFG.throwDmg` in constants.js) and then drops as a gib.

## Enemy behaviour (`src/game/enemies.js`)
- `runEnemyAI(e, ctx, dt)` is what the world calls. It first tries a **tactic** (flank, lurk, fall back, take cover; weights per type in `TACTIC_WEIGHTS`), then the enemy's normal AI. Tactics stop on damage, stun, attack range or timeout.
- **Gargoyles** are winged: they fly, circle, swoop past and stomp from above (shockwave on landing). They never shoot. With both legs gone they crawl and claw.
- Enemies also spawn on raised catwalks (see `_placeEntities` in `src/game/rng.js`; the 5th number of `spawnEnemy` is the walkway height).

## Levels, enemies and pickups (latest)
- `src/game/generator.js` builds every level at random (rooms, catwalks/walkways, trunks or pillars, enemies). Same flow each time: start -> hub -> key across a chasm/ravine -> arena -> gate -> exit. Level 1 = castle, level 2 = demon forest (30-36 tall canopy ceiling, giant trunks, wooden walkways).
- The only pickup is the key. Shotgun holds 8 shells; tearing an arm off with the harpoon refills it.
- Enemy attacks are unique per type (see `ENEMY_AIS` in `enemies.js`); `FLYERS` in constants.js lists winged types (gargoyle, owl).

## PS1 look
`src/config.js` holds the PS1 control panel (on/off, PixelSize, WobbleAmount, ColorBanding, FogDistance, FogColor). Press O in-game to toggle. It only changes drawing code in `visuals.js`; nothing in `src/game/` is touched.
