// =====================================================================
//  BLOODKEEP SETTINGS  (safe to edit: just change the numbers/words)
// =====================================================================

// Greybox = flat grey boxes with no textures (for testing the layout). The build script sets this for you.
export const GREYBOX_MODE = false;

// Fog amount everywhere (castle, forest, tower, PS1 look, title screen).
// 0 = no fog at all (only the lights set the mood), 1 = the normal fog, 0.5 = half as thick.
export const FOG_AMOUNT = 0;

// Real-time shadows (TEST): walls, pillars, enemies and walkways block torch/brazier/moon light and cast moving shadows.
// The build script turns this on only for bloodkeep-shadows.html; the normal build keeps it off.
export const REALTIME_SHADOWS = false;
// More-shadows TEST (only bloodkeep-shadows-more.html): on top of the above, bones, chains, spikes, cage rails,
// Heaven's temples and God, the outer forest, pickups, thrown props and an invisible stand-in for the player cast shadows too.
export const SHADOW_EXTRA = false;

// ---------------------------------------------------------------------
//  PS1 LOOK CONTROL PANEL
// ---------------------------------------------------------------------
export const PS1_STYLE = true;          // true = start with the PS1 look ON, false = start OFF
export const PS1_TOGGLE_KEY = "KeyO";   // press this key in-game to switch the PS1 look on/off (O). P is already Pause.

export const PS1_SETTINGS = {
	PixelSize: 1,        // Chunkiness of the pixels. 1 = about 480x270. 2 = very chunky. 0.5 = sharper.
	WobbleAmount: 0.4,   // Wobbly/jittery vertices. 0 = none, 0.4 = subtle, 1 = very wobbly.
	ColorBanding: 24,    // Colour steps per channel. Lower = more visible bands (8 = very retro, 32 = barely visible).
	FogDistance: 65,     // How far you can see before things fade into fog. Smaller = thicker, moodier fog.
	FogColor: "#171321", // Fog colour (a dark purple-grey). Try "#000000" for black or "#1a2418" for green.
};
