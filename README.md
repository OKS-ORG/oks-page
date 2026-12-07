# oks-page

A modern, open-source content management system built with Next.js, on your own server.

You write pages and posts in a block editor, keep pictures and files in a media library, choose a theme, and publish from one admin. You add features with plugins that run in a sandbox, so a plugin can only do what you allowed it to do. It runs with SQLite (nothing to set up) or PostgreSQL, and your content stays yours: you can export it or back it up whenever you like. It is free, under the MIT licence.

**Status: public beta (0.1.0-beta).** It works and is tested, but it is young. An outside security review has not been done yet, so think before you put a site on it that must hold secrets or be perfectly safe, and keep your backups (the admin makes one every day).

## Start a site

You need [Node.js](https://nodejs.org) 22 or later.

```bash
npm create oks-page@beta my-site
cd my-site
npm run dev
```

Then open <http://localhost:3000/admin/setup> and follow the three steps. PostgreSQL instead of SQLite: `npm create oks-page@beta my-site -- --db postgres --database-url postgres://user:password@host/db`.

## Run it on a server

```bash
npm run build
npm start
```

`npm start` runs one server process for each processor core, as many as the memory allows (`OKS_WORKERS` sets how many). Plan on up to about 770 MB for each process under heavy use; `OKS_HEAP_MB` changes its JavaScript limit (384 by default). Put a web server such as nginx or Caddy in front for HTTPS. If visitors reach the site through a CDN, or through a proxy on another machine outside your private network, list that proxy's addresses in `OKS_TRUSTED_PROXIES` (for example `203.0.113.0/24`), so the limits on sign-in and comments see each visitor's real address. A hosting service's monitor can watch `/api/health`: it answers 200 while the site and its database work, and 503 when the database does not answer.

## Update a site

Set the new version for `oks-page` and `@oks-page/cli` in `package.json` and run `npm install`, then run `npx oks upgrade`, `npm run build`, and start the site again. `oks upgrade` adds the files of screens added since your version and brings up to date the files you never changed; it leaves your own changes alone. The database is brought up to date when the site starts.

## What is in it

- **Writing:** pages and posts, a writing editor and a layout editor made of blocks, saved copies you can go back to, scheduled publishing, a trash, and comments.
- **Pictures and files:** a media library that checks every upload, makes the sizes, and cleans pictures with scripts in them.
- **Look:** themes with their own layouts, your own colors and fonts, saved sections, and a theme you can export and install again.
- **Plugins:** they run in a sandbox with only the rights they ask for. A forms plugin and a business plugin (opening hours, bookings, reviews, a map) come with it.
- **Search engines and speed:** sitemaps, feeds, structured data, redirects, and a static export or publish to Netlify, GitHub Pages or an SFTP server.
- **Privacy:** no cookies by default, visitor statistics without cookies, a consent notice, privacy requests, and imprint and accessibility statement drafts.
- **People:** roles from Administrator to Subscriber and a Client role for the owner of a site you built, two-factor sign-in and passkeys.
- **Keeping it safe:** a daily backup of the whole site that checks itself, restore with a safety copy, and a site bundle to give a site away or copy it.
- **For freelancers and agencies:** a handoff checklist, client content links, white-label admin, and (with an Agency licence key, not on sale yet) a dashboard for many client sites with reports.

## What is not here yet

Updating the software from the admin (today you update the packages and rebuild), a marketplace, several languages on one site, and the outside security review. The software is tested on Linux with Node.js 22; Node 24 and 26, Windows and Docker are not verified yet.

## Help and contributions

- A problem or a question: open an issue.
- A security problem: please report it in private, as [SECURITY.md](SECURITY.md) says. Do not open a public issue.
- A change: read [CONTRIBUTING.md](CONTRIBUTING.md). Every commit needs a `Signed-off-by` line.
- How we treat each other: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Licence

MIT, see [LICENSE](LICENSE).
