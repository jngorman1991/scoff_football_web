export const SHEET_ID = '1sPCKgwa_SKahOUS_sCidVbqTot9LUpW8KnCvv0rm6I4';

// Each season needs its match-report tab and attendance tab (gid is in the sheet URL: ...#gid=123).
export const SEASONS = [
  { year: 2026, matchesGid: '392171623', attendanceGid: '565300598' },
  { year: 2025, matchesGid: '0', attendanceGid: '1809567285' },
];

// Free-text names (mvgk, last goalscorer, highlights) -> attendance column name.
export const ALIASES = {
  'David Pink': 'David P',
  'David Steele': 'David S',
  Aaron: 'Aron',
  Oliie: 'Ollie',
};
