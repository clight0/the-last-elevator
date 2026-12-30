import {
  BLACKOUT_MONSTER_TYPES,
  CHASE_MONSTER_TYPES,
  HUMAN_LOOK_IDS,
  HUMAN_LOOKS,
  MIMIC_TYPES,
  MONSTERS,
  OVERT_MONSTER_TYPES,
  type BlackoutPulse,
  type CorridorActor,
  type FloorStop,
  type HallwayTheme,
  type HumanLookId,
  type MonsterType,
  type ScenarioKind,
  type SpawnMode
} from '../data/entities';
import type { Difficulty } from '../systems/Storage';

export interface DifficultyConfig {
  label: string;
  monsterDurationMul: number;
  mimicTransformAt: number;
  chaseGapMs: number;
}

export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: 'Kolay',
    monsterDurationMul: 1.32,
    mimicTransformAt: 0.42,
    chaseGapMs: 1400
  },
  medium: {
    label: 'Orta',
    monsterDurationMul: 1.0,
    mimicTransformAt: 0.56,
    chaseGapMs: 960
  },
  hard: {
    label: 'Zor',
    monsterDurationMul: 0.78,
    mimicTransformAt: 0.66,
    chaseGapMs: 680
  }
};

const HIDDEN_FLOOR_CANDIDATES = [40, 35, 29, 23, 17, 11, 5];

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function formatFloorDisplay(floor: number): string {
  return String(Math.max(1, floor)).padStart(2, '0');
}

export function formatFloorWithF(floor: number): string {
  return `${formatFloorDisplay(floor)}F`;
}

let actorCounter = 0;

function makeHumanActor(
  look: HumanLookId,
  spawnDelayMs: number,
  durationMs: number,
  laneX = 0,
  spawnMode: SpawnMode = 'walk'
): CorridorActor {
  actorCounter += 1;
  return {
    id: `h_${actorCounter}`,
    role: 'human',
    humanLook: look,
    monsterType: null,
    spawnMode,
    spawnDelayMs,
    durationMs,
    laneX,
    startProgress: 0,
    teleportJumpOnSecondBlackout: 0,
    transformAt: 1,
    doorBreachThreshold: 0.28,
    silentSteps: false
  };
}

function makeMonsterActor(
  monsterType: MonsterType,
  look: HumanLookId,
  spawnDelayMs: number,
  cfg: DifficultyConfig,
  opts: {
    spawnMode?: SpawnMode;
    laneX?: number;
    startProgress?: number;
    teleportJump?: number;
    overrideDurationMs?: number;
    fixedDuration?: boolean;
    overrideTransformAt?: number;
  } = {}
): CorridorActor {
  const def = MONSTERS[monsterType];
  actorCounter += 1;
  const rawDur = opts.overrideDurationMs ?? def.baseDurationMs;
  const durationMs = opts.fixedDuration
    ? rawDur
    : Math.max(1150, Math.round(rawDur * cfg.monsterDurationMul));
  return {
    id: `m_${actorCounter}`,
    role: 'monster',
    humanLook: look,
    monsterType,
    spawnMode: opts.spawnMode ?? def.defaultSpawn,
    spawnDelayMs,
    durationMs,
    laneX: opts.laneX ?? 0,
    startProgress: opts.startProgress ?? 0,
    teleportJumpOnSecondBlackout: opts.teleportJump ?? 0,
    transformAt: def.isMimic ? (opts.overrideTransformAt ?? cfg.mimicTransformAt) : 0,
    doorBreachThreshold: def.doorBreachThreshold,
    silentSteps: def.silentSteps
  };
}

function chooseTheme(
  scenario: ScenarioKind,
  floor: number,
  lastTheme: HallwayTheme | null
): HallwayTheme {
  if (scenario === 'hidden_left_door' || scenario === 'door_ambush') {
    return 'apartment';
  }
  const pool: HallwayTheme[] =
    floor <= 18
      ? ['concrete', 'apartment', 'red_carpet']
      : ['concrete', 'apartment'];
  const filtered = pool.filter((t) => t !== lastTheme);
  return pick(filtered.length > 0 ? filtered : pool);
}

/**
 * Generates a 21-stop run from 48F down to 2F (starting at 50F, ending at 1F lobby).
 * Every run contains EXACTLY 15 real human survivors across all 7 encounter patterns:
 * - Fixed 48F: solo human (1)
 * - Fixed 45F: disguised mimic (0)
 * - 1 trio_humans (3)
 * - 1 pair_humans (2)
 * - 1 group_chase (2 humans + trailing monster)
 * - 2 human_then_mimic (2 humans, each followed by disguised infiltrator)
 * - 3 chase (3 humans pursued by overt monsters)
 * - 1 hidden_left_door (1 human exiting 2nd left apartment door)
 * - 1 solo_human (1 human with tense harmless lamp flicker)
 * Total = 1 + 3 + 2 + 2 + 2 + 3 + 1 + 1 = 15 exact humans!
 */
export function generateRunStops(difficulty: Difficulty): FloorStop[] {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  actorCounter = 0;

  const hiddenFloor = pick(HIDDEN_FLOOR_CANDIDATES);
  const poolFloors: number[] = [];
  for (let f = 43; f >= 2; f--) {
    if (f !== hiddenFloor) poolFloors.push(f);
  }
  const dynamicFloors = [...shuffle(poolFloors).slice(0, 18), hiddenFloor].sort((a, b) => b - a);

  const dynamicScenarios: ScenarioKind[] = shuffle<ScenarioKind>([
    'trio_humans',
    'pair_humans',
    'group_chase',
    'human_then_mimic',
    'human_then_mimic',
    'chase',
    'chase',
    'chase',
    'solo_human',
    'fake_chase_decoy',
    'ceiling_ambush',
    'door_ambush',
    'blackout_ambush',
    'blackout_ambush',
    'shadow_ambush',
    'mimic',
    'monster',
    'empty'
  ]);

  const mimicPool = shuffle(MIMIC_TYPES);
  const overtPool = shuffle(
    OVERT_MONSTER_TYPES.filter(
      (m) => m !== 'three_faces' && m !== 'boilerman' && m !== 'back_bent' && m !== 'crawler'
    )
  );
  const blackoutPool = shuffle(BLACKOUT_MONSTER_TYPES);
  let mimicCursor = 0;
  let overtCursor = 0;
  let blackoutCursor = 0;
  let lastTheme: HallwayTheme | null = 'concrete';

  const stops: FloorStop[] = [
    // Fixed Stop 1 (48F): ordinary office man in concrete corridor
    {
      floor: 48,
      theme: 'concrete',
      fastDoorOpen: false,
      blackouts: [],
      scenario: 'solo_human',
      actors: [makeHumanActor('suit_man', 0, 3900, 0, 'walk')]
    },
    // Fixed Stop 2 (45F): disguised mimic in beige business suit / suit (spiral or split-jaw)
    {
      floor: 45,
      theme: 'concrete',
      fastDoorOpen: true,
      blackouts: [],
      scenario: 'mimic',
      actors: [
        makeMonsterActor(
          Math.random() < 0.55 ? 'veil_mimic' : 'spiral_mimic',
          Math.random() < 0.55 ? 'beige_suit_woman' : 'suit_man',
          0,
          cfg
        )
      ]
    }
  ];

  let scenarioCursor = 0;
  for (const floor of dynamicFloors) {
    const scenario: ScenarioKind =
      floor === hiddenFloor ? 'hidden_left_door' : dynamicScenarios[scenarioCursor++];
    const theme = chooseTheme(scenario, floor, lastTheme);
    lastTheme = theme;

    let fastDoorOpen = false;
    let blackouts: BlackoutPulse[] = [];
    const actors: CorridorActor[] = [];

    if (scenario === 'hidden_left_door') {
      const look = pick(HUMAN_LOOK_IDS);
      actors.push(makeHumanActor(look, 1950, 3100, -0.32, 'left_door'));
    } else if (scenario === 'trio_humans') {
      const l1 = pick(HUMAN_LOOK_IDS.filter((l) => l !== 'elder_grandma'));
      const l2 = pick(HUMAN_LOOK_IDS.filter((l) => l !== 'elder_grandma' && l !== l1));
      actors.push(makeHumanActor(l1, 0, 3100, -0.32, 'walk'));
      actors.push(makeHumanActor(l2, 850, 3400, 0.32, 'walk'));
      // Slower grandma trailing behind — closing right after #1 and #2 leaves #3 behind!
      actors.push(makeHumanActor('elder_grandma', 1650, 4400, 0.0, 'walk'));
    } else if (scenario === 'pair_humans') {
      const l1 = pick(HUMAN_LOOK_IDS);
      const l2 = pick(HUMAN_LOOK_IDS.filter((l) => l !== l1));
      actors.push(makeHumanActor(l1, 0, 3400, -0.26, 'walk'));
      actors.push(makeHumanActor(l2, 950, 3900, 0.28, 'walk'));
    } else if (scenario === 'group_chase') {
      const l1 = pick(HUMAN_LOOK_IDS);
      const l2 = pick(HUMAN_LOOK_IDS.filter((l) => l !== l1));
      const chaser = pick(CHASE_MONSTER_TYPES);
      const h2Delay = 750;
      const h2Dur = 2850;
      const mDelay = 1500;
      const mDur = Math.max(1900, h2Delay + h2Dur + cfg.chaseGapMs - mDelay);
      actors.push(makeHumanActor(l1, 0, 2600, -0.28, 'walk'));
      actors.push(makeHumanActor(l2, h2Delay, h2Dur, 0.26, 'walk'));
      actors.push(
        makeMonsterActor(chaser, 'suit_man', mDelay, cfg, {
          spawnMode: 'walk',
          laneX: 0.0,
          overrideDurationMs: mDur,
          fixedDuration: true
        })
      );
    } else if (scenario === 'human_then_mimic') {
      const hLook = pick(HUMAN_LOOK_IDS);
      const mType = mimicPool[mimicCursor++ % mimicPool.length];
      const mLook = mType === 'veil_mimic' ? 'beige_suit_woman' : pick(HUMAN_LOOK_IDS);
      actors.push(makeHumanActor(hLook, 0, 2900, -0.18, 'walk'));
      // Infiltrator trails behind in normal clothes, morphs under the ceiling light!
      actors.push(
        makeMonsterActor(mType, mLook, 1150, cfg, {
          spawnMode: 'walk',
          laneX: 0.24,
          overrideDurationMs: 4100,
          overrideTransformAt: Math.max(0.38, cfg.mimicTransformAt - 0.04)
        })
      );
    } else if (scenario === 'chase') {
      const runnerLook = pick(HUMAN_LOOK_IDS);
      const monsterType = pick(CHASE_MONSTER_TYPES);
      const runnerMs = 2850;
      const chaseDelay = 720;
      const monsterDuration = Math.max(1850, runnerMs + cfg.chaseGapMs - chaseDelay);
      actors.push(makeHumanActor(runnerLook, 0, runnerMs, -0.14, 'walk'));
      actors.push(
        makeMonsterActor(monsterType, 'suit_man', chaseDelay, cfg, {
          spawnMode: monsterType === 'boilerman' ? 'ceiling_drop' : 'walk',
          laneX: 0.16,
          overrideDurationMs: monsterDuration,
          fixedDuration: true
        })
      );
    } else if (scenario === 'solo_human') {
      const look = pick(HUMAN_LOOK_IDS);
      // Harmless nervous lamp flicker keeps player guessing!
      blackouts = [{ triggerMs: 1100, durationMs: 220 }];
      actors.push(makeHumanActor(look, 0, HUMAN_LOOKS[look].baseWalkMs, 0, 'walk'));
    } else if (scenario === 'fake_chase_decoy') {
      fastDoorOpen = true;
      const decoyType: MonsterType = Math.random() < 0.5 ? 'broken_neck' : 'veil_mimic';
      const decoyLook: HumanLookId = decoyType === 'veil_mimic' ? 'beige_suit_woman' : 'suit_man';
      const chaser = pick(CHASE_MONSTER_TYPES);
      actors.push(
        makeMonsterActor(decoyType, decoyLook, 0, cfg, {
          spawnMode: 'walk',
          laneX: -0.1,
          overrideDurationMs: 3600,
          overrideTransformAt: 0.46
        })
      );
      actors.push(
        makeMonsterActor(chaser, 'suit_man', 650, cfg, {
          spawnMode: 'walk',
          laneX: 0.22,
          overrideDurationMs: 3900
        })
      );
    } else if (scenario === 'ceiling_ambush') {
      fastDoorOpen = true;
      actors.push(
        makeMonsterActor('boilerman', 'worker_jacket', 900, cfg, {
          spawnMode: 'ceiling_drop',
          laneX: 0
        })
      );
    } else if (scenario === 'door_ambush') {
      fastDoorOpen = true;
      actors.push(
        makeMonsterActor('three_faces', 'suit_man', 850, cfg, {
          spawnMode: 'right_door',
          laneX: 0.34
        })
      );
    } else if (scenario === 'blackout_ambush') {
      fastDoorOpen = true;
      const mType = blackoutPool[blackoutCursor++ % blackoutPool.length];
      blackouts = [
        { triggerMs: 750, durationMs: 280 },
        { triggerMs: 1850, durationMs: 240 }
      ];
      actors.push(
        makeMonsterActor(mType, 'trench_woman', 760, cfg, {
          spawnMode: 'blackout_spawn',
          laneX: 0,
          startProgress: 0.36,
          teleportJump: 0.26,
          overrideDurationMs: 4600,
          overrideTransformAt: 0.2
        })
      );
    } else if (scenario === 'shadow_ambush') {
      fastDoorOpen = true;
      const mType: MonsterType = Math.random() < 0.5 ? 'back_bent' : 'crawler';
      actors.push(
        makeMonsterActor(mType, 'suit_man', 700, cfg, {
          spawnMode: 'floor_uncurl',
          laneX: 0
        })
      );
    } else if (scenario === 'mimic') {
      fastDoorOpen = true;
      const mType = mimicPool[mimicCursor++ % mimicPool.length];
      const look = mType === 'veil_mimic' ? 'beige_suit_woman' : pick(HUMAN_LOOK_IDS);
      actors.push(makeMonsterActor(mType, look, 0, cfg));
    } else if (scenario === 'monster') {
      fastDoorOpen = true;
      const mType = overtPool[overtCursor++ % overtPool.length];
      actors.push(makeMonsterActor(mType, 'suit_man', 0, cfg));
    }
    // 'empty' leaves actors = []

    stops.push({
      floor,
      theme,
      fastDoorOpen,
      blackouts,
      scenario,
      actors
    });
  }

  return stops;
}
