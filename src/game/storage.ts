import { PRESETS, type Assists } from '../sim/session.ts';
import type { Skill, Weather } from '../sim/race.ts';
import { TEAMS } from './models.ts';
import { PoseTrack } from '../sim/recording.ts';
import type { LapResult } from '../sim/timing.ts';
export type Preset = keyof typeof PRESETS; export type Quality = 'auto' | 'low' | 'medium' | 'high'; export type CamMode = 'chase' | 'helmet' | 'tail';
export interface Settings { preset: Preset | 'custom'; assists: Assists; laps: number; quality: Quality; camera: CamMode; lineAid: boolean; brakeAid: boolean; ghost: boolean; volume: number; units: 'kmh' | 'mph'; shake: number; steerSens: number; rivals: number; skill: Skill; raceLaps: number; commentary: boolean; captions: boolean; voice: number; /** The player's own race number, 1 to 99, never a rival's. */ num: number; weather: 'class' | Weather; gearAid: boolean }
export const DEFAULTS: Settings = { preset: 'easy', assists: { ...PRESETS.easy }, laps: 3, quality: 'auto', camera: 'chase', lineAid: true, brakeAid: true, ghost: true, volume: 0.7, units: 'kmh', shake: 0.7, steerSens: 1, rivals: 9, skill: 'quick', raceLaps: 3, commentary: true, captions: true, voice: 0.9, num: 27, weather: 'class', gearAid: true };
export interface Best { time: number; sectors: number[]; trace: (number | null)[]; pose: string; date: string }
const K = 'apexline.v1.';
/** Why a number cannot be used, or an empty string when it is free. */
export function numberProblem(n: number) { if (!Number.isInteger(n) || n < 1 || n > 99) return 'Choose a whole number from 1 to 99.'; const o = TEAMS.slice(1).find((t) => t.num === n); if (!o) return ''; const free = [1, -1, 2, -2, 3, -3, 4, -4].map((d) => n + d).filter((m) => m > 0 && m < 100 && !TEAMS.slice(1).some((t) => t.num === m)).slice(0, 2).sort((a, b) => a - b); return `${n} belongs to ${o.rider}. ${free.join(' and ')} are free.`; }
const get = <X,>(k: string): X | null => { try { const s = localStorage.getItem(K + k); return s ? (JSON.parse(s) as X) : null; } catch { return null; } };
const put = (k: string, v: unknown) => { try { localStorage.setItem(K + k, JSON.stringify(v)); return true; } catch { return false; } };
export const loadSettings = (): Settings => { const s = get<Partial<Settings>>('settings') ?? {}; const o = { ...DEFAULTS, ...s, assists: { ...DEFAULTS.assists, ...s.assists } };
  if (numberProblem(o.num)) o.num = DEFAULTS.num;
  // Settings saved before the Easy class existed start in it once; the choice made after that is kept.
  if (s.preset && !get<boolean>('easyseen')) { if (o.preset === 'club' || o.preset === 'rookie') { o.preset = 'easy'; o.assists = { ...PRESETS.easy }; } } put('easyseen', true); return o; };
export const saveSettings = (s: Settings) => put('settings', s);
/** Personal bests are kept per riding class so a Rookie lap never displaces a Pro one. */
export const loadBest = (cls: string): Best | null => { const b = get<Best>('best2.' + cls); return b && b.time > 0 && b.pose ? b : null; };
export const saveBest = (cls: string, lap: LapResult, pose: PoseTrack) => put('best2.' + cls, { time: lap.time, sectors: lap.sectors, trace: Array.from(lap.trace, (v) => v ?? null), pose: pose.encode(), date: new Date().toISOString() } satisfies Best);
export const clearBests = () => { for (const c of ['easy', 'rookie', 'club', 'pro', 'custom']) localStorage.removeItem(K + 'best2.' + c); };
export const fmt = (t: number | null | undefined) => { if (t == null || !Number.isFinite(t)) return '–:––.–––'; const ms = Math.round(t * 1000), m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return `${m}:${s.toFixed(3).padStart(6, '0')}`; };
export const fmtDelta = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
