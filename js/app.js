// Page behaviour: draws the header, filters and list, and reacts to the person using them.
(function () {
  const TM = globalThis.TM;
  const { t } = TM.i18n;
  const F = TM.filters;
  const $ = id => document.getElementById(id);
  const PREFS = 'full-moon-index.prefs.v1';
  const SHORT = 8;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 60rem)');

  const problems = new Set();
  let ready = false;
  const showProblem = kind => {
    problems.add(kind);
    if (!ready) return;
    $('problem').textContent = [...problems].map(k => t('problem.' + k)).join(' ');
    $('problem').hidden = false;
  };
  // Reading window.localStorage itself can throw when storage is blocked.
  let storage;
  try { storage = window.localStorage; storage.getItem('x'); } catch (e) {
    storage = { getItem: () => null, setItem() {} };
    showProblem('load');
  }
  const store = TM.store.createStore(storage, showProblem);

  let prefs = {};
  try { prefs = JSON.parse(storage.getItem(PREFS)) || {}; } catch (e) { prefs = {}; }
  const savePrefs = () => { try { storage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) { /* only preferences */ } };
  TM.i18n.lang = prefs.lang || (navigator.language || '').slice(0, 2);
  prefs.theme = prefs.theme === 'day' ? 'day' : 'night';

  let state = F.fromHash(location.hash);
  const openRows = new Set();
  const openFacets = new Set(['type', 'my']);
  const longFacets = new Set();
  const facetFind = {};
  let moonShown = 0;

  /* Labels */
  const label = (facet, v) => {
    if (facet === 'score') return v === 'none' ? t('score.none') : v === '10' ? '10' : `${v} – ${v}.5`;
    const prefix = { my: 'status' }[facet] || facet;
    return ['writer', 'artist', 'director', 'composer', 'studio', 'platform'].includes(facet) ? v : t(`${prefix}.${v}`);
  };
  const num = n => new Intl.NumberFormat(TM.i18n.lang === 'pt' ? 'pt-BR' : 'en').format(n);
  function dateText(d) {
    if (!d) return t('f.unknown');
    const [y, m, day] = d.split('-').map(Number);
    if (!m) return String(y);
    const o = day ? { year: 'numeric', month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long' };
    return new Intl.DateTimeFormat(TM.i18n.lang === 'pt' ? 'pt-BR' : 'en-GB', { ...o, timeZone: 'UTC' }).format(Date.UTC(y, m - 1, day || 1));
  }

  /* Header */
  const bigMoonSvg = () => `<svg viewBox="-110 -110 220 220">
    <defs>
      <radialGradient id="glow"><stop offset=".78" stop-color="#f3ebd0" stop-opacity=".34"/><stop offset="1" stop-color="#f3ebd0" stop-opacity="0"/></radialGradient>
      <filter id="ground" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".021" numOctaves="4" seed="28"/>
        <feColorMatrix values="0 0 0 0 .38  0 0 0 0 .41  0 0 0 0 .55  1.9 0 0 0 -.82"/></filter>
      <clipPath id="disc"><circle r="86"/></clipPath><clipPath id="litClip"><path id="litShape"/></clipPath>
    </defs>
    <circle id="moonGlow" r="110" fill="url(#glow)"/>
    <circle r="86" fill="#1b294f"/>
    <g clip-path="url(#disc)" opacity=".35"><rect x="-86" y="-86" width="172" height="172" filter="url(#ground)"/></g>
    <g clip-path="url(#litClip)"><circle r="86" fill="#f3ebd0"/><rect x="-86" y="-86" width="172" height="172" filter="url(#ground)"/></g>
    <circle r="86" fill="none" stroke="#8fa3cf" stroke-opacity=".45"/></svg>`;

  function setMoon(share) {
    $('bigMoon').querySelector('#litShape').setAttribute('d', TM.moon.litPath(share, 86));
    $('bigMoon').querySelector('#moonGlow').setAttribute('opacity', (0.15 + share * 0.85).toFixed(3));
  }
  let moonFrame = 0, moonGoal = null;
  function moveMoon(to) {
    if (to === moonGoal) return; // already there or on its way
    moonGoal = to;
    cancelAnimationFrame(moonFrame);
    const from = moonShown;
    if (calm.matches || document.hidden || Math.abs(to - from) < 1e-6) { moonShown = to; setMoon(to); return; }
    const start = performance.now();
    const step = now => {
      const k = Math.min(1, (now - start) / 900);
      moonShown = from + (to - from) * (1 - Math.pow(1 - k, 3));
      setMoon(moonShown);
      if (k < 1) moonFrame = requestAnimationFrame(step);
    };
    moonFrame = requestAnimationFrame(step);
  }

  // One star per finished work, always in the same place for the same work.
  function starFor(e, i) {
    let h = 2166136261;
    for (const c of e.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const x = h % 1000, y = (h >>> 10) % 500, score = store.get(e.id).score;
    const r = score === undefined ? 1.6 : 1 + score * 0.17;
    return `<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}" opacity="${(0.45 + ((h >>> 20) % 50) / 100).toFixed(2)}"/>`;
  }

  function drawHeader() {
    const all = store.all();
    const c = F.completion(TM.entries, all);
    $('progress').textContent = t('head.progress', { done: num(c.done), total: num(c.total) });
    const pct = c.done && c.share < 0.01 ? '<1' : c.done < c.total ? Math.min(99, Math.round(c.share * 100)) : 100;
    const says = c.done === 0 ? t('head.new') : c.done === c.total ? t('head.full') : t('head.moon', { pct });
    $('moonSays').textContent = says;
    $('bigMoon').setAttribute('aria-label', says);
    $('stars').innerHTML = TM.entries.filter(e => store.status(e.id) === 'done').map(starFor).join('');
    moveMoon(c.share);
    $('phases').setAttribute('aria-label', t('series.strip'));
    const chosen = state.facets.series || [];
    $('phases').innerHTML = TM.SERIES.map(s => {
      const sc = F.completion(TM.entries.filter(e => e.series === s), all);
      return `<button type="button" class="phase" data-series="${s}" aria-pressed="${chosen.includes(s)}" title="${esc(t('stats.of', { done: sc.done, total: sc.total }))}">${TM.moon.small(sc.share)}${esc(t('series.' + s))}</button>`;
    }).join('');
  }

  /* Filters */
  const ORDER = { series: TM.SERIES, type: TM.TYPES, my: TM.store.STATUSES, official: TM.OFFICIAL, release: TM.RELEASE, english: TM.ENGLISH,
    adult: ['no', 'yes'], checked: ['yes', 'no'], score: ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', '0', 'none'] };

  function optionsHtml(key, counts) {
    const chosen = state.facets[key] || [];
    let values = [...counts.keys()];
    if (ORDER[key]) values = ORDER[key].filter(v => counts.has(v));
    else values.sort((a, b) => chosen.includes(b) - chosen.includes(a) || counts.get(b) - counts.get(a) || a.localeCompare(b));
    const long = !ORDER[key] && values.length > SHORT;
    const find = F.normalize(facetFind[key] || '');
    const total = values.length;
    if (find) values = values.filter(v => F.normalize(v).includes(find));
    else if (long && !longFacets.has(key)) values = values.slice(0, Math.max(SHORT, chosen.length));
    return values.map(v => `<label class="opt"><input type="checkbox" data-facet="${key}" value="${esc(v)}"${chosen.includes(v) ? ' checked' : ''}><span>${esc(label(key, v))}</span><small>${num(counts.get(v))}</small></label>`).join('') +
      (long && !find ? `<button type="button" class="link" data-long="${key}">${esc(longFacets.has(key) ? t('btn.less') : t('btn.more', { n: total }))}</button>` : '');
  }

  function drawFilters() {
    const counts = F.facetCounts(TM.entries, state, store.all());
    const box = $('facets');
    const keep = document.activeElement && box.contains(document.activeElement)
      ? { facet: document.activeElement.dataset.facet, value: document.activeElement.value, id: document.activeElement.id, long: document.activeElement.dataset.long } : null;
    if (!box.dataset.lang || box.dataset.lang !== TM.i18n.lang) {
      const years = `<details class="facet" data-key="years"${openFacets.has('years') ? ' open' : ''}><summary>${esc(t('facet.years'))}</summary><div class="facet-body years">
        <label>${esc(t('years.from'))}<input type="number" id="yearFrom" min="1980" max="2100" inputmode="numeric"></label>
        <label>${esc(t('years.to'))}<input type="number" id="yearTo" min="1980" max="2100" inputmode="numeric"></label></div></details>`;
      box.innerHTML = F.FACET_KEYS.map(k => `<details class="facet" data-key="${k}"${openFacets.has(k) ? ' open' : ''}><summary>${esc(t('facet.' + k))} <span class="on"></span></summary><div class="facet-body">` +
        (ORDER[k] ? '' : `<input type="search" class="facet-find" id="find-${k}" data-find="${k}" aria-label="${esc(t('facet.search', { facet: t('facet.' + k) }))}" placeholder="${esc(t('facet.search', { facet: t('facet.' + k) }))}" value="${esc(facetFind[k] || '')}">`) +
        '<div class="opts"></div></div></details>' + (k === 'score' ? years : '')).join('');
      box.dataset.lang = TM.i18n.lang;
    }
    for (const k of F.FACET_KEYS) {
      const el = box.querySelector(`[data-key="${k}"]`);
      el.querySelector('.opts').innerHTML = optionsHtml(k, counts[k]);
      const n = (state.facets[k] || []).length;
      el.querySelector('.on').textContent = n ? `(${n})` : '';
    }
    for (const [id, v] of [['yearFrom', state.from], ['yearTo', state.to]]) if (document.activeElement !== $(id)) $(id).value = v || '';
    if (keep && !document.activeElement?.closest('#facets')) {
      const again = keep.facet ? [...box.querySelectorAll(`[data-facet="${keep.facet}"]`)].find(x => x.value === keep.value) : keep.long ? box.querySelector(`[data-long="${keep.long}"]`) : null;
      if (again) again.focus({ preventScroll: true });
    }
  }

  const cross = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6"/></svg>';
  function drawChips() {
    const chips = [];
    if (state.q) chips.push(['q', '', t('chip.search', { q: state.q })]);
    if (state.from || state.to) chips.push(['years', '', t('chip.years', { a: state.from || t('chip.any'), b: state.to || t('chip.any') })]);
    for (const k of F.FACET_KEYS) for (const v of state.facets[k] || []) chips.push([k, v, `${t('facet.' + k)}: ${label(k, v)}`]);
    $('chips').innerHTML = chips.map(([k, v, text]) => `<button type="button" class="chip" data-chip="${k}" data-value="${esc(v)}" aria-label="${esc(t('chip.remove', { label: text }))}">${esc(text)}${cross}</button>`).join('') +
      (chips.length > 1 ? `<button type="button" class="link" data-clear>${esc(t('btn.clear'))}</button>` : '');
  }

  /* List */
  const fact = (name, value, lang) => (value ? `<dt>${esc(t(name))}</dt><dd${lang ? ` lang="${lang}"` : ''}>${esc(value)}</dd>` : '');
  const isMusic = e => e.type === 'song' || e.type === 'album';

  const unfinishedParts = id => (TM.kids.get(id) || []).filter(k => store.status(k.id) !== 'done' && k.release !== 'upcoming' && k.release !== 'unreleased').map(k => k.id);

  function detailHtml(e) {
    const rec = store.get(e.id);
    const status = store.status(e.id);
    const scores = [];
    for (let s = 10; s >= 0; s -= 0.5) scores.push(`<option value="${s}"${rec.score === s ? ' selected' : ''}>${num(s)}</option>`);
    const dates = dateText(e.date) + (e.dateEnd ? ` – ${dateText(e.dateEnd)}` : '');
    const src = /^https:\/\//.test(e.source) ? `<a href="${esc(e.source)}" target="_blank" rel="noopener noreferrer">${esc(t('f.source'))}: ${esc(new URL(e.source).hostname)}</a>` : '';
    return `<div class="detail" id="d-${esc(e.id)}">
      <p class="desc">${esc(e.desc[TM.i18n.lang] || e.desc.en)}</p>
      <dl class="facts">${fact('f.ja', e.titleJa, 'ja')}${fact('f.aliases', e.aliases.join('; '))}${fact('f.date', dates)}
        ${fact(isMusic(e) ? 'f.lyrics' : 'f.writers', e.writers.join(', '))}${fact(isMusic(e) ? 'f.performers' : 'f.artists', e.artists.join(', '))}
        ${fact('f.directors', e.directors.join(', '))}${fact('f.composers', e.composers.join(', '))}${fact('f.studios', e.studios.join(', '))}
        ${fact('f.platforms', e.platforms.join(', '))}${fact('f.official', t('official.' + e.official))}${fact('f.release', t('release.' + e.release))}
        ${isMusic(e) ? '' : fact('f.english', t('english.' + e.english))}${e.adult ? fact('facet.adult', t('adult.yes')) : ''}</dl>
      <div class="mine">
        <label>${esc(t('f.status'))}<select data-field="status">${TM.store.STATUSES.map(s => `<option value="${s}"${s === status ? ' selected' : ''}>${esc(t('status.' + s))}</option>`).join('')}</select></label>
        <label>${esc(t('f.score'))}<select data-field="score"><option value="">${esc(t('score.none'))}</option>${scores.join('')}</select></label>
        <label>${esc(t('f.finished'))}<input type="date" data-field="finished" value="${esc(rec.finished || '')}"></label>
        <label class="wide">${esc(t('f.note'))}<textarea data-field="note" maxlength="5000" placeholder="${esc(t('f.noteHint'))}">${esc(rec.note || '')}</textarea></label>
      </div>
      ${unfinishedParts(e.id).length ? `<button type="button" class="button parts-all" data-parts>${esc(t('parts.all'))}</button>` : ''}
      <p class="after">${e.verified ? '' : esc(t('f.unverified')) + ' '}${src}</p></div>`;
  }

  function rowParts(e, nested) {
    const status = store.status(e.id);
    const done = status === 'done';
    const kids = TM.kids.get(e.id) || [];
    const bits = [t('type.' + e.type)];
    if (state.group !== 'series' && !nested) bits.push(t('series.' + e.series));
    if (state.group !== 'year' && !nested && e.date) bits.push(e.date.slice(0, 4));
    if (status !== 'none' && status !== 'done') bits.push(t('status.' + status));
    if (e.release === 'upcoming' || e.release === 'unreleased') bits.push(t('release.' + e.release));
    if (e.parent && !nested) bits.push(t('row.partOf', { title: TM.byId.get(e.parent).title }));
    if (kids.length) bits.push(t('row.parts', { done: kids.filter(k => store.status(k.id) === 'done').length, total: kids.length }));
    if (!e.verified) bits.push(t('row.check'));
    const score = store.get(e.id).score;
    const open = openRows.has(e.id);
    return `<div class="row"><button type="button" class="tick" data-tick aria-pressed="${done}" aria-label="${esc(t(done ? 'row.untoggle' : 'row.toggle', { title: e.title }))}">${TM.moon.mark(status)}</button>
      <button type="button" class="open" data-open aria-expanded="${open}"><span class="name">${esc(e.title)}</span><span class="meta">${bits.map(b => `<span>${esc(b)}</span>`).join('')}</span></button>
      ${score === undefined ? '<span></span>' : `<span class="score" aria-label="${esc(t('score.of', { n: num(score) }))}">${num(score)}</span>`}</div>${open ? detailHtml(e) : ''}`;
  }

  function rowHtml(e, children, nested) {
    const kids = children.get(e.id);
    return `<li class="work${store.status(e.id) === 'done' ? ' is-done' : ''}" data-id="${esc(e.id)}"${nested ? ' data-nested' : ''}><div class="self">${rowParts(e, nested)}</div>` +
      (kids ? `<ul class="rows">${kids.map(k => rowHtml(k, children, true)).join('')}</ul>` : '') + '</li>';
  }

  let shown = [];
  function drawList() {
    const progress = store.all();
    shown = F.sortEntries(F.apply(TM.entries, state, progress), state, progress);
    $('count').textContent = shown.length === 1 ? t('list.count1') : t('list.count', { n: num(shown.length) });
    $('filtersDone').textContent = shown.length === 1 ? t('btn.show1') : t('btn.show', { n: num(shown.length) });
    if (!shown.length) {
      $('results').innerHTML = `<div class="empty"><h2>${esc(t('list.empty'))}</h2><p>${esc(t('list.emptyHint'))}</p><button type="button" class="button" data-clear>${esc(t('btn.clear'))}</button></div>`;
      return;
    }
    const { groups, children } = F.groupEntries(shown, state, { series: TM.SERIES, type: TM.TYPES });
    const title = k => (state.group === 'none' ? '' : k === 'unknown' ? t('row.unknownYear') : state.group === 'year' ? k : t(`${state.group}.${k}`));
    $('results').innerHTML = groups.map(gr => `<section class="group">${title(gr.key) ? `<h2>${esc(title(gr.key))}</h2>` : ''}<ul class="rows">${gr.entries.map(e => rowHtml(e, children, false)).join('')}</ul></section>`).join('');
  }

  // Redraw a single row in place, so ticking works never makes the list jump.
  function drawRow(id) {
    const li = $('results').querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!li) return;
    const had = li.firstElementChild.contains(document.activeElement) ? document.activeElement : null;
    const field = had && had.dataset.field, wasTick = had && had.matches('[data-tick]'), wasOpen = had && had.matches('[data-open]');
    li.classList.toggle('is-done', store.status(id) === 'done');
    li.firstElementChild.innerHTML = rowParts(TM.byId.get(id), li.hasAttribute('data-nested'));
    const back = field ? li.querySelector(`[data-field="${field}"]`) : wasTick ? li.querySelector('[data-tick]') : wasOpen ? li.querySelector('[data-open]') : null;
    if (back) back.focus({ preventScroll: true });
  }

  function afterChange(ids) {
    const touched = new Set(ids);
    for (const id of ids) { const p = TM.byId.get(id)?.parent; if (p) touched.add(p); }
    touched.forEach(drawRow);
    drawHeader();
    drawFilters();
  }

  function drawControls() {
    document.documentElement.lang = TM.i18n.lang === 'pt' ? 'pt-BR' : 'en';
    document.documentElement.dataset.theme = prefs.theme;
    for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
    $('theme').textContent = t(prefs.theme === 'night' ? 'btn.theme.day' : 'btn.theme.night');
    $('lang').lang = TM.i18n.lang === 'pt' ? 'en' : 'pt-BR';
    $('q').placeholder = t('search.hint');
    if (document.activeElement !== $('q')) $('q').value = state.q;
    $('filters').setAttribute('aria-label', t('btn.filters'));
    $('sort').innerHTML = ['date-asc', 'date-desc', 'title-asc', 'title-desc', 'score-desc', 'score-asc'].map(v => `<option value="${v}"${v === `${state.sort}-${state.dir}` ? ' selected' : ''}>${esc(t('sort.' + v))}</option>`).join('');
    $('group').innerHTML = ['year', 'series', 'type', 'none'].map(v => `<option value="${v}"${v === state.group ? ' selected' : ''}>${esc(t('group.' + v))}</option>`).join('');
  }
  const drawAll = () => { drawControls(); drawHeader(); drawFilters(); drawChips(); drawList(); };
  function stateChanged() {
    const h = F.toHash(state);
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
    drawHeader(); drawFilters(); drawChips(); drawList();
  }
  function clearFilters() {
    state = { ...F.emptyState(), sort: state.sort, dir: state.dir, group: state.group };
    $('q').value = '';
    stateChanged();
  }

  /* Messages */
  let toastTimer = 0;
  function toast(text, actions) {
    const box = $('toast');
    box.innerHTML = `<span>${esc(text)}</span>`;
    for (const [name, run] of actions || []) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'link'; b.textContent = name;
      b.onclick = () => { box.hidden = true; run(); };
      box.append(b);
    }
    box.hidden = false;
    clearTimeout(toastTimer);
    const hide = () => { if (box.matches(':hover, :focus-within')) toastTimer = setTimeout(hide, 2000); else box.hidden = true; };
    toastTimer = setTimeout(hide, actions ? 9000 : 4500);
  }

  /* Changing progress */
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  // Buttons vanish once used, so keyboard focus goes back to the work they were about.
  const focusRow = (id, part) => $('results').querySelector(`[data-id="${CSS.escape(id)}"] [data-${part}]`)?.focus({ preventScroll: true });
  function finishParts(id) {
    const left = unfinishedParts(id);
    store.updateMany(left, { status: 'done', finished: today() });
    afterChange([id, ...left]);
    toast(t('msg.parts', { n: left.length }));
  }
  function setStatus(id, status) {
    const before = { status: store.status(id), finished: store.get(id).finished || '' };
    const patch = { status };
    if (status === 'done' && !before.finished) patch.finished = today();
    if (status === 'none') patch.finished = '';
    store.update(id, patch);
    afterChange([id]);
    const undo = [t('undo'), () => { store.update(id, before); afterChange([id]); toast(t('msg.undone')); focusRow(id, 'tick'); }];
    if (status !== 'done') { if (before.status === 'done') toast(t('status.' + status), [undo]); return; }
    const left = unfinishedParts(id);
    const title = TM.byId.get(id).title;
    if (!left.length) { toast(t('msg.done', { title }), [undo]); return; }
    toast(`${t('msg.done', { title })} ${t('parts.ask', { n: left.length })}`, [
      [t('parts.yes'), () => { finishParts(id); focusRow(id, 'tick'); }],
      [t('parts.no'), () => focusRow(id, 'tick')], undo]);
  }

  $('results').addEventListener('click', ev => {
    const li = ev.target.closest('.work');
    if (!li) return;
    const id = li.dataset.id;
    if (ev.target.closest('[data-tick]')) setStatus(id, store.status(id) === 'done' ? 'none' : 'done');
    else if (ev.target.closest('[data-parts]')) { finishParts(id); focusRow(id, 'open'); }
    else if (ev.target.closest('[data-open]')) { openRows.has(id) ? openRows.delete(id) : openRows.add(id); drawRow(id); }
  });
  $('results').addEventListener('change', ev => {
    const field = ev.target.dataset.field;
    if (!field) return;
    const id = ev.target.closest('.work').dataset.id;
    if (field === 'status') setStatus(id, ev.target.value);
    else { store.update(id, { [field]: ev.target.value }); if (field === 'score') afterChange([id]); }
  });
  // Notes are saved while typing, so closing the tab loses nothing.
  $('results').addEventListener('input', ev => {
    if (ev.target.dataset.field === 'note') store.update(ev.target.closest('.work').dataset.id, { note: ev.target.value });
  });

  /* Filter events */
  const toggleFacet = (key, value) => {
    const cur = state.facets[key] || [];
    const next = cur.includes(value) ? cur.filter(v => v !== value) : [...cur, value];
    const facets = { ...state.facets };
    if (next.length) facets[key] = next; else delete facets[key];
    state = { ...state, facets };
    stateChanged();
  };
  document.addEventListener('click', ev => { if (ev.target.closest('[data-clear]')) { clearFilters(); $('list').focus({ preventScroll: true }); } });
  $('clearAll').onclick = clearFilters;
  $('phases').addEventListener('click', ev => {
    const b = ev.target.closest('[data-series]');
    if (!b) return;
    const s = b.dataset.series, x = $('phases').scrollLeft;
    toggleFacet('series', s);
    $('phases').scrollLeft = x;
    $('phases').querySelector(`[data-series="${s}"]`).focus({ preventScroll: true });
  });
  $('facets').addEventListener('change', ev => {
    if (ev.target.dataset.facet) toggleFacet(ev.target.dataset.facet, ev.target.value);
    else if (ev.target.id === 'yearFrom' || ev.target.id === 'yearTo') {
      const v = /^\d{4}$/.test(ev.target.value) ? Number(ev.target.value) : null;
      state = { ...state, [ev.target.id === 'yearFrom' ? 'from' : 'to']: v };
      stateChanged();
    }
  });
  $('facets').addEventListener('input', ev => { if (ev.target.dataset.find) { facetFind[ev.target.dataset.find] = ev.target.value; drawFilters(); } });
  $('facets').addEventListener('click', ev => {
    const k = ev.target.dataset.long;
    if (k) { longFacets.has(k) ? longFacets.delete(k) : longFacets.add(k); drawFilters(); }
  });
  $('facets').addEventListener('toggle', ev => { const k = ev.target.dataset.key; if (k) ev.target.open ? openFacets.add(k) : openFacets.delete(k); }, true);
  $('chips').addEventListener('click', ev => {
    const c = ev.target.closest('[data-chip]');
    if (!c) return;
    const k = c.dataset.chip;
    if (k === 'q') { state = { ...state, q: '' }; $('q').value = ''; stateChanged(); }
    else if (k === 'years') { state = { ...state, from: null, to: null }; stateChanged(); }
    else toggleFacet(k, c.dataset.value);
    ($('chips').querySelector('button') || $('q')).focus({ preventScroll: true });
  });
  let typing = 0;
  $('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { state = { ...state, q: $('q').value.trim() }; stateChanged(); }, 160); });
  $('sort').onchange = ev => { const [sort, dir] = ev.target.value.split('-'); state = { ...state, sort, dir }; stateChanged(); };
  $('group').onchange = ev => { state = { ...state, group: ev.target.value }; stateChanged(); };
  window.addEventListener('hashchange', () => { state = F.fromHash(location.hash); $('q').value = state.q; drawAll(); });
  $('openFilters').onclick = () => $('filters').showModal();
  $('filtersDone').onclick = () => $('filters').close();
  narrow.addEventListener('change', () => { if ($('filters').open) $('filters').close(); });
  for (const id of ['filters', 'stats', 'data']) $(id).addEventListener('click', ev => { if (ev.target === $(id) && $(id).open) $(id).close(); });

  $('pick').onclick = () => {
    const pool = F.apply(TM.entries, state, store.all()).filter(e => ['none', 'planned'].includes(store.status(e.id)) && (e.release === 'released' || e.release === 'ongoing'));
    if (!pool.length) { toast(t('msg.pickNone')); return; }
    const e = pool[Math.floor(Math.random() * pool.length)];
    openRows.add(e.id);
    drawRow(e.id);
    const li = $('results').querySelector(`[data-id="${CSS.escape(e.id)}"]`);
    li.scrollIntoView({ block: 'center', behavior: 'instant' });
    li.querySelector('[data-open]').focus({ preventScroll: true });
    toast(t('msg.picked', { title: e.title }));
  };
  $('lang').onclick = () => { TM.i18n.lang = prefs.lang = TM.i18n.lang === 'pt' ? 'en' : 'pt'; savePrefs(); drawAll(); };
  $('theme').onclick = () => { prefs.theme = prefs.theme === 'night' ? 'day' : 'night'; savePrefs(); drawControls(); };

  /* Statistics and backup */
  const head = (id, key) => `<div class="panel-head"><h2 id="${id}">${esc(t(key))}</h2><button type="button" class="link" data-close>${esc(t('btn.close'))}</button></div>`;
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-close]'); if (b) b.closest('dialog').close(); });
  $('openStats').onclick = () => {
    const all = store.all();
    const count = s => TM.entries.filter(e => store.status(e.id) === s).length;
    const scores = TM.entries.map(e => store.get(e.id).score).filter(s => s !== undefined);
    const avg = scores.length ? new Intl.NumberFormat(TM.i18n.lang === 'pt' ? 'pt-BR' : 'en', { maximumFractionDigits: 1 }).format(scores.reduce((a, b) => a + b, 0) / scores.length) : t('score.none');
    const block = (title, keys, field) => `<h3>${esc(t(title))}</h3><ul class="stat-grid">` + keys.map(k => {
      const c = F.completion(TM.entries.filter(e => e[field] === k), all);
      return c.total ? `<li>${TM.moon.small(c.share)}<span>${esc(t(`${field}.${k}`))}<small>${esc(t('stats.of', { done: c.done, total: c.total }))}</small></span></li>` : '';
    }).join('') + '</ul>';
    $('stats').innerHTML = head('statsTitle', 'stats.title') + [['stats.finished', num(count('done'))], ['stats.progress', num(count('progress'))], ['stats.planned', num(count('planned'))], ['stats.average', avg]]
      .map(([k, v]) => `<p class="stat-line">${esc(t(k))}: <strong>${esc(v)}</strong></p>`).join('') + block('stats.bySeries', TM.SERIES, 'series') + block('stats.byType', TM.TYPES, 'type');
    $('stats').showModal();
  };
  function drawData(asking) {
    $('data').innerHTML = head('dataTitle', 'data.title') + `<p>${esc(t('data.text'))}</p><div class="data-actions"><button type="button" class="button strong" id="doExport">${esc(t('data.export'))}</button><button type="button" class="button" id="doImport">${esc(t('data.import'))}</button></div><p class="hint">${esc(t('data.importHint'))}</p>
      <div class="erase">${asking ? `<p>${esc(t('data.eraseAsk', { n: num(store.count()) }))}</p><div class="data-actions"><button type="button" class="button" id="eraseNo">${esc(t('data.eraseNo'))}</button><button type="button" class="button danger" id="eraseYes">${esc(t('data.eraseYes'))}</button></div>`
        : `<button type="button" class="button danger" id="erase"${store.count() ? '' : ' disabled'}>${esc(t('data.erase'))}</button>`}</div>`;
    $('doExport').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' }));
      a.download = `full-moon-index-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      $('data').close();
      toast(t('msg.exported'));
    };
    $('doImport').onclick = () => $('importFile').click();
    if (asking) {
      $('eraseNo').onclick = () => drawData(false);
      $('eraseYes').onclick = () => { store.clear(); $('data').close(); drawAll(); toast(t('msg.cleared')); };
      $('eraseNo').focus();
    } else $('erase').onclick = () => drawData(true);
  }
  $('openData').onclick = () => { drawData(false); $('data').showModal(); };
  $('importFile').onchange = async ev => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    let n = -1;
    try { n = store.importText(await file.text()); } catch (e) { /* reported below */ }
    if ($('data').open) $('data').close();
    if (n < 0) { toast(t('msg.importBad')); return; }
    drawAll();
    toast(t('msg.imported', { n }));
  };
  // Keep two open tabs in step.
  window.addEventListener('storage', ev => { if (ev.key === store.key || ev.key === null) { store.reload(); drawAll(); } });

  TM.kids = new Map();
  for (const e of TM.entries) if (e.parent) TM.kids.set(e.parent, [...(TM.kids.get(e.parent) || []), e]);
  $('bigMoon').innerHTML = bigMoonSvg();
  ready = true;
  if (problems.size) showProblem([...problems][0]);
  drawAll();
})();
