const app = document.getElementById('app');
const seasonSelect = document.getElementById('season');
const who = document.getElementById('who');
const STORAGE_KEY = 'scoff-player';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const link = (params) => '#' + new URLSearchParams(params).toString();

let data;

function getState() {
  const p = new URLSearchParams(location.hash.slice(1));
  return {
    player: p.get('player') || '',
    season: p.get('season') || String(data.seasons[0]),
    view: p.get('view') || '',
  };
}

function go(changes) {
  const s = { ...getState(), ...changes };
  const params = {};
  if (s.player) params.player = s.player;
  if (s.season) params.season = s.season;
  if (s.view) params.view = s.view;
  location.hash = new URLSearchParams(params).toString();
}

function seasonLabel(season) { return season === 'all' ? 'All time' : season; }

function renderHeader({ player, season, view }) {
  seasonSelect.innerHTML = [...data.seasons.map(String), 'all']
    .map((s) => `<option value="${s}" ${s === season ? 'selected' : ''}>${seasonLabel(s)}</option>`).join('');
  who.innerHTML = player
    ? `<a href="${link({ player, season })}" class="${!view ? 'active' : ''}">👤 ${esc(player)}</a> <button id="switch" class="link">switch</button>`
    : '';
  document.getElementById('switch')?.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    go({ player: '', view: '' });
  });
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === view);
    a.href = link({ ...(player && { player }), season, view: a.dataset.nav });
  });
}

function renderPicker({ season }) {
  app.innerHTML = `
    <section class="card">
      <h1>Who are you?</h1>
      <p class="muted">Pick your name to see your stats and achievements. We'll remember you on this device.</p>
      <div class="picker">
        ${data.players.map((p) => `<button data-player="${esc(p)}">${esc(p)}</button>`).join('')}
      </div>
    </section>`;
  app.querySelectorAll('[data-player]').forEach((b) => b.addEventListener('click', () => {
    localStorage.setItem(STORAGE_KEY, b.dataset.player);
    go({ player: b.dataset.player, season, view: '' });
  }));
}

function tile(label, value, sub = '') {
  return `<div class="tile"><div class="value">${value}</div><div class="label">${label}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

function personLink(p, season, extra = '') {
  if (!p) return '<span class="muted">Not enough games yet</span>';
  return `<a href="${link({ player: p.name, season })}">${esc(p.name)}</a> <span class="muted">${extra}</span>`;
}

function renderPlayer({ player, season }) {
  const scope = data.scopes[season];
  const s = scope?.stats[player];
  if (!s) {
    app.innerHTML = `<section class="card"><h1>${esc(player)}</h1><p>No games recorded in ${seasonLabel(season)}.</p></section>`;
    return;
  }
  const playerCount = Object.keys(scope.stats).length;
  const earned = new Set(s.achievements);
  const achievements = [...data.achievements].sort((a, b) => earned.has(b.id) - earned.has(a.id));
  const matches = data.matches.filter((m) => (season === 'all' || String(m.season) === season) && (m.lineup[player] || m.spectators[player]));
  const bibsPct = s.apps ? Math.round((100 * s.bibs) / s.apps) : 0;

  app.innerHTML = `
    <section class="card hero">
      <div>
        <h1>${esc(player)}</h1>
        <p class="muted">${seasonLabel(season)} · ${s.apps} of ${scope.games} games · ${earned.size}/${data.achievements.length} achievements</p>
      </div>
      <div class="form" title="Last 10 results (oldest → newest)">
        ${s.form.map((r) => `<span class="chip ${r}">${r}</span>`).join('')}
      </div>
    </section>

    <section class="tiles">
      ${tile('Appearances', s.apps, `${s.attendancePct}% attendance`)}
      ${tile('Wins', s.wins, `${s.winPct}% win rate`)}
      ${tile('Winning goals', s.winningGoals, 'next-goal-wins deciders')}
      ${tile('MVGK', s.mvgk, 'most valuable goalkeeper')}
      ${tile('Best win streak', s.longestWinStreak, s.currentWinStreak ? `on a run of ${s.currentWinStreak} now 🔥` : '')}
      ${tile('Attendance streak', s.currentAppStreak, `best: ${s.longestAppStreak}`)}
      ${tile('Team goals / game', s.avgGoalsFor, `conceded ${s.avgGoalsAgainst}`)}
      ${tile('Biggest win', s.biggestWin ? s.biggestWin.score : '–', s.biggestWin ? fmtDate(s.biggestWin.date) : '')}
    </section>

    <section class="card">
      <h2>Bibs vs Shirts</h2>
      <div class="bar"><div class="bibs" style="width:${bibsPct}%">${s.bibs ? `Bibs ${s.bibs}` : ''}</div><div class="shirts">${s.shirts ? `Shirts ${s.shirts}` : ''}</div></div>
    </section>

    <section class="card">
      <h2>Friends &amp; foes <span class="muted small">(min 5 games)</span></h2>
      <dl class="pairs">
        <dt>🤝 Best teammate</dt><dd>${personLink(s.bestTeammate, season, s.bestTeammate && `won ${s.bestTeammate.wins}/${s.bestTeammate.games} together`)}</dd>
        <dt>😬 Cursed partnership</dt><dd>${personLink(s.worstTeammate, season, s.worstTeammate && `won ${s.worstTeammate.wins}/${s.worstTeammate.games} together`)}</dd>
        <dt>😈 Nemesis</dt><dd>${personLink(s.nemesis, season, s.nemesis && `won ${s.nemesis.wins}/${s.nemesis.games} against`)}</dd>
        <dt>🎯 Favourite victim</dt><dd>${personLink(s.favouriteVictim, season, s.favouriteVictim && `won ${s.favouriteVictim.wins}/${s.favouriteVictim.games} against`)}</dd>
        <dt>👯 Most played with</dt><dd>${personLink(s.mostPlayedWith, season, s.mostPlayedWith && `${s.mostPlayedWith.games} games on the same side`)}</dd>
      </dl>
    </section>

    <section class="card">
      <h2>Achievements <span class="muted small">${earned.size}/${data.achievements.length}</span></h2>
      <div class="achievements">
        ${achievements.map((a) => `
          <div class="ach ${earned.has(a.id) ? 'earned' : 'locked'}">
            <div class="icon">${a.icon}</div>
            <div><strong>${esc(a.name)}</strong><div class="small">${esc(a.desc)}</div>
            <div class="small muted">${scope.rarity[a.id]} of ${playerCount} players</div></div>
          </div>`).join('')}
      </div>
    </section>

    <section class="card">
      <h2>Match history</h2>
      ${matches.map((m) => matchRow(m, player)).join('') || '<p class="muted">No games.</p>'}
    </section>`;
}

function matchRow(m, player) {
  const side = m.lineup[player];
  const result = side ? (m.winner === side ? 'W' : 'L') : '👀';
  const tags = [];
  if (m.lastScorerPlayer === player) tags.push(m.lastScorerOwnGoal ? '🙈 Own-goal decider' : '🎯 Winning goal');
  if (m.mvgkPlayer === player) tags.push('🧤 MVGK');
  if (m.bestGoalMentions.includes(player)) tags.push('⚽ Best goal');
  if (m.comedyMentions.includes(player)) tags.push('🤡 Comedy moment');
  if (!side) tags.push(`Spectating (${m.spectators[player]} fan)`);
  return `
    <details class="match">
      <summary>
        <span class="chip ${result}">${result}</span>
        <span class="date">${fmtDate(m.date)}</span>
        <span>${side ? `<span class="side ${side}">${side}</span>` : ''} Bibs ${m.bibsScore ?? '?'}–${m.shirtsScore ?? '?'} Shirts</span>
        <span class="weather">${esc(m.weather)} ${m.temp ?? ''}°</span>
        <span class="tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</span>
      </summary>
      <div class="report">
        ${m.highlights ? `<p>${esc(m.highlights)}</p>` : ''}
        <ul>
          ${m.bestGoal ? `<li><strong>Best goal:</strong> ${esc(m.bestGoal)}</li>` : ''}
          ${m.comedy ? `<li><strong>Comedy moment:</strong> ${esc(m.comedy)}</li>` : ''}
          ${m.lastScorer ? `<li><strong>Winning goal:</strong> ${esc(m.lastScorer)}</li>` : ''}
          ${m.mvgk ? `<li><strong>MVGK:</strong> ${esc(m.mvgk)}</li>` : ''}
          ${m.controversy != null ? `<li><strong>Controversy:</strong> ${m.controversy}/100 ${m.controversyNotes ? '– ' + esc(m.controversyNotes) : ''}</li>` : ''}
          ${m.excuse ? `<li><strong>Excuse of the week:</strong> ${esc(m.excuse)}</li>` : ''}
        </ul>
      </div>
    </details>`;
}

const COLUMNS = [
  ['apps', 'Apps'], ['wins', 'Wins'], ['winPct', 'Win %'], ['winningGoals', 'Winners'],
  ['mvgk', 'MVGK'], ['longestWinStreak', 'Win streak'], ['achievementCount', '🏅'],
];
let sortKey = 'apps';

function renderLeaderboard({ player, season }) {
  const scope = data.scopes[season];
  const minGames = Math.max(5, Math.round(scope.games * 0.2));
  const qualifies = (r) => sortKey !== 'winPct' || r.apps >= minGames;
  const rows = Object.entries(scope.stats)
    .filter(([, s]) => s.apps > 0)
    .map(([name, s]) => ({ name, ...s, achievementCount: s.achievements.length }))
    .sort((a, b) => qualifies(b) - qualifies(a) || b[sortKey] - a[sortKey] || b.apps - a.apps);
  app.innerHTML = `
    <section class="card">
      <h1>Leaderboard <span class="muted small">${seasonLabel(season)} · ${scope.games} games</span></h1>
      ${sortKey === 'winPct' ? `<p class="muted small">Win % ranking needs at least ${minGames} games.</p>` : ''}
      <div class="table-wrap"><table>
        <thead><tr><th>#</th><th>Player</th>${COLUMNS.map(([k, l]) => `<th><button class="link ${k === sortKey ? 'active' : ''}" data-sort="${k}">${l}</button></th>`).join('')}</tr></thead>
        <tbody>${rows.map((r, i) => `
          <tr class="${r.name === player ? 'me' : ''} ${qualifies(r) ? '' : 'unranked'}"><td>${qualifies(r) ? i + 1 : '–'}</td>
          <td><a href="${link({ player: r.name, season })}">${esc(r.name)}</a></td>
          ${COLUMNS.map(([k]) => `<td>${r[k]}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table></div>
    </section>`;
  app.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    sortKey = b.dataset.sort;
    renderLeaderboard({ player, season });
  }));
}

function render() {
  const state = getState();
  if (!data.scopes[state.season]) state.season = String(data.seasons[0]);
  if (state.player && !data.players.includes(state.player)) state.player = '';
  renderHeader(state);
  if (state.view === 'leaderboard') renderLeaderboard(state);
  else if (state.player) renderPlayer(state);
  else renderPicker(state);
  window.scrollTo(0, 0);
}

seasonSelect.addEventListener('change', () => go({ season: seasonSelect.value }));
window.addEventListener('hashchange', render);

try {
  data = await (await fetch('data.json', { cache: 'no-cache' })).json();
  document.getElementById('footer').textContent = `Data updated ${new Date(data.generatedAt).toLocaleString('en-GB')}`;
  const saved = localStorage.getItem(STORAGE_KEY);
  // Push the remembered player on top of the picker so Back returns to the name screen.
  if (!location.hash.slice(1) && saved && data.players.includes(saved)) go({ player: saved });
  else render();
} catch (e) {
  app.innerHTML = `<p>Couldn't load stats. Run <code>npm run build</code> first.</p>`;
  console.error(e);
}
