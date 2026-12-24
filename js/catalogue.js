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

  const fill = raw => ({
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

  TM.childrenOf = id => TM.entries.filter(e => e.parent === id);
})(globalThis);
