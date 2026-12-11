// The page a music service sends the browser to at the end of a sign-in (public/callback.html), in a browser. It
// sends the browser back to the Jukelet that the state names, when that is on a local network, and otherwise shows
// its own address to be copied; it loads and keeps nothing, and the only requests are the page itself and the one
// that goes back to the node.
//
// The browser asks for the page at its address, and the test answers from the file; the nodes the page may send the
// browser to are answered with a page of their own. No server and no network are involved: every other request is
// recorded and refused.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const ADDRESS = "https://auth.jukelet.org/callback";
const FILE = readFileSync(new URL("../public/callback.html", import.meta.url), "utf8");
const HEADERS = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");

/** Every request the browser makes: the page at its address, a node's page at the addresses of `nodes`, and a
 * refusal anywhere else. */
async function serve(context: BrowserContext, nodes: string[] = []): Promise<string[]> {
  const requests: string[] = [];
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    requests.push(url);
    const at = url.split(/[?#]/)[0];
    if (at === ADDRESS) {
      await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: FILE });
    } else if (nodes.includes(at!)) {
      await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<title>A node</title>" });
    } else {
      await route.abort();
    }
  });
  return requests;
}

/** The state of a sign-in begun in the WebUI, which names the WebUI's origin. */
const returningTo = (origin: string) => `made-up-check.${Buffer.from(origin).toString("base64url")}`;
/** The WebUI's page that finishes a sign-in. */
const finish = (origin: string) => `${origin}/accounts/finish`;

/** Everything the browser complained about: errors, and what the page's policy blocked. */
function complaints(page: Page): string[] {
  const seen: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      seen.push(message.text());
    }
  });
  page.on("pageerror", (error) => seen.push(error.message));
  return seen;
}

/** What the page could have kept in the browser. */
async function kept(page: Page, context: BrowserContext) {
  const inPage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
    cookie: document.cookie,
  }));
  return { ...inPage, cookies: (await context.cookies()).length };
}

const NOTHING_KEPT = { local: 0, session: 0, databases: 0, caches: 0, workers: 0, cookie: "", cookies: 0 };

test("an address with a code is shown to be copied, and nothing is loaded, kept or sent", async ({ page, context }) => {
  const requests = await serve(context);
  const seen = complaints(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://auth.jukelet.org" });
  const address = `${ADDRESS}?code=made-up_code-1&state=made-up-state`;
  await page.goto(address);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Almost done");
  await expect(page.getByText("The service agreed.")).toBeVisible();
  await expect(page.getByLabel("The address")).toHaveValue(address);
  await page.getByRole("button", { name: "Copy the address" }).click();
  await expect(page.getByRole("status")).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);

  // The page stays where it is, at the address the service sent it to, which the person may also copy by hand.
  expect(page.url()).toBe(address);
  expect(requests).toEqual([address]);
  expect(await kept(page, context)).toEqual(NOTHING_KEPT);
  expect(seen).toEqual([]);
});

test("a refusal is said, and what the service sent is shown as a word and never as markup", async ({ page, context }) => {
  const requests = await serve(context);
  const seen = complaints(page);
  const refused = `${ADDRESS}?error=access_denied&state=made-up-state`;
  await page.goto(refused);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not signed in");
  await expect(page.locator("#reason")).toHaveText("access_denied");
  await expect(page.getByText("Pasting this address where Jukelet asked for it tells Jukelet so.")).toBeVisible();
  await expect(page.getByLabel("The address")).toHaveValue(refused);

  // The refusal is said even when a code came with it. Without a state no Jukelet takes the address, so it is not
  // offered.
  const hostile = `${ADDRESS}?code=made-up&error=${encodeURIComponent('<img src="https://example.com/x">')}`;
  await page.goto(hostile);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not signed in");
  await expect(page.locator("#reason")).toHaveText("imgsrchttpsexample.comx");
  await expect(page.locator("img")).toHaveCount(0);
  await expect(page.getByText("tells Jukelet so")).toBeHidden();
  await expect(page.getByLabel("The address")).toBeHidden();

  await page.goto(`${ADDRESS}?error=&state=made-up-state`);
  await expect(page.locator("#reason")).toHaveText("no reason given");

  expect(requests.every((url) => url.startsWith(`${ADDRESS}?`))).toBe(true);
  expect(requests).toHaveLength(3);
  expect(await kept(page, context)).toEqual(NOTHING_KEPT);
  expect(seen).toEqual([]);
});

test("a code without a state is not offered, since no Jukelet would take it", async ({ page, context }) => {
  const requests = await serve(context);
  const seen = complaints(page);
  await page.goto(`${ADDRESS}?code=made-up`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not a sign-in of Jukelet");
  await expect(page.getByText("The address has a code but no state")).toBeVisible();
  await expect(page.getByLabel("The address")).toBeHidden();
  await expect(page.getByRole("button")).toBeHidden();
  expect(requests).toEqual([`${ADDRESS}?code=made-up`]);
  expect(await kept(page, context)).toEqual(NOTHING_KEPT);
  expect(seen).toEqual([]);
});

test("opened by itself, the page says what it is and offers nothing to copy", async ({ page, context }) => {
  const requests = await serve(context);
  const seen = complaints(page);
  await page.goto(ADDRESS);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Finishing a sign-in");
  await expect(page.getByText("Opened by itself, this page has nothing to do.")).toBeVisible();
  await expect(page.getByLabel("The address")).toBeHidden();
  await expect(page.getByRole("button")).toBeHidden();
  expect(requests).toEqual([ADDRESS]);
  expect(seen).toEqual([]);
});

test("where the browser does not let the page copy, the address is selected to be copied by hand", async ({
  page,
  context,
}) => {
  await serve(context);
  // Injected by the test, not by the page: the policy does not apply to it.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("not allowed")) },
    });
  });
  const address = `${ADDRESS}?code=made-up&state=made-up-state`;
  await page.goto(address);
  await page.getByRole("button", { name: "Copy the address" }).click();
  await expect(page.getByRole("status")).toContainText("copy it by hand");
  const selected = await page.getByLabel("The address").evaluate((field: HTMLTextAreaElement) => [
    field.selectionStart,
    field.selectionEnd,
    document.activeElement === field,
  ]);
  expect(selected).toEqual([0, address.length, true]);
});

test("the policy allows the page's own script and style and nothing else", () => {
  const policy = FILE.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  expect(policy).toBeDefined();
  const hash = (tag: string) => {
    const found = [...FILE.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))];
    expect(found, `one <${tag}>`).toHaveLength(1);
    // A browser reads a line break as one LF before it hashes, also where a checkout wrote CRLF.
    const text = found[0]![1]!.replace(/\r\n?/g, "\n");
    return `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
  };
  const directives = new Map(
    policy!.split(";").map((directive) => {
      const [name, ...values] = directive.trim().split(/\s+/);
      return [name!, values.join(" ")];
    }),
  );
  expect(directives.get("default-src")).toBe("'none'");
  expect(directives.get("script-src"), "the page's script changed: put its hash into the policy").toBe(hash("script"));
  expect(directives.get("style-src"), "the page's style changed: put its hash into the policy").toBe(hash("style"));
  expect(directives.get("img-src")).toBe("data:");
  expect(directives.get("base-uri")).toBe("'none'");
  expect(directives.get("form-action")).toBe("'none'");
  expect(directives.size).toBe(6);
  // Nothing that the browser would fetch, and no address but the icon's, which is the page's own.
  expect(FILE).not.toMatch(/\ssrc=/);
  expect([...FILE.matchAll(/\shref="([^"]*)"/g)].map((found) => found[1])).toEqual(["data:,"]);
  expect(FILE).toContain('<meta name="referrer" content="no-referrer">');
});

test("the page is accessible and fits a phone", async ({ page, context }) => {
  await serve(context);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${ADDRESS}?code=${"made-up".repeat(30)}&state=made-up-state`);
  await expect(page.getByLabel("The address")).toBeVisible();
  const report = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(report.violations).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a sign-in begun in the WebUI goes back to the node with the code or the refusal and the state", async ({
  context,
}) => {
  const node = "http://192.168.1.20:8080";
  const requests = await serve(context, [finish(node)]);
  const state = returningTo(node);
  // What the node does not read stays behind: here a word that someone added to the address.
  for (const [answer, back] of [
    [`code=made-up_code-1&state=${state}&then=reboot`, `code=made-up_code-1&state=${state}`],
    [`state=${state}&error=access_denied&error_description=made-up`, `error=access_denied&state=${state}`],
  ]) {
    const page = await context.newPage();
    const seen = complaints(page);
    await page.goto(`${ADDRESS}?${answer}`, { waitUntil: "commit" });
    await page.waitForURL(`${finish(node)}?${back}`);
    // The page replaced itself in the history, so going back does not bring the code to it again: a new tab's
    // history holds its first, empty page and the node's.
    expect(await page.evaluate(() => history.length)).toBe(2);
    expect(seen).toEqual([]);
    await page.close();
  }
  expect(requests).toEqual([
    `${ADDRESS}?code=made-up_code-1&state=${state}&then=reboot`,
    `${finish(node)}?code=made-up_code-1&state=${state}`,
    `${ADDRESS}?state=${state}&error=access_denied&error_description=made-up`,
    `${finish(node)}?error=access_denied&state=${state}`,
  ]);
});

test("every kind of address on a local network is returned to", async ({ page, context }) => {
  const nodes = [
    "http://127.0.0.1:8080",
    "http://10.1.2.3",
    "http://172.16.0.5",
    "http://172.31.255.1",
    "http://192.168.0.2",
    "http://169.254.10.20",
    "http://[::1]:8080",
    "http://[fd12:3456::1]",
    "http://[fe80::1]",
    "http://jukelet:8080",
    "http://jukelet.local",
    "http://jukebox.lan",
    "http://jukebox.home",
    "http://node.home.arpa",
    "https://box.internal",
    "http://jukelet.localhost",
  ];
  await serve(context, nodes.map(finish));
  for (const node of nodes) {
    const query = `?code=made-up&state=${returningTo(node)}`;
    await page.goto(`${ADDRESS}${query}`, { waitUntil: "commit" });
    await page.waitForURL(`${finish(node)}${query}`);
  }
});

test("an origin outside a local network, or more than an origin, is not returned to; the address is shown to copy", async ({
  page,
  context,
}) => {
  const elsewhere: [string, string][] = [
    ["https://example.com", "example.com"],
    ["http://192.168.1.20.example.com", "192.168.1.20.example.com"],
    ["http://jukelet.local.example.com", "jukelet.local.example.com"],
    ["http://localhost.example.com", "localhost.example.com"],
    ["http://172.32.0.1", "172.32.0.1"],
    ["http://203.0.113.5", "203.0.113.5"],
    ["http://[2001:db8::1]", "[2001:db8::1]"],
    ["http://[::ffff:192.168.1.20]", "[::ffff:c0a8:114]"],
    // More than an origin, or an origin written otherwise than the URL standard writes it.
    ["http://192.168.1.20/cgi-bin/admin", "192.168.1.20"],
    ["http://192.168.1.20/", "192.168.1.20"],
    ["http://192.168.1.20:80", "192.168.1.20"],
    ["http://192.168.1.20?then=reboot", "192.168.1.20"],
    ["http://192.168.1.20#then", "192.168.1.20"],
    ["http://user:secret@192.168.1.20", "192.168.1.20"],
    ["HTTP://JUKELET.LOCAL", "jukelet.local"],
    ["ftp://192.168.1.20", "192.168.1.20"],
    ["javascript:alert(1)", "javascript:"],
    ["data:text/html,made-up", "data:"],
  ];
  const requests = await serve(context);
  const seen = complaints(page);
  const states = [
    ...elsewhere.map(([origin, host]) => [returningTo(origin), host]),
    [returningTo("http://küche.local"), ""],
    ["made-up-check.", ""],
    ["made-up-check.!!", ""],
    ["made-up-check.QQ", ""],
  ];
  for (const [state, host] of states) {
    const address = `${ADDRESS}?code=made-up&state=${encodeURIComponent(state!)}`;
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Almost done");
    await expect(page.getByText("could not use the address that Jukelet asked to be sent back to")).toBeVisible();
    // The address is named where it can be read, and left out where it cannot.
    if (host) {
      await expect(page.locator("#elsewhere")).toHaveText(host);
    } else {
      await expect(page.locator("#elsewhere")).toBeHidden();
    }
    await expect(page.getByLabel("The address")).toHaveValue(address);
  }
  expect(requests).toHaveLength(states.length);
  expect(requests.every((url) => url.startsWith(`${ADDRESS}?`))).toBe(true);
  expect(await kept(page, context)).toEqual(NOTHING_KEPT);
  expect(seen).toEqual([]);
});

test("the headers repeat the page's policy and add what only a header can say", () => {
  const policy = FILE.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  const block = HEADERS.split(/\n(?=\S)/).find((rules) => rules.startsWith("/callback\n"));
  expect(block, "public/_headers has a block for /callback").toBeDefined();
  const header = (name: string) => block!.match(new RegExp(`^\\s+${name}: (.+)$`, "m"))?.[1];
  expect(header("Content-Security-Policy"), "copy the page's policy into public/_headers").toBe(
    `${policy}; frame-ancestors 'none'`,
  );
  expect(header("Cache-Control")).toBe("no-store");
  expect(header("X-Robots-Tag")).toBe("noindex");
});
