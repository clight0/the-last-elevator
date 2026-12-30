import { ANOMALIES, type AnomalyId } from '../data/anomalies';
import { createPassenger, type FloorEncounter, type PassengerProfile } from '../data/passengers';
import type { Difficulty } from '../systems/Storage';

const CLASSIC_TOTAL_STOPS = 26;
const HIDDEN_SURVIVOR_FLOORS = new Set([5, 11, 17, 23, 29, 35, 40]);

export const DIFFICULTY_CONFIG: Record<
  Difficulty,
  {
    label: string;
    approachMul: number;
    ambushMul: number;
    pursuitMs: number;
    scoreMul: number;
    anomalyIndices: number[];
    endlessAnomalyBase: number;
  }
> = {
  easy: {
    label: 'Kolay',
    approachMul: 1.38,
    ambushMul: 1.45,
    pursuitMs: 2150,
    scoreMul: 1.0,
    anomalyIndices: [3, 6, 10, 14, 18, 22, 24],
    endlessAnomalyBase: 0.28
  },
  medium: {
    label: 'Orta',
    approachMul: 1.0,
    ambushMul: 1.0,
    pursuitMs: 1550,
    scoreMul: 1.4,
    anomalyIndices: [2, 4, 8, 10, 12, 14, 16, 20, 22, 24],
    endlessAnomalyBase: 0.38
  },
  hard: {
    label: 'Zor',
    approachMul: 0.72,
    ambushMul: 0.76,
    pursuitMs: 1120,
    scoreMul: 2.0,
    anomalyIndices: [1, 3, 5, 7, 9, 11, 13, 16, 18, 20, 22, 24],
    endlessAnomalyBase: 0.5
  }
};

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function formatFloorLabel(floor: number): string {
  if (floor < 0) return `B${Math.abs(floor)}`;
  return `${String(floor).padStart(2, '0')}`;
}

export function formatFloorLabelWithF(floor: number): string {
  if (floor < 0) return `B${Math.abs(floor)}F`;
  return `${String(floor).padStart(2, '0')}F`;
}

function getEligibleAnomalies(floor: number, shift: number, hasBoarded: boolean): AnomalyId[] {
  const effectiveFloor = floor < 0 ? 1 : floor;
  const ids = (Object.keys(ANOMALIES) as AnomalyId[]).filter((id) => {
    const def = ANOMALIES[id];
    if (effectiveFloor > def.minFloorUnlock) return false;
    if (shift < def.minShift) return false;
    if (id === 'double_passenger' && !hasBoarded) return false;
    if (id === 'pursuer') return false;
    return true;
  });
  return ids.length > 0 ? ids : ['tendril_mimic', 'coat_of_eyes'];
}

export function generateClassicDeck(shift: number, difficulty: Difficulty = 'medium'): FloorEncounter[] {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  const floors: number[] = [];
  const stepCandidates = [50, 48, 46, 44, 42, 40, 38, 36, 35, 34, 32, 30, 29, 27, 25, 23, 21, 19, 17, 15, 13, 11, 9, 7, 5, 3, 2, 1];
  for (let i = 0; i < CLASSIC_TOTAL_STOPS && i < stepCandidates.length; i++) {
    floors.push(stepCandidates[i]);
  }
  floors[floors.length - 1] = 2;

  const speedFactor = Math.max(0.76, 1 - (shift - 1) * 0.08) * cfg.approachMul;
  const ambushFactor = Math.max(0.72, 1 - (shift - 1) * 0.06) * cfg.ambushMul;
  const encounters: FloorEncounter[] = [];
  const projectedBoarded: PassengerProfile[] = [];

  const pursuitIndices = new Set<number>(difficulty === 'hard' ? [6, 15, 19] : [6, 17]);
  const anomalyIndices = new Set<number>(cfg.anomalyIndices);

  floors.forEach((floor, idx) => {
    // First stop 50F is always an approachable human so player sees boarding mechanic immediately
    if (idx === 0) {
      const passenger = createPassenger(floor);
      projectedBoarded.push(passenger);
      encounters.push({
        floor,
        wallSignText: formatFloorLabelWithF(floor),
        kind: 'human',
        anomalyId: null,
        passenger,
        isPursuit: false,
        isAmbush: false,
        approachDurationMs: 4200 * speedFactor,
        ambushDelayMs: 0,
        uvHintText: null
      });
      return;
    }

    if (pursuitIndices.has(idx)) {
      const passenger = createPassenger(floor, { isPursuit: true });
      projectedBoarded.push(passenger);
      encounters.push({
        floor,
        wallSignText: formatFloorLabelWithF(floor),
        kind: 'human',
        anomalyId: 'pursuer',
        passenger,
        isPursuit: true,
        isAmbush: false,
        approachDurationMs: 3600 * speedFactor,
        ambushDelayMs: 0,
        uvHintText: 'Takipçi var! Yolcu binince hemen kapıyı kapat.'
      });
      return;
    }

    if (anomalyIndices.has(idx)) {
      const eligible = getEligibleAnomalies(floor, shift, projectedBoarded.length > 0);
      const anomalyId = pickRandom(eligible);
      const def = ANOMALIES[anomalyId];

      let wallSign = formatFloorLabelWithF(floor);
      if (anomalyId === 'false_floor') {
        const fakeFloor = Math.max(0, floor === 34 ? 0 : floor + (idx % 2 === 0 ? -11 : 9));
        wallSign = formatFloorLabelWithF(fakeFloor);
      }

      const duplicateSource =
        anomalyId === 'double_passenger' && projectedBoarded.length > 0
          ? pickRandom(projectedBoarded)
          : null;

      const isAmbush = Boolean(def.isAmbush);
      const passenger =
        anomalyId === 'inverted_crawler' || anomalyId === 'crimson_blackout' || anomalyId === 'ambush_breach'
          ? null
          : createPassenger(floor, { anomalyId, duplicateOf: duplicateSource });

      encounters.push({
        floor,
        wallSignText: wallSign,
        kind: 'anomaly',
        anomalyId,
        passenger,
        isPursuit: false,
        isAmbush,
        approachDurationMs: isAmbush
          ? (anomalyId === 'ambush_breach' ? 1650 : 2100) * ambushFactor
          : 4000 * speedFactor,
        ambushDelayMs: isAmbush ? Math.round(750 * ambushFactor) : 0,
        uvHintText: def.shortTell
      });
      return;
    }

    const isHidden = HIDDEN_SURVIVOR_FLOORS.has(floor) && idx === 15;
    const passenger = createPassenger(floor);
    projectedBoarded.push(passenger);
    encounters.push({
      floor,
      wallSignText: formatFloorLabelWithF(floor),
      kind: isHidden ? 'hidden_survivor' : 'human',
      anomalyId: null,
      passenger,
      isPursuit: false,
      isAmbush: false,
      approachDurationMs: 4000 * speedFactor,
      ambushDelayMs: isHidden ? 900 : 0,
      uvHintText: null
    });
  });

  return encounters;
}

export function generateEndlessEncounter(
  depthIndex: number,
  boarded: PassengerProfile[],
  difficulty: Difficulty = 'medium'
): FloorEncounter {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  const floor = -(depthIndex + 1);
  const speedFactor = Math.max(0.55, 1 - depthIndex * 0.025) * cfg.approachMul;
  const ambushFactor = Math.max(0.55, 1 - depthIndex * 0.02) * cfg.ambushMul;
  const isPursuit = depthIndex > 0 && (depthIndex + 1) % 7 === 0;

  if (isPursuit) {
    const passenger = createPassenger(floor, { isPursuit: true });
    return {
      floor,
      wallSignText: formatFloorLabelWithF(floor),
      kind: 'human',
      anomalyId: 'pursuer',
      passenger,
      isPursuit: true,
      isAmbush: false,
      approachDurationMs: 3200 * speedFactor,
      ambushDelayMs: 0,
      uvHintText: 'Takipçi var! Yolcu binince hemen kapıyı kapat!'
    };
  }

  const anomalyChance = Math.min(0.68, cfg.endlessAnomalyBase + depthIndex * 0.015);
  if (Math.random() < anomalyChance) {
    const eligible = getEligibleAnomalies(floor, 3, boarded.length > 0);
    const anomalyId = pickRandom(eligible);
    const def = ANOMALIES[anomalyId];
    const isAmbush = Boolean(def.isAmbush);
    const wallSign = anomalyId === 'false_floor' ? formatFloorLabelWithF(floor - 6) : formatFloorLabelWithF(floor);
    const dup = anomalyId === 'double_passenger' && boarded.length > 0 ? pickRandom(boarded) : null;
    const passenger =
      anomalyId === 'inverted_crawler' || anomalyId === 'crimson_blackout' || anomalyId === 'ambush_breach'
        ? null
        : createPassenger(floor, { anomalyId, duplicateOf: dup });

    return {
      floor,
      wallSignText: wallSign,
      kind: 'anomaly',
      anomalyId,
      passenger,
      isPursuit: false,
      isAmbush,
      approachDurationMs: isAmbush ? 1600 * ambushFactor : 3700 * speedFactor,
      ambushDelayMs: isAmbush ? Math.round(600 * ambushFactor) : 0,
      uvHintText: def.shortTell
    };
  }

  const passenger = createPassenger(floor);
  return {
    floor,
    wallSignText: formatFloorLabelWithF(floor),
    kind: 'human',
    anomalyId: null,
    passenger,
    isPursuit: false,
    isAmbush: false,
    approachDurationMs: 3800 * speedFactor,
    ambushDelayMs: 0,
    uvHintText: null
  };
}
