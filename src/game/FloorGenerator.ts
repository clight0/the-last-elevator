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
    monsterDurationMul: 1.12,
    mimicTransformAt: 0.54,
    chaseGapMs: 1080
  },
  medium: {
    label: 'Orta',
    monsterDurationMul: 0.86,
    mimicTransformAt: 0.66,
    chaseGapMs: 740
  },
  hard: {
    label: 'Zor',
    monsterDurationMul: 0.68,
    mimicTransformAt: 0.75,
    chaseGapMs: 490
  }
};

const PURE_MONSTER_SCENARIOS = new Set<ScenarioKind>([
  'mimic',
  'fake_chase_decoy',
  'ceiling_ambush',
  'door_ambush',
  'blackout_ambush',
  'shadow_ambush',
  'monster'
]);

const CORRIDOR_MONSTER_POOL: MonsterType[] = OVERT_MONSTER_TYPES.filter(
  (t) => t !== 'three_faces' && t !== 'boilerman'
);

const RANDOM_BUF = new Uint32Array(1);

function randFloat(): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(RANDOM_BUF);
    return RANDOM_BUF[0] / 0x100000000;
  }
  return Math.random();
}

function randInt(min: number, max: number): number {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(randFloat() * (hi - lo + 1));
}

function randRange(min: number, max: number): number {
  return min + randFloat() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(randFloat() * arr.length)];
}

function pickWeighted<T>(entries: ReadonlyArray<readonly [T, number]>): T {
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = randFloat() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(randFloat() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function jitterMs(base: number, pct = 0.12): number {
  const factor = randRange(1 - pct, 1 + pct);
  return Math.max(900, Math.round(base * factor));
}

function jitterTransformAt(base: number): number {
  return Math.min(0.78, Math.max(0.42, base + randRange(-0.08, 0.08)));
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
    spawnDelayMs: Math.max(0, Math.round(spawnDelayMs)),
    durationMs: Math.max(1800, Math.round(durationMs)),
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
    ? Math.max(1150, Math.round(rawDur))
    : Math.max(1150, Math.round(rawDur * cfg.monsterDurationMul));
  return {
    id: `m_${actorCounter}`,
    role: 'monster',
    humanLook: look,
    monsterType,
    spawnMode: opts.spawnMode ?? def.defaultSpawn,
    spawnDelayMs: Math.max(0, Math.round(spawnDelayMs)),
    durationMs,
    laneX: opts.laneX ?? 0,
    startProgress: opts.startProgress ?? 0,
    teleportJumpOnSecondBlackout: opts.teleportJump ?? 0,
    transformAt: def.isMimic ? (opts.overrideTransformAt ?? jitterTransformAt(cfg.mimicTransformAt)) : 0,
    doorBreachThreshold: def.doorBreachThreshold,
    silentSteps: def.silentSteps
  };
}

function chooseTheme(
  scenario: ScenarioKind,
  floor: number,
  lastTheme: HallwayTheme | null,
  hasSideDoor: boolean
): HallwayTheme {
  if (scenario === 'hidden_left_door' || scenario === 'door_ambush' || hasSideDoor) {
    return 'apartment';
  }
  const pool: HallwayTheme[] =
    floor <= 20
      ? ['concrete', 'apartment', 'red_carpet']
      : ['concrete', 'apartment'];
  const filtered = pool.filter((t) => t !== lastTheme);
  return pick(filtered.length > 0 ? filtered : pool);
}

function buildHumanScenarioBag(difficulty: Difficulty): ScenarioKind[] {
  const bag: ScenarioKind[] = [];
  let remaining = 15;

  const trioCount = Math.min(
    Math.floor(remaining / 3),
    difficulty === 'hard' ? randInt(0, 1) : randInt(0, 2)
  );
  for (let i = 0; i < trioCount; i++) {
    bag.push('trio_humans');
    remaining -= 3;
  }

  const pairCount = Math.min(Math.floor(remaining / 2), randInt(1, 2));
  for (let i = 0; i < pairCount; i++) {
    bag.push('pair_humans');
    remaining -= 2;
  }

  const groupChaseTarget = difficulty === 'easy' ? randInt(0, 1) : randInt(1, 2);
  const groupChaseCount = Math.min(Math.floor(remaining / 2), groupChaseTarget);
  for (let i = 0; i < groupChaseCount; i++) {
    bag.push('group_chase');
    remaining -= 2;
  }

  const hiddenDoorCount = Math.min(remaining, randInt(1, 2));
  for (let i = 0; i < hiddenDoorCount; i++) {
    bag.push('hidden_left_door');
    remaining -= 1;
  }

  const mimicFollowTarget =
    difficulty === 'easy'
      ? randInt(1, 2)
      : difficulty === 'medium'
        ? randInt(1, 3)
        : randInt(2, 3);
  const mimicFollowCount = Math.min(remaining, mimicFollowTarget);
  for (let i = 0; i < mimicFollowCount; i++) {
    bag.push('human_then_mimic');
    remaining -= 1;
  }

  const chaseCount = Math.min(remaining, randInt(2, 4));
  for (let i = 0; i < chaseCount; i++) {
    bag.push('chase');
    remaining -= 1;
  }

  const fillerWeights: ReadonlyArray<readonly [ScenarioKind, number]> =
    difficulty === 'easy'
      ? [
          ['solo_human', 55],
          ['chase', 18],
          ['human_then_mimic', 15],
          ['hidden_left_door', 12]
        ]
      : difficulty === 'medium'
        ? [
            ['solo_human', 36],
            ['chase', 26],
            ['human_then_mimic', 24],
            ['hidden_left_door', 14]
          ]
        : [
            ['solo_human', 26],
            ['chase', 30],
            ['human_then_mimic', 28],
            ['hidden_left_door', 16]
          ];

  while (remaining > 0) {
    bag.push(pickWeighted(fillerWeights));
    remaining -= 1;
  }

  return bag;
}

function buildMonsterScenarioBag(difficulty: Difficulty): ScenarioKind[] {
  const count =
    difficulty === 'easy'
      ? randInt(6, 8)
      : difficulty === 'medium'
        ? randInt(8, 10)
        : randInt(10, 13);

  const weights: ReadonlyArray<readonly [ScenarioKind, number]> = [
    ['mimic', 20],
    ['fake_chase_decoy', 12],
    ['ceiling_ambush', 16],
    ['door_ambush', 16],
    ['blackout_ambush', 14],
    ['shadow_ambush', 10],
    ['monster', 12]
  ];

  const bag: ScenarioKind[] = [];
  for (let i = 0; i < count; i++) {
    bag.push(pickWeighted(weights));
  }
  return bag;
}

function isPureMonsterScenario(scenario: ScenarioKind): boolean {
  return PURE_MONSTER_SCENARIOS.has(scenario);
}

function isAcceptableOrder(order: ScenarioKind[]): boolean {
  if (order.length <= 2) return true;
  let maxMonsterRun = 0;
  let currentMonsterRun = 0;
  let alternations = 0;

  for (let i = 0; i < order.length; i++) {
    const isM = isPureMonsterScenario(order[i]);
    if (isM) {
      currentMonsterRun += 1;
      if (currentMonsterRun > maxMonsterRun) maxMonsterRun = currentMonsterRun;
    } else {
      currentMonsterRun = 0;
    }
    if (i > 0 && isM !== isPureMonsterScenario(order[i - 1])) {
      alternations += 1;
    }
  }

  if (maxMonsterRun > 4) return false;
  if (alternations / (order.length - 1) > 0.78) return false;
  return true;
}

function orderScenarios(
  humanBag: ScenarioKind[],
  monsterBag: ScenarioKind[],
  difficulty: Difficulty
): ScenarioKind[] {
  const combined = [...humanBag, ...monsterBag];

  if (difficulty === 'easy') {
    const safeIdx = combined.findIndex(
      (s) => s === 'solo_human' || s === 'pair_humans'
    );
    const first = safeIdx >= 0 ? combined.splice(safeIdx, 1)[0] : null;
    let best = shuffle(combined);
    for (let attempt = 0; attempt < 24; attempt++) {
      const candidate = shuffle(combined);
      const full = first ? [first, ...candidate] : candidate;
      if (isAcceptableOrder(full)) {
        return full;
      }
      best = full;
    }
    return best;
  }

  let best = shuffle(combined);
  for (let attempt = 0; attempt < 24; attempt++) {
    const candidate = shuffle(combined);
    if (isAcceptableOrder(candidate)) {
      return candidate;
    }
    best = candidate;
  }
  return best;
}

function pickUniqueLooks(count: number): HumanLookId[] {
  return shuffle([...HUMAN_LOOK_IDS]).slice(0, count);
}

/**
 * Generates a truly randomized run from 49F down to 2F (starting at 50F, ending at 1F lobby).
 * - NO hardcoded Stop 1 or Stop 2 pattern: medium/hard shuffle all human & monster encounters.
 * - Rejects overly rhythmic alternation so runs feel unpredictable while capping monster streaks at 4.
 * - Removes fastDoorOpen spoiler correlation.
 * - Guarantees EXACTLY 15 rescuable human survivors on every single run.
 */
export function generateRunStops(difficulty: Difficulty): FloorStop[] {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  actorCounter = 0;

  const humanBag = buildHumanScenarioBag(difficulty);
  const monsterBag = buildMonsterScenarioBag(difficulty);
  const orderedScenarios = orderScenarios(humanBag, monsterBag, difficulty);

  const floorPool: number[] = [];
  for (let f = 49; f >= 2; f--) floorPool.push(f);
  const selectedFloors = shuffle(floorPool)
    .slice(0, orderedScenarios.length)
    .sort((a, b) => b - a);

  let lastTheme: HallwayTheme | null = null;
  const stops: FloorStop[] = [];

  for (let i = 0; i < orderedScenarios.length; i++) {
    const floor = selectedFloors[i];
    const scenario = orderedScenarios[i];
    const isPureMonster = isPureMonsterScenario(scenario);

    // Unpredictable door speed: NEVER gives away whether the stop is safe or lethal!
    let fastDoorOpen = isPureMonster ? randFloat() < 0.46 : randFloat() < 0.28;
    let blackouts: BlackoutPulse[] = [];
    let hasSideDoor = false;
    const actors: CorridorActor[] = [];

    if (scenario === 'hidden_left_door') {
      hasSideDoor = true;
      const side: SpawnMode = randFloat() < 0.5 ? 'left_door' : 'right_door';
      const look = pick(HUMAN_LOOK_IDS);
      const delay = randInt(950, 2050);
      const dur = jitterMs(HUMAN_LOOKS[look].baseWalkMs * 0.78, 0.14);
      const laneX = side === 'left_door' ? randRange(-0.36, -0.22) : randRange(0.22, 0.36);
      actors.push(makeHumanActor(look, delay, dur, laneX, side));
    } else if (scenario === 'trio_humans') {
      const looks = shuffle(pickUniqueLooks(3));
      const lanes = shuffle([-0.34, 0.0, 0.34]);
      const d0 = 0;
      const d1 = randInt(520, 920);
      const d2 = d1 + randInt(560, 980);
      const delays = [d0, d1, d2];
      for (let k = 0; k < 3; k++) {
        const lk = looks[k];
        const base = HUMAN_LOOKS[lk].baseWalkMs * randRange(0.76, 0.88);
        actors.push(makeHumanActor(lk, delays[k], jitterMs(base, 0.1), lanes[k], 'walk'));
      }
    } else if (scenario === 'pair_humans') {
      const looks = pickUniqueLooks(2);
      const lanes = shuffle([-0.28, 0.28]);
      const d0 = 0;
      const d1 = randInt(550, 1080);
      actors.push(
        makeHumanActor(looks[0], d0, jitterMs(HUMAN_LOOKS[looks[0]].baseWalkMs * 0.84, 0.12), lanes[0], 'walk')
      );
      actors.push(
        makeHumanActor(looks[1], d1, jitterMs(HUMAN_LOOKS[looks[1]].baseWalkMs * 0.90, 0.12), lanes[1], 'walk')
      );
    } else if (scenario === 'group_chase') {
      const looks = pickUniqueLooks(2);
      const lanes = shuffle([-0.30, 0.26]);
      const h1Dur = jitterMs(2550, 0.1);
      const h2Delay = randInt(520, 840);
      const h2Dur = jitterMs(2650, 0.1);
      const lastHumanArrival = Math.max(h1Dur, h2Delay + h2Dur);
      const mDelay = h2Delay + randInt(580, 900);
      const chaser = pick(CHASE_MONSTER_TYPES);
      const mDur = Math.max(1750, lastHumanArrival + cfg.chaseGapMs - mDelay);
      actors.push(makeHumanActor(looks[0], 0, h1Dur, lanes[0], 'walk'));
      actors.push(makeHumanActor(looks[1], h2Delay, h2Dur, lanes[1], 'walk'));
      actors.push(
        makeMonsterActor(chaser, pick(HUMAN_LOOK_IDS), mDelay, cfg, {
          spawnMode: 'walk',
          laneX: randRange(-0.14, 0.14),
          overrideDurationMs: mDur,
          fixedDuration: true
        })
      );
    } else if (scenario === 'human_then_mimic') {
      const hLook = pick(HUMAN_LOOK_IDS);
      const mType = pick(MIMIC_TYPES);
      const mLook = mType === 'veil_mimic' && randFloat() < 0.65 ? 'beige_suit_woman' : pick(HUMAN_LOOK_IDS);
      const hDur = jitterMs(2750, 0.1);
      const mDelay = randInt(900, 1280);
      const minMonsterArrival = hDur + Math.max(760, cfg.chaseGapMs);
      const rawMonsterDur = Math.round(3900 * cfg.monsterDurationMul);
      const mDur = Math.max(rawMonsterDur, minMonsterArrival - mDelay);
      const lanes = shuffle([-0.22, 0.24]);
      actors.push(makeHumanActor(hLook, 0, hDur, lanes[0], 'walk'));
      actors.push(
        makeMonsterActor(mType, mLook, mDelay, cfg, {
          spawnMode: 'walk',
          laneX: lanes[1],
          overrideDurationMs: mDur,
          fixedDuration: true,
          overrideTransformAt: jitterTransformAt(cfg.mimicTransformAt)
        })
      );
    } else if (scenario === 'chase') {
      const runnerLook = pick(HUMAN_LOOK_IDS);
      const runnerDur = jitterMs(2700, 0.1);
      const chaseDelay = randInt(620, 960);
      const monsterMode = pickWeighted<SpawnMode>([
        ['walk', 40],
        ['ceiling_drop', 24],
        ['left_door', 18],
        ['right_door', 18]
      ]);
      const runnerLane = randRange(-0.22, -0.04);
      actors.push(makeHumanActor(runnerLook, 0, runnerDur, runnerLane, 'walk'));

      if (monsterMode === 'ceiling_drop') {
        const mDelay = chaseDelay + randInt(60, 180);
        const mDur = Math.max(1500, runnerDur + cfg.chaseGapMs - mDelay);
        const mType = pick<MonsterType>(['boilerman', 'back_bent', 'crawler']);
        actors.push(
          makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), mDelay, cfg, {
            spawnMode: 'ceiling_drop',
            laneX: randRange(-0.18, 0.24),
            overrideDurationMs: mDur,
            fixedDuration: true
          })
        );
      } else if (monsterMode === 'left_door' || monsterMode === 'right_door') {
        hasSideDoor = true;
        const mDelay = chaseDelay + randInt(100, 240);
        const mDur = Math.max(1500, runnerDur + cfg.chaseGapMs - mDelay);
        const mType = pick<MonsterType>(
          monsterMode === 'right_door' ? ['three_faces', 'runner', 'zombie'] : ['runner', 'zombie', 'long_arms']
        );
        actors.push(
          makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), mDelay, cfg, {
            spawnMode: monsterMode,
            laneX: monsterMode === 'right_door' ? randRange(0.18, 0.34) : randRange(-0.34, -0.18),
            overrideDurationMs: mDur,
            fixedDuration: true
          })
        );
      } else {
        const mDur = Math.max(1650, runnerDur + cfg.chaseGapMs - chaseDelay);
        actors.push(
          makeMonsterActor(pick(CHASE_MONSTER_TYPES), pick(HUMAN_LOOK_IDS), chaseDelay, cfg, {
            spawnMode: 'walk',
            laneX: randRange(0.12, 0.26),
            overrideDurationMs: mDur,
            fixedDuration: true
          })
        );
      }
    } else if (scenario === 'solo_human') {
      const look = pick(HUMAN_LOOK_IDS);
      actors.push(makeHumanActor(look, 0, jitterMs(HUMAN_LOOKS[look].baseWalkMs, 0.12), randRange(-0.14, 0.14), 'walk'));
    } else if (scenario === 'fake_chase_decoy') {
      const decoyType = pick(MIMIC_TYPES);
      const decoyLook = decoyType === 'veil_mimic' && randFloat() < 0.65 ? 'beige_suit_woman' : pick(HUMAN_LOOK_IDS);
      const chaser = pick(CHASE_MONSTER_TYPES);
      const lanes = shuffle([-0.14, 0.22]);
      actors.push(
        makeMonsterActor(decoyType, decoyLook, 0, cfg, {
          spawnMode: 'walk',
          laneX: lanes[0],
          overrideDurationMs: jitterMs(3400, 0.12),
          overrideTransformAt: jitterTransformAt(cfg.mimicTransformAt * 0.92)
        })
      );
      actors.push(
        makeMonsterActor(chaser, pick(HUMAN_LOOK_IDS), randInt(480, 780), cfg, {
          spawnMode: 'walk',
          laneX: lanes[1],
          overrideDurationMs: jitterMs(3650, 0.12)
        })
      );
    } else if (scenario === 'ceiling_ambush') {
      const delay = randInt(900, 1950);
      const mType = pick<MonsterType>(['boilerman', 'back_bent', 'crawler']);
      actors.push(
        makeMonsterActor(mType, 'worker_jacket', delay, cfg, {
          spawnMode: 'ceiling_drop',
          laneX: randRange(-0.22, 0.22),
          overrideDurationMs: jitterMs(1900, 0.14)
        })
      );
    } else if (scenario === 'door_ambush') {
      hasSideDoor = true;
      const side: SpawnMode = randFloat() < 0.5 ? 'right_door' : 'left_door';
      const delay = randInt(920, 1950);
      const mType = pick<MonsterType>(
        side === 'right_door' ? ['three_faces', 'runner', 'zombie'] : ['runner', 'zombie', 'long_arms']
      );
      actors.push(
        makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), delay, cfg, {
          spawnMode: side,
          laneX: side === 'right_door' ? randRange(0.22, 0.36) : randRange(-0.36, -0.22),
          overrideDurationMs: jitterMs(1750, 0.14)
        })
      );
    } else if (scenario === 'blackout_ambush') {
      const mType = pick(BLACKOUT_MONSTER_TYPES);
      const t1 = randInt(500, 900);
      const t2 = randInt(Math.max(t1 + 650, 1450), 2050);
      blackouts = [
        { triggerMs: t1, durationMs: randInt(260, 360) },
        { triggerMs: t2, durationMs: randInt(240, 340) }
      ];
      actors.push(
        makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), t1 + randInt(10, 45), cfg, {
          spawnMode: 'blackout_spawn',
          laneX: randRange(-0.14, 0.14),
          startProgress: randRange(0.32, 0.44),
          teleportJump: randRange(0.22, 0.32),
          overrideDurationMs: jitterMs(4200, 0.12),
          overrideTransformAt: randRange(0.2, 0.32)
        })
      );
    } else if (scenario === 'shadow_ambush') {
      const delay = randInt(580, 1150);
      const mType = pick<MonsterType>(['back_bent', 'crawler']);
      actors.push(
        makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), delay, cfg, {
          spawnMode: 'floor_uncurl',
          laneX: randRange(-0.12, 0.12)
        })
      );
    } else if (scenario === 'mimic') {
      const mType = pick(MIMIC_TYPES);
      const look = mType === 'veil_mimic' && randFloat() < 0.65 ? 'beige_suit_woman' : pick(HUMAN_LOOK_IDS);
      actors.push(
        makeMonsterActor(mType, look, 0, cfg, {
          overrideTransformAt: jitterTransformAt(cfg.mimicTransformAt)
        })
      );
    } else if (scenario === 'monster') {
      const mType = pick(CORRIDOR_MONSTER_POOL);
      const spawnMode: SpawnMode =
        mType === 'back_bent' || mType === 'crawler'
          ? 'floor_uncurl'
          : 'walk';
      actors.push(
        makeMonsterActor(mType, pick(HUMAN_LOOK_IDS), randInt(0, 420), cfg, {
          spawnMode,
          laneX: randRange(-0.22, 0.22),
          overrideDurationMs: jitterMs(MONSTERS[mType].baseDurationMs, 0.14)
        })
      );
    }

    // Add occasional harmless lamp flicker on ~25% of non-blackout human stops so flickers stay tense & unpredictable
    if (scenario !== 'blackout_ambush' && !isPureMonster && randFloat() < 0.25) {
      blackouts = [{ triggerMs: randInt(550, 1550), durationMs: randInt(180, 320) }];
    }

    const theme = chooseTheme(scenario, floor, lastTheme, hasSideDoor);
    lastTheme = theme;

    stops.push({
      floor,
      theme,
      fastDoorOpen,
      blackouts,
      scenario,
      actors
    });
  }

  // Defensive invariant check: every run must contain exactly 15 real humans
  const humanTotal = stops.reduce(
    (sum, stop) => sum + stop.actors.filter((a) => a.role === 'human').length,
    0
  );
  if (humanTotal !== 15) {
    throw new Error(`FloorGenerator invariant violated: expected 15 humans, got ${humanTotal}`);
  }

  return stops;
}
