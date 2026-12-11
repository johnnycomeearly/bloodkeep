import { Bone } from "three";
import { Level } from "./rng.js";
// src/game/constants.ts
var CELL_SIZE = 4.5;
var PIVOT_Y = .92;
var HIP_JOINT = [
	0,
	.74,
	0
];
var PART_NAMES = [
	"head",
	"torso",
	"armL",
	"armR",
	"legL",
	"legR"
];
var REGIONS = [
	{
		id: "drawbridge_entry",
		x: 34,
		z: 77,
		w: 8,
		h: 3,
		floor: 0,
		ceil: 14,
		outdoor: true,
		theme: "courtyard",
		name: "Castle Drawbridge"
	},
	{
		id: "drawbridge",
		x: 30,
		z: 70,
		w: 16,
		h: 7,
		floor: 0,
		ceil: 16,
		outdoor: true,
		pit: true,
		pitFloor: -7.5,
		theme: "courtyard",
		name: "Castle Drawbridge",
		platforms: [{
			x: 37,
			z: 70,
			w: 2,
			h: 7,
			y: 0,
			theme: "stone"
		}]
	},
	{
		id: "gatehouse",
		x: 34,
		z: 66,
		w: 8,
		h: 4,
		floor: 0,
		ceil: 8,
		theme: "stone",
		name: "Outer Gatehouse"
	},
	{
		id: "entry_corridor",
		x: 36,
		z: 62,
		w: 4,
		h: 4,
		floor: 0,
		ceil: 14,
		outdoor: true,
		theme: "courtyard",
		corridor: true
	},
	{
		id: "courtyard",
		x: 22,
		z: 44,
		w: 32,
		h: 18,
		floor: 0,
		ceil: 16,
		outdoor: true,
		theme: "courtyard",
		name: "Moonlit Courtyard",
		platforms: [{
			x: 25,
			z: 46,
			w: 2,
			h: 2,
			y: 1.5,
			theme: "courtyard"
		}, {
			x: 49,
			z: 46,
			w: 2,
			h: 2,
			y: 1.5,
			theme: "courtyard"
		}]
	},
	{
		id: "west_corridor",
		x: 16,
		z: 50,
		w: 6,
		h: 5,
		floor: 0,
		ceil: 14,
		outdoor: true,
		theme: "courtyard",
		corridor: true
	},
	{
		id: "armory",
		x: 4,
		z: 42,
		w: 12,
		h: 16,
		floor: 0,
		ceil: 15,
		outdoor: true,
		theme: "stone",
		name: "West Garrison Yard"
	},
	{
		id: "west_stairs",
		x: 8,
		z: 35,
		w: 4,
		h: 7,
		floor: 0,
		floorEnd: 3.5,
		slope: "N",
		stairs: true,
		ceil: 16,
		outdoor: true,
		theme: "stone",
		corridor: true,
		name: "West Grand Staircase"
	},
	{
		id: "west_battlements",
		x: 4,
		z: 12,
		w: 12,
		h: 23,
		floor: 3.5,
		ceil: 17.5,
		outdoor: true,
		theme: "courtyard",
		name: "Upper Battlements",
		platforms: [{
			x: 6,
			z: 14,
			w: 2,
			h: 2,
			y: 5,
			theme: "courtyard"
		}]
	},
	{
		id: "battlement_bridge",
		x: 16,
		z: 14,
		w: 10,
		h: 5,
		floor: 3.5,
		ceil: 17.5,
		outdoor: true,
		pit: true,
		pitFloor: -4.5,
		theme: "courtyard",
		name: "Broken Battlement Span",
		platforms: [
			{
				x: 16,
				z: 14,
				w: 1,
				h: 5,
				y: 3.5,
				theme: "courtyard"
			},
			{
				x: 18,
				z: 15,
				w: 2,
				h: 3,
				y: 3.8,
				theme: "courtyard"
			},
			{
				x: 22,
				z: 15,
				w: 2,
				h: 3,
				y: 4,
				theme: "courtyard"
			},
			{
				x: 25,
				z: 14,
				w: 1,
				h: 5,
				y: 3.5,
				theme: "courtyard"
			}
		]
	},
	{
		id: "keep_vestibule",
		x: 35,
		z: 39,
		w: 6,
		h: 5,
		floor: 0,
		ceil: 16,
		outdoor: true,
		theme: "stone",
		corridor: true
	},
	{
		id: "great_hall",
		x: 24,
		z: 25,
		w: 28,
		h: 14,
		floor: 0,
		ceil: 18,
		outdoor: true,
		theme: "stone",
		name: "Ruined Grand Nave",
		platforms: [{
			x: 26,
			z: 26,
			w: 2,
			h: 2,
			y: 1.6,
			theme: "stone"
		}, {
			x: 48,
			z: 26,
			w: 2,
			h: 2,
			y: 1.6,
			theme: "stone"
		}]
	},
	{
		id: "central_ramp",
		x: 35,
		z: 19,
		w: 6,
		h: 6,
		floor: 0,
		floorEnd: 3.5,
		slope: "N",
		stairs: false,
		ceil: 17.5,
		outdoor: true,
		theme: "stone",
		corridor: true,
		name: "Sanctuary Ascent"
	},
	{
		id: "chapel",
		x: 26,
		z: 7,
		w: 24,
		h: 12,
		floor: 3.5,
		ceil: 19,
		outdoor: true,
		theme: "blood",
		name: "Shattered Cathedral"
	},
	{
		id: "royal_gallery",
		x: 50,
		z: 11,
		w: 4,
		h: 5,
		floor: 3.5,
		ceil: 17.5,
		outdoor: true,
		theme: "blood",
		corridor: true
	},
	{
		id: "throne_room",
		x: 54,
		z: 6,
		w: 16,
		h: 16,
		floor: 3.5,
		ceil: 20,
		outdoor: true,
		theme: "blood",
		name: "Sovereign Throne Citadel"
	},
	{
		id: "royal_balcony",
		x: 70,
		z: 10,
		w: 4,
		h: 8,
		floor: 3.5,
		ceil: 14,
		outdoor: true,
		theme: "courtyard",
		name: "Moonlit Terrace"
	},
	{
		id: "royal_stairs",
		x: 60,
		z: 22,
		w: 4,
		h: 6,
		floor: 0,
		floorEnd: 3.5,
		slope: "N",
		stairs: true,
		ceil: 16,
		outdoor: true,
		theme: "stone",
		corridor: true,
		name: "Royal Staircase"
	},
	{
		id: "hall_east_corr",
		x: 52,
		z: 30,
		w: 4,
		h: 5,
		floor: 0,
		ceil: 15,
		outdoor: true,
		theme: "stone",
		corridor: true
	},
	{
		id: "dungeon",
		x: 56,
		z: 28,
		w: 15,
		h: 14,
		floor: 0,
		ceil: 16.5,
		outdoor: true,
		theme: "blood",
		name: "Sunken Blood Yard"
	},
	{
		id: "east_entry",
		x: 54,
		z: 50,
		w: 5,
		h: 4,
		floor: 0,
		ceil: 5.5,
		theme: "crypt",
		corridor: true
	},
	{
		id: "crypt_stairs",
		x: 59,
		z: 50,
		w: 6,
		h: 4,
		floor: 0,
		floorEnd: -3.5,
		slope: "E",
		stairs: true,
		ceil: 5.5,
		theme: "crypt",
		corridor: true,
		name: "Crypt Descent"
	},
	{
		id: "catacombs",
		x: 65,
		z: 46,
		w: 8,
		h: 22,
		floor: -3.5,
		ceil: 3.5,
		theme: "crypt",
		name: "The Catacombs"
	},
	{
		id: "ossuary_ramp",
		x: 66,
		z: 42,
		w: 4,
		h: 4,
		floor: -3.5,
		floorEnd: 0,
		slope: "N",
		stairs: false,
		ceil: 6,
		theme: "crypt",
		corridor: true,
		name: "Ossuary Ramp"
	},
	{
		id: "blood_chasm",
		x: 55,
		z: 63,
		w: 10,
		h: 4,
		floor: -3.5,
		ceil: 4.5,
		pit: true,
		pitFloor: -9.5,
		theme: "blood",
		name: "The Crimson Abyss",
		platforms: [
			{
				x: 64,
				z: 63,
				w: 1,
				h: 4,
				y: -3.5,
				theme: "crypt"
			},
			{
				x: 61,
				z: 64,
				w: 2,
				h: 2,
				y: -3.2,
				theme: "blood"
			},
			{
				x: 58,
				z: 63,
				w: 2,
				h: 2,
				y: -2.9,
				theme: "blood"
			},
			{
				x: 55,
				z: 63,
				w: 1,
				h: 4,
				y: -3.5,
				theme: "crypt"
			}
		]
	},
	{
		id: "crypt_vault",
		x: 47,
		z: 61,
		w: 8,
		h: 8,
		floor: -3.5,
		ceil: 4.5,
		theme: "crypt",
		name: "Reliquary Vault",
		platforms: [{
			x: 49,
			z: 63,
			w: 2,
			h: 2,
			y: -3,
			theme: "blood"
		}]
	}
];
var LEVEL_INFO = {
	1: {
		title: "Castle Drawbridge",
		intro: "Cross the Blood Chasm beneath the Catacombs for the Iron Key. Open the Throne Room gate.",
		keyText: "You claimed the Iron Key! Ascend to the Throne Room gate.",
		sealed: "The gate is sealed. Leap the Blood Chasm in the Catacombs for the Iron Key."
	},
	2: {
		title: "The Demon Forest",
		intro: "Level 2: The Demon Forest. Cross the Black Ravine for the Bone Key, then open the Heartwood gate.",
		keyText: "You claimed the Bone Key! Return to the Heartwood gate.",
		sealed: "The gate is sealed. Cross the Black Ravine for the Bone Key."
	},
	3: {
		title: "The Moon Tower",
		intro: "Level 3: The Moon Tower. Climb to the very top. The Moon Key waits in the armory behind the wall.",
		keyText: "You claimed the Moon Key! Climb to the gate at the top of the tower.",
		sealed: "The gate is sealed. Find the Moon Key in the armory partway up the tower."
	},
	4: {
		title: "The Golden Clouds",
		intro: "",
		keyText: "",
		sealed: ""
	},
	5: {
		title: "Hell",
		intro: "",
		keyText: "",
		sealed: ""
	}
};
var REGIONS_L2 = [
	{ id: "l2_start", x: 34, z: 70, w: 8, h: 6, floor: 0, ceil: 9, theme: "crypt", name: "Bone Gate Antechamber" },
	{ id: "l2_corr1", x: 36, z: 64, w: 4, h: 6, floor: 0, ceil: 7, theme: "crypt", corridor: true },
	{ id: "l2_ossuary", x: 26, z: 48, w: 24, h: 16, floor: 0, ceil: 12, theme: "crypt", name: "The Great Ossuary", platforms: [
		{ x: 28, z: 49, w: 3, h: 2, y: 1.2, theme: "stone" },
		{ x: 45, z: 49, w: 3, h: 2, y: 1.2, theme: "stone" }
	] },
	{ id: "l2_west_hall", x: 18, z: 52, w: 8, h: 4, floor: 0, ceil: 7, theme: "crypt", corridor: true },
	{ id: "l2_cistern", x: 8, z: 44, w: 10, h: 16, floor: 0, ceil: 11, theme: "blood", name: "The Drowned Cistern" },
	{ id: "l2_east_hall", x: 50, z: 52, w: 8, h: 4, floor: 0, ceil: 7, theme: "crypt", corridor: true },
	{ id: "l2_forge", x: 58, z: 44, w: 14, h: 16, floor: 0, ceil: 11, theme: "stone", name: "The Cold Forge" },
	{ id: "l2_north_corr", x: 36, z: 40, w: 4, h: 8, floor: 0, ceil: 7, theme: "crypt", corridor: true },
	{ id: "l2_vault", x: 24, z: 24, w: 28, h: 16, floor: 0, ceil: 14, theme: "blood", name: "The Reliquary Arena", platforms: [
		{ x: 36, z: 29, w: 4, h: 4, y: 1.5, theme: "stone" }
	] },
	{ id: "l2_gate_corr", x: 36, z: 16, w: 4, h: 8, floor: 0, ceil: 8, theme: "crypt", corridor: true },
	{ id: "l2_sanctum", x: 30, z: 6, w: 16, h: 10, floor: 0, ceil: 13, theme: "blood", name: "The Hollow Sanctum" }
];
var PILLARS_L1 = [
	[27, 57], [27, 48], [48, 57], [48, 48], [29, 34], [29, 27], [46, 34], [46, 27],
	[30, 14], [45, 14], [58, 9], [58, 16], [65, 9], [65, 16], [10, 52], [63, 36]
];
var PILLARS_L2 = [
	[30, 52], [30, 60], [46, 52], [46, 60], [38, 51], [38, 60],
	[28, 27], [28, 36], [47, 27], [47, 36], [32, 31], [43, 31],
	[33, 9], [42, 9], [33, 13], [42, 13], [62, 48], [62, 56], [68, 48], [68, 56], [11, 47], [14, 56]
];
var CATWALKS = [
	{
		id: "cy_west_ramp",
		cx0: 23,
		cz0: 51,
		cx1: 24.4,
		cz1: 60.5,
		y0: 0,
		y1: 6.5,
		slope: "N",
		stairs: false,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "courtyard"
	},
	{
		id: "cy_east_stairs",
		cx0: 51.6,
		cz0: 51,
		cx1: 53,
		cz1: 60.5,
		y0: 0,
		y1: 6.5,
		slope: "N",
		stairs: true,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "courtyard"
	},
	{
		id: "cy_catwalk_mid",
		cx0: 23,
		cz0: 49.5,
		cx1: 53,
		cz1: 51.2,
		y0: 6.5,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "courtyard"
	},
	{
		id: "cy_catwalk_north",
		cx0: 27,
		cz0: 44.5,
		cx1: 49,
		cz1: 46.2,
		y0: 6.5,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "courtyard"
	},
	{
		id: "cy_center_spine",
		cx0: 37.2,
		cz0: 44.5,
		cx1: 38.8,
		cz1: 55.5,
		y0: 6.5,
		thickness: .6,
		railings: true,
		pillars: false,
		theme: "courtyard"
	},
	{
		id: "cy_south_ramp",
		cx0: 37.2,
		cz0: 55.5,
		cx1: 38.8,
		cz1: 61.5,
		y0: 0,
		y1: 6.5,
		slope: "N",
		stairs: true,
		thickness: .55,
		railings: true,
		pillars: true,
		theme: "courtyard"
	},
	{
		id: "gh_west_stairs",
		cx0: 25,
		cz0: 30.5,
		cx1: 26.4,
		cz1: 38.5,
		y0: 0,
		y1: 7,
		slope: "N",
		stairs: true,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "gh_east_ramp",
		cx0: 49.6,
		cz0: 30.5,
		cx1: 51,
		cz1: 38.5,
		y0: 0,
		y1: 7,
		slope: "N",
		stairs: false,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "gh_catwalk_main",
		cx0: 25,
		cz0: 29,
		cx1: 51,
		cz1: 30.7,
		y0: 7,
		thickness: .65,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "gh_cy_overpass",
		cx0: 37.2,
		cz0: 30.7,
		cx1: 38.8,
		cz1: 44.5,
		y0: 6.5,
		y1: 7,
		slope: "N",
		stairs: false,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "ch_west_ramp",
		cx0: 27,
		cz0: 11.5,
		cx1: 28.4,
		cz1: 18.5,
		y0: 3.5,
		y1: 9.5,
		slope: "N",
		stairs: false,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "ch_east_stairs",
		cx0: 47.6,
		cz0: 11.5,
		cx1: 49,
		cz1: 18.5,
		y0: 3.5,
		y1: 9.5,
		slope: "N",
		stairs: true,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "ch_catwalk_main",
		cx0: 27,
		cz0: 10,
		cx1: 49,
		cz1: 11.7,
		y0: 9.5,
		thickness: .65,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "ch_gh_overpass",
		cx0: 37.2,
		cz0: 11.7,
		cx1: 38.8,
		cz1: 29,
		y0: 7,
		y1: 9.5,
		slope: "N",
		stairs: false,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "tr_west_ramp",
		cx0: 55,
		cz0: 12.8,
		cx1: 56.4,
		cz1: 20.8,
		y0: 3.5,
		y1: 9.5,
		slope: "N",
		stairs: false,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "tr_east_stairs",
		cx0: 67.6,
		cz0: 12.8,
		cx1: 69,
		cz1: 20.8,
		y0: 3.5,
		y1: 9.5,
		slope: "N",
		stairs: true,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "tr_catwalk_main",
		cx0: 55,
		cz0: 11.2,
		cx1: 69,
		cz1: 12.9,
		y0: 9.5,
		thickness: .65,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "ch_tr_skybridge",
		cx0: 49,
		cz0: 11.2,
		cx1: 55,
		cz1: 12.9,
		y0: 9.5,
		thickness: .6,
		railings: true,
		pillars: false,
		theme: "blood"
	},
	{
		id: "arm_south_ramp",
		cx0: 5,
		cz0: 49,
		cx1: 6.4,
		cz1: 57,
		y0: 0,
		y1: 6,
		slope: "N",
		stairs: true,
		thickness: .55,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "arm_catwalk",
		cx0: 5,
		cz0: 47.4,
		cx1: 15.2,
		cz1: 49,
		y0: 6,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "stone"
	},
	{
		id: "dun_west_stairs",
		cx0: 57,
		cz0: 33.8,
		cx1: 58.4,
		cz1: 41.2,
		y0: 0,
		y1: 6.5,
		slope: "N",
		stairs: true,
		thickness: .55,
		railings: true,
		pillars: true,
		theme: "blood"
	},
	{
		id: "dun_catwalk",
		cx0: 57,
		cz0: 32.2,
		cx1: 70,
		cz1: 33.8,
		y0: 6.5,
		thickness: .6,
		railings: true,
		pillars: true,
		theme: "blood"
	}
];
var OBSTACLES = [
	{
		id: "db_rail_w",
		kind: "drawbridge_rail",
		cx0: 36.96,
		cz0: 70,
		cx1: 37.09,
		cz1: 77,
		minY: 0,
		maxY: 1.15,
		theme: "stone"
	},
	{
		id: "db_rail_e",
		kind: "drawbridge_rail",
		cx0: 38.91,
		cz0: 70,
		cx1: 39.04,
		cz1: 77,
		minY: 0,
		maxY: 1.15,
		theme: "stone"
	},
	{
		id: "cy_arch_1",
		kind: "arch_beam",
		cx0: 22.2,
		cz0: 57,
		cx1: 53.8,
		cz1: 58,
		minY: 11.2,
		maxY: 13,
		theme: "courtyard"
	},
	{
		id: "cy_arch_2",
		kind: "arch_beam",
		cx0: 22.2,
		cz0: 47,
		cx1: 53.8,
		cz1: 48,
		minY: 12.2,
		maxY: 14,
		theme: "courtyard"
	},
	{
		id: "cy_truss_1",
		kind: "iron_truss",
		cx0: 29,
		cz0: 52.8,
		cx1: 47,
		cz1: 53.5,
		minY: 9.8,
		maxY: 10.9,
		theme: "stone"
	},
	{
		id: "cy_mono_w1",
		kind: "monolith",
		cx0: 28.5,
		cz0: 55.2,
		cx1: 29.7,
		cz1: 56.4,
		minY: 0,
		maxY: 11.5,
		theme: "courtyard"
	},
	{
		id: "cy_mono_e1",
		kind: "monolith",
		cx0: 46.3,
		cz0: 55.2,
		cx1: 47.5,
		cz1: 56.4,
		minY: 0,
		maxY: 11.5,
		theme: "courtyard"
	},
	{
		id: "cy_mono_w2",
		kind: "monolith",
		cx0: 31.2,
		cz0: 46.5,
		cx1: 32.3,
		cz1: 47.6,
		minY: 0,
		maxY: 13.5,
		theme: "courtyard"
	},
	{
		id: "cy_mono_e2",
		kind: "monolith",
		cx0: 43.7,
		cz0: 46.5,
		cx1: 44.8,
		cz1: 47.6,
		minY: 0,
		maxY: 13.5,
		theme: "courtyard"
	},
	{
		id: "gh_arch_1",
		kind: "arch_beam",
		cx0: 24.2,
		cz0: 34,
		cx1: 51.8,
		cz1: 35.1,
		minY: 12,
		maxY: 14.2,
		theme: "stone"
	},
	{
		id: "gh_arch_2",
		kind: "arch_beam",
		cx0: 24.2,
		cz0: 27,
		cx1: 51.8,
		cz1: 28.1,
		minY: 13.5,
		maxY: 15.6,
		theme: "stone"
	},
	{
		id: "gh_truss_1",
		kind: "iron_truss",
		cx0: 30,
		cz0: 31.8,
		cx1: 46,
		cz1: 32.5,
		minY: 10.4,
		maxY: 11.4,
		theme: "stone"
	},
	{
		id: "gh_mono_1",
		kind: "monolith",
		cx0: 31.5,
		cz0: 35.5,
		cx1: 32.7,
		cz1: 36.7,
		minY: 0,
		maxY: 12.5,
		theme: "stone"
	},
	{
		id: "gh_mono_2",
		kind: "monolith",
		cx0: 43.3,
		cz0: 35.5,
		cx1: 44.5,
		cz1: 36.7,
		minY: 0,
		maxY: 12.5,
		theme: "stone"
	},
	{
		id: "gh_butt_w",
		kind: "buttress",
		cx0: 24,
		cz0: 25.4,
		cx1: 27.5,
		cz1: 26.2,
		minY: 9,
		maxY: 16,
		theme: "stone"
	},
	{
		id: "gh_butt_e",
		kind: "buttress",
		cx0: 48.5,
		cz0: 25.4,
		cx1: 52,
		cz1: 26.2,
		minY: 9,
		maxY: 16,
		theme: "stone"
	},
	{
		id: "ch_arch_1",
		kind: "arch_beam",
		cx0: 26.2,
		cz0: 14.8,
		cx1: 49.8,
		cz1: 15.8,
		minY: 14,
		maxY: 16,
		theme: "blood"
	},
	{
		id: "ch_arch_2",
		kind: "arch_beam",
		cx0: 26.2,
		cz0: 8.6,
		cx1: 49.8,
		cz1: 9.6,
		minY: 15,
		maxY: 17,
		theme: "blood"
	},
	{
		id: "ch_truss_1",
		kind: "iron_truss",
		cx0: 32,
		cz0: 12.8,
		cx1: 44,
		cz1: 13.4,
		minY: 12.2,
		maxY: 13.1,
		theme: "blood"
	},
	{
		id: "ch_mono_w",
		kind: "monolith",
		cx0: 32.2,
		cz0: 16,
		cx1: 33.4,
		cz1: 17.2,
		minY: 3.5,
		maxY: 15.2,
		theme: "blood"
	},
	{
		id: "ch_mono_e",
		kind: "monolith",
		cx0: 42.6,
		cz0: 16,
		cx1: 43.8,
		cz1: 17.2,
		minY: 3.5,
		maxY: 15.2,
		theme: "blood"
	},
	{
		id: "tr_arch_1",
		kind: "arch_beam",
		cx0: 54.2,
		cz0: 16.6,
		cx1: 69.8,
		cz1: 17.6,
		minY: 14.2,
		maxY: 16.2,
		theme: "blood"
	},
	{
		id: "tr_arch_2",
		kind: "arch_beam",
		cx0: 54.2,
		cz0: 8.8,
		cx1: 69.8,
		cz1: 9.8,
		minY: 15.4,
		maxY: 17.4,
		theme: "blood"
	},
	{
		id: "tr_truss_1",
		kind: "iron_truss",
		cx0: 58,
		cz0: 14,
		cx1: 66,
		cz1: 14.7,
		minY: 12.4,
		maxY: 13.4,
		theme: "blood"
	},
	{
		id: "tr_mono_w",
		kind: "monolith",
		cx0: 58.2,
		cz0: 18.2,
		cx1: 59.3,
		cz1: 19.3,
		minY: 3.5,
		maxY: 14.5,
		theme: "blood"
	},
	{
		id: "tr_mono_e",
		kind: "monolith",
		cx0: 64.7,
		cz0: 18.2,
		cx1: 65.8,
		cz1: 19.3,
		minY: 3.5,
		maxY: 14.5,
		theme: "blood"
	},
	{
		id: "arm_arch_1",
		kind: "arch_beam",
		cx0: 4.2,
		cz0: 52,
		cx1: 15.8,
		cz1: 53,
		minY: 10.2,
		maxY: 11.8,
		theme: "stone"
	},
	{
		id: "arm_mono_1",
		kind: "monolith",
		cx0: 10.8,
		cz0: 44.5,
		cx1: 11.9,
		cz1: 45.6,
		minY: 0,
		maxY: 11,
		theme: "stone"
	},
	{
		id: "wb_arch_1",
		kind: "arch_beam",
		cx0: 4.2,
		cz0: 25,
		cx1: 15.8,
		cz1: 26,
		minY: 12.2,
		maxY: 14,
		theme: "courtyard"
	},
	{
		id: "wb_arch_2",
		kind: "arch_beam",
		cx0: 4.2,
		cz0: 17.5,
		cx1: 15.8,
		cz1: 18.5,
		minY: 13,
		maxY: 14.8,
		theme: "courtyard"
	},
	{
		id: "wb_mono_1",
		kind: "monolith",
		cx0: 11.5,
		cz0: 29,
		cx1: 12.6,
		cz1: 30.1,
		minY: 3.5,
		maxY: 14,
		theme: "courtyard"
	},
	{
		id: "dun_arch_1",
		kind: "arch_beam",
		cx0: 56.2,
		cz0: 36.8,
		cx1: 70.8,
		cz1: 37.8,
		minY: 11,
		maxY: 12.8,
		theme: "blood"
	},
	{
		id: "dun_truss_1",
		kind: "iron_truss",
		cx0: 59.5,
		cz0: 30.2,
		cx1: 67.5,
		cz1: 30.9,
		minY: 9.8,
		maxY: 10.8,
		theme: "blood"
	},
	{
		id: "dun_mono_1",
		kind: "monolith",
		cx0: 66.2,
		cz0: 38,
		cx1: 67.3,
		cz1: 39.1,
		minY: 0,
		maxY: 11.5,
		theme: "blood"
	}
];
var PLAYER_CFG = {
	eye: 1.86,
	radius: .42,
	speed: 9,
	accel: 46,
	airAccel: 21,
	stepHeight: .95,
	maxHealth: 100,
	executionHeal: 30,
	// health for slamming an enemy into a wall/floor/another enemy, or dropping it from a height, with the harpoon
	harpoonImpactHeal: 10,
	startShells: 8,
	maxShells: 8
};
var WING_CFG = {
	maxEnergy: 100,
	drainRate: 21,
	rechargeGround: 42,
	rechargeAir: 15,
	rechargeDelay: .3,
	minActivate: 12,
	holdDelay: .14,
	liftAccel: 42,
	maxAscentVy: 9.6,
	maxFlightHeight: 26,
	airSpeedMult: 1.26,
	airAccel: 32,
	flapPeriod: .68,
	takeoffFlapPeriod: .21,
	holdFlapPeriod: .3,
	takeoffBurstDur: .55
};
var SHOTGUN_CFG = {
	pellets: 9,
	spreadX: .055,
	spreadY: .04,
	dmgNear: 12,
	dmgFar: 5,
	nearDist: 6,
	farDist: 22,
	range: 46,
	fireTime: .16,
	pumpTime: .42,
	kick: .075
};
var MAX_LEVEL = 5;
var HARPOON_CFG = {
	speed: 58,
	retractSpeed: 64,
	pullSpeed: 18,
	maxRange: 42,
	stopDist: 1.38,
	cooldown: 0,
	slowMoAimScale: .35,
	slowMoExecScale: .45,
	unawareDmg: 8,
	alertDmg: 4,
	stunDur: 3.4,
	kick: .042,
	flingHorizSpeed: 26,
	flingUpVy: 10.5,
	splatMinSpeed: 11,
	// large enemies (fiend, juggernaut, sasquatch): the harpoon can only rip the head off
	// once their body health is at or below this share of full (0.3 = 30%)
	bigHeadPullHealth: .3,
	slowMoMaxSeconds: 3,
	slowMoHookScale: .34,
	slowMoHookDur: .95,
	slowMoFlingScale: .3,
	slowMoFlingDur: 1.25,
	slowMoSplatScale: .28,
	slowMoSplatDur: .3,
	slowMoEaseIn: 20,
	slowMoEaseOut: 6,
	slowMoBubbleRadius: 15,
	slowMoBubbleFalloff: 5,
	tetherMax: 8,
	tetherSpring: 55,
	tetherDamp: 9,
	tetherMaxSpeed: 46,
	tetherSplatSpeed: 10,
	dropSplatHeight: 6,
	throwDmg: 30,
	dmSlowMoMaxSeconds: 2.2,
	dmSlowMoRechargeRate: .42,
	dmSlowMoMinCharge: .25,
	dmSlowMoScale: .38,
	dmSlowMoBubbleRadius: 18,
	dmSlowMoBubbleFalloff: 6,
	dmHarpoonAssistCone: .085,
	dmHarpoonHitPad: .14,
	dmHarpoonCooldown: .55,
	dmThrowDmg: 42
};
var BASE_SKELETON = {
	head: {
		center: [
			0,
			1.91,
			0
		],
		half: [
			.19,
			.29,
			.19
		],
		joint: [
			0,
			1.38,
			0
		]
	},
	torso: {
		center: [
			0,
			1.19,
			0
		],
		half: [
			.22,
			.43,
			.14
		],
		joint: [
			0,
			1.07,
			0
		]
	},
	armL: {
		center: [
			-.33,
			1.22,
			0
		],
		half: [
			.1,
			.52,
			.1
		],
		joint: [
			-.25,
			1.3,
			0
		]
	},
	armR: {
		center: [
			.33,
			1.22,
			0
		],
		half: [
			.1,
			.52,
			.1
		],
		joint: [
			.25,
			1.3,
			0
		]
	},
	legL: {
		center: [
			-.12,
			.38,
			0
		],
		half: [
			.11,
			.38,
			.11
		],
		joint: [
			-.12,
			.74,
			0
		]
	},
	legR: {
		center: [
			.12,
			.38,
			0
		],
		half: [
			.11,
			.38,
			.11
		],
		joint: [
			.12,
			.74,
			0
		]
	}
};
var ENEMY_SCALE = {
	ghoul: {
		scale: .94,
		bulk: .9
	},
	knight: {
		scale: 1.06,
		bulk: 1.04
	},
	fiend: {
		scale: 1.48,
		bulk: 1.3
	},
	stalker: {
		scale: 1.02,
		bulk: .78
	},
	warlock: {
		scale: 1.1,
		bulk: .96
	},
	juggernaut: {
		scale: 1.44,
		bulk: 1.42
	},
	gargoyle: {
		scale: 1.12,
		bulk: 1.05
	},
	angel: {
		scale: 1.16,
		bulk: .94
	},
	satan: {
		scale: 3.1,
		bulk: 1.3
	},
	husk: {
		scale: 1,
		bulk: .9
	},
	brute: {
		scale: 1.24,
		bulk: 1.16
	},
	crawler: {
		scale: .96,
		bulk: .88
	},
	cherub: {
		scale: .62,
		bulk: 1.28
	},
	archer: {
		scale: 1.04,
		bulk: .9
	},
	wolf: {
		scale: .95,
		bulk: .86
	},
	owl: {
		scale: 1.02,
		bulk: .9
	},
	sasquatch: {
		scale: 1.52,
		bulk: 1.34
	}
};
var FLYERS = { gargoyle: 1, owl: 1, angel: 1, cherub: 1 };
var ENEMY_DEFS = {
	ghoul: {
		name: "Crypt Ghoul",
		speed: 5.5,
		crawlSpeed: 2.3,
		radius: .45,
		hp: {
			head: 22,
			torso: 45,
			arm: 18,
			leg: 20
		},
		gibAt: 34
	},
	knight: {
		name: "Hollow Knight",
		speed: 3.7,
		crawlSpeed: 1.4,
		radius: .5,
		hp: {
			head: 34,
			torso: 85,
			arm: 28,
			leg: 34
		},
		gibAt: 55
	},
	fiend: {
		name: "Blood Fiend",
		speed: 4.5,
		crawlSpeed: 1.7,
		radius: .7,
		hp: {
			head: 156,
			torso: 494,
			arm: 135,
			leg: 156
		},
		gibAt: 247
	},
	stalker: {
		name: "Bone Stalker",
		speed: 7.4,
		crawlSpeed: 2.5,
		radius: .42,
		hp: {
			head: 26,
			torso: 62,
			arm: 22,
			leg: 24
		},
		gibAt: 42
	},
	warlock: {
		name: "Pyre Warlock",
		speed: 4.2,
		crawlSpeed: 1.5,
		radius: .48,
		hp: {
			head: 30,
			torso: 78,
			arm: 25,
			leg: 28
		},
		gibAt: 48
	},
	juggernaut: {
		name: "Iron Executioner",
		speed: 3.1,
		crawlSpeed: 1.2,
		radius: .72,
		hp: {
			head: 230,
			torso: 736,
			arm: 208,
			leg: 224
		},
		gibAt: 368
	},
	gargoyle: {
		name: "Stone Gargoyle",
		speed: 6.2,
		crawlSpeed: 2,
		radius: .52,
		hp: {
			head: 32,
			torso: 76,
			arm: 26,
			leg: 30
		},
		gibAt: 52
	},
	wolf: {
		name: "Demon Wolf",
		speed: 7.6,
		crawlSpeed: 2.6,
		radius: .46,
		hp: { head: 24, torso: 52, arm: 20, leg: 22 },
		gibAt: 38
	},
	husk: {
		name: "Flesh Husk",
		speed: 5.2,
		crawlSpeed: 2.2,
		radius: .45,
		hp: { head: 26, torso: 54, arm: 20, leg: 22 },
		gibAt: 40
	},
	brute: {
		name: "Three-Armed Brute",
		speed: 4.6,
		crawlSpeed: 1.8,
		radius: .58,
		hp: { head: 40, torso: 110, arm: 34, leg: 38 },
		gibAt: 70
	},
	crawler: {
		name: "Crawler",
		speed: 7.4,
		crawlSpeed: 3,
		radius: .5,
		hp: { head: 22, torso: 46, arm: 18, leg: 18 },
		gibAt: 36
	},
	satan: {
		name: "Satan",
		speed: 3.8,
		crawlSpeed: 1.5,
		radius: 1.5,
		hp: { head: 900, torso: 2600, arm: 520, leg: 680 },
		gibAt: 99999
	},
	angel: {
		name: "Angel",
		speed: 6.4,
		crawlSpeed: 2,
		radius: .5,
		hp: { head: 30, torso: 72, arm: 24, leg: 26 },
		gibAt: 50
	},
	cherub: {
		name: "Cherub",
		speed: 6.9,
		crawlSpeed: 2,
		radius: .38,
		hp: { head: 18, torso: 40, arm: 14, leg: 14 },
		gibAt: 30
	},
	owl: {
		name: "Demon Owl",
		speed: 6.6,
		crawlSpeed: 2,
		radius: .5,
		hp: { head: 28, torso: 60, arm: 22, leg: 24 },
		gibAt: 44
	},
	archer: {
		name: "Demon Archer",
		speed: 3.6,
		crawlSpeed: 1.4,
		radius: .46,
		hp: {
			head: 26,
			torso: 70,
			arm: 24,
			leg: 28
		},
		gibAt: 48
	},
	sasquatch: {
		name: "Demon Sasquatch",
		speed: 4.3,
		crawlSpeed: 1.6,
		radius: .72,
		hp: { head: 170, torso: 520, arm: 140, leg: 165 },
		gibAt: 260
	}
};
var PAIN_THRESHOLD = {
	archer: 18,
	ghoul: 14,
	knight: 24,
	fiend: 45,
	stalker: 16,
	warlock: 20,
	juggernaut: 55,
	gargoyle: 22,
	wolf: 15,
	owl: 18,
	sasquatch: 48,
	angel: 22,
	cherub: 12,
	satan: 0,
	husk: 14,
	brute: 26,
	crawler: 15
};
var EXEC_CFG = {
	stomp: {
		dur: 1.12,
		hits: [.34, .72],
		label: "BOOT STOMP"
	},
	curbstomp: {
		dur: .96,
		hits: [.46],
		label: "CLAWED STOMP"
	},
	stab: {
		dur: 1.48,
		hits: [
			.36,
			.62,
			.8
		],
		label: "SWORD IMPALE"
	},
	decap: {
		dur: 1.28,
		hits: [.52],
		label: "DECAPITATE"
	},
	spine_rip: {
		dur: 1.42,
		hits: [.34, .68],
		label: "SPINE REND"
	},
	throat_cleave: {
		dur: 1.26,
		hits: [.26, .58],
		label: "THROAT CLEAVE"
	},
	gut_impale: {
		dur: 1.52,
		hits: [
			.28,
			.54,
			.78
		],
		label: "GUT RIP"
	},
	point_blank: {
		dur: 1.32,
		hits: [.26, .62],
		label: "POINT-BLANK BLAST"
	},
	// ---- giant finishers: only on a slumped (nearly dead) large enemy or boss, one of its own per type ----
	g_heart: {
		dur: 1.85,
		hits: [.26, .52, .78],
		label: "HEART RIP"
	},
	g_helm: {
		dur: 1.82,
		hits: [.22, .42, .78],
		label: "HELM BREAKER"
	},
	g_jaw: {
		dur: 1.65,
		hits: [.3, .54, .78],
		label: "JAW BREAKER"
	},
	g_devil: {
		dur: 2.35,
		hits: [.24, .38, .52, .82],
		label: "DEVIL'S END"
	}
};
// Large enemies and bosses: when almost dead they collapse, slumped over on their knees, and wait to be finished off.
var SLUMP_CFG = {
	// torso health (share of full) at which they slump; a hit that would kill them outright slumps them instead
	at: .15,
	// how far the body sinks (skeleton units, x its scale) when it drops to its knees
	drop: { fiend: .34, juggernaut: .34, sasquatch: .34, satan: .58 },
	// each type's own finisher
	finisher: { fiend: "g_heart", juggernaut: "g_helm", sasquatch: "g_jaw", satan: "g_devil" }
};

export { SLUMP_CFG, CELL_SIZE, PIVOT_Y, HIP_JOINT, PART_NAMES, REGIONS, LEVEL_INFO, REGIONS_L2, PILLARS_L1, PILLARS_L2, CATWALKS, OBSTACLES, PLAYER_CFG, WING_CFG, SHOTGUN_CFG, MAX_LEVEL, HARPOON_CFG, BASE_SKELETON, ENEMY_SCALE, FLYERS, ENEMY_DEFS, PAIN_THRESHOLD, EXEC_CFG };
