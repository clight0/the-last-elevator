import type { FloorStop } from '../data/entities';

export type Difficulty = 'easy' | 'medium' | 'hard';
export type EndingKind = 'good' | 'normal' | 'bad';

export interface ActiveRunSnapshot {
  difficulty: Difficulty;
  currentStopIndex: number;
  stops: FloorStop[];
  rescuedCount: number;
  missedFloors: number[];
  doorCracks: number;
  timestamp: number;
}

export interface PlayerSettings {
  muted: boolean;
  haptics: boolean;
}

export interface PlayerProfile {
  bestRescued: number;
  totalRuns: number;
  perfectRuns: number;
  lastDifficulty: Difficulty;
  endingsUnlocked: EndingKind[];
  settings: PlayerSettings;
}

interface SavePayload {
  version: 2;
  profile: PlayerProfile;
  activeRun: ActiveRunSnapshot | null;
}

const STORAGE_KEY = 'elevator_save_v2';

const DEFAULT_PROFILE: PlayerProfile = {
  bestRescued: 0,
  totalRuns: 0,
  perfectRuns: 0,
  lastDifficulty: 'medium',
  endingsUnlocked: [],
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
        return { version: 2, profile: structuredClone(DEFAULT_PROFILE), activeRun: null };
      }
      const parsed = JSON.parse(raw) as Partial<SavePayload>;
      if (parsed.version !== 2 || !parsed.profile) {
        return { version: 2, profile: structuredClone(DEFAULT_PROFILE), activeRun: null };
      }
      return {
        version: 2,
        profile: {
          ...DEFAULT_PROFILE,
          ...parsed.profile,
          settings: {
            ...DEFAULT_PROFILE.settings,
            ...(parsed.profile.settings ?? {})
          },
          endingsUnlocked: Array.isArray(parsed.profile.endingsUnlocked)
            ? parsed.profile.endingsUnlocked
            : []
        },
        activeRun: parsed.activeRun ?? null
      };
    } catch {
      return { version: 2, profile: structuredClone(DEFAULT_PROFILE), activeRun: null };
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
      version: 2,
      profile,
      activeRun: current.activeRun
    });
  }

  public loadActiveRun(): ActiveRunSnapshot | null {
    const run = this.readRaw().activeRun;
    if (!run || !Array.isArray(run.stops) || run.currentStopIndex < 0) return null;
    if (run.currentStopIndex >= run.stops.length) return null;
    return run;
  }

  public saveActiveRun(run: ActiveRunSnapshot): void {
    const current = this.readRaw();
    this.writeRaw({
      version: 2,
      profile: current.profile,
      activeRun: run
    });
  }

  public clearActiveRun(): void {
    const current = this.readRaw();
    this.writeRaw({
      version: 2,
      profile: current.profile,
      activeRun: null
    });
  }
}
