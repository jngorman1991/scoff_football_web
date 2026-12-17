import { writeFile, mkdir } from 'node:fs/promises';
import { SHEET_ID, SEASONS, ALIASES } from './config.mjs';
import { ACHIEVEMENTS } from './achievements.mjs';

const OUT = new URL('../public/data.json', import.meta.url);
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MIN_PAIR_GAMES = 5;
const warnings = new Set();

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// Accepts "01/01/2026" or "9-Jan" (year taken from the season). Returns ISO date or null.
export function parseDate(s, year) {
  s = (s || '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})-([A-Za-z]{3})$/);
  if (m && MONTHS[m[2].toLowerCase()]) return `${year}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

const num = (s) => {
  const n = parseFloat(String(s ?? '').replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

async function fetchTab(gid) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch gid ${gid}: ${res.status}`);
  return parseCsv(await res.text());
}

// Resolve a free-text name to a canonical player name. Returns { name, ownGoal } or null.
export function makeResolver(players) {
  const firstNames = {};
  for (const p of players) {
    const f = p.split(' ')[0];
    firstNames[f] = firstNames[f] ? null : p; // null if ambiguous
  }
  return (raw) => {
    let s = (raw || '').replace(/\[.*?\]/g, '').trim();
    if (!s || /^n\/?a$/i.test(s)) return null;
    let ownGoal = false;
    if (/\s+OG$/i.test(s)) { ownGoal = true; s = s.replace(/\s+OG$/i, '').trim(); }
    const name = players.includes(s) ? s
      : ALIASES[s] && players.includes(ALIASES[s]) ? ALIASES[s]
      : firstNames[s] || null;
    if (!name) { warnings.add(`Unrecognised name "${raw.trim()}"`); return null; }
    return { name, ownGoal };
  };
}

// Players named in free text (e.g. "Best Goal"), in order of first appearance. Case-sensitive, whole words only.
export function findMentions(text, players) {
  if (!text) return [];
  const found = new Map();
  const firstNameCounts = {};
  for (const p of players) firstNameCounts[p.split(' ')[0]] = (firstNameCounts[p.split(' ')[0]] || 0) + 1;
  const patterns = [];
  for (const p of players) {
    patterns.push([p, p]);
    const first = p.split(' ')[0];
    if (first !== p && firstNameCounts[first] === 1) patterns.push([first, p]);
  }
  for (const [alias, p] of Object.entries(ALIASES)) if (players.includes(p)) patterns.push([alias, p]);
  // Longest first so "Jamie G" wins over "Jamie".
  patterns.sort((a, b) => b[0].length - a[0].length);
  let remaining = text;
  for (const [needle, player] of patterns) {
    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Skip single names followed by a capitalised surname (e.g. "Matt Leitch" isn't our Matt).
    const re = new RegExp(`(?<![\\w])${esc}(?![\\w])(?!\\s+[A-Z][a-z]+)`, 'g');
    const match = re.exec(remaining);
    if (match) {
      if (!found.has(player) || found.get(player) > match.index) found.set(player, match.index);
      remaining = remaining.replace(re, (s) => ' '.repeat(s.length));
    }
  }
  return [...found.entries()].sort((a, b) => a[1] - b[1]).map(([p]) => p);
}

function parseAttendance(rows, year) {
  const header = rows[0].map((h) => h.trim());
  const players = header.slice(1).filter(Boolean);
  const byDate = {};
  for (const row of rows.slice(1)) {
    const date = parseDate(row[0], year);
    if (!date) continue;
    const entries = {};
    let any = false;
    players.forEach((p, i) => {
      const v = num(row[i + 1]);
      if (v) { entries[p] = v; any = true; }
    });
    if (any) byDate[date] = entries;
  }
  return { players, byDate };
}

function parseMatches(rows, year) {
  const hi = rows.findIndex((r) => r[0]?.trim() === 'Date');
  if (hi < 0) throw new Error(`No "Date" header row in ${year} match tab`);
  const h = rows[hi].map((x) => x.trim().toLowerCase());
  const col = (name) => h.indexOf(name.toLowerCase());
  const get = (row, name) => (col(name) >= 0 ? (row[col(name)] || '').trim() : '');
  const matches = [];
  for (const row of rows.slice(hi + 1)) {
    const date = parseDate(row[0], year);
    const winner = get(row, 'Next goal wins');
    if (!date || !/^(bibs|shirts)$/i.test(winner)) continue;
    matches.push({
      date,
      season: year,
      winner: winner[0].toUpperCase() + winner.slice(1).toLowerCase(),
      bibsScore: num(get(row, 'Bibs score')),
      shirtsScore: num(get(row, 'Shirts score')),
      bibsSize: num(get(row, 'Bibs Team size')),
      shirtsSize: num(get(row, 'Shirts team size')),
      weather: get(row, 'Weather'),
      temp: num(get(row, 'Temp (°C)')),
      controversy: num(get(row, 'Controversy Rating')),
      mvgkRaw: get(row, 'mvgk'),
      lastScorerRaw: get(row, 'Last goalscorer'),
      highlights: get(row, 'Highlights'),
      bestGoal: get(row, 'Best Goal'),
      comedy: get(row, 'Best Comedy Moment'),
      excuse: get(row, 'Excuse of the week'),
      controversyNotes: get(row, 'Controversy Notes'),
    });
  }
  return matches;
}

async function loadSeason({ year, matchesGid, attendanceGid }) {
  const [mRows, aRows] = await Promise.all([fetchTab(matchesGid), fetchTab(attendanceGid)]);
  const { players, byDate } = parseAttendance(aRows, year);
  const resolve = makeResolver(players);
  const matches = [];
  const nearbyAttendance = (date) => {
    for (const offset of [0, 1, -1, 2, -2]) {
      const d = new Date(date + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + offset);
      const key = d.toISOString().slice(0, 10);
      if (byDate[key]) {
        if (offset) warnings.add(`${date}: using attendance row dated ${key}`);
        return byDate[key];
      }
    }
    return null;
  };
  for (const m of parseMatches(mRows, year)) {
    const att = nearbyAttendance(m.date);
    if (!att) { warnings.add(`${m.date}: match report has no attendance row`); continue; }
    const lineup = {}, spectators = {};
    for (const [p, v] of Object.entries(att)) {
      const side = v > 0 ? 'Bibs' : 'Shirts';
      if (Math.abs(v) >= 0.5) lineup[p] = side; else spectators[p] = side;
    }
    const mvgk = resolve(m.mvgkRaw);
    const last = resolve(m.lastScorerRaw);
    const { mvgkRaw, lastScorerRaw, ...rest } = m;
    matches.push({
      ...rest,
      mvgk: mvgk?.name || mvgkRaw || null,
      mvgkPlayer: mvgk?.name || null,
      lastScorer: last?.name || lastScorerRaw || null,
      lastScorerPlayer: last?.name || null,
      lastScorerOwnGoal: !!last?.ownGoal,
      // The first player named is almost always the scorer / star of the moment.
      bestGoalMentions: findMentions(m.bestGoal, players).slice(0, 1),
      comedyMentions: findMentions(m.comedy, players).slice(0, 1),
      lineup,
      spectators,
    });
  }
  return { year, players, matches };
}

function streaks(results, target) {
  let longest = 0, cur = 0;
  for (const r of results) { cur = r === target ? cur + 1 : 0; longest = Math.max(longest, cur); }
  return { longest, current: cur };
}

export function computeStats(player, matches) {
  const s = {
    games: matches.length, apps: 0, wins: 0, losses: 0, bibs: 0, shirts: 0, spectated: 0,
    mvgk: 0, winningGoals: 0, ownGoalDeciders: 0, bestGoalMentions: 0, comedyMentions: 0,
    underdogWins: 0, coldestTemp: null, maxGoalsInGame: 0, maxControversy: 0,
    goalsFor: 0, goalsAgainst: 0, biggestWin: null, playedFirstGame: false,
  };
  const attended = [], results = [], weather = new Set(), pairs = {};
  matches.forEach((m) => {
    const side = m.lineup[player];
    if (m.spectators[player]) s.spectated++;
    if (m.mvgkPlayer === player) s.mvgk++;
    if (m.lastScorerPlayer === player) m.lastScorerOwnGoal ? s.ownGoalDeciders++ : s.winningGoals++;
    if (m.bestGoalMentions.includes(player)) s.bestGoalMentions++;
    if (m.comedyMentions.includes(player)) s.comedyMentions++;
    attended.push(side ? 'Y' : 'N');
    if (!side) return;
    s.apps++;
    s[side === 'Bibs' ? 'bibs' : 'shirts']++;
    const won = m.winner === side;
    results.push(won ? 'W' : 'L');
    won ? s.wins++ : s.losses++;
    const mine = side === 'Bibs' ? m.bibsScore : m.shirtsScore;
    const theirs = side === 'Bibs' ? m.shirtsScore : m.bibsScore;
    s.goalsFor += mine || 0;
    s.goalsAgainst += theirs || 0;
    const mySize = side === 'Bibs' ? m.bibsSize : m.shirtsSize;
    const theirSize = side === 'Bibs' ? m.shirtsSize : m.bibsSize;
    if (won && mySize != null && theirSize != null && mySize < theirSize) s.underdogWins++;
    if (won && mine != null && theirs != null && (!s.biggestWin || mine - theirs > s.biggestWin.margin)) {
      s.biggestWin = { margin: mine - theirs, score: `${mine}–${theirs}`, date: m.date };
    }
    if (m.temp != null) s.coldestTemp = s.coldestTemp == null ? m.temp : Math.min(s.coldestTemp, m.temp);
    if (m.weather) weather.add(m.weather);
    s.maxGoalsInGame = Math.max(s.maxGoalsInGame, (m.bibsScore || 0) + (m.shirtsScore || 0));
    s.maxControversy = Math.max(s.maxControversy, m.controversy || 0);
    for (const [other, oSide] of Object.entries(m.lineup)) {
      if (other === player) continue;
      const p = (pairs[other] ||= { with: 0, withWins: 0, against: 0, againstWins: 0 });
      if (oSide === side) { p.with++; if (won) p.withWins++; } else { p.against++; if (won) p.againstWins++; }
    }
  });
  // First game of each season in scope.
  const firstGames = new Set();
  matches.forEach((m, i) => { if (i === 0 || matches[i - 1].season !== m.season) firstGames.add(m.date); });
  s.playedFirstGame = matches.some((m) => firstGames.has(m.date) && m.lineup[player]);

  s.winPct = s.apps ? Math.round((100 * s.wins) / s.apps) : 0;
  s.attendancePct = s.games ? Math.round((100 * s.apps) / s.games) : 0;
  s.weatherTypes = weather.size;
  s.avgGoalsFor = s.apps ? +(s.goalsFor / s.apps).toFixed(2) : 0;
  s.avgGoalsAgainst = s.apps ? +(s.goalsAgainst / s.apps).toFixed(2) : 0;
  const a = streaks(attended, 'Y');
  s.longestAppStreak = a.longest; s.currentAppStreak = a.current;
  const w = streaks(results, 'W'), l = streaks(results, 'L');
  s.longestWinStreak = w.longest; s.currentWinStreak = w.current; s.longestLossStreak = l.longest;
  s.form = results.slice(-10);

  const pairList = Object.entries(pairs);
  const best = (key, wins, dir) => {
    const c = pairList.filter(([, p]) => p[key] >= MIN_PAIR_GAMES)
      .map(([name, p]) => ({ name, games: p[key], wins: p[wins], pct: Math.round((100 * p[wins]) / p[key]) }))
      .sort((x, y) => dir * (y.pct - x.pct) || y.games - x.games);
    return c[0] || null;
  };
  s.bestTeammate = best('with', 'withWins', 1);
  s.worstTeammate = best('with', 'withWins', -1);
  s.nemesis = best('against', 'againstWins', -1);
  s.favouriteVictim = best('against', 'againstWins', 1);
  const most = pairList.sort((x, y) => y[1].with - x[1].with)[0];
  s.mostPlayedWith = most ? { name: most[0], games: most[1].with } : null;
  s.achievements = ACHIEVEMENTS.filter((ach) => ach.test(s)).map((ach) => ach.id);
  return s;
}

function buildScope(matches, players) {
  matches = [...matches].sort((a, b) => a.date.localeCompare(b.date));
  const stats = {};
  for (const p of players) {
    const st = computeStats(p, matches);
    if (st.apps || st.spectated) stats[p] = st;
  }
  const rarity = {};
  for (const ach of ACHIEVEMENTS) rarity[ach.id] = Object.values(stats).filter((s) => s.achievements.includes(ach.id)).length;
  return { games: matches.length, stats, rarity };
}

async function main() {
  const seasons = await Promise.all(SEASONS.map(loadSeason));
  const allMatches = seasons.flatMap((s) => s.matches);
  const allPlayers = [...new Set(seasons.flatMap((s) => s.players))].sort();
  const scopes = { all: buildScope(allMatches, allPlayers) };
  for (const s of seasons) scopes[s.year] = buildScope(s.matches, s.players);
  const data = {
    generatedAt: new Date().toISOString(),
    seasons: seasons.map((s) => s.year),
    players: allPlayers.filter((p) => scopes.all.stats[p]),
    achievements: ACHIEVEMENTS.map(({ test, ...a }) => a),
    matches: allMatches.sort((a, b) => b.date.localeCompare(a.date)),
    scopes,
  };
  await mkdir(new URL('.', OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(data));
  for (const w of warnings) console.warn('⚠️ ', w);
  console.log(`Wrote ${allMatches.length} matches, ${data.players.length} players → public/data.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
