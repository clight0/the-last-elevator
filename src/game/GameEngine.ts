import { ANOMALIES, type AnomalyId } from '../data/anomalies';
import type { FloorEncounter, PassengerProfile } from '../data/passengers';
import type { AudioEngine } from '../systems/AudioEngine';
import type { Haptics } from '../systems/Haptics';
import type {
  ActiveRunSnapshot,
  Difficulty,
  GameMode,
  PlayerProfile,
  SavedPassenger,
  Storage
} from '../systems/Storage';
import {
  DIFFICULTY_CONFIG,
  formatFloorLabel,
  formatFloorLabelWithF,
  generateClassicDeck,
  generateEndlessEncounter
} from './FloorGenerator';

export type EnginePhase =
  | 'menu'
  | 'descending'
  | 'opening'
  | 'inspecting'
  | 'boarded_wait'
  | 'pursuit_window'
  | 'closing'
  | 'jumpscare'
  | 'paused'
  | 'shift_complete'
  | 'gameover';

export interface ToastMessage {
  text: string;
  danger: boolean;
  expiresAt: number;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  mode: GameMode;
  difficulty: Difficulty;
  difficultyLabel: string;
  shift: number;
  currentFloor: number;
  floorLabel: string;
  floorDisplay: string;
  stopNumber: number;
  totalStops: number;
  rescuedCount: number;
  rescuedList: SavedPassenger[];
  doorOpen: number; // 0 (closed) .. 1 (open)
  doorCracks: number; // 0..4
  score: number;
  streak: number;
  anomaliesCaught: number;
  missedHumans: number[];
  encounter: FloorEncounter | null;
  approachProgress: number; // 0..1
  humanBoardedThisFloor: boolean;
  pursuitTimerRatio: number; // 1..0
  uvOn: boolean;
  cctvOn: boolean;
  anomalyPinged: boolean;
  shakeIntensity: number;
  jumpscareProgress: number; // 0..1
  deathReason: string;
  endingTitle: string;
  endingSummary: string;
  toast: ToastMessage | null;
  stepPulseLevel: number;
  ghostPulseActive: boolean;
  canCloseDoor: boolean;
}

export class GameEngine {
  private readonly storage: Storage;
  private readonly audio: AudioEngine;
  private readonly haptics: Haptics;

  private profile: PlayerProfile;
  private phase: EnginePhase = 'menu';
  private pausedFromPhase: EnginePhase = 'inspecting';
  private mode: GameMode = 'classic';
  private difficulty: Difficulty = 'medium';
  private shift = 1;
  private encounters: FloorEncounter[] = [];
  private encounterIndex = 0;
  private rescuedList: SavedPassenger[] = [];
  private doorOpen = 0;
  private doorCracks = 0;
  private score = 0;
  private streak = 0;
  private anomaliesCaught = 0;
  private missedHumans: number[] = [];

  private phaseElapsedMs = 0;
  private ambushStarted = false;
  private approachProgress = 0;
  private humanBoardedThisFloor = false;
  private pursuitTimeLeftMs = 0;
  private pursuitWindowMs = 1550;
  private lastStepIndex = -1;
  private stepPulseLevel = 0;
  private ghostPulseActive = false;
  private shakeIntensity = 0;
  private jumpscareElapsedMs = 0;
  private poundFeedbackDone = false;
  private uvOn = false;
  private cctvOn = false;
  private anomalyPingedThisFloor = false;
  private deathReason = '';
  private endingTitle = '';
  private endingSummary = '';
  private toast: ToastMessage | null = null;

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

  public startNewRun(mode: GameMode, shift = 1, difficulty?: Difficulty): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.haptics.tap();

    this.mode = mode;
    this.difficulty = difficulty ?? this.difficulty;
    this.profile.lastDifficulty = this.difficulty;
    this.shift = mode === 'endless' ? 1 : shift;
    this.encounterIndex = 0;
    this.rescuedList = [];
    this.doorOpen = 0;
    this.doorCracks = 0;
    this.score = 0;
    this.streak = 0;
    this.anomaliesCaught = 0;
    this.missedHumans = [];
    this.deathReason = '';
    this.endingTitle = '';
    this.endingSummary = '';
    this.uvOn = false;
    this.cctvOn = false;

    if (mode === 'classic') {
      this.encounters = generateClassicDeck(this.shift, this.difficulty);
    } else {
      this.encounters = [generateEndlessEncounter(0, [], this.difficulty)];
    }

    this.profile.totalRuns += 1;
    this.storage.saveProfile(this.profile);
    this.beginFloorArrival();
    this.saveActiveRun();
  }

  public resumeSavedRun(): boolean {
    const saved = this.storage.loadActiveRun();
    if (!saved) return false;
    this.audio.unlock();
    this.audio.playUiClick();
    this.haptics.tap();

    this.mode = saved.mode;
    this.difficulty = saved.difficulty ?? 'medium';
    this.shift = saved.shift;
    this.encounters = saved.encounters;
    this.encounterIndex = Math.min(saved.encounterIndex, this.encounters.length - 1);
    this.rescuedList = saved.rescuedList;
    this.doorCracks = saved.doorCracks;
    this.score = saved.score;
    this.streak = saved.streak;
    this.anomaliesCaught = saved.anomaliesCaught;
    this.missedHumans = saved.missedHumans;
    this.doorOpen = 0;
    this.uvOn = false;
    this.cctvOn = false;
    this.beginFloorArrival();
    return true;
  }

  public returnToMenu(): void {
    this.audio.setHumActive(false);
    this.phase = 'menu';
    this.uvOn = false;
    this.cctvOn = false;
    this.shakeIntensity = 0;
    this.toast = null;
    this.emit(true);
  }

  public pause(): void {
    if (
      this.phase === 'menu' ||
      this.phase === 'paused' ||
      this.phase === 'jumpscare' ||
      this.phase === 'shift_complete' ||
      this.phase === 'gameover'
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
    this.startNewRun(this.mode, this.shift, this.difficulty);
  }

  public getPhase(): EnginePhase {
    return this.phase;
  }

  public getCurrentEncounter(): FloorEncounter | null {
    return this.encounters[this.encounterIndex] ?? null;
  }

  public toggleUv(): boolean {
    if (
      this.phase !== 'inspecting' &&
      this.phase !== 'opening' &&
      this.phase !== 'boarded_wait' &&
      this.phase !== 'pursuit_window'
    ) {
      return this.uvOn;
    }
    this.uvOn = !this.uvOn;
    this.audio.playUvToggle(this.uvOn);
    this.haptics.tap();
    if (this.uvOn) {
      this.checkToolAnomalyDetection('uv');
    }
    this.emit(true);
    return this.uvOn;
  }

  public toggleCctv(): boolean {
    if (
      this.phase !== 'inspecting' &&
      this.phase !== 'opening' &&
      this.phase !== 'boarded_wait' &&
      this.phase !== 'pursuit_window'
    ) {
      return this.cctvOn;
    }
    this.cctvOn = !this.cctvOn;
    this.audio.playUiClick();
    this.haptics.tap();
    if (this.cctvOn) {
      this.checkToolAnomalyDetection('cctv');
    }
    this.emit(true);
    return this.cctvOn;
  }

  public notifyUvAimSweep(aimXRatio: number, aimYRatio: number): void {
    if (!this.uvOn || this.anomalyPingedThisFloor || this.phase !== 'inspecting') return;
    if (aimXRatio > 0.2 && aimXRatio < 0.8 && aimYRatio > 0.22 && aimYRatio < 0.82) {
      this.checkToolAnomalyDetection('uv');
    }
  }

  public notifyManifestChecked(): void {
    const enc = this.getCurrentEncounter();
    if (enc?.anomalyId === 'double_passenger' && !this.anomalyPingedThisFloor) {
      this.recordAnomalyPing('Kopya kimlik numarası listede mevcut!');
    }
  }

  private checkToolAnomalyDetection(tool: 'uv' | 'cctv'): void {
    const enc = this.getCurrentEncounter();
    if (!enc || enc.kind !== 'anomaly' || !enc.anomalyId || this.anomalyPingedThisFloor) return;

    const uvDetectable: AnomalyId[] = ['tendril_mimic', 'coat_of_eyes', 'rigid_glider', 'double_passenger'];
    const cctvDetectable: AnomalyId[] = ['mirror_face', 'hasshaku', 'tendril_mimic', 'ghost_footsteps'];

    if (tool === 'uv' && uvDetectable.includes(enc.anomalyId)) {
      this.recordAnomalyPing(`UV: ${ANOMALIES[enc.anomalyId].name}`);
    } else if (tool === 'cctv' && cctvDetectable.includes(enc.anomalyId)) {
      this.recordAnomalyPing(`Kamera: ${ANOMALIES[enc.anomalyId].name}`);
    }
  }

  private recordAnomalyPing(message: string): void {
    this.anomalyPingedThisFloor = true;
    this.audio.playAnomalyPing();
    this.haptics.anomalyDetected();
    this.showToast(message, true, 2000);
    const enc = this.getCurrentEncounter();
    if (enc?.anomalyId) {
      this.unlockAnomalyCodex(enc.anomalyId);
    }
    this.emit(true);
  }

  private unlockAnomalyCodex(id: AnomalyId): void {
    if (!this.profile.discoveredAnomalies.includes(id)) {
      this.profile.discoveredAnomalies.push(id);
      this.storage.saveProfile(this.profile);
    }
  }

  /**
   * Core single-button action: closing the elevator doors decides whether to let the approaching figure in or lock them out.
   */
  public closeDoor(): void {
    if (this.phase === 'opening') {
      const enc = this.getCurrentEncounter();
      if (!enc?.isAmbush) {
        this.showToast('Kapı henüz tamamen açılmadı.', false, 800);
        return;
      }
    }

    if (
      this.phase !== 'inspecting' &&
      this.phase !== 'boarded_wait' &&
      this.phase !== 'pursuit_window' &&
      this.phase !== 'opening'
    ) {
      return;
    }

    const enc = this.getCurrentEncounter();
    if (!enc) return;

    const scoreMul = DIFFICULTY_CONFIG[this.difficulty].scoreMul;
    this.audio.unlock();

    if (this.phase === 'pursuit_window') {
      this.anomaliesCaught += 1;
      this.score += Math.round((240 + this.streak * 30) * scoreMul);
      this.streak += 1;
      this.unlockAnomalyCodex('pursuer');
      this.showToast('Takipçi dışarıda kaldı!', false, 1400);
      this.startClosing(true);
      return;
    }

    if (this.phase === 'boarded_wait') {
      // Safe human already boarded; proceed to next floor
      this.startClosing(false);
      return;
    }

    if (enc.kind === 'anomaly') {
      this.anomaliesCaught += 1;
      this.score += Math.round((180 + this.streak * 25) * scoreMul);
      this.streak += 1;
      if (enc.anomalyId) this.unlockAnomalyCodex(enc.anomalyId);
      this.showToast('Tehdit dışarıda bırakıldı!', false, 1400);
      this.startClosing(true);
      return;
    }

    if ((enc.kind === 'human' || enc.kind === 'hidden_survivor') && !this.humanBoardedThisFloor) {
      this.missedHumans.push(enc.floor);
      this.streak = 0;
      this.showToast(`${formatFloorLabelWithF(enc.floor)} katındaki yolcu geride kaldı.`, true, 1500);
    }

    this.startClosing(true);
  }

  private boardPassenger(passenger: PassengerProfile, floor: number): void {
    this.humanBoardedThisFloor = true;
    this.rescuedList.push({
      name: passenger.name,
      badgeId: passenger.badgeId,
      floor,
      room: passenger.room,
      coatColor: passenger.coatColor
    });
  }

  private beginFloorArrival(): void {
    this.phase = 'descending';
    this.phaseElapsedMs = 0;
    this.doorOpen = 0;
    this.approachProgress = 0;
    this.humanBoardedThisFloor = false;
    this.ambushStarted = false;
    this.lastStepIndex = -1;
    this.stepPulseLevel = 0;
    this.ghostPulseActive = false;
    this.anomalyPingedThisFloor = false;
    this.poundFeedbackDone = false;
    this.uvOn = false;
    this.cctvOn = false;
    this.audio.setHumActive(true);
    this.emit(true);
  }

  private startClosing(urgent: boolean): void {
    this.phase = 'closing';
    this.phaseElapsedMs = 0;
    this.uvOn = false;
    this.cctvOn = false;
    this.audio.playDoorClose(urgent);
    this.haptics.doorClose();
    this.emit(true);
  }

  private triggerJumpscare(reason: string, anomalyId: AnomalyId | null): void {
    this.phase = 'jumpscare';
    this.jumpscareElapsedMs = 0;
    this.deathReason = reason;
    this.shakeIntensity = 24;
    this.uvOn = false;
    this.cctvOn = false;
    this.audio.setHumActive(false);
    this.audio.playJumpscare();
    this.haptics.errorOrJumpscare();
    if (anomalyId) this.unlockAnomalyCodex(anomalyId);
    this.storage.clearActiveRun();
    this.updateBestRecords();
    this.emit(true);
  }

  private finishFloorAndAdvance(): void {
    const isClassicDone =
      this.mode === 'classic' && this.encounterIndex >= this.encounters.length - 1;

    if (isClassicDone) {
      this.finishClassicShift();
      return;
    }

    this.encounterIndex += 1;
    if (this.mode === 'endless') {
      const boardedProfiles: PassengerProfile[] = this.rescuedList.map((r) => ({
        name: r.name,
        badgeId: r.badgeId,
        room: r.room,
        coatColor: r.coatColor,
        accentColor: '#7c9399',
        hasUmbrella: false,
        hasBriefcase: false,
        avatarEmoji: '🧑',
        whisper: '',
        idFloor: r.floor,
        uvWatermarkValid: true,
        uvWatermarkText: ''
      }));
      this.encounters.push(generateEndlessEncounter(this.encounterIndex, boardedProfiles, this.difficulty));
    }

    this.beginFloorArrival();
    this.saveActiveRun();
  }

  private finishClassicShift(): void {
    this.audio.setHumActive(false);
    this.phase = 'shift_complete';
    const rescued = this.rescuedList.length;
    const scoreMul = DIFFICULTY_CONFIG[this.difficulty].scoreMul;

    let endingId = 'partial_escape';
    if (rescued >= 15) {
      endingId = 'true_rescue';
      this.endingTitle = 'Kusursuz Tahliye (15/15)';
      this.endingSummary =
        'Zemin kata indiğinde kabindeki herkes nefes alıyordu. Koridorların karanlığını yendin.';
      this.score += Math.round(1000 * scoreMul);
    } else if (rescued >= 10) {
      endingId = 'survivor_shift';
      this.endingTitle = 'Vardiya Tamamlandı';
      this.endingSummary = `${rescued} yolcuyu kurtararak 1. kata ulaştın. Geride kalanlar için asansör tekrar çağrılıyor.`;
      this.score += Math.round(450 * scoreMul);
    } else {
      endingId = 'silent_lobby';
      this.endingTitle = 'Sessiz Lobi';
      this.endingSummary = `Sadece ${rescued} kişi kurtarılabildi. Kapılar açıldığında lobi fazla sessizdi.`;
    }

    if (!this.profile.endingsUnlocked.includes(endingId)) {
      this.profile.endingsUnlocked.push(endingId);
    }
    this.profile.highestShift = Math.max(this.profile.highestShift, this.shift + 1);
    this.storage.clearActiveRun();
    this.updateBestRecords();
    this.audio.playRescueChime();
    this.haptics.rescue();
    this.emit(true);
  }

  private updateBestRecords(): void {
    this.profile.highScore = Math.max(this.profile.highScore, this.score);
    this.profile.bestRescued = Math.max(this.profile.bestRescued, this.rescuedList.length);
    this.storage.saveProfile(this.profile);
  }

  private saveActiveRun(): void {
    const enc = this.getCurrentEncounter();
    this.storage.saveActiveRun({
      mode: this.mode,
      difficulty: this.difficulty,
      shift: this.shift,
      currentFloor: enc?.floor ?? 50,
      rescuedCount: this.rescuedList.length,
      rescuedList: this.rescuedList,
      doorCracks: this.doorCracks,
      score: this.score,
      streak: this.streak,
      encounterIndex: this.encounterIndex,
      encounters: this.encounters,
      missedHumans: this.missedHumans,
      anomaliesCaught: this.anomaliesCaught,
      timestamp: Date.now()
    });
  }

  private showToast(text: string, danger: boolean, durationMs: number): void {
    this.toast = {
      text,
      danger,
      expiresAt: performance.now() + durationMs
    };
  }

  public tick(dtSeconds: number): void {
    const dtMs = Math.min(50, dtSeconds * 1000);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dtSeconds * 38);
    this.stepPulseLevel = Math.max(0, this.stepPulseLevel - dtSeconds * 3.8);

    if (this.toast && performance.now() > this.toast.expiresAt) {
      this.toast = null;
    }

    if (
      this.phase === 'menu' ||
      this.phase === 'paused' ||
      this.phase === 'shift_complete' ||
      this.phase === 'gameover'
    ) {
      return;
    }

    const enc = this.getCurrentEncounter();
    this.phaseElapsedMs += dtMs;

    if (this.phase === 'descending') {
      if (this.phaseElapsedMs >= 1050) {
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
      this.doorOpen = Math.min(1, this.phaseElapsedMs / 640);
      if (this.doorOpen >= 1) {
        this.phase = 'inspecting';
        this.phaseElapsedMs = 0;
        if (enc?.isAmbush && enc.ambushDelayMs <= 0) {
          this.audio.playAmbushAlarm();
        }
        this.emit(true);
      }
      return;
    }

    if (this.phase === 'inspecting' && enc) {
      if (enc.isAmbush && !this.ambushStarted) {
        if (this.phaseElapsedMs >= enc.ambushDelayMs) {
          this.ambushStarted = true;
          this.audio.playAmbushAlarm();
          this.haptics.anomalyDetected();
          this.shakeIntensity = 9;
          this.showToast(
            enc.anomalyId === 'crimson_blackout'
              ? 'KIZIL KESİNTİ! KAPIYI KAPAT!'
              : 'PUSU! HEMEN KAPIYI KAPAT!',
            true,
            1400
          );
        } else {
          this.approachProgress = 0.05;
          return;
        }
      }

      const moveElapsed = enc.isAmbush ? this.phaseElapsedMs - enc.ambushDelayMs : this.phaseElapsedMs;
      this.approachProgress = Math.min(1, Math.max(0, moveElapsed / enc.approachDurationMs));

      // Audio pulse footsteps
      const def = enc.anomalyId ? ANOMALIES[enc.anomalyId] : null;
      const stepIdx = Math.floor(this.approachProgress * 5);
      if (stepIdx > this.lastStepIndex && this.approachProgress < 0.98) {
        this.lastStepIndex = stepIdx;
        if (enc.anomalyId === 'ghost_footsteps') {
          this.audio.playGhostDoubleStep();
          this.stepPulseLevel = 1;
          this.ghostPulseActive = true;
        } else if (!def?.isSilent) {
          this.audio.playFootstep(enc.anomalyId === 'ambush_breach');
          this.stepPulseLevel = enc.isAmbush ? 1 : 0.65;
          this.ghostPulseActive = false;
        } else {
          this.ghostPulseActive = false;
          this.stepPulseLevel = 0;
        }
      }

      // When approaching visitor reaches the elevator threshold:
      if (this.approachProgress >= 1) {
        if (enc.kind === 'anomaly') {
          this.triggerJumpscare(
            enc.anomalyId
              ? `${ANOMALIES[enc.anomalyId].name} kabine girdi!`
              : 'Anomali kabine girdi!',
            enc.anomalyId
          );
          return;
        }

        // Real human boards the elevator automatically!
        if (enc.passenger && !this.humanBoardedThisFloor) {
          this.boardPassenger(enc.passenger, enc.floor);
          const scoreMul = DIFFICULTY_CONFIG[this.difficulty].scoreMul;
          this.score += Math.round((120 + this.streak * 20) * scoreMul);
          this.streak += 1;
          this.audio.playRescueChime();
          this.haptics.rescue();

          if (enc.isPursuit) {
            this.audio.playAmbushAlarm();
            this.haptics.anomalyDetected();
            this.phase = 'pursuit_window';
            this.phaseElapsedMs = 0;
            this.pursuitWindowMs = DIFFICULTY_CONFIG[this.difficulty].pursuitMs;
            this.pursuitTimeLeftMs = this.pursuitWindowMs;
            this.showToast('YOLCU BİNDİ — HEMEN KAPIYI KAPAT!', true, 1600);
            this.emit(true);
            return;
          }

          this.showToast(`Bindi: ${enc.passenger.name} (${this.rescuedList.length}/15)`, false, 1600);
          this.phase = 'boarded_wait';
          this.phaseElapsedMs = 0;
          this.emit(true);
          return;
        }
      }
      return;
    }

    if (this.phase === 'boarded_wait') {
      // Gentle auto-close after human boards so flow stays snappy if player forgets
      if (this.phaseElapsedMs >= 1450) {
        this.startClosing(false);
      }
      return;
    }

    if (this.phase === 'pursuit_window') {
      this.pursuitTimeLeftMs -= dtMs;
      if (this.pursuitTimeLeftMs <= 0) {
        this.triggerJumpscare('Takipçi kapı kapanmadan içeri daldı!', 'pursuer');
      }
      return;
    }

    if (this.phase === 'closing') {
      this.doorOpen = Math.max(0, this.doorOpen - dtSeconds * 3.1);

      if (
        !this.poundFeedbackDone &&
        enc?.kind === 'anomaly' &&
        this.doorOpen < (enc.anomalyId ? ANOMALIES[enc.anomalyId].doorBreachThreshold : 0.32)
      ) {
        this.poundFeedbackDone = true;
        this.audio.playDoorPound();
        this.haptics.doorPound();
        this.shakeIntensity = 14;
        this.doorCracks = Math.min(4, this.doorCracks + 1);
      }

      if (this.doorOpen <= 0) {
        this.finishFloorAndAdvance();
      }
      return;
    }

    if (this.phase === 'jumpscare') {
      this.jumpscareElapsedMs += dtMs;
      if (this.jumpscareElapsedMs >= 1350) {
        this.phase = 'gameover';
        this.shakeIntensity = 0;
        this.emit(true);
      }
    }
  }

  public getSnapshot(): EngineSnapshot {
    const enc = this.getCurrentEncounter();
    const currentFloor = enc?.floor ?? 50;
    return {
      phase: this.phase,
      mode: this.mode,
      difficulty: this.difficulty,
      difficultyLabel: DIFFICULTY_CONFIG[this.difficulty].label,
      shift: this.shift,
      currentFloor,
      floorLabel: formatFloorLabelWithF(currentFloor),
      floorDisplay: formatFloorLabel(currentFloor),
      stopNumber: this.encounterIndex + 1,
      totalStops: this.mode === 'classic' ? this.encounters.length : 0,
      rescuedCount: this.rescuedList.length,
      rescuedList: this.rescuedList,
      doorOpen: this.doorOpen,
      doorCracks: this.doorCracks,
      score: this.score,
      streak: this.streak,
      anomaliesCaught: this.anomaliesCaught,
      missedHumans: this.missedHumans,
      encounter: enc,
      approachProgress: this.approachProgress,
      humanBoardedThisFloor: this.humanBoardedThisFloor,
      pursuitTimerRatio: this.pursuitWindowMs > 0 ? Math.max(0, this.pursuitTimeLeftMs / this.pursuitWindowMs) : 0,
      uvOn: this.uvOn,
      cctvOn: this.cctvOn,
      anomalyPinged: this.anomalyPingedThisFloor,
      shakeIntensity: this.shakeIntensity,
      jumpscareProgress: Math.min(1, this.jumpscareElapsedMs / 1350),
      deathReason: this.deathReason,
      endingTitle: this.endingTitle,
      endingSummary: this.endingSummary,
      toast: this.toast,
      stepPulseLevel: this.stepPulseLevel,
      ghostPulseActive: this.ghostPulseActive,
      canCloseDoor:
        this.phase === 'inspecting' ||
        this.phase === 'boarded_wait' ||
        this.phase === 'pursuit_window' ||
        (this.phase === 'opening' && Boolean(enc?.isAmbush))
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
