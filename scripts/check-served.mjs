// Checks the page a music service returns a Jukelet's sign-in to, as the host serves it. Households register its
// address with their apps, and the node compares the address the browser ends at with the registered one, so the
// page must answer at exactly /callback, without a redirect. It must be public/callback.html byte for byte, carry the
// policy the page names (with frame-ancestors, which only a header can give) and send no referrer.
//
//   node scripts/check-served.mjs                            against the Workers runtime on this machine (wrangler dev)
//   node scripts/check-served.mjs https://auth.jukelet.org   against the deployed site
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";

const PATH = "/callback";
const page = await readFile(new URL("../public/callback.html", import.meta.url), "utf8");
const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
if (!policy) throw new Error("public/callback.html carries no Content-Security-Policy.");

let base = process.argv[2];
let local;
if (!base) {
  // A port nobody listens on, so that the answers are wrangler's and not those of a server left running.
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  local = spawn("npx", ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(port), "--log-level", "warn"], {
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "inherit", "inherit"],
    detached: true,
  });
}

const failures = [];
const expect = (what, seen, wanted) => {
  if (seen !== wanted) failures.push(`${what}: ${JSON.stringify(seen)}, not ${JSON.stringify(wanted)}`);
};
try {
  if (local) await ready(local, base, 60_000);
  const response = await fetch(`${base}${PATH}?code=made-up-code&state=made-up-state`, { redirect: "manual" });
  expect("status", response.status, 200);
  expect("Location", response.headers.get("location"), null);
  expect("Content-Security-Policy", response.headers.get("content-security-policy"),
    `${policy}; frame-ancestors 'none'`);
  expect("Referrer-Policy", response.headers.get("referrer-policy"), "no-referrer");
  expect("Cache-Control", response.headers.get("cache-control"), "no-store");
  expect("X-Robots-Tag", response.headers.get("x-robots-tag"), "noindex");
  expect("X-Frame-Options", response.headers.get("x-frame-options"), "DENY");
  expect("X-Content-Type-Options", response.headers.get("x-content-type-options"), "nosniff");
  expect("the page", await response.text(), page);
} finally {
  // wrangler and what it started, unless it has ended already: an end of its own is reported by ready().
  if (local && local.exitCode === null && local.signalCode === null) {
    try {
      process.kill(-local.pid);
    } catch {
      // It ended between the check and the signal.
    }
  }
}
if (failures.length) {
  console.error(`${base}${PATH} is not served as households need it:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`${base}${PATH} is public/callback.html, at its address, with its headers.`);

async function freePort() {
  const server = createServer();
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

async function ready(child, at, within) {
  let ended = null;
  child.once("exit", (code, signal) => {
    ended = signal ?? code;
  });
  const until = Date.now() + within;
  while (Date.now() < until) {
    if (ended !== null) throw new Error(`wrangler dev ended (${ended}) before it answered at ${at}.`);
    try {
      await fetch(at, { redirect: "manual" });
      return;
    } catch {
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  throw new Error(`wrangler dev did not answer at ${at} within ${within / 1000} s.`);
}
