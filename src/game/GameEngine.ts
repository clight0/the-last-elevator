import type { CorridorActor, FloorStop, MonsterType } from '../data/entities';
import type { AudioEngine } from '../systems/AudioEngine';
import type { Haptics } from '../systems/Haptics';
import type {
  ActiveRunSnapshot,
  Difficulty,
  EndingKind,
  PlayerProfile,
  Storage
} from '../systems/Storage';
import {
  DIFFICULTY_CONFIG,
  formatFloorDisplay,
  formatFloorWithF,
  generateRunStops
} from './FloorGenerator';

export type EnginePhase =
  | 'menu'
  | 'descending'
  | 'opening'
  | 'open'
  | 'closing'
  | 'breach'
  | 'lobby_exit'
  | 'paused'
  | 'ended';

export type ActorRuntimeState =
  | 'waiting'
  | 'approaching'
  | 'boarded'
  | 'left_behind'
  | 'blocked'
  | 'breached';

export interface ActiveActorState {
  actor: CorridorActor;
  progress: number; // 0..1
  state: ActorRuntimeState;
  transformed: boolean;
  spawnSfxPlayed: boolean;
  lastStepIdx: number;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  difficulty: Difficulty;
  difficultyLabel: string;
  displayFloor: number;
  floorDisplay: string;
  floorWithF: string;
  stopIndex: number;
  totalStops: number;
  rescuedCount: number;
  missedFloors: number[];
  doorOpen: number; // 0 (closed) .. 1 (open)
  doorCracks: number; // 0..4
  actors: ActiveActorState[];
  leftDoorOpen: number; // 0..1 (hidden survivor)
  rightDoorOpen: number; // 0..1 (three_faces ambush)
  counterFlash: number; // 0..1
  windowFaceTimer: number; // >0 shows pale face/hands pressed against shut door
  shakeIntensity: number;
  breachMonster: MonsterType | null;
  breachProgress: number; // 0..1
  lobbyProgress: number; // 0..1
  ending: EndingKind | null;
  endingTitle: string;
  endingSubtitle: string;
  endingFloor: number;
  canCloseDoor: boolean;
}

export class GameEngine {
  private readonly storage: Storage;
  private readonly audio: AudioEngine;
  private readonly haptics: Haptics;

  private profile: PlayerProfile;
  private phase: EnginePhase = 'menu';
  private pausedFromPhase: EnginePhase = 'open';
  private difficulty: Difficulty = 'medium';

  private stops: FloorStop[] = [];
  private currentStopIndex = 0;
  private goingToLobby = false;
  private fromFloor = 50;
  private displayFloor = 50;
  private rescuedCount = 0;
  private missedFloors: number[] = [];
  private doorOpen = 0;
  private doorCracks = 0;

  private runtimeActors: ActiveActorState[] = [];
  private leftDoorOpen = 0;
  private rightDoorOpen = 0;

  private phaseElapsedMs = 0;
  private openElapsedMs = 0;
  private counterFlash = 0;
  private windowFaceTimer = 0;
  private shakeIntensity = 0;
  private lastDescendFloorShown = 50;

  private breachMonster: MonsterType | null = null;
  private ending: EndingKind | null = null;
  private endingTitle = '';
  private endingSubtitle = '';
  private endingFloor = 1;

  private onChange: ((snap: EngineSnapshot) => void) | null = null;
  private lastEmitTime = 0;

  constructor(storage: Storage, audio: AudioEngine, haptics: Haptics) {
    this.storage = storage;
    this.audio = audio;
    this.haptics = haptics;
    this.profile = storage.loadProfile();
    this.difficulty = this.profile.lastDifficulty ?? 'medium';
    this.audio.setMuted(this.profile.settings.muted);
    this.haptics.setEnabled(this.profile.settings.haptics);
  }

  public setListener(listener: (snap: EngineSnapshot) => void): void {
    this.onChange = listener;
    this.emit(true);
  }

  public getProfile(): PlayerProfile {
    return this.profile;
  }

  public getDifficulty(): Difficulty {
    return this.difficulty;
  }

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
    this.profile.lastDifficulty = diff;
    this.storage.saveProfile(this.profile);
    this.emit(true);
  }

  public getActiveRunSave(): ActiveRunSnapshot | null {
    return this.storage.loadActiveRun();
  }

  public toggleMute(): boolean {
    const muted = this.audio.toggleMuted();
    this.profile.settings.muted = muted;
    this.storage.saveProfile(this.profile);
    this.emit(true);
    return muted;
  }

  public toggleHaptics(): boolean {
    const enabled = this.haptics.toggle();
    this.profile.settings.haptics = enabled;
    this.storage.saveProfile(this.profile);
    if (enabled) this.haptics.tap();
    this.emit(true);
    return enabled;
  }

  public startNewRun(difficulty?: Difficulty): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.haptics.tap();

    this.difficulty = difficulty ?? this.difficulty;
    this.profile.lastDifficulty = this.difficulty;
    this.profile.totalRuns += 1;
    this.storage.saveProfile(this.profile);

    this.stops = generateRunStops(this.difficulty);
    this.currentStopIndex = 0;
    this.goingToLobby = false;
    this.fromFloor = 50;
    this.displayFloor = 50;
    this.lastDescendFloorShown = 50;
    this.rescuedCount = 0;
    this.missedFloors = [];
    this.doorOpen = 0;
    this.doorCracks = 0;
    this.breachMonster = null;
    this.ending = null;
    this.endingTitle = '';
    this.endingSubtitle = '';
    this.windowFaceTimer = 0;
    this.counterFlash = 0;

    this.beginDescentToCurrentStop(50);
    this.saveActiveRun();
  }

  public resumeSavedRun(): boolean {
    const saved = this.storage.loadActiveRun();
    if (!saved) return false;
    this.audio.unlock();
    this.audio.playUiClick();
    this.haptics.tap();

    this.difficulty = saved.difficulty ?? 'medium';
    this.stops = saved.stops;
    this.currentStopIndex = Math.min(saved.currentStopIndex, Math.max(0, this.stops.length - 1));
    this.goingToLobby = false;
    this.rescuedCount = saved.rescuedCount ?? 0;
    this.missedFloors = Array.isArray(saved.missedFloors) ? saved.missedFloors : [];
    this.doorCracks = saved.doorCracks ?? 0;
    this.doorOpen = 0;
    this.breachMonster = null;
    this.ending = null;
    this.windowFaceTimer = 0;
    this.counterFlash = 0;

    const targetFloor = this.stops[this.currentStopIndex]?.floor ?? 48;
    const prevFloor = this.currentStopIndex > 0 ? this.stops[this.currentStopIndex - 1].floor : 50;
    this.beginDescentToCurrentStop(Math.max(prevFloor, targetFloor + 2));
    return true;
  }

  public returnToMenu(): void {
    this.audio.setHumActive(false);
    this.phase = 'menu';
    this.shakeIntensity = 0;
    this.windowFaceTimer = 0;
    this.emit(true);
  }

  public pause(): void {
    if (
      this.phase === 'menu' ||
      this.phase === 'paused' ||
      this.phase === 'breach' ||
      this.phase === 'lobby_exit' ||
      this.phase === 'ended'
    ) {
      return;
    }
    this.pausedFromPhase = this.phase;
    this.phase = 'paused';
    this.audio.setHumActive(false);
    this.audio.playUiClick();
    this.emit(true);
  }

  public resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = this.pausedFromPhase;
    this.audio.playUiClick();
    this.audio.setHumActive(this.phase === 'descending');
    this.emit(true);
  }

  public restartCurrentRun(): void {
    this.startNewRun(this.difficulty);
  }

  public getPhase(): EnginePhase {
    return this.phase;
  }

  /**
   * Authentic single-button rule:
   * - Ignored while doors are still opening ('opening' phase lock).
   * - Only works once doors are fully open ('open').
   * - Never auto-closes: player must press CLOSE even on empty floors or after boarding.
   */
  public closeDoor(): void {
    if (this.phase !== 'open') return;
    this.audio.unlock();
    this.phase = 'closing';
    this.phaseElapsedMs = 0;
    this.audio.playDoorClose();
    this.haptics.doorClose();
    this.emit(true);
  }

  private beginDescentToCurrentStop(startFloor: number): void {
    const targetFloor = this.goingToLobby ? 1 : (this.stops[this.currentStopIndex]?.floor ?? 2);
    this.fromFloor = startFloor;
    this.displayFloor = startFloor;
    this.lastDescendFloorShown = startFloor;
    this.phase = 'descending';
    this.phaseElapsedMs = 0;
    this.openElapsedMs = 0;
    this.doorOpen = 0;
    this.leftDoorOpen = 0;
    this.rightDoorOpen = 0;
    this.windowFaceTimer = 0;
    this.runtimeActors = [];

    if (!this.goingToLobby) {
      const stop = this.stops[this.currentStopIndex];
      if (stop) {
        this.runtimeActors = stop.actors.map((actor) => ({
          actor,
          progress: 0,
          state: 'waiting',
          transformed: false,
          spawnSfxPlayed: false,
          lastStepIdx: -1
        }));
      }
    }

    // Clamp display if resuming directly at floor
    if (this.fromFloor < targetFloor) {
      this.fromFloor = targetFloor;
    }

    this.audio.setHumActive(true);
    this.emit(true);
  }

  private triggerBreach(monsterType: MonsterType | null): void {
    this.phase = 'breach';
    this.phaseElapsedMs = 0;
    this.breachMonster = monsterType;
    this.shakeIntensity = 20;
    this.endingFloor = this.stops[this.currentStopIndex]?.floor ?? this.displayFloor;
    this.audio.setHumActive(false);
    this.audio.playDreadConfrontation();
    this.haptics.errorOrJumpscare();
    this.storage.clearActiveRun();
    this.emit(true);
  }

  private recordEnding(kind: EndingKind): void {
    this.ending = kind;
    this.phase = 'ended';
    this.shakeIntensity = 0;

    if (!this.profile.endingsUnlocked.includes(kind)) {
      this.profile.endingsUnlocked.push(kind);
    }
    this.profile.bestRescued = Math.max(this.profile.bestRescued, this.rescuedCount);
    if (kind === 'good') {
      this.profile.perfectRuns += 1;
    }
    this.storage.saveProfile(this.profile);

    if (kind === 'good') {
      this.endingTitle = 'HERKES KURTULDU';
      this.endingSubtitle = '15 kişinin tamamı 1. kata ulaştı. Kapılar arkandan kapanmadı.';
    } else if (kind === 'normal') {
      this.endingTitle = 'KAÇTIN';
      this.endingSubtitle =
        this.rescuedCount === 0
          ? '1. kata tek başına ulaştın. Kabin bomboştu.'
          : `${this.rescuedCount} / 15 kişi 1. kata ulaştı. Geride kalanlar koridorlarda kaldı.`;
    } else {
      this.endingTitle = 'İÇERİ ALDIN';
      this.endingSubtitle = `${formatFloorWithF(this.endingFloor)} katında insan olmayan bir şey kabine girdi. (${this.rescuedCount} / 15 kurtarıldı)`;
    }

    this.emit(true);
  }

  private saveActiveRun(): void {
    if (this.goingToLobby || this.currentStopIndex >= this.stops.length) return;
    this.storage.saveActiveRun({
      difficulty: this.difficulty,
      currentStopIndex: this.currentStopIndex,
      stops: this.stops,
      rescuedCount: this.rescuedCount,
      missedFloors: this.missedFloors,
      doorCracks: this.doorCracks,
      timestamp: Date.now()
    });
  }

  private updateActors(dtMs: number): void {
    this.openElapsedMs += dtMs;

    for (const item of this.runtimeActors) {
      const a = item.actor;

      if (item.state === 'waiting') {
        if (this.openElapsedMs >= a.spawnDelayMs) {
          item.state = 'approaching';
          if (!item.spawnSfxPlayed) {
            item.spawnSfxPlayed = true;
            if (a.entryOrigin === 'right_door') {
              this.audio.playDoorBreachSmash();
              this.haptics.anomalyDetected();
              this.shakeIntensity = Math.max(this.shakeIntensity, 10);
            } else if (a.entryOrigin === 'left_door') {
              this.audio.playSideDoorCreak();
            }
            if (a.monsterType === 'boilerman') {
              this.audio.playChainsawRev();
              this.haptics.anomalyDetected();
            }
          }
        }
        continue;
      }

      if (item.state !== 'approaching') continue;

      if (a.entryOrigin === 'left_door') {
        this.leftDoorOpen = Math.min(1, this.leftDoorOpen + dtMs / 280);
      } else if (a.entryOrigin === 'right_door') {
        this.rightDoorOpen = Math.min(1, this.rightDoorOpen + dtMs / 180);
      }

      item.progress = Math.min(1, item.progress + dtMs / a.durationMs);

      // Mimic transformation mid-approach
      if (a.role === 'monster' && a.transformAt > 0 && !item.transformed && item.progress >= a.transformAt) {
        item.transformed = true;
        this.audio.playNeckSnap();
        this.haptics.anomalyDetected();
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      }

      // Footsteps along corridor approach (skipped for silent Hasshaku)
      if (!a.silentSteps && item.progress < 0.96) {
        const stepIdx = Math.floor(item.progress * 5);
        if (stepIdx > item.lastStepIdx) {
          item.lastStepIdx = stepIdx;
          this.audio.playFootstep(a.monsterType === 'boilerman' || a.monsterType === 'zombie');
        }
      }

      // Arrival at elevator threshold
      if (item.progress >= 1) {
        if (a.role === 'human') {
          if (this.doorOpen > 0.28) {
            item.state = 'boarded';
            this.rescuedCount = Math.min(15, this.rescuedCount + 1);
            this.counterFlash = 1.0;
            this.audio.playBoardStep();
            this.haptics.rescue();
            this.emit(true);
          } else {
            // Player shut the door on a real human — they stand still quietly outside
            item.state = 'left_behind';
          }
        } else {
          if (this.doorOpen > a.doorBreachThreshold) {
            item.state = 'breached';
            this.triggerBreach(a.monsterType);
            return;
          } else {
            // Blocked just in time! Monster slams the shut steel doors
            item.state = 'blocked';
            this.audio.playDoorPound();
            this.haptics.doorPound();
            this.shakeIntensity = Math.max(this.shakeIntensity, 13);
            this.doorCracks = Math.min(4, this.doorCracks + 1);
            this.windowFaceTimer = 0.95;
          }
        }
      }
    }
  }

  public tick(dtSeconds: number): void {
    const dtMs = Math.min(50, dtSeconds * 1000);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dtSeconds * 34);
    this.counterFlash = Math.max(0, this.counterFlash - dtSeconds * 2.4);
    this.windowFaceTimer = Math.max(0, this.windowFaceTimer - dtSeconds);

    if (this.phase === 'menu' || this.phase === 'paused' || this.phase === 'ended') {
      return;
    }

    this.phaseElapsedMs += dtMs;

    if (this.phase === 'descending') {
      const targetFloor = this.goingToLobby ? 1 : (this.stops[this.currentStopIndex]?.floor ?? 2);
      const descendDuration = this.goingToLobby ? 1200 : 980;
      const t = Math.min(1, this.phaseElapsedMs / descendDuration);
      this.displayFloor = Math.round(this.fromFloor + (targetFloor - this.fromFloor) * t);
      if (this.displayFloor !== this.lastDescendFloorShown) {
        this.lastDescendFloorShown = this.displayFloor;
        this.emit(true);
      }

      if (t >= 1) {
        this.displayFloor = targetFloor;
        this.audio.setHumActive(false);
        this.audio.playDing();
        this.audio.playDoorOpen();
        this.phase = 'opening';
        this.phaseElapsedMs = 0;
        this.emit(true);
      }
      return;
    }

    if (this.phase === 'opening') {
      this.doorOpen = Math.min(1, this.phaseElapsedMs / 620);
      if (this.doorOpen >= 1) {
        if (this.goingToLobby) {
          this.phase = 'lobby_exit';
          this.phaseElapsedMs = 0;
          this.storage.clearActiveRun();
        } else {
          this.phase = 'open';
          this.phaseElapsedMs = 0;
          this.openElapsedMs = 0;
        }
        this.emit(true);
      }
      return;
    }

    if (this.phase === 'open') {
      this.updateActors(dtMs);
      return;
    }

    if (this.phase === 'closing') {
      this.doorOpen = Math.max(0, this.doorOpen - dtSeconds * 2.55);
      // Actors keep advancing while doors are closing so timing at 32%/52% threshold is real!
      this.updateActors(dtMs);
      if (this.phase !== 'closing') return; // breach may have triggered

      if (this.doorOpen <= 0) {
        const currentStop = this.stops[this.currentStopIndex];
        if (currentStop) {
          const leftHuman = this.runtimeActors.some(
            (r) => r.actor.role === 'human' && r.state !== 'boarded'
          );
          if (leftHuman && !this.missedFloors.includes(currentStop.floor)) {
            this.missedFloors.push(currentStop.floor);
          }
        }

        const prevFloor = this.displayFloor;
        if (this.currentStopIndex < this.stops.length - 1) {
          this.currentStopIndex += 1;
          this.saveActiveRun();
          this.beginDescentToCurrentStop(prevFloor);
        } else {
          this.goingToLobby = true;
          this.beginDescentToCurrentStop(prevFloor);
        }
      }
      return;
    }

    if (this.phase === 'breach') {
      if (this.phaseElapsedMs >= 1350) {
        this.recordEnding('bad');
      }
      return;
    }

    if (this.phase === 'lobby_exit') {
      if (this.phaseElapsedMs >= 2100) {
        this.recordEnding(this.rescuedCount >= 15 ? 'good' : 'normal');
      }
    }
  }

  public getSnapshot(): EngineSnapshot {
    return {
      phase: this.phase,
      difficulty: this.difficulty,
      difficultyLabel: DIFFICULTY_CONFIG[this.difficulty].label,
      displayFloor: this.displayFloor,
      floorDisplay: formatFloorDisplay(this.displayFloor),
      floorWithF: formatFloorWithF(this.displayFloor),
      stopIndex: this.currentStopIndex,
      totalStops: this.stops.length,
      rescuedCount: this.rescuedCount,
      missedFloors: this.missedFloors,
      doorOpen: this.doorOpen,
      doorCracks: this.doorCracks,
      actors: this.runtimeActors,
      leftDoorOpen: this.leftDoorOpen,
      rightDoorOpen: this.rightDoorOpen,
      counterFlash: this.counterFlash,
      windowFaceTimer: this.windowFaceTimer,
      shakeIntensity: this.shakeIntensity,
      breachMonster: this.breachMonster,
      breachProgress: Math.min(1, this.phaseElapsedMs / 1350),
      lobbyProgress: Math.min(1, this.phaseElapsedMs / 2100),
      ending: this.ending,
      endingTitle: this.endingTitle,
      endingSubtitle: this.endingSubtitle,
      endingFloor: this.endingFloor,
      canCloseDoor: this.phase === 'open'
    };
  }

  public emitIfNeeded(now: number): void {
    if (now - this.lastEmitTime >= 66) {
      this.emit(false);
    }
  }

  private emit(force: boolean): void {
    if (!this.onChange) return;
    if (force || performance.now() - this.lastEmitTime >= 60) {
      this.lastEmitTime = performance.now();
      this.onChange(this.getSnapshot());
    }
  }
}
