# auth.jukelet.org

The page a music service sends the browser to at the end of a sign-in that a [Jukelet](https://jukelet.org/) began:
`https://auth.jukelet.org/callback`. A Jukelet on a home network has no address that a service such as Spotify
would send a browser to, so the project serves this one static page for every household. Each household registers
its address with its own app at the service.

The decision and the contract with the node are ADR 0039 of
[`jukelet/jukelet`](https://github.com/jukelet/jukelet/blob/main/docs/adr/0039-sign-in-relay-page-of-its-own.md).

## What the page does

The service sends the browser to `/callback` with a `code` (or an `error`) and the `state` that the Jukelet began
the sign-in with.

- **A sign-in begun in Jukelet's WebUI** has `state` of the form `<check>.<origin>`. `<origin>` is the origin of
  that WebUI as the URL standard writes one (`http://192.168.1.20:8080`: ASCII, no path, no slash at its end), in
  base64url without padding. The page sends the browser to `<origin>/accounts/finish` with `code` or `error`, and
  `state`, and nothing else of the address. It also leaves the history. It does so only when the origin is `http`
  or `https` and its host is on a local network:
  - an IP address of a loopback, private or link-local range (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`,
    `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`);
  - a name that public DNS does not give out: one label, or one ending in `.local`, `.lan`, `.home`, `.home.arpa`,
    `.internal` or `.localhost`.

  Because only the origin is taken, the page cannot be used to send a browser to another page of a device on the
  network with words of someone else's choosing.
- **Otherwise**, and for a sign-in begun on the command line (`state` without a dot), it shows the whole address and
  a button to copy it, to be pasted where Jukelet asked for it.

Only the Jukelet that began the sign-in holds the verifier the code needs (PKCE), and it checks `state`, so a code
is of no use anywhere else. The page keeps nothing and loads nothing. It makes no request of its own; its only
navigation is the one back to the node. Its policy allows only its own inline script and style, by their hashes.

### What the checks guarantee

The page judges an address by how it is written: it never sends a code to a public IP address or to a name that
public DNS gives out. It cannot see where a name leads, because the browser asks the DNS of the network it is on at
that moment:
- a name the household's DNS does not know may be given the network's search domain, and some providers answer every
  unknown name with a server of their own;
- a phone that has moved to mobile data or to another Wi-Fi asks that network;
- a one-label name equal to a top-level domain that has an address leads there.

A code that goes astray in such a way is a sign-in that fails, since only the node holds the verifier. To use a
code, someone must begin a sign-in with a verifier of their own, get a household's member to open their link, and
control the network that member's browser is on. On such a network a private IP address may be theirs too, so the
page takes names as well as IP addresses. ADR 0039 says the same.

## Files

- `public/callback.html`: the page, with its policy in a `<meta>` element.
- `public/_headers`: the headers Cloudflare serves each page with. It repeats the page's policy and adds
  `frame-ancestors 'none'`, `no-store` and `noindex`.
- `public/index.html`: what `https://auth.jukelet.org/` says.
- `tests/callback.spec.ts`: the page in Chromium. Every request is answered by the test, so no network is involved.
- `scripts/check-served.mjs`: the page as the Workers runtime serves it, under `wrangler dev` or on the live site.
- `wrangler.jsonc`: the Cloudflare Workers project that serves `public/` at `auth.jukelet.org`.

## Checks

Node.js 22.12 or later.

```sh
npm ci
npx playwright install chromium
npm test                 # the page in a browser
npm run test:workers     # the page as the Workers runtime serves it (wrangler dev)
npm run check:live       # the deployed page
```

A change of the page's script or style changes its hash. `npm test` then names the new value, which goes into the
page's policy and into `public/_headers`.

## Publishing

The workflow `Site` runs the checks on every pull request and push. The owner publishes by running it by hand on
`main` with `deploy` set; it then checks the live page. The repository needs the secrets `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`.

The address must never move, and the format of `state` changes only together with the node.

## Contributing and licence

The rules of [`jukelet/jukelet`](https://github.com/jukelet/jukelet/blob/main/CONTRIBUTING.md) apply:
- Conventional Commits, each with a sign-off (`git commit -s`);
- pull requests against `main`, merged by rebase by the owner.

The code is licensed under either of the [Apache License 2.0](LICENSE-APACHE) or the [MIT license](LICENSE-MIT), at
your option. The documentation is licensed under CC BY 4.0.
