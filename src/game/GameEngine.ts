import { ANOMALIES, type AnomalyId } from '../data/anomalies';
import type { FloorEncounter, PassengerProfile } from '../data/passengers';
import type { AudioEngine } from '../systems/AudioEngine';
import type { Haptics } from '../systems/Haptics';
import type { ActiveRunSnapshot, GameMode, PlayerProfile, SavedPassenger, Storage } from '../systems/Storage';
import { formatFloorLabel, generateClassicDeck, generateEndlessEncounter } from './FloorGenerator';

export type EnginePhase =
  | 'menu'
  | 'descending'
  | 'opening'
  | 'inspecting'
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
  shift: number;
  currentFloor: number;
  floorLabel: string;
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
  buttonsUnlocked: boolean;
}

export class GameEngine {
  private readonly storage: Storage;
  private readonly audio: AudioEngine;
  private readonly haptics: Haptics;

  private profile: PlayerProfile;
  private phase: EnginePhase = 'menu';
  private pausedFromPhase: EnginePhase = 'inspecting';
  private mode: GameMode = 'classic';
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
  private pursuitTimeLeftMs = 0;
  private pursuitWindowMs = 1350;
  private lastStepIndex = -1;
  private stepPulseLevel = 0;
  private ghostPulseActive = false;
  private shakeIntensity = 0;
  private jumpscareElapsedMs = 0;
  private poundFeedbackDone = false;
  private pendingAction: 'admit' | 'reject' | 'seal' | null = null;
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

  public startNewRun(mode: GameMode, shift = 1): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.haptics.tap();

    this.mode = mode;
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
      this.encounters = generateClassicDeck(this.shift);
    } else {
      this.encounters = [generateEndlessEncounter(0, [])];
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
    this.startNewRun(this.mode, this.shift);
  }

  public getPhase(): EnginePhase {
    return this.phase;
  }

  public getCurrentEncounter(): FloorEncounter | null {
    return this.encounters[this.encounterIndex] ?? null;
  }

  public toggleUv(): boolean {
    if (this.phase !== 'inspecting' && this.phase !== 'opening' && this.phase !== 'pursuit_window') {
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
    if (this.phase !== 'inspecting' && this.phase !== 'opening' && this.phase !== 'pursuit_window') {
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
    // Trigger detection ping once player sweeps UV light near corridor center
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
      this.recordAnomalyPing(`UV Anomalisi: ${ANOMALIES[enc.anomalyId].name}`);
    } else if (tool === 'cctv' && cctvDetectable.includes(enc.anomalyId)) {
      this.recordAnomalyPing(`Kamera Uyarısı: ${ANOMALIES[enc.anomalyId].name}`);
    }
  }

  private recordAnomalyPing(message: string): void {
    this.anomalyPingedThisFloor = true;
    this.audio.playAnomalyPing();
    this.haptics.anomalyDetected();
    this.showToast(message, true, 2400);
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

  public decideAdmit(): void {
    if (this.phase !== 'inspecting') return;
    const enc = this.getCurrentEncounter();
    if (!enc) return;

    this.audio.unlock();
    this.haptics.tap();

    if (enc.isPursuit && enc.passenger) {
      // Authentic Pursuit mechanic: rescue the runner first, then immediately start breach countdown!
      this.boardPassenger(enc.passenger, enc.floor);
      this.audio.playRescueChime();
      this.audio.playAmbushAlarm();
      this.haptics.anomalyDetected();
      this.phase = 'pursuit_window';
      this.phaseElapsedMs = 0;
      this.pursuitWindowMs = this.mode === 'endless' ? 1200 : Math.max(1150, 1650 - (this.shift - 1) * 140);
      this.pursuitTimeLeftMs = this.pursuitWindowMs;
      this.showToast('YOLCU ALINDI — HEMEN KAPIYI KAPAT!', true, 1600);
      this.emit(true);
      return;
    }

    if (enc.kind === 'anomaly') {
      this.triggerJumpscare(
        enc.anomalyId ? `${ANOMALIES[enc.anomalyId].name} kabine girdi!` : 'Anomali kabine sızdı!',
        enc.anomalyId
      );
      return;
    }

    if (enc.passenger) {
      this.boardPassenger(enc.passenger, enc.floor);
      this.score += 120 + this.streak * 20;
      this.streak += 1;
      this.audio.playRescueChime();
      this.haptics.rescue();
      this.showToast(`Kurtarıldı: ${enc.passenger.name}`, false, 1500);
    }

    this.pendingAction = 'admit';
    this.startClosing(false);
  }

  public decideReject(): void {
    if (this.phase !== 'inspecting') return;
    const enc = this.getCurrentEncounter();
    if (!enc) return;

    this.audio.unlock();
    this.pendingAction = 'reject';

    if (enc.kind === 'anomaly') {
      this.anomaliesCaught += 1;
      this.score += 160 + this.streak * 25;
      this.streak += 1;
      if (enc.anomalyId) this.unlockAnomalyCodex(enc.anomalyId);
      this.showToast('Anomali reddedildi — kapı kapanıyor.', false, 1500);
    } else if (enc.kind === 'human' || enc.kind === 'hidden_survivor') {
      this.missedHumans.push(enc.floor);
      this.streak = 0;
      this.showToast(`${formatFloorLabel(enc.floor)} katındaki yolcu geride bırakıldı.`, true, 1700);
    }

    this.startClosing(false);
  }

  public decideSeal(): void {
    // Classic rule: during opening, doors cannot be interrupted until open (unless emergency ambush already visible)
    if (this.phase === 'opening') {
      const enc = this.getCurrentEncounter();
      if (!enc?.isAmbush) {
        this.showToast('Kapı henüz tamamen açılmadı.', false, 900);
        return;
      }
    }

    if (this.phase !== 'inspecting' && this.phase !== 'pursuit_window' && this.phase !== 'opening') {
      return;
    }

    const enc = this.getCurrentEncounter();
    if (!enc) return;

    this.audio.unlock();

    if (this.phase === 'pursuit_window') {
      this.anomaliesCaught += 1;
      this.score += 240 + this.streak * 30;
      this.streak += 1;
      this.unlockAnomalyCodex('pursuer');
      this.showToast('Takipçi dışarıda kaldı! Harika refleks.', false, 1600);
      this.pendingAction = 'seal';
      this.startClosing(true);
      return;
    }

    if (enc.kind === 'anomaly') {
      this.anomaliesCaught += 1;
      this.score += 180 + this.streak * 25;
      this.streak += 1;
      if (enc.anomalyId) this.unlockAnomalyCodex(enc.anomalyId);
      this.showToast('Kapı mühürlendi — tehdit engellendi!', false, 1500);
    } else {
      this.missedHumans.push(enc.floor);
      this.streak = 0;
      this.showToast('Kapı erken kapatıldı — yolcu kaçırıldı.', true, 1500);
    }

    this.pendingAction = 'seal';
    this.startClosing(true);
  }

  private boardPassenger(passenger: PassengerProfile, floor: number): void {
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
    this.ambushStarted = false;
    this.lastStepIndex = -1;
    this.stepPulseLevel = 0;
    this.ghostPulseActive = false;
    this.anomalyPingedThisFloor = false;
    this.poundFeedbackDone = false;
    this.pendingAction = null;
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
    this.shakeIntensity = 22;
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
      this.encounters.push(generateEndlessEncounter(this.encounterIndex, boardedProfiles));
    }

    this.beginFloorArrival();
    this.saveActiveRun();
  }

  private finishClassicShift(): void {
    this.audio.setHumActive(false);
    this.phase = 'shift_complete';
    const rescued = this.rescuedList.length;

    let endingId = 'partial_escape';
    if (rescued >= 15) {
      endingId = 'true_rescue';
      this.endingTitle = 'Kusursuz Tahliye (15/15)';
      this.endingSummary =
        'Zemin kata indiğinde kabindeki herkes nefes alıyordu. Koridorların karanlığını yendin.';
      this.score += 1000;
    } else if (rescued >= 10) {
      endingId = 'survivor_shift';
      this.endingTitle = 'Vardiya Tamamlandı';
      this.endingSummary = `${rescued} yolcuyu kurtararak 1. kata ulaştın. Geride kalanlar için asansör tekrar çağrılıyor.`;
      this.score += 450;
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

    if (this.phase === 'menu' || this.phase === 'paused' || this.phase === 'shift_complete' || this.phase === 'gameover') {
      return;
    }

    const enc = this.getCurrentEncounter();
    this.phaseElapsedMs += dtMs;

    if (this.phase === 'descending') {
      if (this.phaseElapsedMs >= 1150) {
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
      this.doorOpen = Math.min(1, this.phaseElapsedMs / 680);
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
      // Handle delayed ambush / hidden survivor reveal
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
            1500
          );
        } else {
          this.approachProgress = 0.05;
          return;
        }
      }

      const moveElapsed = enc.isAmbush ? this.phaseElapsedMs - enc.ambushDelayMs : this.phaseElapsedMs;
      this.approachProgress = Math.min(1, Math.max(0, moveElapsed / enc.approachDurationMs));

      // Audio pulse steps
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
          // Hasshaku / Mirror-Face are eerily silent!
          this.ghostPulseActive = false;
          this.stepPulseLevel = 0;
        }
      }

      // Auto-timeout when threat reaches open cab door
      if (this.approachProgress >= 1) {
        if (enc.kind === 'anomaly') {
          this.triggerJumpscare(
            enc.anomalyId ? `${ANOMALIES[enc.anomalyId].name} yetişti ve içeri girdi!` : 'Anomali içeri girdi!',
            enc.anomalyId
          );
        } else if (enc.isPursuit && enc.passenger) {
          // Runner reached cab; auto-board them and start urgent pursuit seal window
          this.decideAdmit();
        } else {
          // Gentle waiting window for real humans — keep inspecting until player decides
          this.approachProgress = 0.92;
        }
      }
      return;
    }

    if (this.phase === 'pursuit_window') {
      this.pursuitTimeLeftMs -= dtMs;
      if (this.pursuitTimeLeftMs <= 0) {
        this.triggerJumpscare('Takipçi kapı kapanmadan kabine daldı!', 'pursuer');
      }
      return;
    }

    if (this.phase === 'closing') {
      const speed = this.pendingAction === 'seal' ? 3.2 : 1.75;
      this.doorOpen = Math.max(0, this.doorOpen - dtSeconds * speed);

      // Threat pounding on wired glass right after doors close past breach threshold
      if (
        !this.poundFeedbackDone &&
        enc?.kind === 'anomaly' &&
        this.pendingAction !== 'admit' &&
        this.doorOpen < (enc.anomalyId ? ANOMALIES[enc.anomalyId].doorBreachThreshold : 0.32)
      ) {
        this.poundFeedbackDone = true;
        if (this.pendingAction === 'seal' || enc.isAmbush) {
          this.audio.playDoorPound();
          this.haptics.doorPound();
          this.shakeIntensity = 14;
          this.doorCracks = Math.min(4, this.doorCracks + 1);
        }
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
      shift: this.shift,
      currentFloor,
      floorLabel: formatFloorLabel(currentFloor),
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
      buttonsUnlocked: this.phase === 'inspecting' || this.phase === 'pursuit_window'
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
