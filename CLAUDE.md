# Bloodkeep — project notes for Claude Code

Browser 3D first-person shooter (Three.js + React for menus, custom physics — no game engine).
Owner: Johnny. **He has no coding experience.** Give complete working code, make safe edits, explain in plain words, no jargon.

## Rules
- Work in small milestones: build one feature, check it works, then move on.
- Keep it lean: do NOT add features, menus or abstractions that were not asked for.
- Never break working controls, movement, shooting, enemies, physics or level layout.
- Make a backup copy of `src/` before any big change.
- Final output is ONE double-clickable HTML file (no server needed).

## Build
```
npm install              # once
node build.mjs           # writes bloodkeep.html + bloodkeep-textured.html (same full-look game)
```
Test by opening the HTML in Chrome.
- GREYBOX is TEST-ONLY now (Johnny never opens it): `node build.mjs --greybox` also writes bloodkeep-greybox.html (enemies as flat hitbox boxes) for checking hitboxes. Keep `GREYBOX_MODE = false` in src/config.js. New features do NOT need a greybox version; only keep greybox from crashing.

## Architecture (see ARCHITECTURE.md)
- `src/game/*` = gameplay only (positions, hitboxes, states). `src/visuals.js` = the ONLY file with textures/meshes/shaders/effects. Game talks to visuals through `world.bus` events (`enemy:die`, `blood:splat`, ...). Only `App.js` imports visuals.js.
- Key files: `game/world.js` (main loop, harpoon, shotgun, splats), `game/enemies.js` (per-type AI in ENEMY_AIS), `game/generator.js` (procedural levels), `game/rng.js` (Level class: grid, floor queries, obstacles, catwalks), `game/physics.js` (collision, raycast, LOS), `game/nav.js` (enemy pathing grid), `game/constants.js` (enemy defs, levels, shotgun config), `input/InputManager.js` (keyboard/mouse/controller), `components/*` (React menus/HUD), `audio/*`.
- Floor queries: `floorAt` (ground only), `floorAtForY(x,z,feetY,step)` (includes catwalks/obstacle tops), `ceilAtForY`. Cell size = 4.5 m. Levels are built with `new Level(index, seed)`.

## What exists
- Level 1 castle ("Bloodkeep"), Level 2 "The Demon Forest" (huge trunks, canopy ceiling, wood walkways/ramps). Both procedurally generated (rooms/enemy placement mixed per run), key + gate flow.
- Level 3 "The Moon Towers" (`generateTower` in generator.js, `TOWER` + `TOWER_PLAN`): FOUR round stone towers (inner R 15 m, walls 3 m), each 14 m higher than the last: T1 floor 0 -> top 14, T2 14 -> 28 (east), T3 28 -> 42 (north), T4 42 -> 56 (west). Each tower's floor (grid cells) is at the height you enter it; one lap of wooden ramps (4 x 3.5 m, corner landings) spirals up the wall to a top deck. From each deck a doorway + short catwalk lead onto a stone SKY-BRIDGE (raised outdoor grid region `tw_bridge_n`, floor = deck height, 1.3 m solid parapets, no battlements; `level.towerBridges` for `buildBridgeMesh` piers/sides) arriving on the next tower's floor. T4's top opens north into the Moon Throne exit room. NO KEY: the final gate starts unlocked (buildWorld + loadLevel). Player can't fall out: parapets are solid cells, falls inside a tower land on its own floor. Round walls are NOT grid cells: `level.towers[]` {cx,cz,R,ROUT,base,top,ceil,doors,windows,hangers} (`level.tower` getter = first, for "is tower level" checks); `inTowerShell/towerOpenAt/towerRayHit`, `Physics._towerPush`, nav and `buildTowerMesh(level, T)` loop over all towers. Enemies: knights on ramps/floors/bridges, demon archers on landings/decks; walking enemies never step off ledges (`ledgeGuard`). Outdoor wing-flight cap counts from the ground below (`floorAt + WING_CFG.maxFlightHeight`), so high bridges don't push the player down.
- Demon Archer (`archer` type, ArcherAI in enemies.js): holds its perch, strafes, fires aimed arrows (projectile "arrow") only when the shot is clear, claws up close, sees 30 m up/down.
- Forest extras: huge walkable tree branches off the walkways; stumps/logs as cover. Castle: broken-wall cover chunks in big rooms. Cover = `obstacles` with `cover:true` (also blocked in nav grid; never block doors/walkways).
- Enemies, each with a unique attack: castle (fiend, juggernaut, gargoyle, bone stalker [hides behind cover and sneaks], pyre warlock [stays put, doesn't chase], crypt ghoul [wanders until player is very close], etc.) and forest (wolf, owl, sasquatch). Large = fiend, juggernaut, sasquatch (gargoyle is flying/big-ish).
- Shotgun holds max 8 shells; no ammo/health pickups (only the key). Harpoon: if an enemy arm is torn off, shotgun is refilled.
- Harpoon: tether/swing/fling enemies; slam into wall/floor splats them; swinging an enemy into another kills both unless a large enemy is involved. Support-height handling keeps swung enemies on slopes/platforms (`_supportUnder` in world.js). Blood decals follow real surface height and tilt on slopes. No floating blood: `DecalView._fitFloor` checks 8 rim points and shrinks/skips a floor splat that would overhang an edge/step/pit (pools too); `_wallSpan` keeps wall splats within the wall/cover/catwalk-side height; blood drops and gibs land on catwalks/platforms (`floorAtForY`) and every splat event carries its surface `y`.
- Level-select test buttons Castle/Forest/Tower (mouse + controller), controller aim friction, controller button remapping in settings, scrollable menus.
- PS1 look: control panel at top of `src/config.js` (PS1_STYLE, PixelSize, WobbleAmount, ColorBanding, FogDistance=65, FogColor); press **O** in game to toggle.
- FOG IS OFF: `FOG_AMOUNT = 0` in src/config.js scales every fog (castle, forest, tower, PS1, title, particles). Johnny wants the lights to set the mood; fog code is kept so it can come back (1 = normal).
- Every run is random: `world.newRun(index)` picks a new seed (new game, retry after death, return to title, level-select). Each level's seed comes from the run seed (`_levelSeed`). Add `?seed=123` to the URL to force a fixed layout for testing.
- LIGHTING (Johnny's rule): the ONLY lighting is real-time point + spot lights, shaded per VERTEX (Gouraud). No ambient/hemisphere/directional lights, no environment map, no shadow maps, no baked/vertex-colour lighting. `ShaderLib.lambert` is patched at the top of visuals.js (`patchLambertForVertexLighting`); every lit material is `VertexLitMaterial` (never MeshStandard/Phong). `LightRig` keeps a fixed pool (POINT_POOL point, SPOT_POOL spot) assigned each frame to the nearest sources: braziers = point lights, wall torches = spot lights aimed out/down, fireballs + `lights.flash()` (gunshot, fireball impact, green spikes) = dynamic lights, plus the player's lantern (point) and outdoor moon (spot). Level quads are split every ~0.9 m (`LIT_SUBDIV`) so vertex lighting has enough points. Particles/viewmodel read the live lights via `LightRig.sample`. New lit things must use VertexLitMaterial and these lights.
- Warm vs cool (Quake/PS1 hybrid look): fire = warm orange `WARM_TORCH` (0xff6a1a, via `torchColorOf`, green forest/crypt flames keep their colour), moon + grates = cool blue `COOL_MOON` (0x7aa8ff). `buildCeilingGrates(level)` puts ~1-2 iron grates per indoor castle room; each is a straight-down cool spotlight in the SAME spot pool (`lights.grates`) plus a `LightShafts` beam (additive soft cone, gradient texture, no depth write) with drifting dust `Points`. Enemy + weapon materials have a subtle cool-blue Fresnel rim (`rim` option of createRetroMaterial; enemies .32, weapons .13). Flames are colour x1.8 so `BloomPost` (runs on the finished frame after the viewmodel: threshold .85, strength .3, radius .2) makes them glow without touching the PS1 colour steps. AUTO resolution with PS1 look = 270 rows (~480x270).
- Projectiles (`ProjectileView`): fireballs (core, flames, glow, ember trail), fiend blood globs, crossbow bolts; juggernaut slam = green spike burst (`ShockwaveView`, color "green"), slam cooldown 5.5-8 s. Floor torch stands (braziers) are solid boxes in `Physics.obstacleBoxes`.
- First-person weapons (`Viewmodel` in visuals.js): steel longsword `makeSteelSword` (horn-shaped guard curving toward the tip, leather grip), pump shotgun (blued barrel + vent rib + bead, tube magazine, receiver, ribbed pump, wood stock), rusty harpoon launcher slung under the barrel (`_buildHarpoon`: tube, bands, rivets, air tank + gauge, rope reel `cableReel`, barbed rusty spear `underSpear`). There is NO separate left-hand harpoon gun any more.
- Finishers (assassinations): game logic/hits in `game/execution.js` (EXEC_CFG timings in constants.js; camera choreography `EXEC_CAM` -> player.execRoll/execPush). First-person motion = keyframe splines `FINISHER_TRACKS` + `kfSpline` in visuals.js (keys [progress, x,y,z, rx,ry,rz]); keep hands/sword grips >= ~0.38 m from the camera and the boot ~0.8-1 m out. Enemy reactions use springy jolts from `exec.hitSec`.
- Minimap (line-drawn, only explored areas); no volume/pause icons on screen.

## Enemy model standard (Johnny's rule: every NEW enemy must meet this)
- All enemy models live in `src/visuals.js` as `PART_BLUEPRINTS.<type> = {legL, legR, torso, armL, armR, head}` (+ `wingL/wingR` for flyers, hinged at shoulder pivot `side*.45, .42, .22`). Knight armor overlay = `KNIGHT_ARMOR_BLUEPRINTS`.
- Build them in the detailed "DEMON" style, like the existing cast: helpers `lmb` (tapered limb), `bll` (ball), `spk` (spike/claw/tooth), `crv` (curved horn/tail), `flap`, `tri` (thin triangle: wing skin, feathers, cloaks), `tuftRing` (fur/feather tufts), `hArm`/`hLeg` (full arm/leg with joints, claws, toes). Never plain stacked boxes/cylinders.
- Each enemy needs a clear silhouette and character details: face (eyes in `eye` slot, teeth/fangs, nose/beak), claws/talons, horns/ears/spikes where they fit, clothing/armor/fur detail, and its weapon kept where its attack animation expects it.
- Use the material slots `skin, cloth, bone, dark, eye, metal, wood` (textures set per type in `SLOT_TEXTURES`). Keep hitboxes (BASE_SKELETON in constants.js) unchanged; models stay roughly inside each part's box.
- No gaps: `getPartGeometries` automatically adds joint sockets (`jointCapSpecs`): a ball on both sides of every pivot (neck, shoulders, hips, wing roots) plus a bridge into the body. Head/arms hang off the torso group at (joint - HIP_JOINT). Keep pieces inside a part touching each other. Measure with a gap check (min distance between part meshes over idle + walk poses) after any model change.
- "One piece" pass (Johnny: enemies must look like one piece, not parts that come apart): `fuseEnemyPrimitives` in visuals.js runs on every merged part (incl. knight armour): drops faces buried inside other shapes, blends shading normals across seams (FUSE_RADIUS), welds seams with a small smooth-union push (FUSE_WELD, only surface within a few cm of another shape moves), and gives the part's MAIN material one shared box-projected texture mapping (other materials keep their own UVs so details like the owl's face discs stay). Tubes have extra height segments. Never move/resize shapes to get this look.
- Check it: render front/angled/side screenshots in the built game, plus a fight/dismember/kill test with no console errors.

## Testing tips
- Headless logic tests: import `src/game/world.js` (`new GameWorld(seed)`, `w.loadLevel(n)`, `w.update(1/60, idleInput)`) and `src/game/rng.js` (`new Level(index, seed)`) in plain node scripts.
- Browser tests: playwright + chromium against the built HTML; the page exposes `window.__bloodkeep` (world, renderer).

## Seamless connected levels (done)
- `buildWorld(seed)` in rng.js generates L1..L3 as normal `Level`s and stitches them onto one big grid (~185 cells): each next level fully north of the previous, a 1-cell stone `passage_N` (slopes if the floors differ) from each exit door to the next start. Region ids of L2/L3 are prefixed `L2:`/`L3:`; every region has `region.level`; spawns/pickups carry `level`. Retries the seed if a passage would cut a room.
- `level.subs[n]` = {info, start, exit, offset, forest, tower}; `level.gates[]` = one exit door per level {level, x, z, y, unlocked, open, final}. A level's key unlocks its gate; unlocked gates slide open when the player is within 7 m and stay open. Closed gates are physics boxes (`gate` field in `Physics.obstacleBoxes`, ignored once open > .8). Final gate (L3) = win.
- World: `newRun(index)`/`loadLevel(index)` build the whole world and spawn at subs[index].start (earlier gates pre-opened). `_trackLevel` switches `levelIndex`, `level.index/info/exit/playerStart` from the room the player stands in. No more level transitions. Enemies more than ~110 m away (x+z distance) skip their AI.
- Per-level checks: `level.inTowerArea(x,z)` (any tower or a region of the tower level: fog, cull range, ledgeGuard); forest fog via `level.index === 2` (kept current). ExteriorWorld uses keep-out boxes per level + passage (`this.rects`) and pushes the forest ring/mountains out with `this.spread`. Title-screen camera and catwalk railing skip add the L1/L2 offsets; bone piles use `level.boneSpots`.

## Night sky
- `NightSkybox` in visuals.js is drawn per pixel by a shader (`SKY_FRAG`), not a texture: same deep-blue palette and moon position (`MOON_DIR`) as before, pinpoint stars (3 `starLayer`s; counts/brightness tuned for the low PS1 resolution, keep them sparse and faint), Milky Way band with dust lanes, drifting moonlit clouds, moon with seas/craters/limb darkening + soft halo. Twinkle/cloud drift use `SHARED_UNIFORMS.uTime`.

## Castle blood marks / forest trees
- Castle "blood" textures (wall_blood, floor_blood, ceil_blood) have NO baked blood any more (it tiled every 3.2 m). Textures tagged `worldBlood` get blood painted in the retro shader from world position (non-repeating noise, snapped to texel size; drips on walls, blotches on floors/ceilings).
- Forest (theme "forest" open cells): no wall faces against solid cells. `prepareForestEdges` + `buildForestTrees` in visuals.js: 3 rows of round Lathe trunks (instanced, chunked, per-tree bark shade + slight lean) standing fully inside solid ground behind each edge, bushes at the foot, giant round trunk (big root flare) for each small solid block inside a clearing, forest floor + canopy over solid cells up to 2 deep. Collision/nav/shots unchanged; wall decals are skipped on forest edges (`DecalView._forestEdge`).
- Forest floor: `makeForestFloorCanvas` paints a 512 px (3.2 m) seamless leaf-litter texture (soil + moss, layered leaves with shadows/veins/stems, twigs, needles, pebbles, bare patches; muted browns). `buildForestDebris` scatters ~1-2 instanced 3D fallen branches per open forest cell (visual only, no collision; skips slopes, stairs, pits and 1.2 m around obstacles).
- Forest is a little brighter: exposure 1.75 (castle/tower 1.45), forest fog colour 0x112a1f.

## Castle blood pits
- Level 1 only (`Level._bloodPits` in rng.js, own Rng from the seed): every pit region (drawbridge moat, key chasm) gets `bloodPits` {x0,z0,x1,z1,y = floor-1.6}, `pitSpikes` (2-4 per pit cell, tips stay below the rim, visual only) and 1-2 `impaled` skeletons on the tallest spikes. Copied/offset in buildWorld.
- Falling in: player.js triggers the pitfall when sinking 0.3 m into the blood (`level.pitKillY`), world adds a blood splash; damage/respawn unchanged.
- Drawn in `PropsView._bloodPits` / `_skeleton` (blood = flesh texture tinted dark red, spikes = rusty iron cones, skeleton = bone pieces, blood sleeve on impaling spikes).

## Fire sounds (audio/SoundEngine.js)
- `_crackleBuffer()`: one synthesized loopable crackle (roar + random pops). Fireball (`fireorb`) throw = cast sample + `_crackleBurst`. `_fireLoops`: the 3 nearest fireballs (<24 m) each carry a looping crackle on a 3D panner, pitch from closing speed (pass-by), louder/brighter up close. `_torchLoops`: faint crackle from the 2 nearest torches/braziers (<9 m, lanterns skipped), re-picked every 0.25 s. All loops stop on title/pause/mute (`_stopFireLoops`).

## Fight music (audio/fightMusic.js)
- Johnny's own track "Scary Music" (Allergic to People) is the fight music. `assets_src/music/fight_original.mp3` = his upload; `fight_loop.mp3` = one perfectly repeating 42.000 s loop (14 bars @ 80 BPM = the whole song incl. the last guitar riff 33-42 s, which Johnny wants kept; seam blended with a 150 ms equal-power crossfade) padded with 0.5 s of its own end before and start after, so looping `loopStart` 0.5 -> `loopEnd` 42.5 is seamless regardless of mp3 encoder padding. Embedded as base64 in `src/audio/fightMusic.js`.
- MusicDirector: when the state turns combat/frenzy `_startFightMusic` plays the buffer looping (fade in .25 s, `FIGHT_MUSIC_LEVEL`), gothic step instruments and stingers stay quiet, drone/choir duck; `_stopFightMusic` fades out 1.8 s when the fight ends (a still-fading copy is cut if a new fight starts). Slow motion lowers the playback rate a little. The old synthesized hardcore band was removed.

## Voices: REAL recordings (audio/voiceAssets.js)
- Johnny wants real recorded voices, not synthesized ones. All are CC0 from OpenGameArt (sources: `src/audio/CREDITS.md`; originals in `assets_src/voices/`).
- `tools/voice_list.txt` lists key + source file (+ max seconds); `python3 tools/make_voice_assets.py` trims silence, evens loudness, cuts long clips, and writes `src/audio/voiceAssets.js` (embedded mp3s, loaded with the other samples). Run it after changing the list, then build.
- Enemies: keys `v_<type>_a<n>` (attack growl) / `v_<type>_p<n>` (hurt cry), 3-4 each; `ENEMY_VOICE_TUNING` sets per-type speed/loudness/muffling. `vocal(enemy, "attack"|"pain", kind)` plays a random one (not the same twice in a row); heavy attacks (not in `QUICK_ATTACKS`) play a bit deeper and longer. Hooked to `enemy:attack/lunge/charge/cast/spit/pound/blink` and `enemy:pain`. No voice once the head is off. A new enemy type needs its own clips in the list.
- Player: `pgrunt1..10` (normal) + `pgrunt_hard1..4` (hits of 15+), male voice actors; `playerGrunt(dmg)` on `player:hurt`, random, never twice in a row.

## Other settings / HUD
- Settings > General rows: 1-4 sensitivities, 5 invert Y, 6 audio, 7 music volume, 8 fullscreen, 9 GOD MODE, 10 INTERNAL RESOLUTION, 11 BRIGHTNESS, (12 standalone download when shown), then Back. The old SHADOWS switch was removed (shadow maps are never used).
- GOD MODE (saved `godMode`): `world.godMode` = full health + 8 shells every frame, hits never cost health.
- INTERNAL RESOLUTION: `RES_OPTIONS` in settings.js (auto, 240..1080, native), saved as `renderRes`. `renderer.setRenderRes(id, h)`; `_chosenHeight()` = fixed rows, or "auto" (270 with PS1 look / baseRenderHeight without), never above the screen's real pixel rows.
- BRIGHTNESS (saved `brightness`, .5-2, 10% steps): `renderer.setBrightness(v)`; exposure = base (1.45 castle/tower, 1.75 forest) x `BASE_BRIGHTNESS` (1.3, the whole game was made brighter) x brightness.
- Johnny asked for no instruction words on screen: no level intro/objective, key, "gate sealed", chasm, grab/harpoon tips. Only short feedback messages remain (+health, arm torn off, PS1/audio/invert toggles). Don't add new instruction text.
