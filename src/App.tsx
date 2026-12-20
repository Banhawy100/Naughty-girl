import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Lock,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Check,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  HelpCircle,
  Trophy,
  Sparkles,
  X,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Types & Constants
// ---------------------------------------------------------------------------

type GameMode = 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

interface CharacterDef {
  id: number;
  name: string;
  src: string;
  unlockFloor: number;
  unlockScore: number;
  hasSolidBg: boolean;
  accent: string;
  trailColor: string;
  heightRatio: number; // relative visual height in world px
}

interface ProcessedSprite {
  canvas: HTMLCanvasElement;
  silhouette: HTMLCanvasElement;
  thumbUrl: string;
  silhouetteUrl: string;
  aspect: number; // width / height
}

interface SaveData {
  unlocked: number[];
  selectedId: number;
  bestScore: number;
  bestFloor: number;
  muted: boolean;
}

interface Ledge {
  floor: number;
  x: number;
  y: number;
  w: number;
  h: number;
  isMilestone: boolean;
  style: 'wood' | 'ice' | 'steel' | 'gold';
  crackSeed: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'square' | 'star' | 'confetti';
  rot: number;
  vRot: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  stroke: string;
  size: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface AfterImage {
  x: number;
  y: number;
  facing: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  charId: number;
}

interface BgMote {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
}

interface UnlockBanner {
  charId: number;
  reason: string;
  expiresAt: number;
}

interface HudSnapshot {
  floor: number;
  score: number;
  bestScore: number;
  bestFloor: number;
  comboFloors: number;
  comboTimer: number; // 0..1
  comboLabel: string;
  speedLevel: number;
  speedProgress: number; // 0..1 within current level
  bestComboRun: number;
  isNewBest: boolean;
}

const STORAGE_KEY = 'icy_tower_climb_save_v1';

// Logical world dimensions
const SHAFT_W = 480;
const WALL_W = 46;
const TOWER_W = SHAFT_W + WALL_W * 2;
const VIEW_H = 720;
const FLOOR_GAP = 88;
const LEDGE_H = 22;

// Player physics constants (tuned for classic snappy Icy Tower feel)
const PLAYER_HIT_W = 42;
const PLAYER_BASE_H = 138;
const GRAVITY = 1780;
const MAX_FALL = 1100;
const MOVE_ACCEL_GROUND = 2650;
const MOVE_ACCEL_AIR = 1900;
const GROUND_FRICTION = 1650;
const AIR_DRAG = 310;
const MAX_RUN_SPEED = 470;
const BASE_JUMP_VEL = -685;
const SPEED_JUMP_BONUS = 0.62;
const WALL_BOUNCE_MIN_VX = 310;
const WALL_BOUNCE_BOOST = 1.13;
const MAX_WALL_VX = 550;
const WALL_BOUNCE_VY_EXTRA = -115;
const COYOTE_TIME = 0.11;
const JUMP_BUFFER = 0.14;
const COMBO_DURATION = 3.0;

// Exact character order requested by the user
const CHARACTERS: CharacterDef[] = [
  {
    id: 0,
    name: 'ميرو',
    src: '/assets/aistudio/1_ac33bc51.png',
    unlockFloor: 0,
    unlockScore: 0,
    hasSolidBg: false,
    accent: '#38bdf8',
    trailColor: 'rgba(56, 189, 248, 0.55)',
    heightRatio: 1.0,
  },
  {
    id: 1,
    name: 'دودو',
    src: '/assets/aistudio/2_d20e4f98.png',
    unlockFloor: 15,
    unlockScore: 1500,
    hasSolidBg: false,
    accent: '#a855f7',
    trailColor: 'rgba(168, 85, 247, 0.55)',
    heightRatio: 1.02,
  },
  {
    id: 2,
    name: 'إيما',
    src: '/assets/aistudio/3_2c52cdc7.png',
    unlockFloor: 35,
    unlockScore: 3500,
    hasSolidBg: false,
    accent: '#f59e0b',
    trailColor: 'rgba(245, 158, 11, 0.55)',
    heightRatio: 1.08,
  },
  {
    id: 3,
    name: 'حمادة',
    src: '/assets/aistudio/4_cd1ac03c.png',
    unlockFloor: 60,
    unlockScore: 6000,
    hasSolidBg: true,
    accent: '#ef4444',
    trailColor: 'rgba(239, 68, 68, 0.55)',
    heightRatio: 1.04,
  },
];

interface ThemeDef {
  name: string;
  bgTop: string;
  bgBot: string;
  brickA: string;
  brickB: string;
  brickHighlight: string;
  mortar: string;
  outerBg: string;
  splatter: string;
  moteColor: string;
}

const THEMES: { minFloor: number; theme: ThemeDef }[] = [
  {
    minFloor: 0,
    theme: {
      name: 'Brick Alley',
      bgTop: '#194552',
      bgBot: '#2d1c14',
      brickA: '#8b4928',
      brickB: '#733b1f',
      brickHighlight: '#b06438',
      mortar: '#331c10',
      outerBg: '#1c110c',
      splatter: 'rgba(28, 180, 198, 0.22)',
      moteColor: 'rgba(255, 224, 155, 0.35)',
    },
  },
  {
    minFloor: 15,
    theme: {
      name: 'Frost Shaft',
      bgTop: '#0f3057',
      bgBot: '#1d4d6d',
      brickA: '#4e6c88',
      brickB: '#3f5a75',
      brickHighlight: '#7da5c4',
      mortar: '#1a2c3d',
      outerBg: '#0c1b2a',
      splatter: 'rgba(125, 211, 252, 0.22)',
      moteColor: 'rgba(224, 242, 254, 0.72)',
    },
  },
  {
    minFloor: 35,
    theme: {
      name: 'Sunset Spire',
      bgTop: '#5b1f3b',
      bgBot: '#b5542b',
      brickA: '#7a3529',
      brickB: '#62281e',
      brickHighlight: '#b96543',
      mortar: '#2a120f',
      outerBg: '#1e0c12',
      splatter: 'rgba(251, 191, 36, 0.22)',
      moteColor: 'rgba(253, 224, 71, 0.48)',
    },
  },
  {
    minFloor: 60,
    theme: {
      name: 'Midnight Vault',
      bgTop: '#111036',
      bgBot: '#2e1d5c',
      brickA: '#3d3363',
      brickB: '#302752',
      brickHighlight: '#67589c',
      mortar: '#130e24',
      outerBg: '#0b091c',
      splatter: 'rgba(192, 132, 252, 0.22)',
      moteColor: 'rgba(255, 255, 255, 0.78)',
    },
  },
  {
    minFloor: 100,
    theme: {
      name: 'Royal Apex',
      bgTop: '#0d2b2e',
      bgBot: '#3a2a10',
      brickA: '#5f4924',
      brickB: '#4c391a',
      brickHighlight: '#d9a441',
      mortar: '#1d1408',
      outerBg: '#0c100f',
      splatter: 'rgba(250, 204, 21, 0.24)',
      moteColor: 'rgba(254, 240, 138, 0.85)',
    },
  },
];

// ---------------------------------------------------------------------------
// Helpers: Color Blending, Persistence, Combo Titles
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function getThemeForFloor(floor: number): ThemeDef {
  let chosen = THEMES[0].theme;
  for (const t of THEMES) {
    if (floor >= t.minFloor) chosen = t.theme;
  }
  return chosen;
}

function getComboTitle(floors: number): { label: string; color: string } {
  if (floors >= 21) return { label: 'GODLIKE!', color: '#fde047' };
  if (floors >= 16) return { label: 'AMAZING!', color: '#f472b6' };
  if (floors >= 12) return { label: 'NO WAY!', color: '#fb923c' };
  if (floors >= 9) return { label: 'SUPER!', color: '#38bdf8' };
  if (floors >= 6) return { label: 'GREAT!', color: '#4ade80' };
  if (floors >= 4) return { label: 'SWEET!', color: '#a3e635' };
  if (floors >= 2) return { label: 'GOOD!', color: '#facc15' };
  return { label: '', color: '#ffffff' };
}

function loadSaveData(): SaveData {
  const fallback: SaveData = {
    unlocked: [0],
    selectedId: 0,
    bestScore: 0,
    bestFloor: 0,
    muted: false,
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const unlockedSet = new Set<number>([0]);
    if (Array.isArray(parsed.unlocked)) {
      for (const id of parsed.unlocked) {
        if (typeof id === 'number' && id >= 0 && id < CHARACTERS.length) {
          unlockedSet.add(id);
        }
      }
    }
    const unlocked = Array.from(unlockedSet).sort((a, b) => a - b);
    const selectedId =
      typeof parsed.selectedId === 'number' && unlockedSet.has(parsed.selectedId)
        ? parsed.selectedId
        : 0;
    return {
      unlocked,
      selectedId,
      bestScore: typeof parsed.bestScore === 'number' && parsed.bestScore > 0 ? Math.floor(parsed.bestScore) : 0,
      bestFloor: typeof parsed.bestFloor === 'number' && parsed.bestFloor > 0 ? Math.floor(parsed.bestFloor) : 0,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return fallback;
  }
}

function writeSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

// ---------------------------------------------------------------------------
// Web Audio API Synthesized Retro SFX Engine
// ---------------------------------------------------------------------------

class RetroAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  public muted = false;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        // Warm dynamics compressor so layered arcade SFX stay punchy without clipping
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.14;

        const gain = this.ctx.createGain();
        gain.gain.value = 0.85;
        gain.connect(comp);
        comp.connect(this.ctx.destination);
        this.master = gain;

        // Pre-bake reusable noise buffer for whooshes and crisp impact slaps
        const sampleRate = this.ctx.sampleRate;
        const len = Math.floor(sampleRate * 0.7);
        const buf = this.ctx.createBuffer(1, len, sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          ch[i] = Math.random() * 2 - 1;
        }
        this.noiseBuf = buf;
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Audio unavailable
    }
  }

  private get out(): AudioNode | null {
    return this.master || (this.ctx ? this.ctx.destination : null);
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.16,
    delay = 0,
    exp = true
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.out) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      const f0 = Math.max(40, freqStart);
      const f1 = Math.max(40, freqEnd);
      osc.frequency.setValueAtTime(f0, now);
      if (exp) {
        osc.frequency.exponentialRampToValueAtTime(f1, now + duration);
      } else {
        osc.frequency.linearRampToValueAtTime(f1, now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now);
      osc.stop(now + duration + 0.025);
    } catch {
      // Ignore transient audio scheduling error
    }
  }

  private noiseSweep(
    freqStart: number,
    freqPeak: number,
    freqEnd: number,
    duration: number,
    gainPeak = 0.14,
    q = 2.4,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.noiseBuf || !this.out) return;
    try {
      const now = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.setValueAtTime(Math.max(80, freqStart), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqPeak), now + duration * 0.45);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), now + duration);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + duration * 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      src.start(now);
      src.stop(now + duration + 0.03);
    } catch {
      // Ignore
    }
  }

  public playJump(powerRatio: number): void {
    const boost = clamp(powerRatio, 0, 1);
    // Classic playful springy Icy Tower "boing-whoop!" jump
    const base = 250 + boost * 155;
    this.tone(base, base * 2.45, 0.15 + boost * 0.07, 'triangle', 0.19);
    this.tone(base * 0.55, base * 1.35, 0.12, 'sine', 0.12);
    if (boost > 0.55) {
      this.tone(base * 1.5, base * 3.2, 0.16, 'sine', 0.1, 0.025);
    }
  }

  public playSpin360(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.out) return;
    try {
      // 1) Air whoosh sweeping like a rapid airborne flip
      this.noiseSweep(420, 2600, 680, 0.48, 0.18, 2.2, 0);

      // 2) Playful cartoon corkscrew whistle with rapid vibrato
      const now = this.ctx.currentTime;
      const whistle = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const wGain = this.ctx.createGain();

      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(480, now);
      whistle.frequency.exponentialRampToValueAtTime(1180, now + 0.24);
      whistle.frequency.exponentialRampToValueAtTime(860, now + 0.48);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(16, now);
      lfoGain.gain.setValueAtTime(68, now);

      lfo.connect(lfoGain);
      lfoGain.connect(whistle.frequency);

      wGain.gain.setValueAtTime(0.0001, now);
      wGain.gain.linearRampToValueAtTime(0.13, now + 0.05);
      wGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

      whistle.connect(wGain);
      wGain.connect(this.out);

      whistle.start(now);
      lfo.start(now);
      whistle.stop(now + 0.5);
      lfo.stop(now + 0.5);

      // 3) Upbeat sparkle triad rolling up during the spin
      const notes = [587.33, 783.99, 987.77, 1174.66];
      notes.forEach((n, i) => {
        this.tone(n, n * 1.04, 0.14, 'triangle', 0.09, i * 0.075);
      });
    } catch {
      // Ignore
    }
  }

  public playSpinComplete(): void {
    // Crisp rewarding bell-sparkle when finishing the 360° flip!
    this.tone(1046.5, 1174.66, 0.12, 'sine', 0.12, 0);
    this.tone(1567.98, 1760, 0.18, 'triangle', 0.09, 0.045);
  }

  public playWallBounce(speedRatio: number): void {
    const boost = clamp(speedRatio, 0, 1);
    // Elastic comic wall-slap + springy "BOING!" rebound
    this.noiseSweep(650, 1600, 320, 0.09, 0.13, 1.4, 0);
    this.tone(175 + boost * 75, 580 + boost * 165, 0.13, 'triangle', 0.21);
    this.tone(320 + boost * 90, 210, 0.08, 'sine', 0.12, 0.025);
    this.tone(420 + boost * 110, 840 + boost * 180, 0.1, 'square', 0.045, 0.015);
  }

  public playLand(soft = true): void {
    // Tactile bouncy footstep pop
    this.tone(soft ? 155 : 128, soft ? 68 : 52, 0.07, 'sine', soft ? 0.11 : 0.16);
    if (!soft) {
      this.noiseSweep(360, 720, 180, 0.055, 0.08, 1.8, 0);
    }
  }

  public playComboTick(comboFloors: number): void {
    // Major pentatonic ascending arcade chimes (super cheerful!)
    const scale = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51];
    const idx = Math.min(Math.max(0, comboFloors - 2), scale.length - 1);
    const root = scale[idx];
    this.tone(root, root * 1.03, 0.13, 'triangle', 0.15, 0);
    this.tone(root * 1.25, root * 1.28, 0.15, 'sine', 0.11, 0.045);
    if (comboFloors >= 6) {
      this.tone(root * 1.5, root * 1.56, 0.2, 'triangle', 0.11, 0.085);
    }
    if (comboFloors >= 10) {
      this.tone(root * 2, root * 2.08, 0.24, 'sine', 0.09, 0.12);
    }
  }

  public playComboBank(): void {
    // Sparkling arcade coin-cascade cash-in
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.02, 0.16, 'triangle', 0.13, i * 0.045);
      this.tone(n * 1.5, n * 1.5, 0.12, 'sine', 0.055, i * 0.045 + 0.02);
    });
  }

  public playMilestone(big: boolean): void {
    if (big) {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      notes.forEach((n, i) => {
        this.tone(n, n * 1.01, 0.22, 'triangle', 0.15, i * 0.05);
        this.tone(n * 0.5, n * 0.5, 0.2, 'sine', 0.07, i * 0.05);
      });
    } else {
      this.tone(587.33, 622, 0.1, 'triangle', 0.12, 0);
      this.tone(880, 932, 0.16, 'sine', 0.12, 0.055);
    }
  }

  public playUnlockFanfare(): void {
    const seq = [
      { f: 523.25, t: 0.0, d: 0.13 },
      { f: 659.25, t: 0.085, d: 0.13 },
      { f: 783.99, t: 0.17, d: 0.15 },
      { f: 1046.5, t: 0.26, d: 0.3 },
      { f: 1318.51, t: 0.34, d: 0.34 },
      { f: 1567.98, t: 0.42, d: 0.4 },
    ];
    for (const s of seq) {
      this.tone(s.f, s.f * 1.015, s.d, 'triangle', 0.16, s.t);
      this.tone(s.f * 0.5, s.f * 0.5, s.d, 'sine', 0.09, s.t);
    }
  }

  public playSpeedUp(): void {
    // Classic playful "Hurry Up!" brass double-chirp
    this.tone(440, 660, 0.09, 'square', 0.065, 0);
    this.tone(554.37, 830.61, 0.11, 'square', 0.065, 0.085);
    this.tone(659.25, 987.77, 0.16, 'triangle', 0.12, 0.17);
  }

  public playClick(): void {
    this.tone(480, 720, 0.055, 'triangle', 0.11);
  }

  public playEquip(): void {
    this.tone(420, 880, 0.12, 'triangle', 0.15);
    this.tone(660, 1240, 0.14, 'sine', 0.1, 0.045);
  }

  public playGameOver(): void {
    // Playful classic cartoon descending "wah-wah-wahhh"
    this.tone(392, 349, 0.2, 'sawtooth', 0.065, 0);
    this.tone(369, 329, 0.2, 'sawtooth', 0.065, 0.18);
    this.tone(329, 130, 0.55, 'triangle', 0.15, 0.36);
    this.tone(246, 98, 0.55, 'sine', 0.11, 0.4);
  }
}

// ---------------------------------------------------------------------------
// Smart Canvas Cutout & Background Removal Engine
// ---------------------------------------------------------------------------

function makeSilhouette(source: HTMLCanvasElement, fill = '#0f172a'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function buildFallbackSprite(def: CharacterDef): ProcessedSprite {
  const c = document.createElement('canvas');
  c.width = 120;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  // Body
  ctx.fillStyle = def.accent;
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(30, 68, 60, 64, 22);
  ctx.fill();
  ctx.stroke();
  // Feet
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.roundRect(34, 128, 22, 18, 8);
  ctx.roundRect(64, 128, 22, 18, 8);
  ctx.fill();
  ctx.stroke();
  // Head
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(60, 48, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Beanie
  ctx.fillStyle = def.accent;
  ctx.beginPath();
  ctx.arc(60, 40, 29, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Eyes & smile
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(50, 50, 3.5, 0, Math.PI * 2);
  ctx.arc(70, 50, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(60, 55, 10, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  const sil = makeSilhouette(c, '#111827');
  return {
    canvas: c,
    silhouette: sil,
    thumbUrl: c.toDataURL('image/png'),
    silhouetteUrl: sil.toDataURL('image/png'),
    aspect: c.width / c.height,
  };
}

function removeStudioBackgroundAndPedestal(img: HTMLImageElement): HTMLCanvasElement {
  // Process at crisp playable resolution (~420px tall) for sharp sprites & fast load
  const targetH = Math.min(460, img.naturalHeight || 460);
  const scale = targetH / (img.naturalHeight || 1);
  const w = Math.max(1, Math.round((img.naturalWidth || 300) * scale));
  const h = Math.max(1, Math.round(targetH));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true })!;
  wctx.drawImage(img, 0, 0, w, h);

  const imgData = wctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const total = w * h;
  const removed = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isGrayBg = (idx: number): boolean => {
    const p = idx * 4;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
    const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
    const sat = mx - mn;
    const lum = (r + g + b) / 3;
    // Studio gray backdrop (tightly stops at white sneakers, dark hair, and clothes)
    return sat <= 18 && lum >= 148 && lum <= 216;
  };

  const canFlood = (fromIdx: number, toIdx: number): boolean => {
    if (!isGrayBg(toIdx)) return false;
    const p1 = fromIdx * 4;
    const p2 = toIdx * 4;
    const diff =
      Math.abs(d[p1] - d[p2]) +
      Math.abs(d[p1 + 1] - d[p2 + 1]) +
      Math.abs(d[p1 + 2] - d[p2 + 2]);
    return diff <= 34;
  };

  const pushIf = (idx: number) => {
    if (!removed[idx] && isGrayBg(idx)) {
      removed[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed outer borders
  for (let x = 0; x < w; x++) {
    pushIf(x);
    pushIf((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    pushIf(y * w);
    pushIf(y * w + (w - 1));
  }
  // Seed enclosed gap between jeans legs
  const legSeeds = [
    [0.5, 0.72],
    [0.5, 0.79],
    [0.5, 0.84],
    [0.48, 0.86],
    [0.52, 0.86],
  ];
  for (const [fx, fy] of legSeeds) {
    const sx = Math.round(w * fx);
    const sy = Math.round(h * fy);
    if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
      pushIf(sy * w + sx);
    }
  }

  // BFS Pass 1: Remove studio gray backdrop
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) {
      const n = idx - 1;
      if (!removed[n] && canFlood(idx, n)) {
        removed[n] = 1;
        queue[tail++] = n;
      }
    }
    if (x < w - 1) {
      const n = idx + 1;
      if (!removed[n] && canFlood(idx, n)) {
        removed[n] = 1;
        queue[tail++] = n;
      }
    }
    if (y > 0) {
      const n = idx - w;
      if (!removed[n] && canFlood(idx, n)) {
        removed[n] = 1;
        queue[tail++] = n;
      }
    }
    if (y < h - 1) {
      const n = idx + w;
      if (!removed[n] && canFlood(idx, n)) {
        removed[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  // Pass 2: Remove the round metallic pedestal base below/between the white sneakers
  const pedestalTopY = Math.floor(h * 0.876);
  const clipBottomY = Math.floor(h * 0.942);

  // Hard clip lower pedestal skirt
  for (let y = clipBottomY; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      removed[rowOff + x] = 1;
    }
  }

  const isPedestal = (idx: number): boolean => {
    const p = idx * 4;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
    const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
    const sat = mx - mn;
    const lum = (r + g + b) / 3;
    return sat <= 24 && lum < 208;
  };

  head = 0;
  tail = 0;
  for (let y = pedestalTopY; y < clipBottomY; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      if (removed[idx]) continue;
      const nearBorder = x === 0 || x === w - 1 || removed[idx - 1] || removed[idx + 1] || (y > 0 && removed[idx - w]);
      const centerGap = y >= Math.floor(h * 0.882) && x >= Math.floor(w * 0.455) && x <= Math.floor(w * 0.565);
      if ((nearBorder || centerGap) && isPedestal(idx)) {
        removed[idx] = 1;
        queue[tail++] = idx;
      }
    }
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (y < pedestalTopY) continue;
    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < w - 1 ? idx + 1 : -1,
      y > pedestalTopY ? idx - w : -1,
      y < clipBottomY - 1 ? idx + w : -1,
    ];
    for (const n of neighbors) {
      if (n >= 0 && !removed[n] && isPedestal(n)) {
        removed[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  // Pass 3: Keep only the main connected body silhouette (drops stray pedestal specks)
  const visited = new Uint8Array(total);
  const compQueue = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    if (removed[i] || visited[i]) continue;
    let ch = 0;
    let ct = 0;
    visited[i] = 1;
    compQueue[ct++] = i;
    while (ch < ct) {
      const cur = compQueue[ch++];
      const x = cur % w;
      const y = (cur - x) / w;
      if (x > 0 && !removed[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        compQueue[ct++] = cur - 1;
      }
      if (x < w - 1 && !removed[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        compQueue[ct++] = cur + 1;
      }
      if (y > 0 && !removed[cur - w] && !visited[cur - w]) {
        visited[cur - w] = 1;
        compQueue[ct++] = cur - w;
      }
      if (y < h - 1 && !removed[cur + w] && !visited[cur + w]) {
        visited[cur + w] = 1;
        compQueue[ct++] = cur + w;
      }
    }
    if (ct < 180) {
      for (let k = 0; k < ct; k++) {
        removed[compQueue[k]] = 1;
      }
    }
  }

  // Apply removal mask + soft 1px anti-alias defringe
  for (let i = 0; i < total; i++) {
    if (removed[i]) {
      d[i * 4 + 3] = 0;
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (removed[i]) continue;
      const adj =
        (removed[i - 1] ? 1 : 0) +
        (removed[i + 1] ? 1 : 0) +
        (removed[i - w] ? 1 : 0) +
        (removed[i + w] ? 1 : 0);
      if (adj > 0) {
        const p = i * 4;
        const r = d[p];
        const g = d[p + 1];
        const b = d[p + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const lum = (r + g + b) / 3;
        if (adj >= 3 && mx - mn <= 22 && lum > 130 && lum < 214) {
          d[p + 3] = 0;
        } else if (mx - mn <= 16 && lum > 148 && lum < 212) {
          d[p + 3] = Math.round(d[p + 3] * 0.45);
        }
      }
    }
  }

  wctx.putImageData(imgData, 0, 0);
  return work;
}

function processCharacterImage(def: CharacterDef, img: HTMLImageElement): ProcessedSprite {
  let sourceCanvas: HTMLCanvasElement;
  if (def.hasSolidBg) {
    sourceCanvas = removeStudioBackgroundAndPedestal(img);
  } else {
    const targetH = Math.min(460, img.naturalHeight || 460);
    const scale = targetH / (img.naturalHeight || 1);
    const w = Math.max(1, Math.round((img.naturalWidth || 300) * scale));
    const h = Math.max(1, Math.round(targetH));
    sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = w;
    sourceCanvas.height = h;
    const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
    sctx.drawImage(img, 0, 0, w, h);
  }

  // Tightly crop transparent margins so feet sit directly on ledges
  const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  const data = sctx.getImageData(0, 0, sw, sh).data;
  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  let found = false;
  for (let y = 0; y < sh; y++) {
    const row = y * sw;
    for (let x = 0; x < sw; x++) {
      const a = data[(row + x) * 4 + 3];
      if (a > 24) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) {
    return buildFallbackSprite(def);
  }

  const pad = 2;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(sw - 1, maxX + pad);
  maxY = Math.min(sh - 1, maxY + pad);

  const cw = Math.max(1, maxX - minX + 1);
  const ch = Math.max(1, maxY - minY + 1);

  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  const cctx = cropped.getContext('2d')!;
  cctx.drawImage(sourceCanvas, minX, minY, cw, ch, 0, 0, cw, ch);

  const sil = makeSilhouette(cropped, '#111827');

  // Create smaller thumbnail URL for crisp DOM roster cards
  const thumbH = 150;
  const thumbW = Math.max(1, Math.round((cw / ch) * thumbH));
  const thumb = document.createElement('canvas');
  thumb.width = thumbW;
  thumb.height = thumbH;
  thumb.getContext('2d')!.drawImage(cropped, 0, 0, thumbW, thumbH);

  const thumbSil = makeSilhouette(thumb, '#171717');

  return {
    canvas: cropped,
    silhouette: sil,
    thumbUrl: thumb.toDataURL('image/png'),
    silhouetteUrl: thumbSil.toDataURL('image/png'),
    aspect: cw / ch,
  };
}

// ---------------------------------------------------------------------------
// Playful Graffiti Title Logo (Zero External Images)
// ---------------------------------------------------------------------------

function IcyTowerLogo() {
  return (
    <div className="relative flex flex-col items-center select-none pointer-events-none">
      <svg
        viewBox="0 0 460 180"
        className="w-[310px] sm:w-[400px] md:w-[460px] h-auto drop-shadow-[0_10px_0_rgba(0,0,0,0.45)]"
        aria-label="Naughty Family"
      >
        <defs>
          <linearGradient id="icyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="48%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>
          <linearGradient id="towerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="55%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#7e22ce" />
          </linearGradient>
        </defs>

        {/* Teal paint splatter backing inspired by reference */}
        <g opacity="0.92">
          <ellipse cx="230" cy="94" rx="184" ry="56" fill="#0e7490" />
          <ellipse cx="132" cy="68" rx="66" ry="40" fill="#14b8a6" />
          <ellipse cx="326" cy="112" rx="76" ry="36" fill="#0891b2" />
          <circle cx="62" cy="116" r="17" fill="#06b6d4" />
          <circle cx="394" cy="54" r="14" fill="#22d3ee" />
          <circle cx="404" cy="132" r="11" fill="#0e7490" />
          <circle cx="46" cy="56" r="10" fill="#14b8a6" />
          <path d="M118 130 Q114 160 124 164 Q132 160 128 130 Z" fill="#0891b2" />
          <path d="M312 134 Q308 164 318 168 Q326 164 322 134 Z" fill="#14b8a6" />
        </g>

        {/* NAUGHTY row */}
        <g transform="translate(230 70) rotate(-3)">
          <text
            x="0"
            y="0"
            textAnchor="middle"
            fontSize="68"
            fontWeight="900"
            letterSpacing="1"
            stroke="#111827"
            strokeWidth="16"
            strokeLinejoin="round"
            paintOrder="stroke"
            style={{ fontFamily: "'Arial Black', 'Trebuchet MS', system-ui, sans-serif" }}
          >
            NAUGHTY
          </text>
          <text
            x="0"
            y="0"
            textAnchor="middle"
            fontSize="68"
            fontWeight="900"
            letterSpacing="1"
            stroke="#a3e635"
            strokeWidth="8"
            strokeLinejoin="round"
            paintOrder="stroke"
            fill="url(#icyGrad)"
            style={{ fontFamily: "'Arial Black', 'Trebuchet MS', system-ui, sans-serif" }}
          >
            NAUGHTY
          </text>
        </g>

        {/* FAMILY row */}
        <g transform="translate(230 146) rotate(2)">
          <text
            x="0"
            y="0"
            textAnchor="middle"
            fontSize="80"
            fontWeight="900"
            letterSpacing="2"
            stroke="#111827"
            strokeWidth="18"
            strokeLinejoin="round"
            paintOrder="stroke"
            style={{ fontFamily: "'Arial Black', 'Trebuchet MS', system-ui, sans-serif" }}
          >
            FAMILY
          </text>
          <text
            x="0"
            y="0"
            textAnchor="middle"
            fontSize="80"
            fontWeight="900"
            letterSpacing="2"
            stroke="#84cc16"
            strokeWidth="9"
            strokeLinejoin="round"
            paintOrder="stroke"
            fill="url(#towerGrad)"
            style={{ fontFamily: "'Arial Black', 'Trebuchet MS', system-ui, sans-serif" }}
          >
            FAMILY
          </text>
        </g>
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Application Component
// ---------------------------------------------------------------------------

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<RetroAudio>(new RetroAudio());
  const spritesRef = useRef<Record<number, ProcessedSprite>>({});

  // Persistent progression state
  const initialSave = useRef<SaveData>(loadSaveData());
  const [unlockedIds, setUnlockedIds] = useState<number[]>(initialSave.current.unlocked);
  const [selectedCharId, setSelectedCharId] = useState<number>(initialSave.current.selectedId);
  const [bestScore, setBestScore] = useState<number>(initialSave.current.bestScore);
  const [bestFloor, setBestFloor] = useState<number>(initialSave.current.bestFloor);
  const [muted, setMuted] = useState<boolean>(initialSave.current.muted);

  const [thumbs, setThumbs] = useState<Record<number, { color: string; sil: string }>>({});
  const [spritesReady, setSpritesReady] = useState(false);

  const [mode, setMode] = useState<GameMode>('TITLE');
  const [showHelp, setShowHelp] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [unlockBanner, setUnlockBanner] = useState<UnlockBanner | null>(null);
  const [newlyUnlockedRun, setNewlyUnlockedRun] = useState<number[]>([]);

  const [hud, setHud] = useState<HudSnapshot>({
    floor: 0,
    score: 0,
    bestScore: initialSave.current.bestScore,
    bestFloor: initialSave.current.bestFloor,
    comboFloors: 0,
    comboTimer: 0,
    comboLabel: '',
    speedLevel: 1,
    speedProgress: 0,
    bestComboRun: 0,
    isNewBest: false,
  });

  // Refs synced with React state for zero-allocation game loop
  const modeRef = useRef<GameMode>('TITLE');
  const unlockedRef = useRef<Set<number>>(new Set(initialSave.current.unlocked));
  const selectedRef = useRef<number>(initialSave.current.selectedId);
  const bestScoreRef = useRef<number>(initialSave.current.bestScore);
  const bestFloorRef = useRef<number>(initialSave.current.bestFloor);
  const newlyUnlockedRef = useRef<number[]>([]);

  // Input refs
  const inputRef = useRef({
    left: false,
    right: false,
    jumpHeld: false,
    jumpBuffer: 0,
  });

  // Core simulation state ref
  const simRef = useRef({
    time: 0,
    cameraY: 0, // world Y at the top of the visible screen (floor 0 sits near VIEW_H - 96)
    cameraStarted: false,
    cameraSpeed: 48,
    speedLevel: 1,
    speedTimer: 0,
    shakeTime: 0,
    shakeMag: 0,
    // Player
    px: SHAFT_W / 2,
    py: 0, // foot Y in world coordinates (0 = ground floor, negative = higher!)
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    groundFloor: 0,
    coyoteTimer: 0,
    scaleX: 1,
    scaleY: 1,
    vScaleX: 0,
    vScaleY: 0,
    tilt: 0,
    spinAngle: 0,
    spinActive: false,
    spinDir: 1,
    jumpPower: 0,
    wallBounceFlashLeft: 0,
    wallBounceFlashRight: 0,
    swapPopTimer: 0,
    // Scoring & progression
    highestFloor: 0,
    lastMilestoneFloor: 0,
    comboBonusTotal: 0,
    score: 0,
    comboFloors: 0,
    comboTimer: 0,
    comboStartFloor: 0,
    comboLastLandFloor: 0,
    bestComboRun: 0,
    isNewBest: false,
    // Entities
    ledges: [] as Ledge[],
    maxGeneratedFloor: -1,
    particles: [] as Particle[],
    popups: [] as FloatingText[],
    afterImages: [] as AfterImage[],
    afterImageTimer: 0,
    motes: [] as BgMote[],
    bannerDismissAt: 0,
    lastHudEmit: 0,
    gameOverTriggeredAt: 0,
  });

  // Keep audio muted flag synced
  useEffect(() => {
    audioRef.current.muted = muted;
  }, [muted]);

  // Detect touch device for comfortable mobile arcade buttons
  useEffect(() => {
    const check = () => {
      const hasTouch =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches ||
        window.innerWidth < 1024;
      setIsTouchDevice(hasTouch);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Helper to persist save data
  const persist = useCallback(
    (patch?: Partial<SaveData>) => {
      const data: SaveData = {
        unlocked: Array.from(unlockedRef.current).sort((a, b) => a - b),
        selectedId: selectedRef.current,
        bestScore: bestScoreRef.current,
        bestFloor: bestFloorRef.current,
        muted: audioRef.current.muted,
        ...patch,
      };
      writeSaveData(data);
    },
    []
  );

  // Load & cleanly cut out all 4 character images on mount
  useEffect(() => {
    let cancelled = false;

    // Seed immediate fallbacks so game is playable instantaneously
    const initialThumbs: Record<number, { color: string; sil: string }> = {};
    for (const def of CHARACTERS) {
      const fb = buildFallbackSprite(def);
      spritesRef.current[def.id] = fb;
      initialThumbs[def.id] = { color: fb.thumbUrl, sil: fb.silhouetteUrl };
    }
    setThumbs(initialThumbs);

    let loadedCount = 0;
    for (const def of CHARACTERS) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (cancelled) return;
        try {
          const processed = processCharacterImage(def, img);
          spritesRef.current[def.id] = processed;
          setThumbs((prev) => ({
            ...prev,
            [def.id]: { color: processed.thumbUrl, sil: processed.silhouetteUrl },
          }));
        } catch {
          // Keep fallback sprite if canvas processing ever throws
        }
        loadedCount++;
        if (loadedCount === CHARACTERS.length) {
          setSpritesReady(true);
        }
      };
      img.onerror = () => {
        if (cancelled) return;
        loadedCount++;
        if (loadedCount === CHARACTERS.length) {
          setSpritesReady(true);
        }
      };
      img.src = def.src;
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize decorative drifting motes
  const initMotes = useCallback(() => {
    const motes: BgMote[] = [];
    for (let i = 0; i < 34; i++) {
      motes.push({
        x: Math.random() * SHAFT_W,
        y: Math.random() * VIEW_H,
        r: 1.5 + Math.random() * 2.8,
        speed: 14 + Math.random() * 26,
        drift: 10 + Math.random() * 20,
        phase: Math.random() * Math.PI * 2,
      });
    }
    simRef.current.motes = motes;
  }, []);

  // Generate ledges cleanly up to targetFloor
  const generateLedgesUpTo = useCallback((targetFloor: number) => {
    const sim = simRef.current;
    while (sim.maxGeneratedFloor < targetFloor) {
      const f = sim.maxGeneratedFloor + 1;
      const y = -f * FLOOR_GAP;

      if (f === 0 || f % 10 === 0) {
        let style: Ledge['style'] = 'wood';
        if (f >= 100) style = 'gold';
        else if (f >= 60) style = 'steel';
        else if (f >= 10) style = 'ice';
        sim.ledges.push({
          floor: f,
          x: 0,
          y,
          w: SHAFT_W,
          h: LEDGE_H + 4,
          isMilestone: f > 0,
          style,
          crackSeed: f * 17.3,
        });
      } else {
        let minW = 190;
        let maxW = 240;
        if (f >= 100) {
          minW = 98;
          maxW = 140;
        } else if (f >= 60) {
          minW = 114;
          maxW = 160;
        } else if (f >= 30) {
          minW = 134;
          maxW = 185;
        } else if (f >= 10) {
          minW = 160;
          maxW = 215;
        }
        const w = Math.round(minW + Math.random() * (maxW - minW));
        const prev = sim.ledges[sim.ledges.length - 1];
        const prevCenter = prev ? prev.x + prev.w / 2 : SHAFT_W / 2;

        // Guarantee comfortable reachability across the shaft with lively left-right variety
        const maxX = SHAFT_W - w - 10;
        let x = 10 + Math.random() * Math.max(0, maxX - 10);
        if (prev && prev.w < SHAFT_W) {
          const swingLeft = prevCenter > SHAFT_W * 0.52;
          if (swingLeft) {
            x = 12 + Math.random() * Math.max(10, Math.min(maxX - 12, SHAFT_W * 0.45));
          } else {
            const minRight = Math.min(maxX - 10, SHAFT_W * 0.35);
            x = minRight + Math.random() * Math.max(10, maxX - minRight);
          }
          // Guarantee horizontal gap is never impossible
          const candCenter = x + w / 2;
          if (Math.abs(candCenter - prevCenter) > 290) {
            x = clamp(prevCenter + (candCenter > prevCenter ? 220 : -220) - w / 2, 10, maxX);
          }
        }

        let style: Ledge['style'] = 'wood';
        if (f >= 100) style = 'gold';
        else if (f >= 60) style = 'steel';
        else if (f >= 10) style = 'ice';

        sim.ledges.push({
          floor: f,
          x: Math.round(x),
          y,
          w,
          h: LEDGE_H,
          isMilestone: false,
          style,
          crackSeed: f * 31.7 + x * 0.1,
        });
      }

      sim.maxGeneratedFloor = f;
    }
  }, []);

  const spawnBurst = useCallback(
    (
      x: number,
      y: number,
      count: number,
      colors: string[],
      speedMin: number,
      speedMax: number,
      shape: Particle['shape'] = 'circle',
      gravity = 520
    ) => {
      const sim = simRef.current;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        sim.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (shape === 'confetti' ? 240 : 60),
          size: shape === 'confetti' ? 5 + Math.random() * 5 : 3 + Math.random() * 4.5,
          color: colors[i % colors.length],
          alpha: 1,
          life: 0,
          maxLife: shape === 'confetti' ? 1.1 + Math.random() * 0.7 : 0.35 + Math.random() * 0.35,
          gravity,
          shape,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 14,
        });
      }
    },
    []
  );

  const spawnPopup = useCallback(
    (x: number, y: number, text: string, color: string, size = 28, subText?: string) => {
      simRef.current.popups.push({
        x: clamp(x, 76, SHAFT_W - 76),
        y,
        vy: -78,
        text,
        subText,
        color,
        stroke: '#111827',
        size,
        life: 0,
        maxLife: 1.05,
        scale: 1.25,
      });
    },
    []
  );

  const triggerUnlockCheck = useCallback(
    (floor: number, score: number) => {
      for (const def of CHARACTERS) {
        if (unlockedRef.current.has(def.id)) continue;
        const byFloor = floor >= def.unlockFloor;
        const byScore = score >= def.unlockScore;
        if (byFloor || byScore) {
          unlockedRef.current.add(def.id);
          const nextArr = Array.from(unlockedRef.current).sort((a, b) => a - b);
          setUnlockedIds(nextArr);
          newlyUnlockedRef.current = [...newlyUnlockedRef.current, def.id];
          setNewlyUnlockedRun(newlyUnlockedRef.current);
          persist({ unlocked: nextArr });

          const reason = byFloor
            ? `Reached Floor ${def.unlockFloor}`
            : `Scored ${def.unlockScore.toLocaleString()}`;
          const expires = performance.now() + 8000;
          simRef.current.bannerDismissAt = expires;
          setUnlockBanner({ charId: def.id, reason, expiresAt: expires });

          audioRef.current.playUnlockFanfare();
          spawnBurst(
            simRef.current.px,
            simRef.current.py - 68,
            34,
            ['#fde047', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'],
            110,
            360,
            'confetti',
            440
          );
          spawnPopup(
            SHAFT_W / 2,
            simRef.current.cameraY + 180,
            `UNLOCKED!`,
            '#fde047',
            34,
            def.name
          );
          simRef.current.shakeTime = Math.max(simRef.current.shakeTime, 0.2);
          simRef.current.shakeMag = Math.max(simRef.current.shakeMag, 5);
        }
      }
    },
    [persist, spawnBurst, spawnPopup]
  );

  const resetWorld = useCallback(() => {
    const sim = simRef.current;
    sim.time = 0;
    sim.cameraY = -VIEW_H + 92; // floor 0 sits 92px above bottom edge
    sim.cameraStarted = false;
    sim.cameraSpeed = 48;
    sim.speedLevel = 1;
    sim.speedTimer = 0;
    sim.shakeTime = 0;
    sim.shakeMag = 0;

    sim.px = SHAFT_W / 2;
    sim.py = 0;
    sim.vx = 0;
    sim.vy = 0;
    sim.facing = 1;
    sim.grounded = true;
    sim.groundFloor = 0;
    sim.coyoteTimer = COYOTE_TIME;
    sim.scaleX = 1;
    sim.scaleY = 1;
    sim.vScaleX = 0;
    sim.vScaleY = 0;
    sim.tilt = 0;
    sim.spinAngle = 0;
    sim.spinActive = false;
    sim.jumpPower = 0;
    sim.wallBounceFlashLeft = 0;
    sim.wallBounceFlashRight = 0;
    sim.swapPopTimer = 0;

    sim.highestFloor = 0;
    sim.lastMilestoneFloor = 0;
    sim.comboBonusTotal = 0;
    sim.score = 0;
    sim.comboFloors = 0;
    sim.comboTimer = 0;
    sim.comboStartFloor = 0;
    sim.comboLastLandFloor = 0;
    sim.bestComboRun = 0;
    sim.isNewBest = false;

    sim.ledges = [];
    sim.maxGeneratedFloor = -1;
    sim.particles = [];
    sim.popups = [];
    sim.afterImages = [];
    sim.afterImageTimer = 0;
    sim.lastHudEmit = 0;
    sim.gameOverTriggeredAt = 0;

    inputRef.current.jumpBuffer = 0;
    newlyUnlockedRef.current = [];
    setNewlyUnlockedRun([]);
    setUnlockBanner(null);

    generateLedgesUpTo(45);
    initMotes();

    setHud({
      floor: 0,
      score: 0,
      bestScore: bestScoreRef.current,
      bestFloor: bestFloorRef.current,
      comboFloors: 0,
      comboTimer: 0,
      comboLabel: '',
      speedLevel: 1,
      speedProgress: 0,
      bestComboRun: 0,
      isNewBest: false,
    });
  }, [generateLedgesUpTo, initMotes]);

  // Initialize starting world on mount
  useEffect(() => {
    resetWorld();
  }, [resetWorld]);

  const startGame = useCallback(() => {
    audioRef.current.unlock();
    audioRef.current.playClick();
    setShowHelp(false);
    resetWorld();
    modeRef.current = 'PLAYING';
    setMode('PLAYING');
  }, [resetWorld]);

  const togglePause = useCallback(() => {
    if (modeRef.current === 'PLAYING') {
      modeRef.current = 'PAUSED';
      setMode('PAUSED');
      audioRef.current.playClick();
    } else if (modeRef.current === 'PAUSED') {
      modeRef.current = 'PLAYING';
      setMode('PLAYING');
      audioRef.current.playClick();
    }
  }, []);

  const returnToTitle = useCallback(() => {
    audioRef.current.playClick();
    resetWorld();
    modeRef.current = 'TITLE';
    setMode('TITLE');
  }, [resetWorld]);

  const selectCharacter = useCallback(
    (charId: number, dismissBanner = false) => {
      if (!unlockedRef.current.has(charId)) return;
      audioRef.current.unlock();
      audioRef.current.playEquip();
      selectedRef.current = charId;
      setSelectedCharId(charId);
      persist({ selectedId: charId });

      // Joyful puff burst when switching mid-run or on title
      const sim = simRef.current;
      sim.swapPopTimer = 0.28;
      sim.scaleX = 1.24;
      sim.scaleY = 0.78;
      spawnBurst(
        sim.px,
        sim.py - 68,
        16,
        [CHARACTERS[charId].accent, '#fef08a', '#ffffff'],
        70,
        240,
        'star',
        260
      );

      if (dismissBanner) {
        setUnlockBanner(null);
      }
    },
    [persist, spawnBurst]
  );

  const toggleMute = useCallback(() => {
    audioRef.current.unlock();
    const next = !audioRef.current.muted;
    audioRef.current.muted = next;
    setMuted(next);
    persist({ muted: next });
    if (!next) audioRef.current.playClick();
  }, [persist]);

  // ---------------------------------------------------------------------------
  // Keyboard Controls
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      audioRef.current.unlock();

      if (code === 'ArrowLeft' || code === 'KeyA') inputRef.current.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') inputRef.current.right = true;

      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        if (!e.repeat) {
          if (modeRef.current === 'TITLE') {
            startGame();
            return;
          }
          if (modeRef.current === 'GAME_OVER') {
            if (performance.now() - simRef.current.gameOverTriggeredAt > 350) {
              startGame();
            }
            return;
          }
          inputRef.current.jumpBuffer = JUMP_BUFFER;
        }
        inputRef.current.jumpHeld = true;
      }

      if (code === 'Enter' && !e.repeat) {
        if (modeRef.current === 'TITLE') startGame();
        else if (modeRef.current === 'GAME_OVER') startGame();
        else if (modeRef.current === 'PAUSED') togglePause();
      }

      if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
        if (modeRef.current === 'PLAYING' || modeRef.current === 'PAUSED') {
          togglePause();
        }
      }

      if (code === 'KeyM' && !e.repeat) {
        toggleMute();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') inputRef.current.left = false;
      if (code === 'ArrowRight' || code === 'KeyD') inputRef.current.right = false;
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        inputRef.current.jumpHeld = false;
      }
    };

    const onBlur = () => {
      inputRef.current.left = false;
      inputRef.current.right = false;
      inputRef.current.jumpHeld = false;
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [startGame, toggleMute, togglePause]);

  // ---------------------------------------------------------------------------
  // Main Fixed-Delta Canvas 2D Game Loop & Renderer
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const bankCombo = (sim: typeof simRef.current) => {
      if (sim.comboFloors >= 2) {
        const bonus = sim.comboFloors * sim.comboFloors * 15;
        sim.comboBonusTotal += bonus;
        sim.score = Math.max(sim.score, sim.highestFloor * 100 + sim.comboBonusTotal);
        if (sim.score > bestScoreRef.current) {
          bestScoreRef.current = sim.score;
          sim.isNewBest = true;
          persist({ bestScore: bestScoreRef.current });
        }
        const info = getComboTitle(sim.comboFloors);
        spawnPopup(
          sim.px,
          sim.py - 146,
          `+${bonus.toLocaleString()}`,
          info.color,
          26,
          `${sim.comboFloors}F COMBO`
        );
        spawnBurst(
          sim.px,
          sim.py - 68,
          14,
          [info.color, '#ffffff', '#fde047'],
          80,
          240,
          'star',
          320
        );
        audioRef.current.playComboBank();
        triggerUnlockCheck(sim.highestFloor, sim.score);
      }
      sim.comboFloors = 0;
      sim.comboTimer = 0;
    };

    const drawBrickColumn = (
      x: number,
      yStart: number,
      width: number,
      height: number,
      camY: number,
      theme: ThemeDef,
      innerEdgeRight: boolean,
      flashAmt: number
    ) => {
      const brickH = 32;
      const startRow = Math.floor(camY / brickH) - 1;
      const endRow = Math.ceil((camY + height) / brickH) + 1;

      ctx.fillStyle = theme.mortar;
      ctx.fillRect(x, yStart, width, height);

      for (let row = startRow; row <= endRow; row++) {
        const wy = row * brickH;
        const sy = wy - camY;
        const offset = (row & 1) === 0 ? 0 : width * 0.42;
        const brickW = width - 4;
        const colColor = (row & 1) === 0 ? theme.brickA : theme.brickB;

        const drawOneBrick = (bx: number, bw: number) => {
          const cx = Math.max(x + 2, bx);
          const right = Math.min(x + width - 2, bx + bw);
          if (right <= cx) return;
          ctx.fillStyle = colColor;
          ctx.beginPath();
          ctx.roundRect(cx, sy + 2, right - cx, brickH - 4, 4);
          ctx.fill();

          // Top chamfer highlight
          ctx.fillStyle = theme.brickHighlight;
          ctx.globalAlpha = 0.28;
          ctx.fillRect(cx + 3, sy + 3, Math.max(0, right - cx - 6), 4);
          ctx.globalAlpha = 1;

          // Subtle crack line on occasional bricks
          if (((row * 13 + Math.round(cx)) & 7) === 0 && right - cx > 18) {
            ctx.strokeStyle = 'rgba(0,0,0,0.28)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(cx + 10, sy + 6);
            ctx.lineTo(cx + 15, sy + 14);
            ctx.lineTo(cx + 12, sy + 22);
            ctx.stroke();
          }
        };

        if (offset === 0) {
          drawOneBrick(x + 2, brickW);
        } else {
          drawOneBrick(x + 2 - offset, brickW);
          drawOneBrick(x + 2 + brickW - offset + 4, brickW);
        }
      }

      // Inner edge bevel shadow + bounce impact flash
      const edgeX = innerEdgeRight ? x + width : x;
      const grad = ctx.createLinearGradient(
        innerEdgeRight ? edgeX - 12 : edgeX,
        0,
        innerEdgeRight ? edgeX : edgeX + 12,
        0
      );
      grad.addColorStop(0, innerEdgeRight ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.52)');
      grad.addColorStop(1, innerEdgeRight ? 'rgba(0,0,0,0.52)' : 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(innerEdgeRight ? edgeX - 12 : edgeX, yStart, 12, height);

      if (flashAmt > 0.01) {
        ctx.fillStyle = `rgba(254, 240, 138, ${flashAmt * 0.55})`;
        ctx.fillRect(innerEdgeRight ? edgeX - 10 : edgeX, yStart, 10, height);
      }
    };

    const drawLedge = (ledge: Ledge, screenY: number) => {
      const { x, w, h, floor, isMilestone, style } = ledge;

      // Drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.roundRect(x + 3, screenY + 5, w, h, 7);
      ctx.fill();

      if (style === 'ice') {
        // Icy frosted stone block
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(x, screenY + 4, w, h - 4, 6);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top glossy snow/ice cap
        const iceGrad = ctx.createLinearGradient(0, screenY, 0, screenY + 11);
        iceGrad.addColorStop(0, '#f0f9ff');
        iceGrad.addColorStop(0.55, '#bae6fd');
        iceGrad.addColorStop(1, '#38bdf8');
        ctx.fillStyle = iceGrad;
        ctx.beginPath();
        ctx.roundRect(x - 1, screenY, w + 2, 11, [7, 7, 3, 3]);
        ctx.fill();

        // Little hanging icicles along bottom
        ctx.fillStyle = '#7dd3fc';
        for (let ix = x + 14; ix < x + w - 14; ix += 28) {
          const drop = 5 + ((Math.floor(ix + ledge.crackSeed) % 5) * 1.4);
          ctx.beginPath();
          ctx.moveTo(ix - 4, screenY + 10);
          ctx.lineTo(ix + 4, screenY + 10);
          ctx.lineTo(ix, screenY + 10 + drop);
          ctx.closePath();
          ctx.fill();
        }
      } else if (style === 'steel') {
        const sGrad = ctx.createLinearGradient(0, screenY, 0, screenY + h);
        sGrad.addColorStop(0, '#94a3b8');
        sGrad.addColorStop(0.45, '#475569');
        sGrad.addColorStop(1, '#1e293b');
        ctx.fillStyle = sGrad;
        ctx.beginPath();
        ctx.roundRect(x, screenY, w, h, 5);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Neon teal top strip
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(x + 6, screenY + 2, w - 12, 3);
        // Rivets
        ctx.fillStyle = '#cbd5e1';
        for (let rx = x + 12; rx < x + w - 8; rx += 26) {
          ctx.beginPath();
          ctx.arc(rx, screenY + h * 0.62, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'gold') {
        const gGrad = ctx.createLinearGradient(0, screenY, 0, screenY + h);
        gGrad.addColorStop(0, '#fef08a');
        gGrad.addColorStop(0.45, '#eab308');
        gGrad.addColorStop(1, '#854d0e');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.roundRect(x, screenY, w, h, 6);
        ctx.fill();
        ctx.strokeStyle = '#422006';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(x + 8, screenY + 3, w - 16, 4);
      } else {
        // Warm mossy/wood plank block (Floors 0–9)
        const wGrad = ctx.createLinearGradient(0, screenY, 0, screenY + h);
        wGrad.addColorStop(0, '#d97706');
        wGrad.addColorStop(0.5, '#b45309');
        wGrad.addColorStop(1, '#78350f');
        ctx.fillStyle = wGrad;
        ctx.beginPath();
        ctx.roundRect(x, screenY, w, h, 6);
        ctx.fill();
        ctx.strokeStyle = '#271204';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top mossy/cream edge
        ctx.fillStyle = '#a3e635';
        ctx.beginPath();
        ctx.roundRect(x + 1, screenY, w - 2, 7, [6, 6, 2, 2]);
        ctx.fill();
        ctx.fillStyle = '#d9f99d';
        ctx.fillRect(x + 8, screenY + 1, Math.max(0, w - 16), 2);
      }

      // Milestone floor plaque (every 10, 50, 100 floors!)
      if (isMilestone) {
        const isGrand = floor % 50 === 0;
        const badgeW = isGrand ? 96 : 64;
        const badgeH = isGrand ? 30 : 24;
        const bx = SHAFT_W / 2 - badgeW / 2;
        const by = screenY - (badgeH - h) / 2 + 1;

        ctx.fillStyle = isGrand ? '#facc15' : '#f7f1de';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, badgeW, badgeH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#111827';
        ctx.font = `900 ${isGrand ? 16 : 13}px "Arial Black", "Trebuchet MS", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isGrand ? `FLOOR ${floor}` : `${floor}`, SHAFT_W / 2, by + badgeH / 2 + 1);
      } else if (floor === 0) {
        ctx.fillStyle = 'rgba(254, 249, 195, 0.78)';
        ctx.font = '800 11px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('START', SHAFT_W / 2, screenY + h * 0.6);
      }
    };

    const drawCharacter = (
      x: number,
      footY: number,
      charId: number,
      facing: number,
      scaleX: number,
      scaleY: number,
      rotation: number,
      alpha: number
    ) => {
      const sprite = spritesRef.current[charId];
      if (!sprite) return;
      const def = CHARACTERS[charId] || CHARACTERS[0];
      const drawH = PLAYER_BASE_H * def.heightRatio;
      const drawW = drawH * sprite.aspect;

      ctx.save();
      ctx.globalAlpha = alpha;
      // Anchor smoothly at bottom-center (feet) for crisp squash-and-stretch
      ctx.translate(x, footY);
      if (rotation !== 0) {
        // Rotate around torso center when doing spinning super-jump
        ctx.translate(0, -drawH * 0.48);
        ctx.rotate(rotation);
        ctx.translate(0, drawH * 0.48);
      }
      ctx.scale(facing * scaleX, scaleY);
      ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);
      ctx.restore();
    };

    const stepSimulation = (dt: number) => {
      const sim = simRef.current;
      sim.time += dt;

      // Auto-dismiss unlock banner
      if (sim.bannerDismissAt > 0 && performance.now() > sim.bannerDismissAt) {
        sim.bannerDismissAt = 0;
        setUnlockBanner(null);
      }

      // Always drift background motes softly
      for (const m of sim.motes) {
        m.y += m.speed * dt;
        m.x += Math.sin(sim.time * 1.1 + m.phase) * m.drift * dt;
        if (m.y > VIEW_H + 10) {
          m.y = -10;
          m.x = Math.random() * SHAFT_W;
        }
        if (m.x < -10) m.x = SHAFT_W + 10;
        if (m.x > SHAFT_W + 10) m.x = -10;
      }

      // Screen micro-shake decay
      if (sim.shakeTime > 0) sim.shakeTime = Math.max(0, sim.shakeTime - dt);
      if (sim.wallBounceFlashLeft > 0) sim.wallBounceFlashLeft = Math.max(0, sim.wallBounceFlashLeft - dt * 4);
      if (sim.wallBounceFlashRight > 0) sim.wallBounceFlashRight = Math.max(0, sim.wallBounceFlashRight - dt * 4);
      if (sim.swapPopTimer > 0) sim.swapPopTimer = Math.max(0, sim.swapPopTimer - dt);

      // Spring-damp squash-and-stretch back to (1,1)
      const springK = 220;
      const damp = 18;
      sim.vScaleX += ((1 - sim.scaleX) * springK - sim.vScaleX * damp) * dt;
      sim.vScaleY += ((1 - sim.scaleY) * springK - sim.vScaleY * damp) * dt;
      sim.scaleX = clamp(sim.scaleX + sim.vScaleX * dt, 0.55, 1.5);
      sim.scaleY = clamp(sim.scaleY + sim.vScaleY * dt, 0.55, 1.5);

      // On Title screen, gentle idle bounce animation!
      if (modeRef.current === 'TITLE') {
        const idleHop = Math.abs(Math.sin(sim.time * 3.1));
        sim.py = -idleHop * 14;
        sim.scaleY = 1 + idleHop * 0.05;
        sim.scaleX = 1 / sim.scaleY;
        sim.facing = Math.sin(sim.time * 0.65) >= 0 ? 1 : -1;
        sim.tilt = Math.sin(sim.time * 2.2) * 0.04;
        return;
      }

      if (modeRef.current !== 'PLAYING') {
        // Still fade particles gracefully on Game Over
        if (modeRef.current === 'GAME_OVER') {
          for (let i = sim.particles.length - 1; i >= 0; i--) {
            const p = sim.particles[i];
            p.life += dt;
            if (p.life >= p.maxLife) {
              sim.particles.splice(i, 1);
              continue;
            }
            p.vy += p.gravity * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.vRot * dt;
            p.alpha = 1 - p.life / p.maxLife;
          }
        }
        return;
      }

      // ----------------- Active Gameplay Physics -----------------
      const inp = inputRef.current;
      if (inp.jumpBuffer > 0) inp.jumpBuffer = Math.max(0, inp.jumpBuffer - dt);
      if (sim.coyoteTimer > 0) sim.coyoteTimer = Math.max(0, sim.coyoteTimer - dt);

      // Horizontal acceleration & friction
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (dir !== 0) {
        const accel = sim.grounded ? MOVE_ACCEL_GROUND : MOVE_ACCEL_AIR;
        // Snappier turnaround boost when reversing momentum
        const reversing = sim.vx !== 0 && Math.sign(sim.vx) !== dir;
        sim.vx += dir * accel * (reversing ? 1.45 : 1) * dt;
        sim.facing = dir;
        if (sim.grounded && reversing && Math.abs(sim.vx) > 200 && Math.random() < 0.45) {
          sim.particles.push({
            x: sim.px - dir * 10,
            y: sim.py - 2,
            vx: -dir * (30 + Math.random() * 40),
            vy: -20 - Math.random() * 30,
            size: 4 + Math.random() * 3,
            color: 'rgba(255,255,255,0.65)',
            alpha: 0.85,
            life: 0,
            maxLife: 0.25,
            gravity: 60,
            shape: 'circle',
            rot: 0,
            vRot: 0,
          });
        }
      } else {
        const drag = sim.grounded ? GROUND_FRICTION : AIR_DRAG;
        if (Math.abs(sim.vx) <= drag * dt) sim.vx = 0;
        else sim.vx -= Math.sign(sim.vx) * drag * dt;
      }
      sim.vx = clamp(sim.vx, -MAX_WALL_VX, MAX_WALL_VX);
      // Soft cap regular running without wall boost
      if (Math.abs(sim.vx) > MAX_RUN_SPEED && sim.grounded) {
        sim.vx -= Math.sign(sim.vx) * 520 * dt;
      }

      // Execute jump if buffered and grounded/coyote
      if (inp.jumpBuffer > 0 && (sim.grounded || sim.coyoteTimer > 0)) {
        const speedRatio = clamp(Math.abs(sim.vx) / MAX_RUN_SPEED, 0, 1);
        sim.jumpPower = speedRatio;
        sim.vy = BASE_JUMP_VEL - Math.abs(sim.vx) * SPEED_JUMP_BONUS;
        sim.grounded = false;
        sim.coyoteTimer = 0;
        inp.jumpBuffer = 0;

        // Tall stretch on jump launch!
        sim.scaleX = 0.76 - speedRatio * 0.06;
        sim.scaleY = 1.3 + speedRatio * 0.08;
        sim.vScaleX = 0;
        sim.vScaleY = 0;

        // Spinning 360° flip on high-speed super jumps!
        if (speedRatio >= 0.72) {
          sim.spinActive = true;
          sim.spinDir = sim.vx >= 0 ? 1 : -1;
          sim.spinAngle = 0;
          audioRef.current.playSpin360();
        } else {
          sim.spinActive = false;
          sim.spinAngle = 0;
        }

        // Launch dust
        spawnBurst(
          sim.px,
          sim.py,
          speedRatio > 0.65 ? 10 : 5,
          speedRatio > 0.65 ? ['#fef08a', '#ffffff', '#bae6fd'] : ['#e5e7eb', '#cbd5e1'],
          35,
          120 + speedRatio * 70,
          'circle',
          220
        );
        audioRef.current.playJump(speedRatio);
      }

      // Integrate vertical motion & gravity
      const prevY = sim.py;
      sim.vy = Math.min(MAX_FALL, sim.vy + GRAVITY * dt);
      // Slight fast-fall stretch when plummeting
      if (!sim.grounded && sim.vy > 320 && !sim.spinActive) {
        sim.scaleX = clamp(sim.scaleX + (0.9 - sim.scaleX) * 8 * dt, 0.7, 1.3);
        sim.scaleY = clamp(sim.scaleY + (1.12 - sim.scaleY) * 8 * dt, 0.7, 1.3);
      }

      sim.px += sim.vx * dt;
      sim.py += sim.vy * dt;

      // Spin flip animation in mid-air super jump
      if (sim.spinActive) {
        sim.spinAngle += sim.spinDir * dt * 11.5;
        if (Math.abs(sim.spinAngle) >= Math.PI * 2) {
          sim.spinAngle = 0;
          sim.spinActive = false;
          audioRef.current.playSpinComplete();
          spawnBurst(sim.px, sim.py - 68, 8, ['#fde047', '#38bdf8', '#ffffff'], 55, 165, 'star', 180);
        }
      }

      // Lean tilt based on horizontal speed
      const targetTilt = clamp(sim.vx / MAX_RUN_SPEED, -1.1, 1.1) * 0.14;
      sim.tilt += (targetTilt - sim.tilt) * Math.min(1, dt * 14);

      // Wall bounce off left / right brick tower walls!
      const halfW = PLAYER_HIT_W / 2;
      if (sim.px - halfW < 0) {
        sim.px = halfW;
        if (sim.vx < -90) {
          const hitSpeed = Math.abs(sim.vx);
          const boosted = clamp(Math.max(hitSpeed * WALL_BOUNCE_BOOST, WALL_BOUNCE_MIN_VX), WALL_BOUNCE_MIN_VX, MAX_WALL_VX);
          sim.vx = boosted;
          sim.facing = 1;
          sim.wallBounceFlashLeft = 1;
          sim.scaleX = 0.72;
          sim.scaleY = 1.28;
          sim.vScaleX = 0;
          sim.vScaleY = 0;
          if (!sim.grounded) {
            if (sim.vy < 180 || inp.jumpHeld || inp.jumpBuffer > 0) {
              sim.vy = Math.min(sim.vy - 95, BASE_JUMP_VEL + WALL_BOUNCE_VY_EXTRA * (boosted / MAX_WALL_VX));
              sim.spinActive = true;
              sim.spinDir = 1;
              sim.spinAngle = 0;
              inp.jumpBuffer = 0;
              audioRef.current.playSpin360();
            }
          }
          spawnBurst(4, sim.py - 40, 11, ['#fde047', '#f59e0b', '#d6d3d1'], 70, 220, 'square', 460);
          sim.shakeTime = Math.max(sim.shakeTime, 0.08);
          sim.shakeMag = Math.max(sim.shakeMag, 3.5);
          audioRef.current.playWallBounce(boosted / MAX_WALL_VX);
        } else {
          sim.vx = 0;
        }
      } else if (sim.px + halfW > SHAFT_W) {
        sim.px = SHAFT_W - halfW;
        if (sim.vx > 90) {
          const hitSpeed = Math.abs(sim.vx);
          const boosted = clamp(Math.max(hitSpeed * WALL_BOUNCE_BOOST, WALL_BOUNCE_MIN_VX), WALL_BOUNCE_MIN_VX, MAX_WALL_VX);
          sim.vx = -boosted;
          sim.facing = -1;
          sim.wallBounceFlashRight = 1;
          sim.scaleX = 0.72;
          sim.scaleY = 1.28;
          sim.vScaleX = 0;
          sim.vScaleY = 0;
          if (!sim.grounded) {
            if (sim.vy < 180 || inp.jumpHeld || inp.jumpBuffer > 0) {
              sim.vy = Math.min(sim.vy - 95, BASE_JUMP_VEL + WALL_BOUNCE_VY_EXTRA * (boosted / MAX_WALL_VX));
              sim.spinActive = true;
              sim.spinDir = -1;
              sim.spinAngle = 0;
              inp.jumpBuffer = 0;
              audioRef.current.playSpin360();
            }
          }
          spawnBurst(SHAFT_W - 4, sim.py - 40, 11, ['#fde047', '#f59e0b', '#d6d3d1'], 70, 220, 'square', 460);
          sim.shakeTime = Math.max(sim.shakeTime, 0.08);
          sim.shakeMag = Math.max(sim.shakeMag, 3.5);
          audioRef.current.playWallBounce(boosted / MAX_WALL_VX);
        } else {
          sim.vx = 0;
        }
      }

      // Swept one-way ledge landing check
      let landed = false;
      if (sim.vy >= 0) {
        const footLeft = sim.px - halfW + 4;
        const footRight = sim.px + halfW - 4;
        for (const ledge of sim.ledges) {
          if (ledge.y < prevY - 12 || ledge.y > sim.py + 6) continue;
          if (footRight >= ledge.x && footLeft <= ledge.x + ledge.w) {
            const wasAirborne = !sim.grounded;
            const impactSpeed = sim.vy;
            sim.py = ledge.y;
            sim.vy = 0;
            sim.grounded = true;
            sim.coyoteTimer = COYOTE_TIME;
            sim.spinActive = false;
            sim.spinAngle = 0;
            landed = true;

            if (wasAirborne) {
              const squash = clamp(impactSpeed / 920, 0.14, 0.34);
              sim.scaleX = 1 + squash;
              sim.scaleY = 1 - squash * 0.85;
              sim.vScaleX = 0;
              sim.vScaleY = 0;
              audioRef.current.playLand(impactSpeed < 550);

              if (impactSpeed > 420) {
                spawnBurst(sim.px, sim.py, 6, ['#e2e8f0', '#94a3b8'], 40, 120, 'circle', 280);
              }

              const floorDiff = ledge.floor - sim.groundFloor;

              // Update Combo tracking (classic Icy Tower rules!)
              if (floorDiff >= 2) {
                if (sim.comboFloors === 0) {
                  sim.comboStartFloor = sim.groundFloor;
                }
                sim.comboFloors = ledge.floor - sim.comboStartFloor;
                sim.comboTimer = COMBO_DURATION;
                sim.comboLastLandFloor = ledge.floor;
                if (sim.comboFloors > sim.bestComboRun) {
                  sim.bestComboRun = sim.comboFloors;
                }
                const info = getComboTitle(sim.comboFloors);
                spawnPopup(
                  sim.px,
                  sim.py - 128,
                  info.label,
                  info.color,
                  clamp(24 + sim.comboFloors * 1.1, 24, 42),
                  `${sim.comboFloors} FLOORS!`
                );
                audioRef.current.playComboTick(sim.comboFloors);
                if (sim.comboFloors >= 6) {
                  sim.shakeTime = Math.max(sim.shakeTime, 0.1);
                  sim.shakeMag = Math.max(sim.shakeMag, 4);
                }
              } else if (sim.comboFloors >= 2 && floorDiff < 0) {
                // Dropped lower during an active combo -> bank earned combo!
                bankCombo(sim);
              } else if (sim.comboFloors >= 2 && floorDiff === 1 && sim.comboTimer > 0) {
                // Climbing 1 floor keeps timer ticking; dropping/stalling banks when timer expires
                sim.comboTimer = Math.max(0.2, sim.comboTimer - 0.6);
              }

              // Floor milestones (10, 50, 100...)
              if (ledge.floor > sim.highestFloor) {
                const prevHigh = sim.highestFloor;
                sim.highestFloor = ledge.floor;
                sim.score = Math.max(sim.score, sim.highestFloor * 100 + sim.comboBonusTotal);

                if (sim.highestFloor > bestFloorRef.current) {
                  bestFloorRef.current = sim.highestFloor;
                  sim.isNewBest = true;
                  persist({ bestFloor: bestFloorRef.current });
                }
                if (sim.score > bestScoreRef.current) {
                  bestScoreRef.current = sim.score;
                  sim.isNewBest = true;
                  persist({ bestScore: bestScoreRef.current });
                }

                // Check milestone fanfares
                const next10 = Math.floor(ledge.floor / 10) * 10;
                if (next10 > sim.lastMilestoneFloor && next10 > prevHigh && next10 > 0) {
                  sim.lastMilestoneFloor = next10;
                  const isBig = next10 % 50 === 0;
                  audioRef.current.playMilestone(isBig);
                  if (isBig) {
                    spawnPopup(SHAFT_W / 2, sim.py - 160, `FLOOR ${next10}!`, '#fde047', 36, 'MILESTONE');
                    spawnBurst(sim.px, sim.py - 62, 26, ['#fde047', '#f97316', '#ffffff'], 90, 320, 'confetti', 400);
                  } else {
                    spawnPopup(SHAFT_W / 2, sim.py - 134, `FLOOR ${next10}`, '#fef08a', 26);
                  }
                }

                // Trigger Character Unlocks right away!
                triggerUnlockCheck(sim.highestFloor, sim.score);
              }

              sim.groundFloor = ledge.floor;
            }
            break;
          }
        }
      }

      if (!landed && sim.grounded) {
        // Check if player walked off current ledge edge
        const curLedge = sim.ledges.find((l) => l.floor === sim.groundFloor);
        const footLeft = sim.px - halfW + 4;
        const footRight = sim.px + halfW - 4;
        if (!curLedge || footRight < curLedge.x || footLeft > curLedge.x + curLedge.w) {
          sim.grounded = false;
          sim.coyoteTimer = COYOTE_TIME;
        }
      }

      // Tick combo timer while grounded
      if (sim.comboFloors >= 2) {
        const drainRate = sim.grounded ? 1.0 : 0.3;
        sim.comboTimer -= dt * drainRate;
        if (sim.comboTimer <= 0) {
          bankCombo(sim);
        }
      }

      // Start rising camera after reaching Floor 5
      if (!sim.cameraStarted && sim.highestFloor >= 5) {
        sim.cameraStarted = true;
      }

      // Speed levels advance cleanly every 20 seconds or by floor band
      if (sim.cameraStarted) {
        sim.speedTimer += dt;
        const levelByFloor =
          sim.highestFloor >= 150 ? 5 : sim.highestFloor >= 100 ? 4 : sim.highestFloor >= 60 ? 3 : sim.highestFloor >= 30 ? 2 : 1;
        const levelByTime = Math.min(5, 1 + Math.floor(sim.speedTimer / 28));
        const nextLevel = Math.max(levelByFloor, levelByTime);
        if (nextLevel > sim.speedLevel) {
          sim.speedLevel = nextLevel;
          audioRef.current.playSpeedUp();
          spawnPopup(SHAFT_W / 2, sim.cameraY + 150, 'HURRY UP!', '#fb7185', 32, `SPEED ${nextLevel}`);
        }
        const speeds = [48, 76, 108, 142, 178];
        sim.cameraSpeed = speeds[sim.speedLevel - 1];
        sim.cameraY -= sim.cameraSpeed * dt;
      }

      // Keep climbing player comfortably framed in top ~34% of screen
      const targetCamTop = sim.py - VIEW_H * 0.34;
      if (targetCamTop < sim.cameraY) {
        const followRate = Math.min(1, dt * 8.5);
        sim.cameraY += (targetCamTop - sim.cameraY) * followRate;
      }

      // Generate higher ledges lazily & prune far-below ledges
      const highestVisibleFloor = Math.ceil((-sim.cameraY + VIEW_H) / FLOOR_GAP) + 28;
      if (highestVisibleFloor > sim.maxGeneratedFloor) {
        generateLedgesUpTo(highestVisibleFloor);
      }
      const pruneBelowY = sim.cameraY + VIEW_H + 220;
      if (sim.ledges.length > 50 && sim.ledges[0].y > pruneBelowY) {
        sim.ledges = sim.ledges.filter((l) => l.y <= pruneBelowY);
      }

      // Afterimages on fast / combo jumps
      const showTrail = !sim.grounded && (sim.spinActive || Math.abs(sim.vx) > 360 || sim.comboFloors >= 2);
      if (showTrail) {
        sim.afterImageTimer += dt;
        if (sim.afterImageTimer >= 0.042) {
          sim.afterImageTimer = 0;
          sim.afterImages.push({
            x: sim.px,
            y: sim.py,
            facing: sim.facing,
            rotation: sim.spinAngle,
            scaleX: sim.scaleX,
            scaleY: sim.scaleY,
            alpha: 0.42,
            charId: selectedRef.current,
          });
        }
      }
      for (let i = sim.afterImages.length - 1; i >= 0; i--) {
        sim.afterImages[i].alpha -= dt * 2.2;
        if (sim.afterImages[i].alpha <= 0) sim.afterImages.splice(i, 1);
      }

      // Particles & popups
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sim.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
        p.alpha = 1 - p.life / p.maxLife;
      }

      for (let i = sim.popups.length - 1; i >= 0; i--) {
        const pop = sim.popups[i];
        pop.life += dt;
        if (pop.life >= pop.maxLife) {
          sim.popups.splice(i, 1);
          continue;
        }
        pop.y += pop.vy * dt;
        pop.vy *= 0.94;
        pop.scale += (1 - pop.scale) * Math.min(1, dt * 10);
      }

      // Check Game Over (fell below bottom edge!)
      if (sim.py - sim.cameraY > VIEW_H + 108) {
        if (sim.comboFloors >= 2) {
          bankCombo(sim);
        }
        sim.gameOverTriggeredAt = performance.now();
        modeRef.current = 'GAME_OVER';
        setMode('GAME_OVER');
        setBestScore(bestScoreRef.current);
        setBestFloor(bestFloorRef.current);
        audioRef.current.playGameOver();
        persist();
      }

      // Emit React HUD snapshot throttled ~12Hz for smooth bars & zero jank
      if (sim.time - sim.lastHudEmit >= 0.08 || modeRef.current === 'GAME_OVER') {
        sim.lastHudEmit = sim.time;
        const comboInfo = getComboTitle(sim.comboFloors);
        setHud({
          floor: sim.highestFloor,
          score: sim.score,
          bestScore: bestScoreRef.current,
          bestFloor: bestFloorRef.current,
          comboFloors: sim.comboFloors,
          comboTimer: clamp(sim.comboTimer / COMBO_DURATION, 0, 1),
          comboLabel: comboInfo.label,
          speedLevel: sim.speedLevel,
          speedProgress: sim.cameraStarted ? (sim.speedTimer % 28) / 28 : 0,
          bestComboRun: sim.bestComboRun,
          isNewBest: sim.isNewBest,
        });
      }
    };

    const render = () => {
      const sim = simRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth || window.innerWidth;
      const ch = canvas.clientHeight || window.innerHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const cameraFloor = Math.max(0, Math.round((-sim.cameraY + VIEW_H * 0.5) / FLOOR_GAP));
      const theme = getThemeForFloor(cameraFloor);

      // Fit logical tower height into viewport while reserving subtle width margin on mobile
      const scale = Math.min(ch / VIEW_H, cw / (TOWER_W - 12));
      const towerPxW = TOWER_W * scale;
      const towerPxH = VIEW_H * scale;
      const offsetX = (cw - towerPxW) / 2;
      const offsetY = (ch - towerPxH) / 2;

      // Full-bleed recessed courtyard masonry backdrop (eliminates empty void on wide desktop!)
      ctx.fillStyle = theme.outerBg;
      ctx.fillRect(0, 0, cw, ch);

      const outerBrickH = 44 * scale;
      const outerBrickW = 92 * scale;
      const scrollOuter = ((-sim.cameraY * 0.25) * scale) % outerBrickH;
      const rows = Math.ceil(ch / outerBrickH) + 2;
      const cols = Math.ceil(cw / outerBrickW) + 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.lineWidth = 1;
      for (let r = -1; r < rows; r++) {
        const y = r * outerBrickH + scrollOuter;
        const shift = (r & 1) === 0 ? 0 : outerBrickW * 0.5;
        ctx.fillStyle = (r & 1) === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.14)';
        for (let c = -1; c < cols; c++) {
          const x = c * outerBrickW + shift;
          if (x + outerBrickW < offsetX + 10 || x > offsetX + towerPxW - 10) {
            ctx.fillRect(x + 2, y + 2, outerBrickW - 4, outerBrickH - 4);
            ctx.strokeRect(x + 2, y + 2, outerBrickW - 4, outerBrickH - 4);
          }
        }
      }

      // Soft warm lantern side glow on wide screens
      const flankGlow = ctx.createRadialGradient(cw / 2, ch * 0.45, towerPxW * 0.35, cw / 2, ch * 0.45, cw * 0.65);
      flankGlow.addColorStop(0, 'rgba(255, 196, 120, 0.08)');
      flankGlow.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
      ctx.fillStyle = flankGlow;
      ctx.fillRect(0, 0, cw, ch);

      // Apply micro screen shake
      let sx = 0;
      let sy = 0;
      if (sim.shakeTime > 0) {
        sx = (Math.random() - 0.5) * sim.shakeMag * 2;
        sy = (Math.random() - 0.5) * sim.shakeMag * 2;
      }

      ctx.save();
      ctx.translate(offsetX + sx, offsetY + sy);
      ctx.scale(scale, scale);

      // Clip interior + walls cleanly
      ctx.beginPath();
      ctx.rect(0, 0, TOWER_W, VIEW_H);
      ctx.clip();

      // Tower shaft dynamic gradient background
      const shaftGrad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      shaftGrad.addColorStop(0, theme.bgTop);
      shaftGrad.addColorStop(1, theme.bgBot);
      ctx.fillStyle = shaftGrad;
      ctx.fillRect(WALL_W, 0, SHAFT_W, VIEW_H);

      // Subtle parallax background masonry silhouettes inside shaft
      ctx.save();
      ctx.translate(WALL_W, 0);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      const bgBlockH = 72;
      const bgScroll = ((-sim.cameraY * 0.38) % bgBlockH + bgBlockH) % bgBlockH;
      for (let by = -bgBlockH + bgScroll; by < VIEW_H + bgBlockH; by += bgBlockH) {
        const idx = Math.floor((by - bgScroll + sim.cameraY * 0.38) / bgBlockH);
        const shift = (idx & 1) === 0 ? 0 : 60;
        for (let bx = -60 + shift; bx < SHAFT_W + 60; bx += 120) {
          ctx.fillRect(bx + 3, by + 3, 114, bgBlockH - 6);
        }
      }

      // Playful parallax graffiti paint splatters inside shaft (nod to reference screenshot!)
      const splatPeriod = 520;
      const startBand = Math.floor((sim.cameraY * 0.45) / splatPeriod) - 1;
      const endBand = Math.ceil((sim.cameraY * 0.45 + VIEW_H) / splatPeriod) + 1;
      ctx.fillStyle = theme.splatter;
      for (let b = startBand; b <= endBand; b++) {
        const by = b * splatPeriod - sim.cameraY * 0.45;
        const leftSide = (b & 1) === 0;
        const cx = leftSide ? 95 : SHAFT_W - 95;
        ctx.beginPath();
        ctx.arc(cx, by + 180, 48, 0, Math.PI * 2);
        ctx.arc(cx + (leftSide ? 42 : -42), by + 204, 24, 0, Math.PI * 2);
        ctx.arc(cx - (leftSide ? 32 : -32), by + 150, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      // Drifting ambient motes / snow / stars
      ctx.fillStyle = theme.moteColor;
      for (const m of sim.motes) {
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw visible ledges
      for (const ledge of sim.ledges) {
        const screenY = ledge.y - sim.cameraY;
        if (screenY < -60 || screenY > VIEW_H + 60) continue;
        drawLedge(ledge, screenY);
      }

      // Draw combo/speed afterimages
      for (const img of sim.afterImages) {
        drawCharacter(
          img.x,
          img.y - sim.cameraY,
          img.charId,
          img.facing,
          img.scaleX,
          img.scaleY,
          img.rotation,
          img.alpha * 0.55
        );
      }

      // Subtle grounded contact shadow right beneath player's feet
      if (sim.grounded) {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(sim.px, sim.py - sim.cameraY + 2, 34 * sim.scaleX, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw active playable character
      const popScale = sim.swapPopTimer > 0 ? 1 + Math.sin((sim.swapPopTimer / 0.28) * Math.PI) * 0.22 : 1;
      drawCharacter(
        sim.px,
        sim.py - sim.cameraY,
        selectedRef.current,
        sim.facing,
        sim.scaleX * popScale,
        sim.scaleY * popScale,
        sim.spinActive ? sim.spinAngle : sim.tilt,
        1
      );

      // Clean floating name tag above the character during active gameplay
      if (modeRef.current === 'PLAYING' || modeRef.current === 'PAUSED') {
        const activeDef = CHARACTERS[selectedRef.current] || CHARACTERS[0];
        const drawH = PLAYER_BASE_H * activeDef.heightRatio;
        const tagX = clamp(sim.px, 44, SHAFT_W - 44);
        const tagY = Math.max(20, sim.py - sim.cameraY - drawH * sim.scaleY - 12);
        ctx.save();
        ctx.font = '900 17px "Cairo", "Tajawal", "Segoe UI", "Tahoma", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#111827';
        ctx.strokeText(activeDef.name, tagX, tagY);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(activeDef.name, tagX, tagY);
        ctx.restore();
      }

      // Draw particles
      for (const p of sim.particles) {
        const py = p.y - sim.cameraY;
        ctx.save();
        ctx.globalAlpha = clamp(p.alpha, 0, 1);
        ctx.translate(p.x, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'confetti') {
          ctx.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
        } else if (p.shape === 'square') {
          ctx.fillRect(-p.size * 0.7, -p.size * 0.7, p.size * 1.4, p.size * 1.4);
        } else {
          // 4-point star
          const s = p.size * 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.3, -s * 0.3);
          ctx.lineTo(s, 0);
          ctx.lineTo(s * 0.3, s * 0.3);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.3, s * 0.3);
          ctx.lineTo(-s, 0);
          ctx.lineTo(-s * 0.3, -s * 0.3);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Floating arcade popups ("SWEET!", "FLOOR 50!", "+360")
      for (const pop of sim.popups) {
        const py = pop.y - sim.cameraY;
        const alpha = pop.life < 0.7 ? 1 : 1 - (pop.life - 0.7) / 0.35;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.translate(pop.x, py);
        ctx.scale(pop.scale, pop.scale);
        ctx.font = `900 ${pop.size}px "Arial Black", "Trebuchet MS", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 6;
        ctx.strokeStyle = pop.stroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);

        if (pop.subText) {
          ctx.font = `900 ${Math.max(12, Math.round(pop.size * 0.45))}px "Trebuchet MS", sans-serif`;
          ctx.lineWidth = 4;
          ctx.strokeText(pop.subText, 0, pop.size * 0.74);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(pop.subText, 0, pop.size * 0.74);
        }
        ctx.restore();
      }

      ctx.restore();

      // Left & right thick brick tower walls
      drawBrickColumn(0, 0, WALL_W, VIEW_H, sim.cameraY, theme, true, sim.wallBounceFlashLeft);
      drawBrickColumn(WALL_W + SHAFT_W, 0, WALL_W, VIEW_H, sim.cameraY, theme, false, sim.wallBounceFlashRight);

      // Subtle bottom danger glow when camera has started climbing
      if (modeRef.current === 'PLAYING' && sim.cameraStarted) {
        const dg = ctx.createLinearGradient(0, VIEW_H - 42, 0, VIEW_H);
        dg.addColorStop(0, 'rgba(239, 68, 68, 0)');
        dg.addColorStop(1, 'rgba(239, 68, 68, 0.28)');
        ctx.fillStyle = dg;
        ctx.fillRect(WALL_W, VIEW_H - 42, SHAFT_W, 42);
      }

      // Vertical inner frame crisp outlines
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(WALL_W, 0, SHAFT_W, VIEW_H);

      ctx.restore();
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      stepSimulation(dt);
      render();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [generateLedgesUpTo, persist, spawnBurst, spawnPopup, triggerUnlockCheck]);

  // Next locked character progress helper
  const nextLocked = CHARACTERS.find((c) => !unlockedIds.includes(c.id)) || null;
  const nextFloorPct = nextLocked ? clamp((hud.floor / nextLocked.unlockFloor) * 100, 0, 100) : 100;
  const nextScorePct = nextLocked ? clamp((hud.score / nextLocked.unlockScore) * 100, 0, 100) : 100;
  const nextUnlockPct = Math.max(nextFloorPct, nextScorePct);

  // Touch control helper
  const bindTouchDir = (key: 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      audioRef.current.unlock();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      inputRef.current[key] = true;
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      inputRef.current[key] = false;
    },
    onPointerCancel: () => {
      inputRef.current[key] = false;
    },
    onPointerLeave: () => {
      inputRef.current[key] = false;
    },
  });

  const handleJumpPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    audioRef.current.unlock();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    inputRef.current.jumpBuffer = JUMP_BUFFER;
    inputRef.current.jumpHeld = true;
  };

  const handleJumpPointerUp = (e: React.PointerEvent) => {
    e.preventDefault();
    inputRef.current.jumpHeld = false;
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#1c110c] select-none">
      {/* Live Full-Viewport Game Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full touch-none" />

      {/* ------------------------------------------------------------------- */}
      {/* ACTIVE GAMEPLAY HUD (Slim, unobtrusive, top-aligned)                */}
      {/* ------------------------------------------------------------------- */}
      {(mode === 'PLAYING' || mode === 'PAUSED') && (
        <header className="pointer-events-none fixed top-0 inset-x-0 z-20 flex items-start justify-between gap-2 px-3 pt-2.5 sm:px-5 sm:pt-3">
          {/* Left: Floor / Score / Speed Clock */}
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border-2 border-[#111827] bg-[#f7f1de]/95 px-3 py-1.5 text-[#111827] shadow-[0_4px_0_rgba(0,0,0,0.45)]">
            {/* Compact Arcade Clock Gauge */}
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#111827] bg-[#fef3c7]">
              <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
                <circle cx="18" cy="18" r="14" fill="none" stroke="rgba(17,24,39,0.14)" strokeWidth="4" />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke={hud.speedLevel >= 4 ? '#ef4444' : hud.speedLevel >= 2 ? '#f59e0b' : '#0891b2'}
                  strokeWidth="4"
                  strokeDasharray={`${Math.max(0.08, hud.speedProgress) * 88} 88`}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute text-[10px] font-black tabular-nums leading-none">
                S{hud.speedLevel}
              </span>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              <div>
                <div className="text-[10px] font-bold leading-none text-[#57534e]">Floor</div>
                <div className="text-lg sm:text-xl font-black tabular-nums leading-tight">{hud.floor}</div>
              </div>
              <div className="h-7 w-px bg-[#111827]/15" />
              <div>
                <div className="text-[10px] font-bold leading-none text-[#57534e]">Score</div>
                <div className="text-lg sm:text-xl font-black tabular-nums leading-tight">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="h-7 w-px bg-[#111827]/15" />
              <div>
                <div className="text-[10px] font-bold leading-none text-[#57534e]">Player</div>
                <div
                  className="text-base sm:text-lg font-black leading-tight text-[#b45309] whitespace-nowrap"
                  dir="rtl"
                >
                  {(CHARACTERS[selectedCharId] || CHARACTERS[0]).name}
                </div>
              </div>
            </div>
          </div>

          {/* Center: Combo Meter & Next Unlock Progress */}
          <div className="hidden md:flex flex-col items-center gap-1.5 min-w-[200px]">
            {hud.comboFloors >= 2 ? (
              <div className="w-48 rounded-lg border-2 border-[#111827] bg-[#111827]/85 px-2.5 py-1 shadow-[0_3px_0_rgba(0,0,0,0.45)]">
                <div className="flex items-center justify-between text-[11px] font-black text-[#fde047]">
                  <span>{hud.comboLabel}</span>
                  <span className="tabular-nums">{hud.comboFloors}F</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#facc15] via-[#fb923c] to-[#f43f5e] transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.comboTimer * 100)}%` }}
                  />
                </div>
              </div>
            ) : nextLocked ? (
              <div className="w-48 rounded-lg border-2 border-[#111827] bg-[#f7f1de]/92 px-2.5 py-1 text-[#111827] shadow-[0_3px_0_rgba(0,0,0,0.4)]">
                <div className="flex items-center justify-between text-[10px] font-extrabold">
                  <span className="truncate">Next: <bdi>{nextLocked.name}</bdi></span>
                  <span className="tabular-nums text-[#57534e]">F{nextLocked.unlockFloor}</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#111827]/15">
                  <div
                    className="h-full rounded-full bg-[#0891b2] transition-[width] duration-150"
                    style={{ width: `${Math.round(nextUnlockPct)}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Right: Compact Character Roster Strip + Mute + Pause */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="hidden sm:flex items-center gap-1 rounded-xl border-2 border-[#111827] bg-[#f7f1de]/95 p-1 shadow-[0_4px_0_rgba(0,0,0,0.45)]">
              {CHARACTERS.map((char) => {
                const isUnlocked = unlockedIds.includes(char.id);
                const isActive = selectedCharId === char.id;
                const thumb = thumbs[char.id];
                return (
                  <button
                    key={char.id}
                    onClick={() => isUnlocked && selectCharacter(char.id)}
                    disabled={!isUnlocked}
                    title={
                      isUnlocked
                        ? `Play as ${char.name}`
                        : `Unlocks at Floor ${char.unlockFloor} or ${char.unlockScore.toLocaleString()} pts`
                    }
                    className={`relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg border-2 transition-transform ${
                      isActive
                        ? 'border-[#ea580c] bg-[#fef08a] scale-105'
                        : isUnlocked
                        ? 'border-[#111827]/25 bg-white hover:border-[#111827] cursor-pointer active:scale-95'
                        : 'border-[#111827]/20 bg-[#d6d3d1]/80 cursor-not-allowed'
                    }`}
                  >
                    {thumb && (
                      <img
                        src={isUnlocked ? thumb.color : thumb.sil}
                        alt={char.name}
                        referrerPolicy="no-referrer"
                        className={`h-[86%] w-auto object-contain ${isUnlocked ? '' : 'opacity-55'}`}
                      />
                    )}
                    {!isUnlocked && (
                      <Lock className="absolute h-3.5 w-3.5 text-[#111827] drop-shadow-[0_1px_0_rgba(255,255,255,0.85)]" />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#111827] bg-[#f7f1de]/95 text-[#111827] shadow-[0_4px_0_rgba(0,0,0,0.45)] cursor-pointer active:translate-y-0.5 active:shadow-[0_2px_0_rgba(0,0,0,0.45)]"
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>

            <button
              onClick={togglePause}
              aria-label={mode === 'PAUSED' ? 'Resume game' : 'Pause game'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#111827] bg-[#facc15] text-[#111827] shadow-[0_4px_0_rgba(0,0,0,0.45)] cursor-pointer active:translate-y-0.5 active:shadow-[0_2px_0_rgba(0,0,0,0.45)]"
            >
              {mode === 'PAUSED' ? <Play className="h-5 w-5 fill-current" /> : <Pause className="h-5 w-5 fill-current" />}
            </button>
          </div>
        </header>
      )}

      {/* Mobile Compact Combo Pill when jumping on narrow screens */}
      {mode === 'PLAYING' && hud.comboFloors >= 2 && (
        <div className="md:hidden pointer-events-none fixed top-[68px] left-1/2 -translate-x-1/2 z-20 w-44 rounded-lg border-2 border-[#111827] bg-[#111827]/85 px-2.5 py-1 shadow-[0_3px_0_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between text-[11px] font-black text-[#fde047]">
            <span>{hud.comboLabel}</span>
            <span className="tabular-nums">{hud.comboFloors}F</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#facc15] via-[#fb923c] to-[#f43f5e]"
              style={{ width: `${Math.round(hud.comboTimer * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* CELEBRATORY MID-RUN UNLOCK TOAST / BANNER                           */}
      {/* ------------------------------------------------------------------- */}
      {unlockBanner && (() => {
        const char = CHARACTERS[unlockBanner.charId];
        const thumb = thumbs[char.id];
        return (
          <div
            role="status"
            className="animate-toast-pop fixed top-[74px] sm:top-[68px] left-1/2 z-40 flex items-center gap-3 rounded-2xl border-[3px] border-[#111827] bg-[#fef08a] px-3.5 py-2 text-[#111827] shadow-[0_8px_0_rgba(0,0,0,0.45)] max-w-[94vw]"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-[#111827] bg-white">
              {thumb && (
                <img
                  src={thumb.color}
                  alt={char.name}
                  referrerPolicy="no-referrer"
                  className="h-[92%] w-auto object-contain"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-xs font-black text-[#b45309] whitespace-nowrap">
                <Sparkles className="h-3.5 w-3.5" />
                <span><bdi>{char.name}</bdi> Unlocked!</span>
              </div>
              <div className="text-[11px] font-bold text-[#44403c] whitespace-nowrap">
                {unlockBanner.reason}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => selectCharacter(char.id, true)}
                className="rounded-lg border-2 border-[#111827] bg-[#16a34a] px-3 py-1.5 text-xs font-black text-white shadow-[0_2px_0_#111827] cursor-pointer whitespace-nowrap hover:bg-[#15803d] active:translate-y-0.5"
              >
                Equip
              </button>
              <button
                onClick={() => setUnlockBanner(null)}
                className="rounded-lg border-2 border-[#111827] bg-white px-2.5 py-1.5 text-xs font-black text-[#111827] shadow-[0_2px_0_#111827] cursor-pointer whitespace-nowrap hover:bg-[#f5f5f4] active:translate-y-0.5"
              >
                Keep
              </button>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------------- */}
      {/* TITLE SCREEN OVERLAY (Graffiti Logo + Torn Paper Menu + Roster)     */}
      {/* ------------------------------------------------------------------- */}
      {mode === 'TITLE' && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-between px-4 py-4 sm:py-6 overflow-y-auto">
          {/* Top corner mute toggle */}
          <div className="w-full max-w-2xl flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#fef3c7] drop-shadow-[0_2px_0_rgba(0,0,0,0.75)]">
              <Trophy className="h-4 w-4 text-[#facc15]" />
              <span className="tabular-nums">Best Floor {bestFloor}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{bestScore.toLocaleString()} pts</span>
            </div>
            <button
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#111827] bg-[#f7f1de] text-[#111827] shadow-[0_3px_0_rgba(0,0,0,0.5)] cursor-pointer active:translate-y-0.5"
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>

          {/* Centerpiece Graffiti Logo + Torn Cream Paper Menu Sheet */}
          <div className="my-auto flex w-full max-w-xl flex-col items-center gap-3 sm:gap-4">
            <div className="animate-float-bob">
              <IcyTowerLogo />
            </div>

            {/* Torn Cream Notebook Paper Card inspired by reference screenshot */}
            <div className="animate-paper-enter relative w-full rounded-2xl border-[3.5px] border-[#111827] bg-[#f7f1de] px-5 py-5 sm:px-7 sm:py-6 text-[#111827] shadow-[8px_10px_0_rgba(0,0,0,0.48)]">
              {/* Tape corners */}
              <div className="pointer-events-none absolute -top-2.5 left-8 h-5 w-14 -rotate-6 rounded-sm bg-[#fde68a]/85 border border-[#111827]/25" />
              <div className="pointer-events-none absolute -top-2.5 right-8 h-5 w-14 rotate-6 rounded-sm bg-[#fde68a]/85 border border-[#111827]/25" />

              {/* Primary CTA + How To Play toggle */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={startGame}
                  className="flex items-center justify-center gap-2 rounded-xl border-[3px] border-[#111827] bg-gradient-to-b from-[#facc15] to-[#f97316] px-8 py-3 text-lg sm:text-xl font-black text-[#111827] shadow-[0_5px_0_#111827] cursor-pointer transition-transform hover:scale-[1.03] active:translate-y-1 active:shadow-[0_1px_0_#111827] whitespace-nowrap"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>PLAY GAME</span>
                </button>
                <button
                  onClick={() => {
                    audioRef.current.unlock();
                    audioRef.current.playClick();
                    setShowHelp((v) => !v);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl border-[3px] border-[#111827] bg-white px-4 py-3 text-sm sm:text-base font-black text-[#111827] shadow-[0_5px_0_#111827] cursor-pointer transition-transform hover:bg-[#fef9c3] active:translate-y-1 active:shadow-[0_1px_0_#111827] whitespace-nowrap"
                >
                  <HelpCircle className="h-4 w-4" />
                  <span>Controls</span>
                </button>
              </div>

              {showHelp && (
                <div className="mt-4 rounded-xl border-2 border-[#111827]/20 bg-[#efe7cd] px-4 py-3 text-xs sm:text-sm font-bold text-[#292524]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <span>Arrow Keys or A/D: Run & steer</span>
                    <span>Space, W, or Up: Jump</span>
                    <span>Hit side walls fast: Wall bounce!</span>
                    <span>Jump 2+ floors in a row: Combo!</span>
                  </div>
                </div>
              )}

              {/* Character Roster / Unlock Bar */}
              <div className="mt-5 pt-4 border-t-2 border-dashed border-[#111827]/20">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-sm font-black tracking-tight">Choose Character</span>
                  <span className="text-xs font-bold text-[#57534e] tabular-nums">
                    {unlockedIds.length} / {CHARACTERS.length} unlocked
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 sm:gap-3">
                  {CHARACTERS.map((char) => {
                    const isUnlocked = unlockedIds.includes(char.id);
                    const isActive = selectedCharId === char.id;
                    const thumb = thumbs[char.id];
                    return (
                      <button
                        key={char.id}
                        onClick={() => isUnlocked && selectCharacter(char.id)}
                        disabled={!isUnlocked}
                        className={`group relative flex flex-col items-center rounded-xl border-[2.5px] p-1.5 sm:p-2 transition-transform ${
                          isActive
                            ? 'border-[#ea580c] bg-[#fef08a] shadow-[0_4px_0_#c2410c] -translate-y-0.5'
                            : isUnlocked
                            ? 'border-[#111827] bg-white shadow-[0_3px_0_#111827] hover:-translate-y-0.5 cursor-pointer'
                            : 'border-[#111827]/35 bg-[#e5e0cf] cursor-not-allowed'
                        }`}
                      >
                        <div className="relative flex h-16 sm:h-20 w-full items-end justify-center overflow-hidden rounded-lg bg-gradient-to-b from-[#e0f2fe]/60 to-transparent">
                          {thumb ? (
                            <img
                              src={isUnlocked ? thumb.color : thumb.sil}
                              alt={char.name}
                              referrerPolicy="no-referrer"
                              className={`h-[94%] w-auto object-contain transition-transform ${
                                isUnlocked ? 'group-hover:scale-105' : 'opacity-45'
                              }`}
                            />
                          ) : (
                            <div className="h-10 w-8 rounded bg-black/10" />
                          )}

                          {!isUnlocked && (
                            <div className="absolute inset-0 flex items-center justify-center">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#111827] bg-[#f7f1de] shadow">
                                <Lock className="h-3.5 w-3.5 text-[#111827]" />
                              </div>
                            </div>
                          )}

                          {isUnlocked && isActive && (
                            <div className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border border-[#111827] bg-[#16a34a] text-white">
                              <Check className="h-3 w-3 stroke-[3]" />
                            </div>
                          )}
                        </div>

                        <div className="mt-1.5 text-[11px] font-black leading-none truncate w-full text-center">
                          {char.name}
                        </div>
                        <div className="mt-1 text-[9px] sm:text-[10px] font-bold leading-tight text-[#57534e] text-center tabular-nums">
                          {isUnlocked
                            ? isActive
                              ? 'Active'
                              : 'Unlocked'
                            : `F${char.unlockFloor} · ${char.unlockScore.toLocaleString()}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {!spritesReady && (
                  <div className="mt-2 text-center text-[10px] font-bold text-[#78716c]">
                    Preparing character cutouts...
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="text-[11px] font-bold text-[#fef3c7]/80 drop-shadow-[0_1px_0_rgba(0,0,0,0.85)] text-center">
            Arrow Keys / A-D to Run · Space / W / Up to Jump · Bounce Off Walls for Super Jumps
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* PAUSE MODAL                                                         */}
      {/* ------------------------------------------------------------------- */}
      {mode === 'PAUSED' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4">
          <div className="animate-paper-enter w-full max-w-sm rounded-2xl border-[3.5px] border-[#111827] bg-[#f7f1de] p-6 text-center text-[#111827] shadow-[8px_10px_0_rgba(0,0,0,0.5)]">
            <h2 className="text-3xl font-black tracking-tight">Paused</h2>
            <p className="mt-1 text-sm font-bold text-[#57534e] tabular-nums">
              Floor {hud.floor} · {hud.score.toLocaleString()} pts
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                onClick={togglePause}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-[3px] border-[#111827] bg-[#facc15] py-3 text-base font-black shadow-[0_4px_0_#111827] cursor-pointer active:translate-y-0.5"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>Resume</span>
              </button>
              <button
                onClick={startGame}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-[3px] border-[#111827] bg-white py-2.5 text-sm font-black shadow-[0_4px_0_#111827] cursor-pointer active:translate-y-0.5"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Run</span>
              </button>
              <button
                onClick={returnToTitle}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-[3px] border-[#111827] bg-[#e5e0cf] py-2.5 text-sm font-black shadow-[0_4px_0_#111827] cursor-pointer active:translate-y-0.5"
              >
                <X className="h-4 w-4" />
                <span>Title Screen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* GAME OVER MODAL                                                     */}
      {/* ------------------------------------------------------------------- */}
      {mode === 'GAME_OVER' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/62 px-4 py-4 overflow-y-auto">
          <div className="animate-paper-enter w-full max-w-md rounded-2xl border-[3.5px] border-[#111827] bg-[#f7f1de] p-5 sm:p-6 text-center text-[#111827] shadow-[8px_10px_0_rgba(0,0,0,0.55)]">
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-[#b91c1c]">
              Game Over
            </h2>
            {hud.isNewBest && (
              <div className="mt-1 inline-flex items-center gap-1 text-xs font-black text-[#b45309]">
                <Trophy className="h-3.5 w-3.5" />
                <span>New Best Record!</span>
              </div>
            )}

            {/* Run Summary Grid */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border-2 border-[#111827] bg-white p-2.5 shadow-[0_3px_0_#111827]">
                <div className="text-[11px] font-bold text-[#57534e]">Floor Reached</div>
                <div className="text-2xl font-black tabular-nums">{hud.floor}</div>
              </div>
              <div className="rounded-xl border-2 border-[#111827] bg-white p-2.5 shadow-[0_3px_0_#111827]">
                <div className="text-[11px] font-bold text-[#57534e]">Score</div>
                <div className="text-2xl font-black tabular-nums">{hud.score.toLocaleString()}</div>
              </div>
              <div className="rounded-xl border-2 border-[#111827]/40 bg-[#efe7cd] p-2">
                <div className="text-[10px] font-bold text-[#57534e]">Best Score</div>
                <div className="text-base font-black tabular-nums">{bestScore.toLocaleString()}</div>
              </div>
              <div className="rounded-xl border-2 border-[#111827]/40 bg-[#efe7cd] p-2">
                <div className="text-[10px] font-bold text-[#57534e]">Best Combo</div>
                <div className="text-base font-black tabular-nums">{hud.bestComboRun}F</div>
              </div>
            </div>

            {/* Newly Unlocked Characters Showcase */}
            {newlyUnlockedRun.length > 0 && (
              <div className="mt-4 rounded-xl border-2 border-[#111827] bg-[#fef08a] p-3 text-left shadow-[0_3px_0_#111827]">
                <div className="flex items-center gap-1.5 text-xs font-black text-[#92400e] mb-2">
                  <Sparkles className="h-4 w-4" />
                  <span>Unlocked This Run!</span>
                </div>
                <div className="flex flex-col gap-2">
                  {newlyUnlockedRun.map((cid) => {
                    const c = CHARACTERS[cid];
                    const t = thumbs[cid];
                    const isEquipped = selectedCharId === cid;
                    return (
                      <div key={cid} className="flex items-center justify-between gap-2 rounded-lg border border-[#111827]/30 bg-white px-2.5 py-1.5">
                        <div className="flex items-center gap-2">
                          {t && (
                            <img
                              src={t.color}
                              alt={c.name}
                              referrerPolicy="no-referrer"
                              className="h-10 w-auto object-contain"
                            />
                          )}
                          <div>
                            <div className="text-xs font-black">{c.name}</div>
                            <div className="text-[10px] font-bold text-[#57534e]">
                              Floor {c.unlockFloor} / {c.unlockScore.toLocaleString()} pts
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => selectCharacter(cid)}
                          className={`rounded-lg border-2 border-[#111827] px-3 py-1 text-xs font-black cursor-pointer ${
                            isEquipped ? 'bg-[#16a34a] text-white' : 'bg-[#facc15] text-[#111827]'
                          }`}
                        >
                          {isEquipped ? 'Equipped' : 'Equip'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Character Picker */}
            <div className="mt-4 flex items-center justify-center gap-2">
              {CHARACTERS.map((char) => {
                const isUnlocked = unlockedIds.includes(char.id);
                const isActive = selectedCharId === char.id;
                const thumb = thumbs[char.id];
                return (
                  <button
                    key={char.id}
                    onClick={() => isUnlocked && selectCharacter(char.id)}
                    disabled={!isUnlocked}
                    className={`relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border-2 ${
                      isActive
                        ? 'border-[#ea580c] bg-[#fef08a]'
                        : isUnlocked
                        ? 'border-[#111827] bg-white cursor-pointer'
                        : 'border-[#111827]/25 bg-[#e5e0cf] cursor-not-allowed'
                    }`}
                  >
                    {thumb && (
                      <img
                        src={isUnlocked ? thumb.color : thumb.sil}
                        alt={char.name}
                        referrerPolicy="no-referrer"
                        className={`h-[88%] w-auto object-contain ${isUnlocked ? '' : 'opacity-45'}`}
                      />
                    )}
                    {!isUnlocked && <Lock className="absolute h-3.5 w-3.5 text-[#111827]" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                onClick={startGame}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border-[3px] border-[#111827] bg-gradient-to-b from-[#facc15] to-[#f97316] py-3 text-lg font-black shadow-[0_5px_0_#111827] cursor-pointer transition-transform hover:scale-[1.02] active:translate-y-1 active:shadow-[0_1px_0_#111827]"
              >
                <RotateCcw className="h-5 w-5" />
                <span>Play Again</span>
              </button>
              <button
                onClick={returnToTitle}
                className="rounded-xl border-[3px] border-[#111827] bg-white px-4 py-3 text-sm font-black shadow-[0_5px_0_#111827] cursor-pointer active:translate-y-1 active:shadow-[0_1px_0_#111827]"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* ON-SCREEN TOUCH / MOBILE CONTROLS (Multi-touch pointer support)     */}
      {/* ------------------------------------------------------------------- */}
      {mode === 'PLAYING' && isTouchDevice && (
        <div className="pointer-events-none fixed bottom-4 inset-x-4 z-30 flex items-end justify-between">
          <div className="pointer-events-auto flex items-center gap-8 sm:gap-10">
            <button
              aria-label="Run Left"
              {...bindTouchDir('left')}
              className="flex h-16 w-16 items-center justify-center rounded-2xl border-[3px] border-[#111827] bg-[#f7f1de]/88 text-[#111827] shadow-[0_5px_0_rgba(0,0,0,0.5)] touch-none active:translate-y-1 active:bg-[#fde047]"
            >
              <ChevronLeft className="h-9 w-9 stroke-[3]" />
            </button>
            <button
              aria-label="Run Right"
              {...bindTouchDir('right')}
              className="flex h-16 w-16 items-center justify-center rounded-2xl border-[3px] border-[#111827] bg-[#f7f1de]/88 text-[#111827] shadow-[0_5px_0_rgba(0,0,0,0.5)] touch-none active:translate-y-1 active:bg-[#fde047]"
            >
              <ChevronRight className="h-9 w-9 stroke-[3]" />
            </button>
          </div>

          <button
            aria-label="Jump"
            onPointerDown={handleJumpPointerDown}
            onPointerUp={handleJumpPointerUp}
            onPointerCancel={() => (inputRef.current.jumpHeld = false)}
            onPointerLeave={() => (inputRef.current.jumpHeld = false)}
            className="pointer-events-auto flex h-18 w-20 items-center justify-center rounded-2xl border-[3px] border-[#111827] bg-gradient-to-b from-[#facc15]/95 to-[#f97316]/95 text-[#111827] shadow-[0_5px_0_rgba(0,0,0,0.5)] touch-none active:translate-y-1 active:from-[#fde047] active:to-[#ea580c]"
          >
            <ArrowUp className="h-10 w-10 stroke-[3.2]" />
          </button>
        </div>
      )}
    </div>
  );
}
