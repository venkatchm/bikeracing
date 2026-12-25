/**
 * ACCEPTANCE CRITERIA. Written before the physics was tuned. Locked by verification/criteria.lock (SHA-256),
 * which tests/unit/criteria-lock.test.ts checks. If a fix needs one of these numbers to move, the fix is wrong,
 * or the change needs the project owner's explicit sign-off and an entry in verification/CHANGES.md.
 */
export const CRITERIA = {
  // Straight line
  accel0to100s: [2.3, 3.8], accel0to200s: [4.6, 8.0], topSpeedKmh: [300, 365],
  brake200to0m: [105, 175], peakDecelG: [1.0, 1.7], rearOnlyVsBothMin: 1.7,
  frontLoadShareBrakingMin: 0.82, rearLoadShareAccelMin: 0.72,
  // Cornering
  maxSustainedLeanDeg: [48, 62], leanEquilibriumErr: 0.1, flipFlop40DegS: [0.6, 2.4], countersteerMinSpeedKmh: 60,
  // Surfaces
  gravelDecelG: [0.35, 1.2], grassGripRatioMax: 0.6,
  // Assists and crashes
  absFullBrakeMustNotCrash: true, noAbsFullFrontMustCrashOrLift: true, crashRecoverS: 8,
  // Laps
  autopilotLapS: [94, 125], lapTimeErrS: 0.005, perturbedLapCompletionMin: 1.0,
  // Numerics
  maxAbsSpeed: 120, maxAbsLeanRad: 1.75, energyGainCoastJ: 60, minScenarios: 100,
} as const;
