// Saved progress: one record per work id, kept in the browser's localStorage.
(function (g) {
  const TM = (g.TM = g.TM || {});
  const KEY = 'full-moon-index.progress.v1';
  const STATUSES = ['none', 'planned', 'progress', 'done', 'hold', 'dropped'];

  // Keep only the fields we know, in the shapes we expect. Returns null for an empty record.
  function cleanRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const rec = {};
    if (STATUSES.includes(raw.status) && raw.status !== 'none') rec.status = raw.status;
    if (raw.score !== null && raw.score !== undefined && raw.score !== '') {
      const n = Number(raw.score);
      if (Number.isFinite(n) && n >= 0 && n <= 10) rec.score = Math.round(n * 2) / 2;
    }
    if (typeof raw.note === 'string' && raw.note.trim()) rec.note = raw.note.slice(0, 5000);
    if (typeof raw.finished === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.finished)) rec.finished = raw.finished;
    return Object.keys(rec).length ? rec : null;
  }

  function cleanItems(items) {
    const out = {};
    if (!items || typeof items !== 'object' || Array.isArray(items)) return out;
    for (const [id, raw] of Object.entries(items)) {
      if (id === '__proto__') continue;
      const rec = cleanRecord(raw);
      if (rec) out[id] = rec;
    }
    return out;
  }

  function createStore(storage, onProblem) {
    const report = onProblem || function () {};
    let items = {};

    function load() {
      items = {};
      let text = null;
      try {
        text = storage.getItem(KEY);
      } catch (e) {
        report('load');
        return;
      }
      if (!text) return;
      try {
        const data = JSON.parse(text);
        if (!data || typeof data.items !== 'object') throw new Error('unexpected shape');
        items = cleanItems(data.items);
      } catch (e) {
        // Never throw damaged data away: set it aside before starting fresh.
        try { storage.setItem(KEY + '.damaged', text); } catch (e2) { /* nothing more to do */ }
        report('damaged');
      }
    }

    function save() {
      try {
        storage.setItem(KEY, JSON.stringify({ version: 1, items }));
        return true;
      } catch (e) {
        report('save');
        return false;
      }
    }

    load();
    return {
      key: KEY,
      reload: load,
      get: id => (Object.hasOwn(items, id) ? items[id] : {}),
      status: id => (Object.hasOwn(items, id) && items[id].status) || 'none',
      all: () => items,
      count: () => Object.keys(items).length,
      update(id, patch) {
        const rec = cleanRecord({ ...(Object.hasOwn(items, id) ? items[id] : {}), ...patch });
        if (rec) items[id] = rec;
        else delete items[id];
        return save();
      },
      updateMany(ids, patch) {
        for (const id of ids) {
          const rec = cleanRecord({ ...(Object.hasOwn(items, id) ? items[id] : {}), ...patch });
          if (rec) items[id] = rec;
          else delete items[id];
        }
        return save();
      },
      exportText: () => JSON.stringify({ app: 'full-moon-index', version: 1, exported: new Date().toISOString(), items }, null, 2),
      // Replaces the records found in the file and leaves the others alone.
      importText(text) {
        const data = JSON.parse(text);
        if (!data || data.app !== 'full-moon-index' || !data.items) throw new Error('not a progress file');
        const incoming = cleanItems(data.items);
        items = { ...items, ...incoming };
        save();
        return Object.keys(incoming).length;
      },
      clear() {
        items = {};
        return save();
      },
    };
  }

  // Safari deletes what a site saved after seven days of use without a visit, unless it was opened from the home screen.
  const mayExpire = nav => /^Apple/.test(nav.vendor || '') && !nav.standalone;

  TM.store = { createStore, mayExpire, STATUSES, KEY };
})(globalThis);
