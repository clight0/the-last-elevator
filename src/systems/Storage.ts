import type { FloorEncounter } from '../data/passengers';

export type GameMode = 'classic' | 'endless';
export type Difficulty = 'easy' | 'medium' | 'hard';

export interface SavedPassenger {
  name: string;
  badgeId: string;
  floor: number;
  room: string;
  coatColor: string;
}

export interface ActiveRunSnapshot {
  mode: GameMode;
  difficulty: Difficulty;
  shift: number;
  currentFloor: number;
  rescuedCount: number;
  rescuedList: SavedPassenger[];
  doorCracks: number;
  score: number;
  streak: number;
  encounterIndex: number;
  encounters: FloorEncounter[];
  missedHumans: number[];
  anomaliesCaught: number;
  timestamp: number;
}

export interface PlayerSettings {
  muted: boolean;
  haptics: boolean;
}

export interface PlayerProfile {
  highScore: number;
  bestRescued: number;
  highestShift: number;
  totalRuns: number;
  lastDifficulty: Difficulty;
  endingsUnlocked: string[];
  discoveredAnomalies: string[];
  settings: PlayerSettings;
}

interface SavePayload {
  version: 1;
  profile: PlayerProfile;
  activeRun: ActiveRunSnapshot | null;
}

const STORAGE_KEY = 'tle_save_v1';

const DEFAULT_PROFILE: PlayerProfile = {
  highScore: 0,
  bestRescued: 0,
  highestShift: 1,
  totalRuns: 0,
  lastDifficulty: 'medium',
  endingsUnlocked: [],
  discoveredAnomalies: [],
  settings: {
    muted: false,
    haptics: true
  }
};

export class Storage {
  private readRaw(): SavePayload {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { version: 1, profile: structuredClone(DEFAULT_PROFILE), activeRun: null };
      }
      const parsed = JSON.parse(raw) as Partial<SavePayload>;
      if (parsed.version !== 1 || !parsed.profile) {
        return { version: 1, profile: structuredClone(DEFAULT_PROFILE), activeRun: null };
      }
      return {
        version: 1,
        profile: {
          ...DEFAULT_PROFILE,
          ...parsed.profile,
          settings: {
            ...DEFAULT_PROFILE.settings,
            ...(parsed.profile.settings ?? {})
          },
          endingsUnlocked: Array.isArray(parsed.profile.endingsUnlocked) ? parsed.profile.endingsUnlocked : [],
          discoveredAnomalies: Array.isArray(parsed.profile.discoveredAnomalies) ? parsed.profile.discoveredAnomalies : []
        },
        activeRun: parsed.activeRun ?? null
      };
    } catch {
      return { version: 1, profile: structuredClone(DEFAULT_PROFILE), activeRun: null };
    }
  }

  private writeRaw(payload: SavePayload): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / privacy mode failures safely
    }
  }

  public loadProfile(): PlayerProfile {
    return this.readRaw().profile;
  }

  public saveProfile(profile: PlayerProfile): void {
    const current = this.readRaw();
    this.writeRaw({
      version: 1,
      profile,
      activeRun: current.activeRun
    });
  }

  public loadActiveRun(): ActiveRunSnapshot | null {
    const run = this.readRaw().activeRun;
    if (!run || !Array.isArray(run.encounters) || run.encounterIndex < 0) return null;
    if (run.mode === 'classic' && run.encounterIndex >= run.encounters.length) return null;
    return run;
  }

  public saveActiveRun(run: ActiveRunSnapshot): void {
    const current = this.readRaw();
    this.writeRaw({
      version: 1,
      profile: current.profile,
      activeRun: run
    });
  }

  public clearActiveRun(): void {
    const current = this.readRaw();
    this.writeRaw({
      version: 1,
      profile: current.profile,
      activeRun: null
    });
  }
}
