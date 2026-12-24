# Full Moon Index

A checklist of TYPE-MOON works and related works: games, novels, manga, anime, films, audio dramas, short stories, books, stage plays and music. Finishing works lights up the moon at the top.

This is an unofficial fan project. It is not connected to TYPE-MOON, Notes or any publisher.

## Open it

Double-click `index.html`. Nothing needs installing. The two web fonts load from Google Fonts when you are online; without a connection your computer's own fonts are used.

To put it online, upload `index.html`, `css`, `js` and `data` to any static host.

## Your progress

Status, score, note and finish date are saved in the browser on this computer. Clearing the browser's site data erases them, so use **Backup** now and then to download a file you can load again later, on this or another device.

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
- The allowed values for `series`, `type`, `official`, `release` and `english` are in `js/catalogue.js`.

## Check your changes

With [Node.js](https://nodejs.org) installed:

```
node tools/validate.mjs
node --test
```

`node tools/serve.mjs` shows the site at http://127.0.0.1:8128/.

## Sources

Facts were gathered mainly from the TYPE-MOON Wiki, plus Japanese Wikipedia, publisher pages and event listings. Each entry links to its source. The descriptions were written for this project.
