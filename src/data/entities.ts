export type HallwayTheme = 'concrete' | 'apartment' | 'red_carpet';

export type SpawnMode =
  | 'walk'
  | 'ceiling_drop'
  | 'right_door'
  | 'left_door'
  | 'blackout_spawn'
  | 'floor_uncurl';

export type HumanLookId =
  | 'suit_man'
  | 'beige_suit_woman'
  | 'trench_woman'
  | 'hoodie_youth'
  | 'raincoat'
  | 'elder_grandma'
  | 'worker_jacket'
  | 'student'
  | 'scrubs_nurse'
  | 'winter_scarf';

export type MonsterType =
  // 5 Disguised Mimics (look human until transformAt)
  | 'spiral_mimic'
  | 'brain_mimic'
  | 'veil_mimic'
  | 'broken_neck'
  | 'sack_head'
  // 11 Overt Monsters & Ambushers
  | 'back_bent'
  | 'red_woman'
  | 'three_faces'
  | 'anomaly'
  | 'boilerman'
  | 'moth_host'
  | 'hasshaku'
  | 'long_arms'
  | 'zombie'
  | 'runner'
  | 'crawler';

export type ScenarioKind =
  | 'solo_human'
  | 'pair_humans'
  | 'trio_humans'
  | 'chase'
  | 'group_chase'
  | 'human_then_mimic'
  | 'fake_chase_decoy'
  | 'hidden_left_door'
  | 'mimic'
  | 'ceiling_ambush'
  | 'door_ambush'
  | 'blackout_ambush'
  | 'shadow_ambush'
  | 'monster'
  | 'empty';

export interface BlackoutPulse {
  triggerMs: number;
  durationMs: number;
}

export interface HumanLookDef {
  id: HumanLookId;
  coatColor: string;
  pantsColor: string;
  accentColor: string;
  hairColor: string;
  skinColor: string;
  hasSkirt: boolean;
  hasBriefcase: boolean;
  hasScarf: boolean;
  hasHood: boolean;
  heightScale: number;
  shoulderScale: number;
  hairStyle: 'short' | 'bob' | 'long' | 'bun';
  baseWalkMs: number;
}

export interface MonsterDef {
  type: MonsterType;
  label: string;
  isMimic: boolean;
  baseDurationMs: number;
  doorBreachThreshold: number;
  silentSteps: boolean;
  defaultSpawn: SpawnMode;
}

export interface CorridorActor {
  id: string;
  role: 'human' | 'monster';
  humanLook: HumanLookId;
  monsterType: MonsterType | null;
  spawnMode: SpawnMode;
  spawnDelayMs: number;
  durationMs: number;
  laneX: number; // Lateral corridor offset in meters (-0.38 .. +0.38)
  startProgress: number; // 0 normally; 0.36 for blackout_spawn mid-hall materialization
  teleportJumpOnSecondBlackout: number; // e.g. +0.26 jump closer in pitch dark
  transformAt: number; // 0..1 (mimic morph threshold)
  doorBreachThreshold: number; // 0.52 for boilerman, 0.32 for standard
  silentSteps: boolean;
}

export interface FloorStop {
  floor: number;
  theme: HallwayTheme;
  fastDoorOpen: boolean;
  blackouts: BlackoutPulse[];
  scenario: ScenarioKind;
  actors: CorridorActor[];
}

export const HUMAN_LOOKS: Record<HumanLookId, HumanLookDef> = {
  suit_man: {
    id: 'suit_man',
    coatColor: '#2c3037',
    pantsColor: '#1d2025',
    accentColor: '#9ca3af',
    hairColor: '#161618',
    skinColor: '#cbb6a5',
    hasSkirt: false,
    hasBriefcase: true,
    hasScarf: false,
    hasHood: false,
    heightScale: 1.03,
    shoulderScale: 1.06,
    hairStyle: 'short',
    baseWalkMs: 3900
  },
  beige_suit_woman: {
    id: 'beige_suit_woman',
    coatColor: '#75685a',
    pantsColor: '#695d50',
    accentColor: '#2c2724',
    hairColor: '#262422',
    skinColor: '#cab5a5',
    hasSkirt: true,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: false,
    heightScale: 0.97,
    shoulderScale: 0.94,
    hairStyle: 'bob',
    baseWalkMs: 4100
  },
  trench_woman: {
    id: 'trench_woman',
    coatColor: '#5c5247',
    pantsColor: '#2b2825',
    accentColor: '#26221f',
    hairColor: '#1c1816',
    skinColor: '#ccb7a6',
    hasSkirt: true,
    hasBriefcase: true,
    hasScarf: false,
    hasHood: false,
    heightScale: 0.98,
    shoulderScale: 0.92,
    hairStyle: 'long',
    baseWalkMs: 4200
  },
  hoodie_youth: {
    id: 'hoodie_youth',
    coatColor: '#37414d',
    pantsColor: '#22262b',
    accentColor: '#64748b',
    hairColor: '#191716',
    skinColor: '#cfb9a8',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: true,
    heightScale: 0.95,
    shoulderScale: 0.96,
    hairStyle: 'short',
    baseWalkMs: 3500
  },
  raincoat: {
    id: 'raincoat',
    coatColor: '#605c3d',
    pantsColor: '#24231d',
    accentColor: '#1f2326',
    hairColor: '#1d1a17',
    skinColor: '#c9b4a2',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: true,
    heightScale: 1.0,
    shoulderScale: 1.02,
    hairStyle: 'short',
    baseWalkMs: 4400
  },
  elder_grandma: {
    id: 'elder_grandma',
    coatColor: '#4c423c',
    pantsColor: '#312c28',
    accentColor: '#8d847c',
    hairColor: '#908d89',
    skinColor: '#c2ae9d',
    hasSkirt: true,
    hasBriefcase: false,
    hasScarf: true,
    hasHood: false,
    heightScale: 0.89,
    shoulderScale: 0.9,
    hairStyle: 'bun',
    baseWalkMs: 5300
  },
  worker_jacket: {
    id: 'worker_jacket',
    coatColor: '#34424e',
    pantsColor: '#1f262c',
    accentColor: '#ad8942',
    hairColor: '#191614',
    skinColor: '#bfa794',
    hasSkirt: false,
    hasBriefcase: true,
    hasScarf: false,
    hasHood: false,
    heightScale: 1.04,
    shoulderScale: 1.08,
    hairStyle: 'short',
    baseWalkMs: 3750
  },
  student: {
    id: 'student',
    coatColor: '#2a303a',
    pantsColor: '#20242b',
    accentColor: '#8e1b33',
    hairColor: '#161413',
    skinColor: '#d0bbab',
    hasSkirt: true,
    hasBriefcase: false,
    hasScarf: true,
    hasHood: false,
    heightScale: 0.93,
    shoulderScale: 0.9,
    hairStyle: 'bob',
    baseWalkMs: 3650
  },
  scrubs_nurse: {
    id: 'scrubs_nurse',
    coatColor: '#496164',
    pantsColor: '#3c5154',
    accentColor: '#cbd5e1',
    hairColor: '#221b18',
    skinColor: '#cbb6a6',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: false,
    heightScale: 0.97,
    shoulderScale: 0.93,
    hairStyle: 'bun',
    baseWalkMs: 3850
  },
  winter_scarf: {
    id: 'winter_scarf',
    coatColor: '#483a3d',
    pantsColor: '#211d1f',
    accentColor: '#9e8f7e',
    hairColor: '#1d1815',
    skinColor: '#c9b3a3',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: true,
    hasHood: false,
    heightScale: 1.0,
    shoulderScale: 1.02,
    hairStyle: 'short',
    baseWalkMs: 4300
  }
};

export const HUMAN_LOOK_IDS: HumanLookId[] = Object.keys(HUMAN_LOOKS) as HumanLookId[];

export const MONSTERS: Record<MonsterType, MonsterDef> = {
  // 5 Disguised Mimics
  spiral_mimic: {
    type: 'spiral_mimic',
    label: 'Sarmal Yüz',
    isMimic: true,
    baseDurationMs: 4100,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  brain_mimic: {
    type: 'brain_mimic',
    label: 'Beyin Taklitçisi',
    isMimic: true,
    baseDurationMs: 4000,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  veil_mimic: {
    type: 'veil_mimic',
    label: 'Yarık Yüz',
    isMimic: true,
    baseDurationMs: 4050,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  broken_neck: {
    type: 'broken_neck',
    label: 'Kırık Boyun',
    isMimic: true,
    baseDurationMs: 4000,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  sack_head: {
    type: 'sack_head',
    label: 'Çuval Kafa',
    isMimic: true,
    baseDurationMs: 4150,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  // 11 Overt Monsters & Ambushers
  back_bent: {
    type: 'back_bent',
    label: 'Ters Bel',
    isMimic: false,
    baseDurationMs: 3200,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'floor_uncurl'
  },
  red_woman: {
    type: 'red_woman',
    label: 'Kırmızılı Kadın',
    isMimic: false,
    baseDurationMs: 3750,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'blackout_spawn'
  },
  three_faces: {
    type: 'three_faces',
    label: 'Üç Yüz',
    isMimic: false,
    baseDurationMs: 1650,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'right_door'
  },
  anomaly: {
    type: 'anomaly',
    label: 'Uzun Parmaklı',
    isMimic: false,
    baseDurationMs: 3850,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'blackout_spawn'
  },
  boilerman: {
    type: 'boilerman',
    label: 'Kazancı',
    isMimic: false,
    baseDurationMs: 1750,
    doorBreachThreshold: 0.52,
    silentSteps: false,
    defaultSpawn: 'ceiling_drop'
  },
  moth_host: {
    type: 'moth_host',
    label: 'Güve Konakçı',
    isMimic: false,
    baseDurationMs: 3600,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  hasshaku: {
    type: 'hasshaku',
    label: 'Uzun Kadın (Hasshaku)',
    isMimic: false,
    baseDurationMs: 4100,
    doorBreachThreshold: 0.32,
    silentSteps: true,
    defaultSpawn: 'blackout_spawn'
  },
  long_arms: {
    type: 'long_arms',
    label: 'Uzun Kollu',
    isMimic: false,
    baseDurationMs: 3400,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  zombie: {
    type: 'zombie',
    label: 'Yürüyen Ölü',
    isMimic: false,
    baseDurationMs: 4100,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  runner: {
    type: 'runner',
    label: 'Koşucu',
    isMimic: false,
    baseDurationMs: 2100,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'walk'
  },
  crawler: {
    type: 'crawler',
    label: 'Sürünen',
    isMimic: false,
    baseDurationMs: 3100,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    defaultSpawn: 'floor_uncurl'
  }
};

export const MIMIC_TYPES: MonsterType[] = [
  'spiral_mimic',
  'brain_mimic',
  'veil_mimic',
  'broken_neck',
  'sack_head'
];

export const OVERT_MONSTER_TYPES: MonsterType[] = [
  'back_bent',
  'red_woman',
  'three_faces',
  'anomaly',
  'boilerman',
  'moth_host',
  'hasshaku',
  'long_arms',
  'zombie',
  'runner',
  'crawler'
];

export const BLACKOUT_MONSTER_TYPES: MonsterType[] = [
  'red_woman',
  'hasshaku',
  'anomaly',
  'sack_head'
];

export const CHASE_MONSTER_TYPES: MonsterType[] = [
  'runner',
  'back_bent',
  'long_arms',
  'zombie',
  'crawler',
  'red_woman',
  'moth_host',
  'hasshaku',
  'boilerman'
];
