# auth.jukelet.org

When you connect your [Jukelet](https://jukelet.org/) to a music service such as Spotify, you sign in on the
service's own website. At the end, the service sends your browser back to an address agreed in advance, and that
address has to be on the internet. Your Jukelet lives on your home network and has no such address.

This repository is that address: one small page at `https://auth.jukelet.org/callback`, the same for every
household. Its only job is to pass your browser on to your Jukelet at home.

## What happens when you sign in

1. On your Jukelet's web page you choose to connect a music service.
2. The service asks you to sign in and to let Jukelet in.
3. The service sends your browser to `auth.jukelet.org/callback` with a one-time code.
4. The page sends your browser straight on to your Jukelet, which finishes the sign-in.

Sometimes the page cannot pass the browser on: the sign-in was started on the command line, or the address of your
Jukelet does not look like one on a home network. Then the page shows the whole address with a button **Copy the
address**. Paste it where Jukelet asks for it.

## Why it is safe

- **It only passes the browser on.** The page stores nothing, loads nothing from anywhere and sends no data of its
  own. All it does is in one file you can read: [`public/callback.html`](public/callback.html).
- **Only to your home network.** The page passes the browser on only to an address on a local network: a private IP
  address such as `192.168.1.20`, or a local name such as `jukebox.local`. It never sends it to an address on the
  public internet.
- **Only the code, and only to one place.** The page passes on the code (or the service's error) and a check value,
  always to the same page of Jukelet, `/accounts/finish`, and nothing else. So nobody can use it to open some other
  page on your network.
- **The code is useless on its own.** Turning it into access needs a secret that only the Jukelet that started the
  sign-in holds, and the code works for a few minutes only. That Jukelet also checks the check value. A code that ends
  up anywhere else is worth nothing.

### Sign in at home

The page goes by how an address is written; it cannot see where a name really leads. Your browser looks a name up on
whatever network it is on at that moment. If your phone has switched to mobile data, the name is looked up there and
the sign-in simply fails: try again on your home Wi-Fi. On a network you do not trust, such as in a café or a hotel,
whoever runs it could point a local name at a computer of their own. All they could catch is a code that is useless
without the secret on your Jukelet, but the simplest habit is still the best: connect music services at home.

## For developers

### What the page expects

The service sends the browser to `/callback` with `code` (or `error`) and `state`. Jukelet makes `state` in one of
two forms:

- `<check>`: a sign-in started on the command line. The page shows the address to copy.
- `<check>.<origin>`: a sign-in started on Jukelet's web page. `<origin>` is the address of that web page in
  base64url without padding, written exactly as a browser writes an origin: scheme, host and port, with no path and
  no slash at the end, for example `http://192.168.1.20:8080`.

For the second form the page sends the browser to `<origin>/accounts/finish` with `code` or `error`, and `state`,
and replaces its own entry in the browser's history. It does so only when the origin is `http` or `https` and its
host is
- an IP address of a loopback, private or link-local range: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`,
  `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7` or `fe80::/10`; or
- a name without a dot, or one ending in `.local`, `.lan`, `.home`, `.home.arpa`, `.internal` or `.localhost`.

For any other address the page says it could not use it and shows the address to copy.

The address `/callback` and both forms of `state` are shared with
[Jukelet itself](https://github.com/jukelet/jukelet), so they change only together with it.

The page's Content Security Policy allows only its own inline script and style, by their hashes.
`public/_headers` repeats that policy and adds `frame-ancestors 'none'`, `no-store` and `noindex`.

### Files

- `public/callback.html`: the page, with its policy in a `<meta>` element.
- `public/_headers`: the headers Cloudflare sends with each page.
- `public/index.html`: what `https://auth.jukelet.org/` shows.
- `tests/callback.spec.ts`: tests of the page in Chromium. The tests answer every request themselves, so they need
  no network.
- `scripts/check-served.mjs`: checks the page as Cloudflare serves it, locally under `wrangler dev` or on the live
  site.
- `wrangler.jsonc`: the Cloudflare Workers project that serves `public/` at `auth.jukelet.org`.

### Running the checks

You need Node.js 22.12 or later.

```sh
npm ci
npx playwright install chromium
npm test                 # the page in a browser
npm run test:workers     # the page as Cloudflare serves it, locally (wrangler dev)
npm run check:live       # the published page
```

If you change the page's script or style, its hash changes. `npm test` then prints the new value; put it into the
policy in the page and into `public/_headers`.

### Publishing

The workflow **Site** runs the checks on every pull request and every push. Only the project's owner publishes: they
run the workflow by hand on `main` with **deploy** ticked, and it checks the live page afterwards. It needs the
repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

The address `https://auth.jukelet.org/callback` must never change: every household has entered it in its own app at
the music service.

## Contributing and licence

The rules of [`jukelet/jukelet`](https://github.com/jukelet/jukelet/blob/main/CONTRIBUTING.md) apply:
- Conventional Commits, each with a sign-off (`git commit -s`);
- pull requests against `main`, merged by rebase by the owner.

The code is licensed under either of the [Apache License 2.0](LICENSE-APACHE) or the [MIT license](LICENSE-MIT), at
your option. The documentation is licensed under CC BY 4.0.
