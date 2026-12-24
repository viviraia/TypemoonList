// Collects the entries from data/*.js and fills in the fields they leave out.
(function (g) {
  const TM = (g.TM = g.TM || {});
  TM.entries = [];
  TM.byId = new Map();

  TM.SERIES = ['tsukihime', 'melty-blood', 'kara-no-kyoukai', 'mahoyo', 'fate-stay-night', 'fate-zero', 'fate-extra',
    'fate-grand-order', 'fate-illya', 'fate-el-melloi', 'fate-other', 'notes', 'crossover', 'related'];
  TM.TYPES = ['visual-novel', 'game', 'novel', 'short-story', 'manga', 'anthology', 'anime', 'film', 'drama', 'stage',
    'web', 'book', 'magazine', 'album', 'song', 'tabletop'];
  // The game's own chapters and events. They are counted in FGO mode only, so they stay out of TM.entries.
  TM.STORY_TYPES = ['story-chapter', 'story-event'];
  TM.ALL_TYPES = [...TM.STORY_TYPES, ...TM.TYPES];
  TM.story = [];
  TM.FGO_PARTS = ['part-1', 'part-1-5', 'part-2', 'ordeal-call', 'after-time', 'other'];
  // The main list's entry for each part. FGO mode shows these, and the game itself, as headings instead of works.
  TM.FGO_PART_WORK = {
    'part-1': 'fgo-part-1-observer-on-timeless-temple', 'part-1-5': 'fgo-part-1-5-epic-of-remnant',
    'part-2': 'fgo-part-2-cosmos-in-the-lostbelt', 'ordeal-call': 'fgo-ordeal-call',
  };
  TM.FGO_HEADINGS = ['fate-grand-order', ...Object.values(TM.FGO_PART_WORK)];
  TM.OFFICIAL = ['official', 'licensed', 'doujin', 'related'];
  TM.RELEASE = ['released', 'ongoing', 'upcoming', 'unreleased'];
  TM.ENGLISH = ['official', 'fan', 'none', 'unknown'];

  // Works added by tools/update.mjs have not been read by anyone, so they all say this.
  TM.AUTO_DESC = {
    en: 'Added automatically. Nobody has checked or described it yet.',
    pt: 'Adicionada automaticamente. Ninguém conferiu nem descreveu esta obra ainda.',
  };
  TM.checked = { fgo: null, wiki: null };

  const fill = TM.fill = raw => ({
    titleJa: '', aliases: [], official: 'official', release: 'released', date: null, dateEnd: null,
    writers: [], artists: [], directors: [], composers: [], studios: [], platforms: [], adult: false, english: 'unknown', parent: null,
    desc: { en: '', pt: '' }, source: '', verified: true, ...raw,
  });

  TM.add = function (list) {
    for (const raw of list) {
      const e = fill(raw);
      e.index = TM.entries.length;
      TM.entries.push(e);
      TM.byId.set(e.id, e);
    }
  };

  // Stories are listed in the order they came out in Japan; "order" keeps that when dates tie or are missing.
  TM.addStory = function (list) {
    for (const raw of list) {
      const e = { ...fill(raw), series: 'fate-grand-order', platforms: ['iOS', 'Android'], dateEn: null, dateEndEn: null, ...raw };
      e.index = e.order = TM.story.length;
      TM.story.push(e);
    }
  };

  // What the weekly job found. Anything written by hand wins: a known id is skipped and only empty fields are filled.
  TM.auto = function ({ checked, works, stories, patches }) {
    TM.checked = checked;
    const taken = new Set([...TM.entries, ...TM.story].map(e => e.id));
    const own = list => list.filter(e => !taken.has(e.id)).map(e => ({ ...e, desc: TM.AUTO_DESC, verified: false, auto: true }));
    TM.add(own(works));
    TM.addStory(own(stories));
    TM.story.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));
    TM.story.forEach((e, i) => { e.index = e.order = i; });
    for (const [id, p] of Object.entries(patches)) {
      const work = TM.byId.get(id), story = TM.story.find(e => e.id === id);
      if (work && work.release === 'upcoming' && p.date) work.date = p.date;
      if (story && !story.dateEn && p.dateEn) {
        story.dateEn = p.dateEn;
        if (p.nameEn && ![story.title, ...story.aliases].includes(p.nameEn)) story.aliases = [...story.aliases, p.nameEn];
      }
    }
  };

  // A work announced for a certain day counts as released from that day on.
  TM.settle = function (today) {
    for (const e of TM.entries) if (e.release === 'upcoming' && e.date && e.date.length === 10 && e.date <= today) e.release = 'released';
  };

  TM.childrenOf = id => TM.entries.filter(e => e.parent === id);
})(globalThis);
