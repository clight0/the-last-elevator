import { ANOMALIES, type AnomalyId } from '../data/anomalies';
import { createPassenger, type FloorEncounter, type PassengerProfile } from '../data/passengers';

const CLASSIC_TOTAL_STOPS = 26;
const HIDDEN_SURVIVOR_FLOORS = new Set([5, 11, 17, 23, 29, 35, 40]);

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function formatFloorLabel(floor: number): string {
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
    if (id === 'pursuer') return false; // Placed deliberately for pacing
    return true;
  });
  return ids.length > 0 ? ids : ['tendril_mimic', 'coat_of_eyes'];
}

export function generateClassicDeck(shift: number): FloorEncounter[] {
  const floors: number[] = [];
  const stepCandidates = [50, 48, 46, 44, 42, 40, 38, 36, 35, 34, 32, 30, 29, 27, 25, 23, 21, 19, 17, 15, 13, 11, 9, 7, 5, 3, 2, 1];
  for (let i = 0; i < CLASSIC_TOTAL_STOPS && i < stepCandidates.length; i++) {
    floors.push(stepCandidates[i]);
  }
  // Ensure 50F first and 1F never skipped before end
  floors[floors.length - 1] = 2;

  const speedFactor = Math.max(0.76, 1 - (shift - 1) * 0.09);
  const encounters: FloorEncounter[] = [];
  const projectedBoarded: PassengerProfile[] = [];

  // Plan exact distribution: 15 normal/pursuit humans + 1 hidden survivor chance, 10 anomalies (fair 15/15 path!)
  const pursuitIndices = new Set<number>([6, 18]);
  const anomalyIndices = new Set<number>([2, 4, 8, 10, 12, 14, 16, 20, 22, 24]);

  floors.forEach((floor, idx) => {
    // First stop 50F is always an approachable human so player learns controls safely
    if (idx === 0) {
      const passenger = createPassenger(floor);
      projectedBoarded.push(passenger);
      encounters.push({
        floor,
        wallSignText: formatFloorLabel(floor),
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
        wallSignText: formatFloorLabel(floor),
        kind: 'human',
        anomalyId: 'pursuer',
        passenger,
        isPursuit: true,
        isAmbush: false,
        approachDurationMs: 3600 * speedFactor,
        ambushDelayMs: 0,
        uvHintText: 'Takipçi tespit edildi! Önce yolcuyu al, sonra hemen kapıyı kapat.'
      });
      return;
    }

    if (anomalyIndices.has(idx)) {
      const eligible = getEligibleAnomalies(floor, shift, projectedBoarded.length > 0);
      const anomalyId = pickRandom(eligible);
      const def = ANOMALIES[anomalyId];

      let wallSign = formatFloorLabel(floor);
      if (anomalyId === 'false_floor') {
        const fakeFloor = Math.max(0, floor === 34 ? 0 : floor + (idx % 2 === 0 ? -11 : 9));
        wallSign = formatFloorLabel(fakeFloor);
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
          ? (anomalyId === 'ambush_breach' ? 1650 : 2100) * speedFactor
          : 4000 * speedFactor,
        ambushDelayMs: isAmbush ? 850 : 0,
        uvHintText: def.shortTell
      });
      return;
    }

    // Hidden survivor peeks out from left side door on special floors
    const isHidden = HIDDEN_SURVIVOR_FLOORS.has(floor) && idx === 15;
    const passenger = createPassenger(floor);
    projectedBoarded.push(passenger);
    encounters.push({
      floor,
      wallSignText: formatFloorLabel(floor),
      kind: isHidden ? 'hidden_survivor' : 'human',
      anomalyId: null,
      passenger,
      isPursuit: false,
      isAmbush: false,
      approachDurationMs: 4000 * speedFactor,
      ambushDelayMs: isHidden ? 1100 : 0,
      uvHintText: null
    });
  });

  return encounters;
}

export function generateEndlessEncounter(
  depthIndex: number,
  boarded: PassengerProfile[]
): FloorEncounter {
  const floor = -(depthIndex + 1); // B1F, B2F, B3F...
  const speedFactor = Math.max(0.58, 1 - depthIndex * 0.025);
  const isPursuit = depthIndex > 0 && (depthIndex + 1) % 7 === 0;

  if (isPursuit) {
    const passenger = createPassenger(floor, { isPursuit: true });
    return {
      floor,
      wallSignText: formatFloorLabel(floor),
      kind: 'human',
      anomalyId: 'pursuer',
      passenger,
      isPursuit: true,
      isAmbush: false,
      approachDurationMs: 3200 * speedFactor,
      ambushDelayMs: 0,
      uvHintText: 'Takipçi var! Al ve anında kapat!'
    };
  }

  const anomalyChance = Math.min(0.62, 0.36 + depthIndex * 0.015);
  if (Math.random() < anomalyChance) {
    const eligible = getEligibleAnomalies(floor, 3, boarded.length > 0);
    const anomalyId = pickRandom(eligible);
    const def = ANOMALIES[anomalyId];
    const isAmbush = Boolean(def.isAmbush);
    const wallSign = anomalyId === 'false_floor' ? formatFloorLabel(floor - 6) : formatFloorLabel(floor);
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
      approachDurationMs: isAmbush ? 1600 * speedFactor : 3700 * speedFactor,
      ambushDelayMs: isAmbush ? 650 : 0,
      uvHintText: def.shortTell
    };
  }

  const passenger = createPassenger(floor);
  return {
    floor,
    wallSignText: formatFloorLabel(floor),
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
