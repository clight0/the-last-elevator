import {
  CHASE_MONSTER_TYPES,
  HUMAN_LOOK_IDS,
  HUMAN_LOOKS,
  MIMIC_TYPES,
  MONSTERS,
  OVERT_MONSTER_TYPES,
  type CorridorActor,
  type FloorStop,
  type HumanLookId,
  type MonsterType,
  type ScenarioKind
} from '../data/entities';
import type { Difficulty } from '../systems/Storage';

export interface DifficultyConfig {
  label: string;
  monsterDurationMul: number;
  mimicTransformAt: number;
  chaseGapMs: number;
  extraChaseOnPair: boolean;
}

export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: 'Kolay',
    monsterDurationMul: 1.35,
    mimicTransformAt: 0.43,
    chaseGapMs: 1350,
    extraChaseOnPair: false
  },
  medium: {
    label: 'Orta',
    monsterDurationMul: 1.0,
    mimicTransformAt: 0.56,
    chaseGapMs: 950,
    extraChaseOnPair: false
  },
  hard: {
    label: 'Zor',
    monsterDurationMul: 0.76,
    mimicTransformAt: 0.66,
    chaseGapMs: 680,
    extraChaseOnPair: true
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
  entryOrigin: 'far' | 'left_door' = 'far'
): CorridorActor {
  actorCounter += 1;
  return {
    id: `h_${actorCounter}`,
    role: 'human',
    humanLook: look,
    monsterType: null,
    spawnDelayMs,
    durationMs,
    entryOrigin,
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
  overrideDurationMs?: number
): CorridorActor {
  const def = MONSTERS[monsterType];
  actorCounter += 1;
  const durationMs = Math.max(
    1150,
    Math.round((overrideDurationMs ?? def.baseDurationMs) * cfg.monsterDurationMul)
  );
  return {
    id: `m_${actorCounter}`,
    role: 'monster',
    humanLook: look,
    monsterType,
    spawnDelayMs,
    durationMs,
    entryOrigin: def.entryOrigin,
    transformAt: def.isMimic ? cfg.mimicTransformAt : 0,
    doorBreachThreshold: def.doorBreachThreshold,
    silentSteps: def.silentSteps
  };
}

/**
 * Generates a 22-stop run from 48F down to 2F (starting at 50F, ending at 1F lobby).
 * Fixed stops match Hirako's original game:
 * - Stop 1 (48F): 1 solo human ('suit_man')
 * - Stop 2 (45F): 1 mimic ('spiral_mimic')
 * Every run contains EXACTLY 15 human survivors so 15/15 Good Ending is always achievable.
 */
export function generateRunStops(difficulty: Difficulty): FloorStop[] {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  actorCounter = 0;

  // Choose the hidden left-door survivor floor
  const hiddenFloor = pick(HIDDEN_FLOOR_CANDIDATES);

  // Build 19 additional distinct descending floors between 43 and 2 (excluding hiddenFloor)
  const poolFloors: number[] = [];
  for (let f = 43; f >= 2; f--) {
    if (f !== hiddenFloor) poolFloors.push(f);
  }
  const pickedOthers = shuffle(poolFloors).slice(0, 19);
  const dynamicFloors = [...pickedOthers, hiddenFloor].sort((a, b) => b - a);

  // Build 19 dynamic scenarios (1 hidden_human is pinned onto hiddenFloor)
  const dynamicScenarios: ScenarioKind[] = shuffle<ScenarioKind>([
    'pair_humans',
    'pair_humans',
    'chase',
    'chase',
    'chase',
    'chase',
    'chase',
    'solo_human',
    'solo_human',
    'solo_human',
    'solo_human',
    'mimic',
    'mimic',
    'mimic',
    'monster',
    'monster',
    'ambush',
    'empty',
    'empty'
  ]);

  const mimicDeck = shuffle(MIMIC_TYPES.filter((t) => t !== 'spiral_mimic'));
  const overtDeck = shuffle(OVERT_MONSTER_TYPES.filter((t) => t !== 'three_faces' && t !== 'boilerman'));
  let mimicIdx = 0;
  let overtIdx = 0;
  let pairCount = 0;

  const stops: FloorStop[] = [
    // Fixed Stop 1 (48F): ordinary office man in dark suit
    {
      floor: 48,
      scenario: 'solo_human',
      actors: [makeHumanActor('suit_man', 0, 3900)]
    },
    // Fixed Stop 2 (45F): spiral face mimic disguised as commuter
    {
      floor: 45,
      scenario: 'mimic',
      actors: [makeMonsterActor('spiral_mimic', 'suit_man', 0, cfg)]
    }
  ];

  let scenarioCursor = 0;
  for (const floor of dynamicFloors) {
    if (floor === hiddenFloor) {
      const look = pick(HUMAN_LOOK_IDS);
      stops.push({
        floor,
        scenario: 'hidden_human',
        actors: [makeHumanActor(look, 1800, 3200, 'left_door')]
      });
      continue;
    }

    const scenario = dynamicScenarios[scenarioCursor++];
    if (scenario === 'solo_human') {
      const look = pick(HUMAN_LOOK_IDS);
      stops.push({
        floor,
        scenario,
        actors: [makeHumanActor(look, 0, HUMAN_LOOKS[look].baseWalkMs)]
      });
    } else if (scenario === 'pair_humans') {
      pairCount += 1;
      const l1 = pick(HUMAN_LOOK_IDS);
      const l2 = pick(HUMAN_LOOK_IDS);
      const actors: CorridorActor[] = [
        makeHumanActor(l1, 0, 3300),
        makeHumanActor(l2, 1050, 3600)
      ];
      // On Hard mode, one pair stop also has a trailing monster behind the 2nd survivor!
      if (cfg.extraChaseOnPair && pairCount === 2) {
        const chaser = pick(CHASE_MONSTER_TYPES);
        const chaserDur = 2450;
        actors.push(
          makeMonsterActor(
            chaser,
            pick(HUMAN_LOOK_IDS),
            1050 + 3600 + cfg.chaseGapMs - chaserDur,
            { ...cfg, monsterDurationMul: 1 },
            chaserDur
          )
        );
      }
      stops.push({ floor, scenario, actors });
    } else if (scenario === 'chase') {
      const runnerLook = pick(HUMAN_LOOK_IDS);
      const monsterType = pick(CHASE_MONSTER_TYPES);
      const runnerMs = 2900;
      // Ensure monster finishes strictly chaseGapMs after the human reaches the elevator
      const chaseDelay = 750;
      const monsterDuration = Math.max(1800, runnerMs + cfg.chaseGapMs - chaseDelay);
      stops.push({
        floor,
        scenario,
        actors: [
          makeHumanActor(runnerLook, 0, runnerMs),
          makeMonsterActor(
            monsterType,
            pick(HUMAN_LOOK_IDS),
            chaseDelay,
            { ...cfg, monsterDurationMul: 1 },
            monsterDuration
          )
        ]
      });
    } else if (scenario === 'mimic') {
      const mType = mimicDeck[mimicIdx % mimicDeck.length];
      mimicIdx += 1;
      const look = mType === 'veil_mimic' ? 'office_lady' : pick(HUMAN_LOOK_IDS);
      stops.push({
        floor,
        scenario,
        actors: [makeMonsterActor(mType, look, 0, cfg)]
      });
    } else if (scenario === 'ambush') {
      const isThreeFaces = Math.random() < 0.6;
      const mType: MonsterType = isThreeFaces ? 'three_faces' : 'boilerman';
      stops.push({
        floor,
        scenario,
        actors: [makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), isThreeFaces ? 850 : 650, cfg)]
      });
    } else if (scenario === 'monster') {
      const mType = overtDeck[overtIdx % overtDeck.length];
      overtIdx += 1;
      stops.push({
        floor,
        scenario,
        actors: [makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), 0, cfg)]
      });
    } else {
      stops.push({ floor, scenario: 'empty', actors: [] });
    }
  }

  return stops;
}
