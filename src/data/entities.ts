export type HumanLookId =
  | 'suit_man'
  | 'trench_woman'
  | 'office_lady'
  | 'hoodie_youth'
  | 'raincoat'
  | 'elder_coat'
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

export type EntryOrigin = 'far' | 'left_door' | 'right_door';

export type ScenarioKind =
  | 'solo_human'
  | 'pair_humans'
  | 'hidden_human'
  | 'chase'
  | 'mimic'
  | 'monster'
  | 'ambush'
  | 'empty';

export interface HumanLookDef {
  id: HumanLookId;
  coatColor: string;
  shadeColor: string;
  accentColor: string;
  hairColor: string;
  skinColor: string;
  hasSkirt: boolean;
  hasBriefcase: boolean;
  hasScarf: boolean;
  hasHood: boolean;
  heightScale: number;
  baseWalkMs: number;
}

export interface MonsterDef {
  type: MonsterType;
  label: string;
  isMimic: boolean;
  baseDurationMs: number;
  doorBreachThreshold: number;
  silentSteps: boolean;
  entryOrigin: EntryOrigin;
}

export interface CorridorActor {
  id: string;
  role: 'human' | 'monster';
  humanLook: HumanLookId;
  monsterType: MonsterType | null;
  spawnDelayMs: number;
  durationMs: number;
  entryOrigin: EntryOrigin;
  transformAt: number;
  doorBreachThreshold: number;
  silentSteps: boolean;
}

export interface FloorStop {
  floor: number;
  scenario: ScenarioKind;
  actors: CorridorActor[];
}

export const HUMAN_LOOKS: Record<HumanLookId, HumanLookDef> = {
  suit_man: {
    id: 'suit_man',
    coatColor: '#373b42',
    shadeColor: '#1f2227',
    accentColor: '#9ca3af',
    hairColor: '#18181b',
    skinColor: '#b5a293',
    hasSkirt: false,
    hasBriefcase: true,
    hasScarf: false,
    hasHood: false,
    heightScale: 1.04,
    baseWalkMs: 3900
  },
  trench_woman: {
    id: 'trench_woman',
    coatColor: '#6d6052',
    shadeColor: '#453b31',
    accentColor: '#2c2722',
    hairColor: '#1b1715',
    skinColor: '#bba89a',
    hasSkirt: true,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: false,
    heightScale: 0.98,
    baseWalkMs: 4200
  },
  office_lady: {
    id: 'office_lady',
    coatColor: '#5c544e',
    shadeColor: '#37312d',
    accentColor: '#d1cbc3',
    hairColor: '#1b1a19',
    skinColor: '#b3a396',
    hasSkirt: true,
    hasBriefcase: true,
    hasScarf: false,
    hasHood: false,
    heightScale: 0.96,
    baseWalkMs: 4000
  },
  hoodie_youth: {
    id: 'hoodie_youth',
    coatColor: '#3d4652',
    shadeColor: '#232931',
    accentColor: '#64748b',
    hairColor: '#1c1917',
    skinColor: '#bfa997',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: true,
    heightScale: 0.95,
    baseWalkMs: 3600
  },
  raincoat: {
    id: 'raincoat',
    coatColor: '#6d6846',
    shadeColor: '#423e28',
    accentColor: '#1f2937',
    hairColor: '#1e1b18',
    skinColor: '#b5a292',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: true,
    heightScale: 1.0,
    baseWalkMs: 4500
  },
  elder_coat: {
    id: 'elder_coat',
    coatColor: '#4a433d',
    shadeColor: '#2c2724',
    accentColor: '#8d847c',
    hairColor: '#8c8a87',
    skinColor: '#b19e8f',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: true,
    hasHood: false,
    heightScale: 0.92,
    baseWalkMs: 5200
  },
  worker_jacket: {
    id: 'worker_jacket',
    coatColor: '#3a4957',
    shadeColor: '#222b33',
    accentColor: '#b59247',
    hairColor: '#1a1715',
    skinColor: '#ad9684',
    hasSkirt: false,
    hasBriefcase: true,
    hasScarf: false,
    hasHood: false,
    heightScale: 1.03,
    baseWalkMs: 3800
  },
  student: {
    id: 'student',
    coatColor: '#2d333d',
    shadeColor: '#191d24',
    accentColor: '#9f1239',
    hairColor: '#171513',
    skinColor: '#bfa998',
    hasSkirt: true,
    hasBriefcase: false,
    hasScarf: true,
    hasHood: false,
    heightScale: 0.93,
    baseWalkMs: 3700
  },
  scrubs_nurse: {
    id: 'scrubs_nurse',
    coatColor: '#4e676a',
    shadeColor: '#304042',
    accentColor: '#cbd5e1',
    hairColor: '#231c18',
    skinColor: '#b8a496',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: false,
    hasHood: false,
    heightScale: 0.97,
    baseWalkMs: 3900
  },
  winter_scarf: {
    id: 'winter_scarf',
    coatColor: '#4e3f42',
    shadeColor: '#2f2427',
    accentColor: '#9e8f7e',
    hairColor: '#1f1916',
    skinColor: '#b6a192',
    hasSkirt: false,
    hasBriefcase: false,
    hasScarf: true,
    hasHood: false,
    heightScale: 1.0,
    baseWalkMs: 4400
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
    entryOrigin: 'far'
  },
  brain_mimic: {
    type: 'brain_mimic',
    label: 'Beyin Taklitçisi',
    isMimic: true,
    baseDurationMs: 4000,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  veil_mimic: {
    type: 'veil_mimic',
    label: 'Yarık Yüz',
    isMimic: true,
    baseDurationMs: 4050,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  broken_neck: {
    type: 'broken_neck',
    label: 'Kırık Boyun',
    isMimic: true,
    baseDurationMs: 4000,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  sack_head: {
    type: 'sack_head',
    label: 'Çuval Kafa',
    isMimic: true,
    baseDurationMs: 4150,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  // 11 Overt Monsters & Ambushers
  back_bent: {
    type: 'back_bent',
    label: 'Ters Bel',
    isMimic: false,
    baseDurationMs: 3600,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  red_woman: {
    type: 'red_woman',
    label: 'Kırmızılı Kadın',
    isMimic: false,
    baseDurationMs: 3900,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  three_faces: {
    type: 'three_faces',
    label: 'Üç Yüz',
    isMimic: false,
    baseDurationMs: 1650,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'right_door'
  },
  anomaly: {
    type: 'anomaly',
    label: 'Uzun Parmaklı',
    isMimic: false,
    baseDurationMs: 4000,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  boilerman: {
    type: 'boilerman',
    label: 'Kazancı',
    isMimic: false,
    baseDurationMs: 1950,
    doorBreachThreshold: 0.52,
    silentSteps: false,
    entryOrigin: 'far'
  },
  moth_host: {
    type: 'moth_host',
    label: 'Güve Konakçı',
    isMimic: false,
    baseDurationMs: 3700,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  hasshaku: {
    type: 'hasshaku',
    label: 'Uzun Kadın (Hasshaku)',
    isMimic: false,
    baseDurationMs: 4200,
    doorBreachThreshold: 0.32,
    silentSteps: true,
    entryOrigin: 'far'
  },
  long_arms: {
    type: 'long_arms',
    label: 'Uzun Kollu',
    isMimic: false,
    baseDurationMs: 3500,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  zombie: {
    type: 'zombie',
    label: 'Yürüyen Ölü',
    isMimic: false,
    baseDurationMs: 4300,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  runner: {
    type: 'runner',
    label: 'Koşucu',
    isMimic: false,
    baseDurationMs: 2150,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
  },
  crawler: {
    type: 'crawler',
    label: 'Sürünen',
    isMimic: false,
    baseDurationMs: 3400,
    doorBreachThreshold: 0.32,
    silentSteps: false,
    entryOrigin: 'far'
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
