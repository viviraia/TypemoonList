# Full Moon Index

A checklist of TYPE-MOON works and related works: games, novels, manga, anime, films, audio dramas, short stories, books, stage plays and music. Finishing works lights up the moon at the top.

This is an unofficial fan project. It is not connected to TYPE-MOON, Notes or any publisher.

## Open it

Double-click `index.html`. Nothing needs installing, and it works offline. The page loads nothing from other sites.

To put it online, upload `index.html`, `css`, `js`, `data` and `fonts` to any static host, or let GitHub do it: see [Automatic updates](#automatic-updates).

## Fate/Grand Order mode

The switch at the top left has **All works**, **Fate/Grand Order** and **Music**. **Fate/Grand Order** counts the game on its own: every story chapter and event story, grouped by part, plus the manga, anime, songs and books around it.

- Chapters and events count only in this mode.
- The works around the game also stay in their own lists, **All works** or **Music**. They share one record, so ticking one updates both.
- **Japan / English** chooses which release to count. Stories not out in English yet are shown but stay out of that total.
- Only events with their own story are listed. Reruns, replays, login campaigns and battle-only events are left out, and so are the arcade game's own events.

## Music

**Music** holds every song, single, album and soundtrack, grouped by series, with its own total and moon. They are not in **All works** and don't count there. The songs and soundtracks of Fate/Grand Order also show in its own mode.

Anything whose `type` is `song` or `album` goes there by itself. Audio dramas and radio CDs stay in **All works**.

## Your progress

Status, score, note and finish date are saved in the browser on this computer. Clearing the browser's site data erases them, so use **Backup** now and then to download a file you can load again later, on this or another device. Safari also deletes it after seven days of use without a visit to the site, so the page shows a reminder there.

Progress is kept separately for each address. If you move from the opened file to a hosted copy, download a backup first and load it there.

## Add or correct a work

Entries are in `data/`, one file per series. Copy an existing one and change it:

```js
{ id: 'kagetsu-tohya', title: 'Kagetsu Tohya', titleJa: '歌月十夜',
  series: 'tsukihime', type: 'visual-novel', date: '2001-08', english: 'fan', adult: true,
  writers: ['Kinoko Nasu'], artists: ['Takashi Takeuchi'], studios: ['TYPE-MOON'], platforms: ['Windows'],
  desc: { en: 'One or two sentences.', pt: 'Uma ou duas frases.' },
  source: 'https://...' },
```

- `id` must be unique. Never change it afterwards, because saved progress is tied to it.
- `date` can be a year, a year and month, or a full date. Leave out anything you don't know.
- `parent` takes another work's `id` and nests this one under it.
- `verified: false` shows "needs checking" on the page.
- Japanese characters the site didn't use before show in the reader's own font, because the files in `fonts/` only hold the ones it needed.
- The allowed values for `series`, `type`, `official`, `release` and `english` are in `js/catalogue.js`.

### Add a Fate/Grand Order chapter or event

These are in `data/fgo-story.js`, in the order they came out in Japan:

```js
{ id: 'fgo-event-saber-wars', title: 'Saber Wars: The Caliburn Awakens', titleJa: 'SABER WARS',
  type: 'story-event', part: 'part-1', date: '2016-01-20', dateEn: '2018-01-04',
  desc: { en: 'One or two sentences.', pt: 'Uma ou duas frases.' },
  source: 'https://...' },
```

- `type` is `story-chapter` or `story-event`.
- `part` is `part-1`, `part-1-5`, `part-2`, `ordeal-call` or `after-time`.
- `date` is the full Japanese release date. Add `dateEn` when the story comes out in English.
- `dateEnd` and `dateEndEn` are for stories released in instalments.
- A new part also needs its name in `js/i18n.js` and a place in `TM.FGO_PARTS` in `js/catalogue.js`.

## Automatic updates

Once the project is on GitHub, `.github/workflows/update.yml` runs by itself every Monday at 12:17 UTC, looks for new works, checks everything and publishes the site. GitHub sometimes starts it late. **Run workflow** on the Actions page starts it at any time. Visitors' browsers never contact the sources.

To turn it on, open the repository's **Settings > Pages** and choose **GitHub Actions** as the source.

`node tools/update.mjs` does the same search on this computer, and `--dry` shows what it finds without saving it.

- New Fate/Grand Order chapters and events come from [Atlas Academy](https://atlasacademy.io), and so do English release dates. Everything else comes from the [TYPE-MOON Wiki](https://typemoon.fandom.com), once a page has been listed there for a week.
- It also corrects the dates of works that are still to come.
- Everything it finds goes in `data/auto.js` and says "needs checking". The other files are never changed, and anything written there wins.
- If a source can't be read, its entries stay as they are and the footer shows when it was last read. More than 25 new entries at once stop the run.

**To improve an automatic entry**, write it in the right file in `data/` and keep the same `id`, so nobody's progress is lost. It leaves `data/auto.js` on the next run.

**To reject one**, add it to `tools/skip.json` with a reason: a wiki page by its title under `wiki`, an FGO story by the number in its `id` under `wars`.

Some things still need a person:

- Descriptions, and works the wiki doesn't list.
- A new part of the game. Until it is added to `TM.FGO_PARTS`, new stories go into the newest part there is.
- FGO stories that Atlas Academy has no map for, such as Snowfield, and their English dates.

GitHub stops scheduled jobs in a public repository after 60 days without activity. The weekly run saves its date, which counts as activity.

## Check your changes

With [Node.js](https://nodejs.org) installed:

```
node tools/validate.mjs
node --test
```

`node tools/serve.mjs` shows the site at http://127.0.0.1:8128/.

## Sources

Facts were gathered mainly from the TYPE-MOON Wiki, plus Japanese Wikipedia, publisher pages and event listings. Fate/Grand Order's chapters and events were also checked against Atlas Academy's copy of the game data. Entries link to their source. The descriptions were written for this project.

The fonts are [Shippori Mincho](https://github.com/fontdasu/ShipporiMincho) and [Zen Kaku Gothic New](https://github.com/googlefonts/zen-kakugothic), under the SIL Open Font License in `fonts/`.
