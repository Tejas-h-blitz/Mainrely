export const riskThresholds = {
  modelVersion: 1,
  activeWindowDays: 90,
  decayHalfLifeDays: 90,
  highMaxContributorCount: 1,
  mediumTopContributorShare: 0.55,
  highTopContributorShare: 0.75,
  mediumStaleDays: 90,
  highStaleDays: 180,
} as const;
