// Collects the entries from data/*.js and fills in the fields they leave out.
(function (g) {
  const TM = (g.TM = g.TM || {});
  TM.entries = [];
  TM.byId = new Map();

  TM.SERIES = ['tsukihime', 'melty-blood', 'kara-no-kyoukai', 'mahoyo', 'fate-stay-night', 'fate-zero', 'fate-extra',
    'fate-grand-order', 'fate-illya', 'fate-el-melloi', 'fate-other', 'notes', 'crossover', 'related'];
  TM.TYPES = ['visual-novel', 'game', 'novel', 'short-story', 'manga', 'anthology', 'anime', 'film', 'drama', 'stage',
    'web', 'book', 'magazine', 'album', 'song', 'tabletop'];
  TM.OFFICIAL = ['official', 'licensed', 'doujin', 'related'];
  TM.RELEASE = ['released', 'ongoing', 'upcoming', 'unreleased'];
  TM.ENGLISH = ['official', 'fan', 'none', 'unknown'];

  TM.add = function (list) {
    for (const raw of list) {
      const e = {
        titleJa: '', aliases: [], official: 'official', release: 'released', date: null, dateEnd: null,
        writers: [], artists: [], directors: [], composers: [], studios: [], platforms: [], adult: false, english: 'unknown', parent: null,
        desc: { en: '', pt: '' }, source: '', verified: true, ...raw,
      };
      e.index = TM.entries.length;
      TM.entries.push(e);
      TM.byId.set(e.id, e);
    }
  };

  TM.childrenOf = id => TM.entries.filter(e => e.parent === id);
})(globalThis);
