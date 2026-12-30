import type { CorridorActor, FloorStop, HallwayTheme, MonsterType } from '../data/entities';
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
  dropHeight: number; // 1..0 for ceiling_drop
  uncurlFactor: number; // 0..1 for floor_uncurl
  boardedTimer: number; // walk-in animation timer (>0 visible inside cab)
  blockedTimer: number; // frantic glass-pounding timer (>0 visible outside glass)
  state: ActorRuntimeState;
  transformed: boolean;
  spawnSfxPlayed: boolean;
  landedSfxPlayed: boolean;
  teleportedOnce: boolean;
  lastStepIdx: number;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  difficulty: Difficulty;
  difficultyLabel: string;
  theme: HallwayTheme;
  displayFloor: number;
  floorDisplay: string;
  floorWithF: string;
  stopIndex: number;
  totalStops: number;
  rescuedCount: number;
  missedFloors: number[];
  doorOpen: number;
  doorCracks: number;
  actors: ActiveActorState[];
  leftDoorOpen: number;
  rightDoorOpen: number;
  blackoutActive: boolean;
  lampFlickerLevel: number; // 0..1
  panelButtonPressed: number; // 0..1
  cabinSettle: number; // spring bounce on brake stop (-1..1)
  tensionLevel: number; // 0..1 drives music & shader vignette
  counterFlash: number;
  windowFaceTimer: number;
  shakeIntensity: number;
  breachMonster: MonsterType | null;
  breachProgress: number;
  lobbyProgress: number;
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
  private closeElapsedMs = 0;

  private runtimeActors: ActiveActorState[] = [];
  private leftDoorOpen = 0;
  private rightDoorOpen = 0;

  private phaseElapsedMs = 0;
  private openElapsedMs = 0;
  private blackoutActive = false;
  private lastBlackoutActive = false;
  private triggeredBlackoutIndices = new Set<number>();
  private lampFlickerLevel = 1;
  private panelButtonPressedTimer = 0;
  private cabinSettleTimer = 0;
  private threatVisible = false;
  private tensionLevel = 0;
  private heartbeatCooldown = 0.8;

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
    this.threatVisible = false;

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
    this.threatVisible = false;

    const targetFloor = this.stops[this.currentStopIndex]?.floor ?? 48;
    const prevFloor = this.currentStopIndex > 0 ? this.stops[this.currentStopIndex - 1].floor : 50;
    this.beginDescentToCurrentStop(Math.max(prevFloor, targetFloor + 2));
    return true;
  }

  public returnToMenu(): void {
    this.audio.setHumActive(false);
    this.audio.setFluorescentBuzz(0);
    this.audio.setHorrorMusicState(false, 0);
    this.phase = 'menu';
    this.shakeIntensity = 0;
    this.windowFaceTimer = 0;
    this.threatVisible = false;
    this.tensionLevel = 0;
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
    this.audio.setFluorescentBuzz(0);
    this.audio.setHorrorMusicState(false, 0);
    this.audio.playUiClick();
    this.emit(true);
  }

  public resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = this.pausedFromPhase;
    this.audio.playUiClick();
    this.audio.setHumActive(this.phase === 'descending');
    this.audio.setHorrorMusicState(
      this.phase === 'descending' ||
        this.phase === 'opening' ||
        this.phase === 'open' ||
        this.phase === 'closing',
      this.tensionLevel
    );
    this.emit(true);
  }

  public restartCurrentRun(): void {
    this.startNewRun(this.difficulty);
  }

  public getPhase(): EnginePhase {
    return this.phase;
  }

  /**
   * Single-button rule:
   * - Clicking while doors are still opening plays a futile dry switch click and depresses the 3D button.
   * - Engages heavy closing cycle once doors are fully open ('open').
   */
  public closeDoor(): void {
    this.panelButtonPressedTimer = 0.16;
    if (this.phase === 'opening') {
      this.audio.unlock();
      this.audio.playFutileButtonClick();
      return;
    }
    if (this.phase !== 'open') return;
    this.audio.unlock();
    this.audio.playButtonPress();
    this.phase = 'closing';
    this.phaseElapsedMs = 0;
    this.closeElapsedMs = 0;
    this.audio.setFluorescentBuzz(0);
    this.audio.playDoorClose();
    this.haptics.doorClose();
    this.emit(true);
  }

  private beginDescentToCurrentStop(startFloor: number): void {
    const targetFloor = this.goingToLobby ? 1 : (this.stops[this.currentStopIndex]?.floor ?? 2);
    this.fromFloor = Math.max(startFloor, targetFloor);
    this.displayFloor = this.fromFloor;
    this.lastDescendFloorShown = this.fromFloor;
    this.phase = 'descending';
    this.phaseElapsedMs = 0;
    this.openElapsedMs = 0;
    this.closeElapsedMs = 0;
    this.doorOpen = 0;
    this.leftDoorOpen = 0;
    this.rightDoorOpen = 0;
    this.blackoutActive = false;
    this.lastBlackoutActive = false;
    this.triggeredBlackoutIndices.clear();
    this.lampFlickerLevel = 1;
    this.windowFaceTimer = 0;
    this.threatVisible = false;
    this.cabinSettleTimer = 0;
    this.heartbeatCooldown = 1.0;
    this.runtimeActors = [];

    if (!this.goingToLobby) {
      const stop = this.stops[this.currentStopIndex];
      if (stop) {
        this.runtimeActors = stop.actors.map((actor) => ({
          actor,
          progress: actor.startProgress ?? 0,
          dropHeight: actor.spawnMode === 'ceiling_drop' ? 1 : 0,
          uncurlFactor: actor.spawnMode === 'floor_uncurl' ? 0 : 1,
          boardedTimer: 0,
          blockedTimer: 0,
          state: 'waiting',
          transformed: false,
          spawnSfxPlayed: false,
          landedSfxPlayed: actor.spawnMode !== 'ceiling_drop',
          teleportedOnce: false,
          lastStepIdx: -1
        }));
      }
    }

    this.audio.setFluorescentBuzz(0);
    this.audio.setHumActive(true);
    this.emit(true);
  }

  private triggerBreach(monsterType: MonsterType | null): void {
    this.phase = 'breach';
    this.phaseElapsedMs = 0;
    this.breachMonster = monsterType;
    this.blackoutActive = false;
    this.lampFlickerLevel = 1;
    this.shakeIntensity = 36;
    this.endingFloor = this.stops[this.currentStopIndex]?.floor ?? this.displayFloor;
    this.audio.setHumActive(false);
    this.audio.setFluorescentBuzz(0);
    this.audio.setHorrorMusicState(false, 0);
    this.audio.playJumpscareScream();
    this.haptics.errorOrJumpscare();
    this.storage.clearActiveRun();
    this.emit(true);
  }

  private recordEnding(kind: EndingKind): void {
    this.ending = kind;
    this.phase = 'ended';
    this.shakeIntensity = 0;
    this.audio.setFluorescentBuzz(0);
    this.audio.setHorrorMusicState(false, 0);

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

  private updateLampBlackouts(): void {
    const stop = this.stops[this.currentStopIndex];
    if (!stop) return;

    let isBlackout = false;
    let activePulseIdx = -1;
    for (let i = 0; i < stop.blackouts.length; i++) {
      const pulse = stop.blackouts[i];
      if (this.openElapsedMs >= pulse.triggerMs && this.openElapsedMs <= pulse.triggerMs + pulse.durationMs) {
        isBlackout = true;
        activePulseIdx = i;
        break;
      }
    }

    this.blackoutActive = isBlackout;
    if (this.blackoutActive !== this.lastBlackoutActive) {
      this.lastBlackoutActive = this.blackoutActive;
      this.audio.playLampFlicker(this.blackoutActive);

      if (this.blackoutActive && activePulseIdx >= 0 && !this.triggeredBlackoutIndices.has(activePulseIdx)) {
        this.triggeredBlackoutIndices.add(activePulseIdx);
        if (activePulseIdx >= 1) {
          for (const item of this.runtimeActors) {
            if (
              item.actor.role === 'monster' &&
              item.actor.teleportJumpOnSecondBlackout > 0 &&
              item.state === 'approaching' &&
              !item.teleportedOnce
            ) {
              item.teleportedOnce = true;
              item.progress = Math.min(0.84, item.progress + item.actor.teleportJumpOnSecondBlackout);
              this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
            }
          }
        }
      }
    }

    if (this.blackoutActive) {
      this.lampFlickerLevel = 0.03;
    } else {
      const wave = Math.sin(this.openElapsedMs * 0.025) * Math.sin(this.openElapsedMs * 0.008);
      this.lampFlickerLevel = wave > 0.86 ? 0.50 : 0.94 + Math.sin(this.openElapsedMs * 0.06) * 0.06;
    }
    this.audio.setFluorescentBuzz(this.blackoutActive ? 0.1 : this.lampFlickerLevel);
  }

  private updateActors(dtMs: number): void {
    this.openElapsedMs += dtMs;
    this.updateLampBlackouts();

    let threatVisible = false;

    for (const item of this.runtimeActors) {
      const a = item.actor;

      if (item.state === 'waiting') {
        if (this.openElapsedMs >= a.spawnDelayMs) {
          item.state = 'approaching';
          if (!item.spawnSfxPlayed) {
            item.spawnSfxPlayed = true;
            if ((a.spawnMode === 'right_door' || a.spawnMode === 'left_door') && a.role === 'monster') {
              this.audio.playDoorBreachSmash();
              this.haptics.anomalyDetected();
              this.shakeIntensity = Math.max(this.shakeIntensity, 14);
            } else if (a.spawnMode === 'left_door' || a.spawnMode === 'right_door') {
              this.audio.playSideDoorCreak();
            } else if (a.spawnMode === 'ceiling_drop') {
              this.audio.playCeilingCrash();
              this.shakeIntensity = Math.max(this.shakeIntensity, 16);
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

      if (a.spawnMode === 'left_door') {
        this.leftDoorOpen = Math.min(1, this.leftDoorOpen + dtMs / (a.role === 'monster' ? 140 : 260));
      } else if (a.spawnMode === 'right_door') {
        this.rightDoorOpen = Math.min(1, this.rightDoorOpen + dtMs / (a.role === 'monster' ? 140 : 260));
      }

      if (a.role === 'monster' && (a.transformAt === 0 || item.transformed)) {
        threatVisible = true;
      }

      // Non-linear biomechanical movement cadence + silent threat rush acceleration
      let speedMul = 1.0;
      if (a.role === 'human') {
        speedMul = 1.0 + Math.sin(item.progress * 22) * 0.08;
      } else if (a.transformAt > 0 && item.transformed) {
        speedMul = 1.22; // morphed mimics quietly lunge faster!
      } else if (a.transformAt === 0 && item.progress > 0.55) {
        speedMul = 1.18;
      }
      item.progress = Math.min(1, item.progress + (dtMs / a.durationMs) * speedMul);

      // Ceiling drop plunges directly down under the foreground spotlight
      if (a.spawnMode === 'ceiling_drop') {
        const dropFrac = Math.min(1, item.progress / 0.24);
        item.dropHeight = Math.max(0, 1 - dropFrac * dropFrac);
        if (item.dropHeight <= 0.01 && !item.landedSfxPlayed) {
          item.landedSfxPlayed = true;
          this.shakeIntensity = Math.max(this.shakeIntensity, 18);
          this.haptics.doorPound();
        }
      }

      // Floor shadow uncurl animation (0 -> 1 over first 28%)
      if (a.spawnMode === 'floor_uncurl') {
        item.uncurlFactor = Math.min(1, item.progress / 0.28);
      }

      // Mimic transformation mid-approach: 100% SILENT (no SFX, no haptic, no shake!)
      // Demands total visual focus from the player to spot the changing face & posture.
      if (a.role === 'monster' && a.transformAt > 0 && !item.transformed && item.progress >= a.transformAt) {
        item.transformed = true;
        threatVisible = true;
      }

      // Spatial wet footsteps
      if (!a.silentSteps && item.progress < 0.96) {
        const stepIdx = Math.floor(item.progress * 6);
        if (stepIdx > item.lastStepIdx) {
          item.lastStepIdx = stepIdx;
          const isWet = (this.stops[this.currentStopIndex]?.theme ?? 'concrete') !== 'red_carpet';
          this.audio.playSpatialFootstep(
            item.progress,
            a.monsterType === 'boilerman' || a.monsterType === 'zombie',
            isWet
          );
        }
      }

      // Arrival at elevator threshold
      if (item.progress >= 1) {
        if (a.role === 'human') {
          if (this.doorOpen > 0.28) {
            item.state = 'boarded';
            item.boardedTimer = 0.68;
            this.rescuedCount = Math.min(15, this.rescuedCount + 1);
            this.counterFlash = 1.0;
            this.audio.playBoardStep();
            this.haptics.rescue();
            this.emit(true);
          } else {
            item.state = 'left_behind';
          }
        } else {
          if (this.doorOpen > a.doorBreachThreshold) {
            item.state = 'breached';
            this.triggerBreach(a.monsterType);
            return;
          } else {
            item.state = 'blocked';
            item.blockedTimer = 1.35;
            this.audio.playDoorPound();
            this.haptics.doorPound();
            this.shakeIntensity = Math.max(this.shakeIntensity, 16);
            this.doorCracks = Math.min(4, this.doorCracks + 1);
            this.windowFaceTimer = 1.05;
          }
        }
      }
    }

    this.threatVisible = threatVisible;

    if (threatVisible || this.displayFloor <= 18) {
      this.heartbeatCooldown -= dtMs / 1000;
      if (this.heartbeatCooldown <= 0) {
        this.audio.playHeartbeatPulse(threatVisible);
        this.heartbeatCooldown = threatVisible ? 0.62 : 1.45;
      }
    }
  }

  public tick(dtSeconds: number): void {
    const dtMs = Math.min(50, dtSeconds * 1000);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dtSeconds * 34);
    this.counterFlash = Math.max(0, this.counterFlash - dtSeconds * 2.2);
    this.windowFaceTimer = Math.max(0, this.windowFaceTimer - dtSeconds);
    this.panelButtonPressedTimer = Math.max(0, this.panelButtonPressedTimer - dtSeconds);
    this.cabinSettleTimer = Math.max(0, this.cabinSettleTimer - dtSeconds);

    for (const item of this.runtimeActors) {
      if (item.boardedTimer > 0) item.boardedTimer = Math.max(0, item.boardedTimer - dtSeconds);
      if (item.blockedTimer > 0) item.blockedTimer = Math.max(0, item.blockedTimer - dtSeconds);
    }

    if (this.phase === 'menu' || this.phase === 'paused' || this.phase === 'ended') {
      return;
    }

    // Update live tension & drive continuous procedural horror music
    const depthTension = Math.max(0, Math.min(1, (50 - this.displayFloor) / 49));
    this.tensionLevel = Math.min(1, depthTension * 0.55 + (this.threatVisible ? 0.45 : 0));
    const musicActive =
      this.phase === 'descending' ||
      this.phase === 'opening' ||
      this.phase === 'open' ||
      this.phase === 'closing';
    this.audio.setHorrorMusicState(musicActive, this.tensionLevel);

    this.phaseElapsedMs += dtMs;

    if (this.phase === 'descending') {
      const targetFloor = this.goingToLobby ? 1 : (this.stops[this.currentStopIndex]?.floor ?? 2);
      const descendDuration = this.goingToLobby ? 1200 : 1040;
      const t = Math.min(1, this.phaseElapsedMs / descendDuration);
      this.displayFloor = Math.round(this.fromFloor + (targetFloor - this.fromFloor) * t);
      if (this.displayFloor !== this.lastDescendFloorShown) {
        this.lastDescendFloorShown = this.displayFloor;
        this.emit(true);
      }

      if (t >= 1) {
        this.displayFloor = targetFloor;
        this.cabinSettleTimer = 0.45;
        const fast = !this.goingToLobby && Boolean(this.stops[this.currentStopIndex]?.fastDoorOpen);
        this.audio.setHumActive(false);
        this.audio.playDing();
        this.audio.playDoorOpen(fast);
        this.phase = 'opening';
        this.phaseElapsedMs = 0;
        this.emit(true);
      }
      return;
    }

    if (this.phase === 'opening') {
      const fast = !this.goingToLobby && Boolean(this.stops[this.currentStopIndex]?.fastDoorOpen);
      const openDur = fast ? 400 : 620;
      this.doorOpen = Math.min(1, this.phaseElapsedMs / openDur);
      if (this.doorOpen >= 1) {
        if (this.goingToLobby) {
          this.phase = 'lobby_exit';
          this.phaseElapsedMs = 0;
          this.audio.setHorrorMusicState(false, 0);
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
      // Heavy mechanical steel door closing curve (~470ms with ramp-up inertia)
      this.closeElapsedMs += dtMs;
      const u = Math.min(1, this.closeElapsedMs / 470);
      const easedClose = u * u * (1.25 - 0.25 * u);
      this.doorOpen = Math.max(0, 1 - easedClose);
      this.updateActors(dtMs);
      if (this.phase !== 'closing') return;

      if (this.doorOpen <= 0) {
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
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
      if (this.phaseElapsedMs >= 1450) {
        this.recordEnding('bad');
      }
      return;
    }

    if (this.phase === 'lobby_exit') {
      if (this.phaseElapsedMs >= 2200) {
        this.recordEnding(this.rescuedCount >= 15 ? 'good' : 'normal');
      }
    }
  }

  public getSnapshot(): EngineSnapshot {
    const theme: HallwayTheme = this.goingToLobby
      ? 'concrete'
      : (this.stops[this.currentStopIndex]?.theme ?? 'concrete');

    const settlePhase = 1 - Math.min(1, this.cabinSettleTimer / 0.45);
    const cabinSettle = this.cabinSettleTimer > 0
      ? Math.sin(settlePhase * Math.PI * 3.5) * (1 - settlePhase)
      : 0;

    return {
      phase: this.phase,
      difficulty: this.difficulty,
      difficultyLabel: DIFFICULTY_CONFIG[this.difficulty].label,
      theme,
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
      blackoutActive: this.blackoutActive,
      lampFlickerLevel: this.lampFlickerLevel,
      panelButtonPressed: this.panelButtonPressedTimer > 0 ? Math.min(1, this.panelButtonPressedTimer / 0.16) : 0,
      cabinSettle,
      tensionLevel: this.tensionLevel,
      counterFlash: this.counterFlash,
      windowFaceTimer: this.windowFaceTimer,
      shakeIntensity: this.shakeIntensity,
      breachMonster: this.breachMonster,
      breachProgress: Math.min(1, this.phaseElapsedMs / 1450),
      lobbyProgress: Math.min(1, this.phaseElapsedMs / 2200),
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
