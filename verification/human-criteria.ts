/**
 * ACCEPTANCE CRITERIA for a rider with human reaction limits (see human.ts). Locked by human-criteria.lock.
 * Rookie must be safe. Club must reward a tidy pace. Pro on a gamepad must be rideable with correct technique.
 * Pro on on/off keys is not covered: it falls often and is documented as a limitation.
 */
export const HUMAN_CRITERIA = [
  { preset: 'rookie', stick: false, pace: 0.8, maxFallsPerLap: 0, minValid: 1 }, { preset: 'rookie', stick: false, pace: 0.9, maxFallsPerLap: 0, minValid: 1 },
  { preset: 'rookie', stick: true, pace: 0.9, maxFallsPerLap: 0, minValid: 1 },
  { preset: 'club', stick: false, pace: 0.8, maxFallsPerLap: 0, minValid: 0.9 }, { preset: 'club', stick: false, pace: 0.88, maxFallsPerLap: 0, minValid: 0.9 },
  { preset: 'club', stick: true, pace: 0.88, maxFallsPerLap: 0, minValid: 1 }, { preset: 'club', stick: true, pace: 0.94, maxFallsPerLap: 0.1, minValid: 0.9 },
  { preset: 'pro', stick: true, pace: 0.8, maxFallsPerLap: 0.1, minValid: 0.9 }, { preset: 'pro', stick: true, pace: 0.88, maxFallsPerLap: 0.2, minValid: 0.8 },
] as const;
