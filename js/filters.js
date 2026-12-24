// Search, filter, sort and group. Pure functions: no page access, so they can be tested in Node.
(function (g) {
  const TM = (g.TM = g.TM || {});

  const normalize = s =>
    String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // Each facet returns the values an entry has. Values within a facet are OR-ed, facets are AND-ed.
  const FACETS = {
    series: e => [e.series],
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
    english: e => (e.type === 'song' || e.type === 'album' ? [] : [e.english || 'unknown']),
    platform: e => e.platforms,
    studio: e => e.studios,
    adult: e => [e.adult ? 'yes' : 'no'],
    checked: e => [e.verified ? 'yes' : 'no'],
  };
  const FACET_KEYS = Object.keys(FACETS);

  const yearOf = e => (e.date ? Number(e.date.slice(0, 4)) : null);
  const emptyState = () => ({ q: '', from: null, to: null, sort: 'date', dir: 'asc', group: 'year', facets: {} });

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

  function matches(e, state, progress, skipFacet) {
    if (!matchesYears(e, state.from, state.to) || !matchesText(e, state.q)) return false;
    return FACET_KEYS.every(k => k === skipFacet || matchesFacet(e, k, state.facets[k], progress));
  }

  const apply = (entries, state, progress) => entries.filter(e => matches(e, state, progress));

  // How many works each option would give, taking every other active filter into account.
  function facetCounts(entries, state, progress) {
    const counts = {};
    for (const key of FACET_KEYS) {
      const m = new Map();
      for (const e of entries) {
        if (!matches(e, state, progress, key)) continue;
        for (const v of FACETS[key](e, progress)) m.set(v, (m.get(v) || 0) + 1);
      }
      for (const v of state.facets[key] || []) if (!m.has(v)) m.set(v, 0);
      counts[key] = m;
    }
    return counts;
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
    return (a, b) => withMissing(a.date || null, b.date || null, text) || byTitle(a, b);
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
      year: e => (e.date ? e.date.slice(0, 4) : 'unknown'),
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
      list.sort((a, b) => (a.key === 'unknown') - (b.key === 'unknown') || flip * (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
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

  function toHash(state) {
    const base = emptyState();
    const p = new URLSearchParams();
    for (const k of ['q', 'from', 'to', 'sort', 'dir', 'group']) if (state[k] && state[k] !== base[k]) p.set(k, state[k]);
    for (const k of FACET_KEYS) for (const v of state.facets[k] || []) p.append(k, v);
    return p.toString();
  }

  function fromHash(hash) {
    const state = emptyState();
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const year = v => (/^\d{4}$/.test(v || '') ? Number(v) : null);
    state.q = p.get('q') || '';
    state.from = year(p.get('from'));
    state.to = year(p.get('to'));
    if (['date', 'title', 'score'].includes(p.get('sort'))) state.sort = p.get('sort');
    if (p.get('dir') === 'desc') state.dir = 'desc';
    if (['year', 'series', 'type', 'none'].includes(p.get('group'))) state.group = p.get('group');
    for (const k of FACET_KEYS) { const v = [...new Set(p.getAll(k))]; if (v.length) state.facets[k] = v; }
    return state;
  }

  TM.filters = { normalize, FACET_KEYS, emptyState, apply, facetCounts, sortEntries, groupEntries, completion, toHash, fromHash, yearOf };
})(globalThis);
