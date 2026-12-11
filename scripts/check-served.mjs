// Checks the page a music service returns a Jukelet's sign-in to, as the host serves it. Households register its
// address with their apps, and the node compares the address the browser ends at with the registered one, so the
// page must answer at exactly /callback, without a redirect. It must be public/callback.html byte for byte, carry the
// policy the page names (with frame-ancestors, which only a header can give) and send no referrer.
//
//   node scripts/check-served.mjs                            against the Workers runtime on this machine (wrangler dev)
//   node scripts/check-served.mjs https://auth.jukelet.org   against the deployed site
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";

const PATH = "/callback";
const page = await readFile(new URL("../public/callback.html", import.meta.url), "utf8");
const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
if (!policy) throw new Error("public/callback.html carries no Content-Security-Policy.");

let base = process.argv[2];
let local;
if (!base) {
  const port = Number(process.env.PORT || 8788);
  base = `http://127.0.0.1:${port}`;
  local = spawn("npx", ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(port), "--log-level", "warn"], {
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "inherit", "inherit"],
    detached: true,
  });
  await ready(base, 60_000);
}

const failures = [];
const expect = (what, seen, wanted) => {
  if (seen !== wanted) failures.push(`${what}: ${JSON.stringify(seen)}, not ${JSON.stringify(wanted)}`);
};
try {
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
  if (local) process.kill(-local.pid);
}
if (failures.length) {
  console.error(`${base}${PATH} is not served as households need it:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`${base}${PATH} is public/callback.html, at its address, with its headers.`);

async function ready(at, within) {
  const until = Date.now() + within;
  while (Date.now() < until) {
    try {
      await fetch(at, { redirect: "manual" });
      return;
    } catch {
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  throw new Error(`wrangler dev did not answer at ${at} within ${within / 1000} s.`);
}
