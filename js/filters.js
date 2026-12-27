// Search, filter, sort and group. Pure functions: no page access, so they can be tested in Node.
(function (g) {
  const TM = (g.TM = g.TM || {});

  const normalize = s =>
    String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  const isMusic = e => e.type === 'song' || e.type === 'album';

  // Each facet returns the values an entry has. Values within a facet are OR-ed, facets are AND-ed.
  // state.facets holds the values to show, state.not the values to hide. Hiding wins.
  const FACETS = {
    series: e => [e.series],
    part: e => (e.part ? [e.part] : []),
    type: e => [e.type],
    my: (e, p) => [(p[e.id] && p[e.id].status) || 'none'],
    score: (e, p) => {
      const s = p[e.id] && p[e.id].score;
      return [s === undefined ? 'none' : String(Math.floor(s))];
    },
    writer: e => e.writers,
    artist: e => e.artists,
    director: e => e.directors || [],
    composer: e => e.composers || [],
    official: e => [e.official],
    release: e => [e.release],
    // Music has no translation to look for, so it stays out of this filter.
    english: e => (isMusic(e) ? [] : [e.english || 'unknown']),
    platform: e => e.platforms,
    studio: e => e.studios,
    adult: e => [e.adult ? 'yes' : 'no'],
    checked: e => [e.verified ? 'yes' : 'no'],
  };
  const FACET_KEYS = Object.keys(FACETS);
  // Parts only mean something in FGO mode, and series everywhere else. Music leaves out what no song or album has.
  const NO_FACET = { all: ['part'], fgo: ['series'], music: ['part', 'director', 'english', 'platform', 'adult'] };
  const facetKeys = mode => FACET_KEYS.filter(k => !NO_FACET[mode].includes(k));
  // One entry per mode. The first grouping is the one it opens with.
  const GROUPS = { all: ['year', 'series', 'type', 'none'], fgo: ['part', 'year', 'type', 'none'], music: ['series', 'year', 'type', 'none'] };

  const yearOf = e => (e.date ? Number(e.date.slice(0, 4)) : null);
  const emptyState = wanted => {
    const mode = Object.hasOwn(GROUPS, wanted || '') ? wanted : 'all';
    return { mode, q: '', from: null, to: null, sort: 'date', dir: 'asc', group: GROUPS[mode][0], facets: {}, not: {} };
  };

  function searchText(e) {
    if (!e._search) {
      e._search = ' ' + normalize([e.title, e.titleJa, ...e.aliases, ...e.writers, ...e.artists, ...(e.directors || []), ...(e.composers || []), ...e.studios].join(' '));
    }
    return e._search;
  }

  function matchesText(e, q) {
    const words = normalize(q).split(' ').filter(Boolean);
    const hay = searchText(e);
    return words.every(w => hay.includes(w));
  }

  function matchesYears(e, from, to) {
    if (!from && !to) return true;
    const y = yearOf(e);
    if (y === null) return false;
    return (!from || y >= from) && (!to || y <= to);
  }

  function matchesFacet(e, key, wanted, progress) {
    if (!wanted || !wanted.length) return true;
    return FACETS[key](e, progress).some(v => wanted.includes(v));
  }

  const isHidden = (e, key, hidden, progress) => !!hidden && !!hidden.length && FACETS[key](e, progress).some(v => hidden.includes(v));

  function matches(e, state, progress, skipFacet) {
    if (!matchesYears(e, state.from, state.to) || !matchesText(e, state.q)) return false;
    return FACET_KEYS.every(k => k === skipFacet || (matchesFacet(e, k, state.facets[k], progress) && !isHidden(e, k, state.not[k], progress)));
  }

  const apply = (entries, state, progress) => entries.filter(e => matches(e, state, progress));

  // How many works each option would give, taking every other active filter into account.
  // A hidden option shows how many works it hides.
  function facetCounts(entries, state, progress) {
    const counts = {};
    for (const key of FACET_KEYS) {
      const m = new Map(), hidden = state.not[key] || [];
      for (const e of entries) {
        if (!matches(e, state, progress, key)) continue;
        const values = FACETS[key](e, progress);
        const hiding = values.filter(v => hidden.includes(v));
        for (const v of values) if (hiding.every(h => h === v)) m.set(v, (m.get(v) || 0) + 1);
      }
      for (const v of [...(state.facets[key] || []), ...hidden]) if (!m.has(v)) m.set(v, 0);
      counts[key] = m;
    }
    return counts;
  }

  // Adds the value to one list ("facets" shows, "not" hides) or takes it back out. It is never in both.
  function toggle(state, list, key, value) {
    const without = values => (values || []).filter(v => v !== value);
    const next = { ...state, facets: { ...state.facets }, not: { ...state.not } };
    const had = (state[list][key] || []).includes(value);
    for (const l of ['facets', 'not']) {
      const values = l === list && !had ? [...without(state[l][key]), value] : without(state[l][key]);
      if (values.length) next[l][key] = values; else delete next[l][key];
    }
    return next;
  }

  function comparator(state, progress) {
    const flip = state.dir === 'desc' ? -1 : 1;
    const byTitle = (a, b) => a.title.localeCompare(b.title, 'en', { numeric: true, sensitivity: 'base' });
    // Missing values always go last, whichever direction is chosen.
    const withMissing = (x, y, cmp) => (x === null && y === null ? 0 : x === null ? 1 : y === null ? -1 : flip * cmp(x, y));
    const text = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
    const score = e => { const s = progress[e.id] && progress[e.id].score; return s === undefined ? null : s; };
    if (state.sort === 'title') return (a, b) => flip * byTitle(a, b);
    if (state.sort === 'score') return (a, b) => withMissing(score(a), score(b), (x, y) => x - y) || byTitle(a, b);
    const order = (a, b) => (a.order === undefined || b.order === undefined ? 0 : flip * (a.order - b.order));
    return (a, b) => withMissing(a.date || null, b.date || null, text) || order(a, b) || byTitle(a, b);
  }

  const sortEntries = (entries, state, progress) => entries.slice().sort(comparator(state, progress));

  // Entries arrive sorted. A part is nested under its parent when both are in the results.
  function groupEntries(sorted, state, order) {
    const present = new Set(sorted.map(e => e.id));
    const children = new Map();
    const top = [];
    for (const e of sorted) {
      if (e.parent && present.has(e.parent)) {
        if (!children.has(e.parent)) children.set(e.parent, []);
        children.get(e.parent).push(e);
      } else top.push(e);
    }
    for (const list of children.values()) list.sort((a, b) => a.index - b.index);
    const keyOf = {
      year: e => (e.date ? e.date.slice(0, 4) : e.waiting ? 'waiting' : 'unknown'),
      part: e => e.part,
      series: e => e.series,
      type: e => e.type,
      none: () => 'all',
    }[state.group] || (() => 'all');
    const groups = new Map();
    for (const e of top) {
      const k = keyOf(e);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    let list = [...groups].map(([key, entries]) => ({ key, entries }));
    if (state.group === 'year') {
      const flip = state.sort === 'date' && state.dir === 'desc' ? -1 : 1;
      const late = k => (k === 'unknown' ? 2 : k === 'waiting' ? 1 : 0);
      list.sort((a, b) => late(a.key) - late(b.key) || flip * (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    } else if (order && order[state.group]) {
      const pos = k => { const i = order[state.group].indexOf(k); return i < 0 ? 999 : i; };
      list.sort((a, b) => pos(a.key) - pos(b.key));
    }
    return { groups: list, children };
  }

  // Works that are not out yet are left out of the total, so the moon can become full.
  function completion(entries, progress) {
    let done = 0, total = 0;
    for (const e of entries) {
      const isDone = !!progress[e.id] && progress[e.id].status === 'done';
      if (isDone) done++;
      if (isDone || e.release === 'released' || e.release === 'ongoing') total++;
    }
    return { done, total, share: total ? done / total : 0 };
  }

  // Splits one group by type, in the order given.
  function blocks(entries, order) {
    const map = new Map();
    for (const e of entries) {
      if (!map.has(e.type)) map.set(e.type, []);
      map.get(e.type).push(e);
    }
    return [...map].map(([key, list]) => ({ key, entries: list })).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }

  // Songs and albums are counted in music mode, and everything else in the main list.
  const musicPool = entries => entries.filter(isMusic);
  const worksPool = entries => entries.filter(e => !isMusic(e));

  /* FGO mode */

  // What FGO mode counts: the game's stories, as released on the chosen server, and the FGO works from the main list.
  // The game and its parts are headings there, so they are left out. The originals are not changed.
  function fgoPool(entries, story, { server, today, headings }) {
    const skip = new Set(headings);
    const works = entries.filter(e => e.series === 'fate-grand-order' && !skip.has(e.id))
      .map(e => ({ ...e, part: 'other', parent: skip.has(e.parent) ? null : e.parent }));
    const stories = story.map(e => {
      const en = server === 'en';
      const date = en ? e.dateEn : e.date;
      const out = !!date && date <= today;
      return { ...e, dateJp: e.date, dateEndJp: e.dateEnd, date, dateEnd: en ? e.dateEndEn : e.dateEnd, release: out ? 'released' : 'upcoming',
        english: e.dateEn && e.dateEn <= today ? 'official' : 'none', waiting: en && !out };
    });
    return [...stories, ...works];
  }

  // The main story is read in order, so the next one is the first that is out and still open.
  function nextChapter(pool, progress) {
    const open = pool.filter(e => e.type === 'story-chapter' && e.release === 'released' && !['done', 'dropped'].includes(progress[e.id]?.status));
    return open.sort((a, b) => a.order - b.order)[0] || null;
  }

  function partComplete(pool, part, progress) {
    const chapters = pool.filter(e => e.part === part && e.type === 'story-chapter');
    return chapters.length > 0 && chapters.every(e => progress[e.id]?.status === 'done');
  }

  function toHash(state) {
    const base = emptyState(state.mode);
    const p = new URLSearchParams();
    if (state.mode !== 'all') p.set('mode', state.mode);
    for (const k of ['q', 'from', 'to', 'sort', 'dir', 'group']) if (state[k] && state[k] !== base[k]) p.set(k, state[k]);
    for (const k of FACET_KEYS) {
      for (const v of state.facets[k] || []) p.append(k, v);
      for (const v of state.not[k] || []) p.append('not-' + k, v);
    }
    return p.toString();
  }

  function fromHash(hash) {
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const state = emptyState(p.get('mode'));
    const year = v => (/^\d{4}$/.test(v || '') ? Number(v) : null);
    state.q = p.get('q') || '';
    state.from = year(p.get('from'));
    state.to = year(p.get('to'));
    if (['date', 'title', 'score'].includes(p.get('sort'))) state.sort = p.get('sort');
    if (p.get('dir') === 'desc') state.dir = 'desc';
    if (GROUPS[state.mode].includes(p.get('group'))) state.group = p.get('group');
    for (const k of facetKeys(state.mode)) {
      const show = [...new Set(p.getAll(k))], hide = [...new Set(p.getAll('not-' + k))].filter(v => !show.includes(v));
      if (show.length) state.facets[k] = show;
      if (hide.length) state.not[k] = hide;
    }
    return state;
  }

  TM.filters = { normalize, FACET_KEYS, GROUPS, facetKeys, emptyState, apply, facetCounts, toggle, sortEntries, groupEntries, completion, blocks, isMusic, musicPool, worksPool, fgoPool, nextChapter, partComplete, toHash, fromHash, yearOf };
})(globalThis);
