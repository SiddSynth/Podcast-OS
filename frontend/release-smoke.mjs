import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright";
import axe from "axe-core";

const root = resolve("..");
const data = await mkdtemp(join(tmpdir(), "podcastos-release-"));
const python = process.env.PODCASTOS_TEST_PYTHON ||
  join(root, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const port = Number(process.env.PODCASTOS_TEST_PORT || 3310);
const ui = "http://127.0.0.1:" + port;
const demo = "http://127.0.0.1:" + (port + 1);
const api = "http://127.0.0.1:" + (port + 2);
const processes = [];
const errors = [];
const expectedFailures = new Set();
let browser;
let passed = 0;
let removeSyntheticCredential = false;

function start(command, args, cwd, vars) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...vars }, stdio: "inherit", windowsHide: true });
  processes.push(child);
  child.on("error", (err) => errors.push(err.message));
  return child;
}

async function waitFor(base, mode) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const result = await fetch(base + "/api/health", { signal: AbortSignal.timeout(1500) });
      const health = await result.json();
      if (result.ok && health.reachable && health.runtime === mode) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Service did not become ready at " + base);
}

function backend() {
  return start(python, ["-m", "uvicorn", "tests.browser_backend:app", "--host", "127.0.0.1", "--port",
    String(port + 2), "--no-access-log", "--no-proxy-headers"], root, {
    DATABASE_URL: "sqlite:///" + join(data, "workspace.db").replaceAll("\\", "/"),
    UPLOADS_DIRECTORY: join(data, "uploads"), COMPOSE_PRIVATE_NETWORK: "false",
  });
}

async function restartBackend(server) {
  const ended = once(server, "exit");
  server.kill();
  await ended;
  const next = backend();
  await waitFor(ui, "private");
  return next;
}

function frontend(target, mode) {
  start(process.execPath, ["node_modules/next/dist/bin/next", "start",
    "--hostname", "127.0.0.1", "--port", String(target)], process.cwd(), {
    BACKEND_API_URL: api, PODCASTOS_PUBLIC_DEMO: mode, VERCEL: "0", NEXT_TELEMETRY_DISABLED: "1",
  });
}

function monitor(page) {
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 400) {
      const signature = response.request().method() + " " + response.status() + " " + new URL(response.url()).pathname;
      if (expectedFailures.has(signature)) {
        expectedFailures.delete(signature);
      } else {
        errors.push(signature);
      }
    }
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/api/") && request.failure()?.errorText !== "net::ERR_ABORTED") {
      errors.push(request.failure()?.errorText + " " + new URL(request.url()).pathname);
    }
  });
}

async function download(page, title) {
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: title }).click();
  return readFile(await (await event).path(), "utf8");
}

async function step(name, check) {
  await check();
  assert.deepEqual(errors, []);
  assert.equal(expectedFailures.size, 0, "An expected failure was not observed");
  console.log("PASS " + name);
  passed++;
}

const source = "1\n00:00:01,123 --> 00:00:07,987\nAsha: Needlevox calibration matters in this quiet room.\n\n" +
  "2\n00:00:10,000 --> 00:00:13,128\nIt helps to place the microphone close to the source.\n";

try {
  let server = backend();
  frontend(port, "0");
  frontend(port + 1, "1");
  await Promise.all([waitFor(ui, "private"), waitFor(demo, "public-demo")]);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, permissions: ["clipboard-read", "clipboard-write"] });
  monitor(page);

  await step("B01 Desktop import, saved cut and SRT/Markdown/CSV bytes", async () => {
    await page.goto(ui);
    await page.getByRole("button", { name: "Import Transcript", exact: true }).click();
    await page.getByLabel("Import transcript file").setInputFiles({
      name: "needlevox.srt", mimeType: "application/x-subrip", buffer: Buffer.from(source),
    });
    await page.getByRole("button", { name: /Open in Cutting Room/ }).click();
    await page.waitForURL("**/cutting-room");
    await page.getByLabel("Start seconds").fill("1.5");
    await page.getByLabel("End seconds").fill("4");
    const recalculated = page.waitForResponse((r) => r.url().endsWith("/shorts/recalculate"));
    await page.getByRole("button", { name: "Recalculate", exact: true }).click();
    assert((await recalculated).ok());
    await page.getByRole("button", { name: "Add to Shortlist" }).click();
    await page.getByRole("tab", { name: "Shortlist (1)" }).click();
    assert.equal(await download(page, "Download .SRT"),
      "1\n00:00:00,000 --> 00:00:02,500\nAsha: Needlevox calibration matters in this quiet room.\n");
    assert.match(await download(page, "Export Markdown"), /Needlevox calibration/);
    assert.match(await download(page, "Export CSV"), /"1.5","4","cue-1","Asha: Needlevox/);
    await page.reload();
    await page.getByRole("tab", { name: "Shortlist (1)" }).waitFor();
  });

  await step("B02 Keyboard navigation and transcript search hit and miss", async () => {
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await page.getByRole("dialog", { name: "Quick navigation" }).waitFor();
    await page.keyboard.press("Escape");
    const query = page.getByRole("textbox", { name: "Search transcript passages" });
    await query.fill("needlevox calibration");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByText("Closest passage from needlevox.", { exact: true }).waitFor();
    await query.fill("tokamak plasma");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByText(/No source passage matched enough/).waitFor();
  });

  await step("B03 Mobile public sample and sample export", async () => {
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    monitor(mobile);
    await mobile.goto(demo);
    await mobile.getByText(/Explore a fictional transcript/).waitFor();
    assert(await mobile.getByRole("button", { name: "Import Transcript", exact: true }).isDisabled());
    await mobile.getByRole("button", { name: "Open Curated Demo" }).click();
    await mobile.waitForURL("**/cutting-room");
    assert.equal(await mobile.getByRole("button", { name: "Recalculate", exact: true }).count(), 0);
    assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await mobile.getByRole("button", { name: "Clip details" }).click();
    await mobile.getByRole("tab", { name: /Shortlist/ }).click();
    assert.match(await download(mobile, "Download .SRT"), /-->/);
    if (process.env.PODCASTOS_TEST_CAPTURE) {
      await mobile.screenshot({ path: process.env.PODCASTOS_TEST_CAPTURE, fullPage: true, animations: "disabled" });
    }
    await mobile.close();
  });

  await step("B04 Public API refuses workspace writes and private payloads with a backend configured", async () => {
    for (const [path, method, content] of [
      ["episodes", "POST", { title: "must be rejected" }], ["prompts/1/favorite", "PUT"],
      ["settings/gemini", "PUT", { key: "synthetic-placeholder" }],
      ["content/repurpose", "POST", { transcript_text: "private passage" }],
      ["kb/1/upload", "POST"], ["workspace/export", "GET"],
    ]) {
      const response = await fetch(demo + "/api/backend/" + path, {
        method, headers: { "Content-Type": "application/json", "X-PodcastOS-Local": "1" },
        body: content ? JSON.stringify(content) : undefined,
      });
      assert.equal(response.status, 403, path);
    }
  });

  await step("B05 Backend restart preserves shortlist and workspace export bytes", async () => {
    server = await restartBackend(server);
    await page.goto(ui + "/settings");
    const exported = JSON.parse(await download(page, "Export workspace JSON"));
    const episode = exported.workspace.episodes.find((row) => row.title === "needlevox");
    assert.equal(episode.shortlisted_clips_json[0].start_sec, 1.5);
    assert.deepEqual(episode.shortlisted_clips_json[0].cue_ids, ["cue-1"]);
    assert.match(episode.raw_transcript, /00:00:01,123/);
  });
  await step("B06 Private alias handoff, edited TXT, clipboard and reload", async () => {
    await page.goto(ui + "/content");
    await page.getByLabel("Draft length").selectOption("brief");
    await page.getByRole("button", { name: "Create Drafts", exact: true }).click();
    await page.getByLabel("LinkedIn draft").fill("Edited release smoke draft.");
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await page.getByRole("button", { name: "Copied", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Edited release smoke draft.");
    for (const format of ["Social Thread", "Newsletter", "Carousel Outline", "Short Caption", "LinkedIn Post"]) {
      await page.getByRole("tab", { name: format, exact: true }).click();
      assert.equal(await page.getByRole("tab", { name: format, exact: true }).getAttribute("aria-selected"), "true");
      if (format === "Carousel Outline") await page.getByLabel("Slide 1 content").fill("Edited carousel point.");
    }
    const exported = await download(page, /Export.*TXT/i);
    assert.match(exported, /Edited release smoke draft/);
    assert.match(exported, /Edited carousel point/);
    await page.getByRole("button", { name: "Save drafts to episode" }).click();
    await page.getByText("Drafts saved to this episode.").waitFor();
    await page.reload();
    await page.getByLabel("LinkedIn draft").waitFor();
    assert.equal(await page.getByLabel("LinkedIn draft").inputValue(), "Edited release smoke draft.");
  });

  await step("B07/A03b KB upload, failed delete, successful retry and negative retrieval", async () => {
    await page.goto(ui + "/kb");
    await page.waitForSelector('input[aria-label="Upload document file"]:enabled', { state: "attached" });
    await page.getByLabel("Upload document file").setInputFiles({
      name: "needlevox-manual.txt", mimeType: "text/plain",
      buffer: Buffer.from("Copperseed muffler is a fictional microphone accessory."),
    });
    await page.getByText("needlevox-manual.txt", { exact: true }).waitFor();
    await page.goto(ui + "/rajgpt");
    const query = page.getByRole("textbox", { name: "Search transcript passages" });
    await query.fill("copperseed muffler");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByRole("button", { name: /needlevox-manual.txt.*Copperseed muffler/ }).click();
    const preview = page.getByRole("dialog");
    await preview.getByText("Copperseed muffler is a fictional microphone accessory.").waitFor();
    await page.keyboard.press("Escape");
    const listing = await fetch(ui + "/api/backend/kb").then((response) => response.json());
    const document = listing.flatMap((collection) => collection.documents).find((doc) => doc.name === "needlevox-manual.txt");
    assert(document);
    const path = "/api/backend/kb/document/" + document.id;
    expectedFailures.add("DELETE 503 " + path);
    await page.route((url) => url.pathname === path,
      (route) => route.fulfill({ status: 503, json: { detail: "Synthetic document delete outage." } }), { times: 1 });
    const remove = page.getByRole("button", { name: "Delete needlevox-manual.txt" });
    await remove.click();
    const failure = page.getByRole("alert").filter({ hasText: "Synthetic document delete outage." });
    await failure.waitFor();
    assert(await page.getByText("needlevox-manual.txt", { exact: true }).isVisible());
    const retry = page.waitForResponse((response) => new URL(response.url()).pathname === path && response.request().method() === "DELETE");
    await remove.click();
    assert((await retry).ok());
    await page.getByText("needlevox-manual.txt", { exact: true }).waitFor({ state: "hidden" });
    assert.equal(await failure.count(), 0);
    const cleared = await fetch(ui + "/api/backend/kb").then((response) => response.json());
    assert(!cleared.some((collection) => collection.documents.some((doc) => doc.id === document.id)));
    assert.equal((await fetch(ui + path + "/preview")).status, 404);
    await page.goto(ui + "/rajgpt");
    await query.fill("copperseed muffler");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByText(/No source passage matched enough/).waitFor();
    assert.equal(await page.getByRole("button", { name: /needlevox-manual\.txt/ }).count(), 0);
  });
  await step("B08 Prompt create, edit, favorite and durable reload", async () => {
    await page.goto(ui + "/prompts");
    await page.getByRole("button", { name: "New Prompt" }).click();
    await page.getByPlaceholder("Prompt title").fill("Release prompt fixture");
    await page.getByPlaceholder("Write your prompt instruction...").fill("Check cue boundaries.");
    await page.getByRole("button", { name: "Save Prompt" }).click();
    const title = page.getByText("Release prompt fixture", { exact: true });
    await title.waitFor();
    const card = page.locator("div").filter({ has: title }).filter({ has: page.getByRole("button", { name: "Edit", exact: true }) }).last();
    await card.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Edit prompt text").fill("Keep source cues and quote together.");
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Keep source cues and quote together.", { exact: true }).waitFor();
    const saved = page.waitForResponse((response) => response.url().endsWith("/favorite") && response.request().method() === "PUT");
    await card.getByRole("button", { name: "Toggle bookmark" }).click();
    assert((await saved).ok());
    await page.reload();
    await page.getByRole("button", { name: "Show Bookmarked" }).click();
    await page.getByText("Keep source cues and quote together.", { exact: true }).waitFor();
  });

  await step("B09/A05 Delay episode hydration, resume the intended plan and verify the sponsor alias", async () => {
    await page.goto(ui + "/research");
    const selected = page.getByRole("combobox", { name: "Active episode" });
    await selected.selectOption({ label: "needlevox" });
    const episodeId = Number(await selected.inputValue());
    assert(Number.isInteger(episodeId) && episodeId > 0);
    await page.getByRole("button", { name: /Load Fictional Demo Guest/ }).click();
    const content = JSON.parse(await download(page, "Export JSON"));
    assert.equal(content.guest, "Maya Nair");
    assert(content.shortlist.length);
    const saved = page.waitForResponse((response) => response.request().method() === "PUT" && /\/guests\/report\/\d+\/shortlist$/.test(response.url()));
    await page.getByRole("button", { name: "Save interview plan" }).click();
    const write = await saved;
    assert(write.ok());
    assert.equal(write.request().postDataJSON().episode_id, episodeId);
    const reportId = Number(write.url().split("/").at(-2));
    await page.getByText("Interview plan saved.", { exact: true }).waitFor();
    const gate = Promise.withResolvers();
    const listPath = (url) => url.pathname === "/api/backend/episodes";
    await page.route(listPath, async (route) => { await gate.promise; await route.continue(); }, { times: 1 });
    const started = page.waitForRequest((request) => listPath(new URL(request.url())));
    const reads = [];
    const record = (request) => {
      const path = new URL(request.url()).pathname;
      if (/\/episodes\/\d+$|\/guests\/reports?$|\/guests\/report\/\d+$/.test(path)) reads.push(path);
    };
    page.on("request", record);
    const resume = page.getByRole("button", { name: "Resume saved plan" });
    try {
      await page.reload();
      await started;
      await page.getByRole("status").filter({ hasText: "Restoring episode selection…" }).waitFor();
      assert(await resume.isDisabled());
      assert(await page.getByRole("button", { name: /Load Fictional Demo Guest/ }).isDisabled());
      assert.equal(await page.getByText("Standalone workspace", { exact: true }).count(), 0);
      assert.deepEqual(reads, []);
    } finally {
      gate.resolve();
    }
    const session = page.waitForResponse((response) => response.url().endsWith("/episodes/" + episodeId));
    const report = page.waitForResponse((response) => response.url().endsWith("/guests/report/" + reportId));
    await resume.click();
    const episode = await (await session).json();
    const returnedPlan = await (await report).json();
    page.off("request", record);
    assert.deepEqual(reads, ["/api/backend/episodes/" + episodeId, "/api/backend/guests/report/" + reportId]);
    assert.equal(episode.id, episodeId);
    assert.equal(episode.research_report_id, reportId);
    assert.deepEqual(episode.selected_questions_json, content.shortlist);
    assert.equal(returnedPlan.id, reportId);
    assert.equal(returnedPlan.analysis_raw.guest_name, content.guest);
    await page.getByText("Interview plan loaded.", { exact: true }).waitFor();
    await page.getByText("Plan for " + episode.title, { exact: true }).waitFor();
    const restored = JSON.parse(await download(page, "Export JSON"));
    assert.deepEqual(restored, content);
    await page.goto(ui + "/sponsors");
    await page.getByRole("button", { name: "Load Fictional Demo Sponsor" }).click();
    await page.getByText(/Fictional demo sponsor: portable acoustic baffles/).waitFor();
    await page.getByText("$396.00", { exact: true }).waitFor();
  });
  await step("B10 Accessibility rules and page overflow across both editions", async () => {
    const mobile = await browser.newPage({ viewport: { width: 360, height: 776 }, isMobile: true, hasTouch: true,
      reducedMotion: "reduce" });
    monitor(mobile);
    const findings = [];
    for (const [base, target] of [[ui, page], [demo, page], [ui, mobile], [demo, mobile]]) {
      for (const route of ["/", "/prepare", "/cutting-room", "/repurpose", "/partnerships", "/kb", "/prompts",
        "/analytics", "/settings"]) {
        await target.goto(base + route);
        await target.waitForLoadState("networkidle");
        const overflow = await target.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (overflow) findings.push(base + route + ": the document overflows its viewport");
        await target.addScriptTag({ content: axe.source });
        const scan = await target.evaluate(() => window.axe.run({
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        }));
        for (const violation of scan.violations) {
          findings.push(base + route + ": " + violation.id + " " +
            violation.nodes.map((node) => node.target.join(" ")).join(", "));
        }
      }
    }
    await mobile.close();
    assert.deepEqual(findings, []);
  });
  await step("B11 Mobile drawer, actionable routes and durable session selector", async () => {
    const mobile = await browser.newPage({ viewport: { width: 360, height: 776 }, isMobile: true, hasTouch: true });
    monitor(mobile);
    await mobile.goto(ui);
    const trigger = mobile.getByRole("button", { name: "Open navigation menu" });
    await trigger.focus();
    await mobile.keyboard.press("Enter");
    const drawer = mobile.getByRole("dialog", { name: "Workspace navigation" });
    await drawer.waitFor();
    assert(await drawer.evaluate((element) => element.contains(document.activeElement)));
    await mobile.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    assert(await trigger.evaluate((element) => element === document.activeElement));
    await trigger.click();
    await drawer.getByRole("button", { name: "About & Limits" }).click();
    const about = mobile.getByRole("dialog", { name: /About PodcastOS/ });
    await about.getByText(/An inferred end is marked as estimated/).waitFor();
    await about.getByRole("link", { name: /Check System Health/ }).click();
    await mobile.waitForURL("**/settings");
    await mobile.getByText("Connected · Lexical passage search").waitFor();

    const selector = mobile.getByRole("combobox", { name: "Active episode" });
    await selector.selectOption({ label: "needlevox" });
    await mobile.reload();
    assert.equal(await selector.evaluate((el) => el.selectedOptions[0].text), "needlevox");
    await mobile.getByRole("button", { name: "Demo", exact: true }).click();
    await mobile.waitForURL("**/cutting-room");
    assert.match(await selector.evaluate((el) => el.selectedOptions[0].text), /Demo/);
    await selector.selectOption({ label: "needlevox" });
    await mobile.getByRole("region", { name: "Transcript", exact: true }).getByText(/Needlevox calibration matters/).first().waitFor();
    await mobile.close();
  });

  await step("B12 Timeline cue gaps, selection and tablist keyboard", async () => {
    await page.goto(ui + "/shorts");
    const tabs = page.getByRole("tablist", { name: "Inspector views" });
    await tabs.getByRole("tab", { name: "Edit Package" }).focus();
    await page.keyboard.press("ArrowRight");
    const shortlist = tabs.getByRole("tab", { name: /Shortlist/ });
    assert.equal(await shortlist.getAttribute("aria-selected"), "true");
    assert(await shortlist.evaluate((element) => element === document.activeElement));
    await page.keyboard.press("End");
    assert.equal(await tabs.getByRole("tab", { name: /Shortlist/ }).getAttribute("aria-selected"), "true");
    await page.keyboard.press("Home");
    assert.equal(await tabs.getByRole("tab", { name: "Edit Package" }).getAttribute("aria-selected"), "true");

    const cues = page.getByRole("group", { name: "Timeline cues" }).getByRole("button");
    const first = await cues.nth(0).boundingBox();
    const second = await cues.nth(1).boundingBox();
    assert(first && second && first.x + first.width < second.x - 1, "A source gap must remain visible");
    await cues.nth(1).focus();
    await page.keyboard.press("Enter");
    assert.equal(await cues.nth(1).getAttribute("aria-pressed"), "true");
    assert.equal(await cues.nth(0).getAttribute("aria-pressed"), "false");
  });
  await step("B13 Interview question edit, cancel, ordering and bound plan scope", async () => {
    await page.goto(ui + "/research");
    await page.getByRole("button", { name: "Resume saved plan" }).click();
    await page.getByText("Interview plan loaded.", { exact: true }).waitFor();
    const before = JSON.parse(await download(page, "Export JSON"));
    const question = "What change cut background noise during the second take?";
    await page.getByRole("textbox", { name: "Custom interview question" }).fill(question);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const row = page.getByRole("listitem").filter({ hasText: /\d+\. Custom/ });
    await row.getByRole("button", { name: "Move question up" }).click();
    await row.getByRole("button", { name: question, exact: true }).click();
    await row.getByRole("textbox", { name: "Edit interview question" }).fill("Discard this unsaved edit");
    await row.getByRole("button", { name: "Cancel", exact: true }).click();
    await row.getByRole("button", { name: question, exact: true }).click();
    const changed = "What changed in the signal chain during the second take?";
    await row.getByRole("textbox", { name: "Edit interview question" }).fill(changed);
    await row.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Copy Shortlist (MD)" }).click();
    await page.getByRole("button", { name: "Copied Plan" }).waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /What changed in the signal chain/);
    const exported = JSON.parse(await download(page, "Export JSON"));
    assert.equal(exported.shortlist.at(-2).text, changed);
    await page.getByRole("listitem").filter({ has: page.getByRole("button", { name: changed, exact: true }) })
      .getByRole("button", { name: "Remove from shortlist" }).click();
    const removeExport = JSON.parse(await download(page, "Export JSON"));
    assert.deepEqual(removeExport.shortlist, before.shortlist);
    const selector = page.getByRole("combobox", { name: "Active episode" });
    const other = await selector.locator("option").evaluateAll((options) => options.find((option) => option.text.startsWith("[Demo]"))?.value);
    assert(other);
    await selector.selectOption(other);
    await page.getByRole("button", { name: "Resume saved plan" }).click();
    await page.getByText("No saved interview plan for this episode.", { exact: true }).waitFor();
    await selector.selectOption({ label: "needlevox" });
  });

  await step("B14 Fixture BYOK connect, verify, reject bad replacement, rotate and disconnect", async () => {
    await page.goto(ui + "/settings");
    const model = page.getByRole("textbox", { name: "Gemini model ID" });
    const key = page.getByLabel("Gemini API key");
    await model.fill("gemini-release-check");
    await key.fill("release-smoke-provider-placeholder");
    await page.getByRole("button", { name: "Connect and verify key" }).click();
    await page.getByText("Gemini verified for Repurpose.", { exact: true }).waitFor();
    await page.getByText(/Status verified/).waitFor();
    assert.equal(await key.inputValue(), "");
    await page.getByRole("button", { name: "Test key", exact: true }).click();
    await page.getByText("Gemini connection verified.", { exact: true }).waitFor();

    await model.fill("gemini-unavailable-model");
    await key.fill("release-smoke-provider-placeholder");
    expectedFailures.add("PUT 400 /api/backend/settings/gemini");
    await page.getByRole("button", { name: "Replace and verify key" }).click();
    await page.getByRole("alert").filter({ hasText: "The fake provider could not find this model." }).waitFor();
    await page.getByText(/Status verified.*gemini-release-check/).waitFor();
    await model.fill("gemini-release-replacement");
    await key.fill("release-smoke-replacement-placeholder");
    await page.getByRole("button", { name: "Replace and verify key" }).click();
    await page.getByText(/Status verified.*gemini-release-replacement/).waitFor();
    assert.equal(await key.inputValue(), "");
    await page.getByRole("button", { name: "Test key", exact: true }).click();
    await page.getByText("Gemini connection verified.", { exact: true }).waitFor();
    for (const route of ["settings", "workspace/export"]) {
      const status = await fetch(ui + "/api/backend/" + route);
      assert(status.ok);
      const payload = await status.text();
      assert(!payload.includes("release-smoke-provider-placeholder"));
      assert(!payload.includes("release-smoke-replacement-placeholder"));
    }

    await page.goto(ui + "/repurpose");
    const source = page.getByRole("textbox", { name: /Source transcript passage/i });
    await source.fill("An owned fictional passage about how the recording begins.");
    await page.getByRole("button", { name: "Analytical", exact: true }).click();
    await page.getByLabel("Draft length").selectOption("expanded");
    const consent = page.getByRole("checkbox", { name: /Send up to 9,000/ });
    assert.equal(await consent.isChecked(), false);
    await consent.check();
    await page.getByRole("button", { name: "Create Drafts", exact: true }).click();
    await page.getByText(/Live Gemini editorial repurposing/).waitFor();
    assert.equal(await page.getByLabel("LinkedIn draft").inputValue(), "Synthetic provider draft from the replacement connection.");
    assert.equal(await consent.isChecked(), false);
    await page.goto(ui + "/settings");
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await page.getByText("Gemini disconnected.", { exact: true }).waitFor();
    await page.getByText(/Status disconnected/).waitFor();
    assert(await page.getByRole("button", { name: "Test key", exact: true }).isDisabled());
    const afterDisconnect = await fetch(ui + "/api/backend/content/repurpose", {
      method: "POST", headers: { "Content-Type": "application/json", "X-PodcastOS-Local": "1" },
      body: JSON.stringify({ transcript_text: "An owned fictional passage.", use_gemini: true }),
    });
    assert.equal(afterDisconnect.status, 409);
  });
  await step("B15 Captioned video exposes source cues and loads playback only on request", async () => {
    let requests = 0;
    await page.route("https://www.youtube.com/iframe_api", async (route) => {
      requests++;
      await route.fulfill({ contentType: "text/javascript", body: [
        "window.YT = { Player: class {",
        "constructor(slot, options) { this.options = options; queueMicrotask(() => options.events.onReady()); }",
        "seekTo(time) { document.documentElement.dataset.fixtureSeek = String(time); }",
        "getCurrentTime() { return Number(document.documentElement.dataset.fixtureSeek || 0); }",
        "playVideo() { this.options.events.onStateChange({ data: 1 }); }",
        "pauseVideo() { this.options.events.onStateChange({ data: 2 }); }",
        "destroy() { document.documentElement.dataset.fixtureDestroyed = 'true'; }",
        "} }; window.onYouTubeIframeAPIReady?.();",
      ].join("\n") });
    });
    await page.goto(ui);
    await page.getByRole("button", { name: "YouTube Link", exact: true }).click();
    const field = page.getByLabel(/YouTube URL/);
    await field.fill("https://www.youtube.com/watch?v=missing0001");
    expectedFailures.add("POST 422 /api/backend/episodes");
    await page.getByRole("button", { name: /Open in Cutting Room/ }).click();
    await page.getByText(/YouTube captions are unavailable. Import a TXT, SRT or VTT file/).waitFor();
    await field.fill("https://www.youtube.com/watch?v=fixtures001");
    await page.getByRole("button", { name: /Open in Cutting Room/ }).click();
    await page.waitForURL("**/cutting-room");
    const video = page.getByRole("region", { name: "Source video" });
    const loadPlayer = video.getByRole("button", { name: "Load YouTube player", exact: true });
    await loadPlayer.waitFor();
    await page.getByText(/Fictional caption about a microphone stand/).first().waitFor();
    assert.equal(requests, 0);
    assert.equal(await video.getByRole("button", { name: "Play", exact: true }).count(), 0);
    assert.equal(await page.getByRole("img", { name: /waveform/i }).count(), 0);
    await loadPlayer.click();
    await video.getByRole("button", { name: "Play", exact: true }).waitFor();
    assert.equal(requests, 1);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("group", { name: "Timeline cues" }).getByRole("button", { name: /Cue 2/ }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.fixtureSeek), "9.475");
    await page.getByRole("button", { name: "Close player", exact: true }).click();
    await loadPlayer.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.fixtureDestroyed), "true");
  });
  await step("B16 Prompt failure retains the edit and successful retry persists", async () => {
    await page.goto(ui + "/prompts");
    const title = page.getByRole("heading", { name: "Release prompt fixture", exact: true });
    await title.waitFor();
    const listing = await fetch(ui + "/api/backend/prompts").then((response) => response.json());
    const row = listing.find((item) => item.title === "Release prompt fixture");
    assert(row);
    const card = page.locator("div").filter({ has: title })
      .filter({ has: page.getByRole("button", { name: "Edit", exact: true }) }).last();
    await card.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByLabel("Edit prompt text");
    const wanted = "This change survives a failed write and a retry.";
    await editor.fill(wanted);
    const path = "/api/backend/prompts/" + row.id;
    expectedFailures.add("PUT 503 " + path);
    await page.route(ui + path, (route) => route.fulfill({ status: 503,
      json: { detail: "Synthetic storage unavailable. Retry the write." } }), { times: 1 });
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Synthetic storage unavailable." }).waitFor();
    assert.equal(await editor.inputValue(), wanted);
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText(wanted, { exact: true }).waitFor();
    await page.reload();
    await page.getByText(wanted, { exact: true }).waitFor();
  });

  await step("B17 Mobile sponsor math, editable outreach and clipboard", async () => {
    const mobile = await browser.newPage({ viewport: { width: 360, height: 776 }, isMobile: true, hasTouch: true,
      permissions: ["clipboard-read", "clipboard-write"] });
    monitor(mobile);
    await mobile.goto(ui + "/partnerships");
    await mobile.getByLabel(/Brand Name/).fill("Fictional Acoustics");
    await mobile.getByRole("button", { name: /Add your real show metrics/ }).click();
    await mobile.getByLabel("Monthly Downloads / Views").fill("12500");
    await mobile.getByLabel("Target CPM ($)").fill("24");
    await mobile.getByLabel("Hypothetical CTR (%)").fill("0.8");
    await mobile.getByRole("button", { name: "Draft Outreach Package" }).click();
    await mobile.getByText("$300.00", { exact: true }).waitFor();
    await mobile.getByText("~100 visits", { exact: true }).waitFor();
    await mobile.getByRole("textbox", { name: "Cold email draft", exact: true }).fill("Edited manual pitch for Fictional Acoustics.");
    await mobile.getByRole("button", { name: "Copy Draft", exact: true }).click();
    await mobile.getByRole("button", { name: "Copied", exact: true }).waitFor();
    assert.equal(await mobile.evaluate(() => navigator.clipboard.readText()), "Edited manual pitch for Fictional Acoustics.");
    for (const format of ["Follow-Up", "Direct Note", "Partnership Ideas", "Call Agenda"]) {
      const tab = mobile.getByRole("tab", { name: format, exact: true });
      await tab.click();
      assert.equal(await tab.getAttribute("aria-selected"), "true");
    }
    assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await mobile.close();
  });

  await step("B18 Native credential opt-in, restart and disconnect or session-only fallback", async () => {
    await page.goto(ui + "/settings");
    await page.getByText(/Key storage: session only/).waitFor();
    const stateUrl = ui + "/api/backend/settings";
    const initial = (await fetch(stateUrl).then((response) => response.json())).gemini;
    const remember = page.getByRole("checkbox", { name: "Remember this key in Windows Credential Manager" });
    const syntheticKey = "release-smoke-provider-placeholder";
    if (!initial.persistent_storage_available) {
      assert.equal(await remember.count(), 0);
      const response = await fetch(stateUrl + "/gemini", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-PodcastOS-Local": "1" },
        body: JSON.stringify({ key: syntheticKey, model: "gemini-release-check", remember: true }),
      });
      assert.equal(response.status, 409);
      assert.equal(initial.storage, "session");
      console.log("  Credential storage fallback verified for this sign-in");
      return;
    }

    assert.equal(await remember.isChecked(), false);
    await page.getByRole("textbox", { name: "Gemini model ID" }).fill("gemini-release-check");
    const key = page.getByLabel("Gemini API key");
    await key.fill(syntheticKey);
    await remember.check();
    removeSyntheticCredential = true;
    await page.getByRole("button", { name: "Connect and verify key" }).click();
    await page.getByText(/Key storage: Windows Credential Manager/).waitFor();
    assert.equal(await key.inputValue(), "");
    server = await restartBackend(server);
    await page.reload();
    await page.getByText(/Status unchecked.*gemini-release-check.*••••••••/).waitFor();
    const restored = await fetch(stateUrl).then((response) => response.text());
    assert(!restored.includes(syntheticKey));
    assert.equal(await page.evaluate((secret) => [localStorage, sessionStorage].some(
      (storage) => Object.values(storage).some((value) => value.includes(secret)),
    ), syntheticKey), false);

    await page.getByRole("button", { name: "Test key", exact: true }).click();
    await page.getByText(/Status verified.*gemini-release-check/).waitFor();
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await page.getByText(/Status disconnected/).waitFor();
    server = await restartBackend(server);
    await page.reload();
    await page.getByText(/Status disconnected/).waitFor();
    await page.getByText(/Key storage: session only/).waitFor();
    removeSyntheticCredential = false;
  });

  await step("B19 Scoped search jumps across episodes and the shortlist hands off exact speech", async () => {
    await page.goto(ui + "/cutting-room");
    const episode = page.getByRole("combobox", { name: "Active episode" });
    const episodes = await fetch(ui + "/api/backend/episodes").then((response) => response.json());
    const video = episodes.find((entry) => entry.youtube_video_id === "fixtures001");
    assert(video);
    await episode.selectOption(String(video.id));
    const scope = page.getByLabel("Search scope");
    await scope.selectOption("episode");
    await page.getByLabel("Search transcript passages").fill("close microphone source");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByText(/No source passage matched/).waitFor();
    await scope.selectOption("all");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByRole("button", { name: /needlevox.*microphone close to the source/ }).click();
    const selectedCue = page.getByRole("group", { name: "Timeline cues" }).getByRole("button", { name: /Cue 2/ });
    await selectedCue.and(page.locator('[aria-pressed="true"]')).waitFor();
    assert.equal(await episode.locator("option:checked").textContent(), "needlevox");

    await page.getByRole("tab", { name: "Shortlist (1)" }).click();
    assert.equal(await download(page, "Download saved .SRT"),
      "1\n00:00:00,000 --> 00:00:02,500\nAsha: Needlevox calibration matters in this quiet room.\n");
    await page.getByRole("button", { name: /Send to Repurpose/ }).click();
    await page.waitForURL("**/repurpose");
    const passage = page.getByRole("textbox", { name: /Source transcript passage/i });
    const original = "Asha: Needlevox calibration matters in this quiet room.";
    await page.waitForFunction(({ field, expected }) => field.value === expected,
      { field: await passage.elementHandle(), expected: original });
    await page.goto(ui + "/cutting-room");
    await page.getByRole("tab", { name: "Shortlist (1)" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByText(/No clips shortlisted yet/).waitFor();
    await page.reload();
    await page.getByRole("tab", { name: "Shortlist (0)" }).waitFor();
  });

  await step("B21 Command palette handles empty results, focus return and keyboard activation", async () => {
    await page.goto(ui);
    const open = page.getByRole("button", { name: "Open quick navigation" });
    const dialog = page.getByRole("dialog", { name: "Quick navigation" });
    const query = dialog.getByRole("textbox");
    await open.focus();
    await page.keyboard.press("Enter");
    await query.fill("no-such-workspace-fixture");
    await dialog.getByRole("status").filter({ hasText: "No workspace sections match." }).waitFor();
    await page.keyboard.press("Enter");
    assert.equal(await dialog.isVisible(), true);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert(await open.evaluate((button) => button === document.activeElement));
    await page.keyboard.press("Enter");
    await query.waitFor();
    assert.equal(await query.inputValue(), "");
    await query.fill("  Analytics  ");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/analytics");
    await dialog.waitFor({ state: "hidden" });

    await page.getByRole("button", { name: "About & Limits" }).click();
    const about = page.getByRole("dialog", { name: /About PodcastOS/ });
    await about.getByRole("button", { name: "Close", exact: true }).click();
    await about.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "About & Limits" }).click();
    await about.getByRole("link", { name: /Check System Health/ }).click();
    await page.waitForURL("**/settings");
  });

  await step("B22 Cutting Room caption and metadata failures recover to an untimed paste", async () => {
    await page.goto(demo + "/cutting-room");
    const practice = page.getByRole("button", { name: "Try Untimed Text" });
    await practice.waitFor();
    assert(await practice.isDisabled());
    assert.equal(await page.getByRole("tablist", { name: "Transcript source mode" }).count(), 0);

    await page.goto(ui + "/cutting-room");
    const modes = page.getByRole("tablist", { name: "Transcript source mode" });
    const sourceToggle = page.getByRole("button", { name: /Load \/ Paste Source|Hide Source Form/ });
    if (await sourceToggle.getAttribute("aria-expanded") === "false") await sourceToggle.click();
    await modes.getByRole("tab", { name: /YouTube URL/ }).click();
    const link = page.getByLabel("YouTube video URL");
    const brainstorm = page.getByRole("button", { name: /Brainstorm Topics from Metadata/ });
    await link.fill("https://www.youtube.com/watch?v=missing0002");
    expectedFailures.add("POST 422 /api/backend/episodes");
    await page.getByRole("button", { name: "Load YouTube Captions" }).click();
    await page.getByRole("alert").filter({ hasText: /YouTube captions are unavailable/ }).waitFor();
    expectedFailures.add("POST 422 /api/backend/shorts/brainstorm-topics");
    await brainstorm.click();
    const unavailable = page.getByRole("alert").filter({ hasText: /Could not retrieve YouTube video metadata/ });
    await unavailable.getByRole("button", { name: "Dismiss" }).click();
    await unavailable.waitFor({ state: "hidden" });

    await link.fill("https://www.youtube.com/watch?v=missing0001");
    expectedFailures.add("POST 422 /api/backend/episodes");
    await page.getByRole("button", { name: "Load YouTube Captions" }).click();
    await brainstorm.click();
    await page.getByText(/Generated from video title and channel metadata only/).waitFor();
    await page.getByText(/how the title 'Fixture video' frames/).waitFor();
    await page.getByRole("button", { name: "Paste or Import Transcript Instead" }).click();
    await page.getByRole("textbox", { name: "Episode title" }).fill("Untimed recovery fixture");
    await page.getByRole("textbox", { name: "Transcript text" }).fill("Keep a short breath between sentences so the listener can absorb the point before the next example.");
    await page.getByRole("button", { name: "Analyze Transcript" }).click();
    await page.getByText("Untimed Text Mode", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Shortlist (0)" }).click();
    assert.equal(await page.getByRole("button", { name: /Download.*\.SRT/ }).count(), 0);
    assert.equal(await page.getByRole("group", { name: "Timeline cues" }).count(), 0);
  });

  await step("B23 Candidate promotion synchronizes the source cue, caption and direct handoff", async () => {
    await page.goto(ui + "/cutting-room");
    const loaded = page.waitForResponse((response) => response.url().endsWith("/api/backend/episodes/demo"));
    await page.getByRole("button", { name: /Load Curated Demo/ }).first().click();
    const response = await loaded;
    assert(response.ok());
    const episode = await response.json();
    assert(episode.is_sample);
    const primary = episode.clips_json[0];
    const next = episode.clips_json.find((candidate) => candidate.start_segment_idx !== primary.start_segment_idx);
    assert(next?.caption_draft);
    const candidates = page.getByRole("region", { name: "Clip candidates" });
    const candidate = candidates.getByRole("button", { name: next.title, exact: false });
    const card = candidate.locator("..");
    await card.getByRole("button", { name: "Pin #1" }).click();
    await candidate.and(page.locator('[aria-pressed="true"]')).waitFor();
    const selectedCue = page.getByRole("group", { name: "Timeline cues" }).getByRole("button", {
      name: new RegExp("^Cue " + (next.start_segment_idx + 1) + ","),
    });
    await selectedCue.and(page.locator('[aria-pressed="true"]')).waitFor();
    await page.getByRole("button", { name: "Copy suggested caption" }).click();
    await page.getByRole("button", { name: "Suggested caption copied" }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), next.caption_draft);
    await page.getByRole("button", { name: /Repurpose This Clip/ }).click();
    await page.waitForURL("**/repurpose");
    const passage = page.getByRole("textbox", { name: /Source transcript passage/i });
    await page.waitForFunction(({ field, expected }) => field.value === expected,
      { field: await passage.elementHandle(), expected: next.original_excerpt });
  });

  await step("B24/P02 Interview categories and prompt links during rapid, out-of-order filtering", async () => {
    await page.goto(ui + "/prepare");
    await page.getByRole("button", { name: /Load Fictional Demo Guest/ }).click();
    const questionBank = page.getByRole("region", { name: /Full Question Bank/ });
    const all = questionBank.getByRole("button", { name: /^All \(\d+\)$/ });
    await all.waitFor();
    const filters = all.locator("..").getByRole("button");
    const categories = (await filters.allTextContents()).slice(1).map((item) => item.trim());
    assert(categories.length > 2);
    for (const category of categories) {
      const button = questionBank.getByRole("button", { name: category, exact: true });
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      await questionBank.getByRole("heading", { name: category, level: 4 }).waitFor();
      assert.equal(await questionBank.getByRole("heading", { level: 4 }).count(), 1);
    }
    await all.click();
    assert.equal(await questionBank.getByRole("heading", { level: 4 }).count(), categories.length);

    await page.goto(ui + "/prompts");
    const title = page.getByRole("heading", { name: "Release prompt fixture" });
    await title.waitFor();
    const card = page.locator("div").filter({ has: title })
      .filter({ has: page.getByRole("button", { name: "Edit", exact: true }) }).last();
    const stored = "This change survives a failed write and a retry.";
    await card.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Edit prompt text").fill("Discarded draft.");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await card.getByText(stored, { exact: true }).waitFor();
    await card.getByRole("button", { name: "Copy", exact: true }).click();
    await card.getByRole("button", { name: "Copied", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), stored);

    const workflowLinks = page.getByRole("link", { name: /^Open .*→$/ });
    const promptsLoading = page.getByRole("status").filter({ hasText: "Loading prompts…" });
    let releaseOldRequest;
    const holdOldRequest = new Promise((resolve) => { releaseOldRequest = resolve; });
    await page.route((url) => url.pathname === "/api/backend/prompts" && url.searchParams.get("category") === "Production",
      async (route) => {
        await holdOldRequest;
        await route.fulfill({ json: [{ id: 500, title: "Stale filter response", category: "Production",
          prompt_text: "Synthetic older request.", is_favorite: false }] }).catch(() => undefined);
      }, { times: 1 });
    const productionRequest = (request) => new URL(request.url()).searchParams.get("category") === "Production";
    const oldRequest = page.waitForRequest(productionRequest);
    try {
      await page.getByRole("button", { name: "Production", exact: true }).click();
      await oldRequest;
      await promptsLoading.waitFor();
      assert.equal(await workflowLinks.count(), 0);
      const aborted = page.waitForEvent("requestfailed", { predicate: productionRequest });
      await page.getByRole("button", { name: "Prepare", exact: true }).click();
      assert.equal((await aborted).failure()?.errorText, "net::ERR_ABORTED");
    } finally {
      releaseOldRequest();
    }
    const navigation = {
      "Prepare": ["Open Prepare", "/prepare"], "Cutting Room": ["Open Cutting Room", "/cutting-room"],
      "Repurpose": ["Open Repurpose", "/repurpose"], "Partnerships": ["Open Partnerships", "/partnerships"],
      "Production": ["Open Studio", "/"],
    };
    for (const [category, [link, target]] of Object.entries(navigation)) {
      const button = page.getByRole("button", { name: category, exact: true });
      if (await button.getAttribute("aria-pressed") !== "true") {
        const response = page.waitForResponse((res) => new URL(res.url()).searchParams.get("category") === category);
        await button.click();
        assert((await response).ok());
      }
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      await page.getByRole("link", { name: new RegExp("^" + link) }).first().waitFor();
      const visibleLinks = await workflowLinks.evaluateAll(
        (links) => links.map((item) => new URL(item.href).pathname),
      );
      assert(visibleLinks.length && visibleLinks.every((path) => path === target));
    }
    await page.getByRole("link", { name: /Open Studio/ }).click();
    await page.waitForURL(ui + "/");
    await page.goto(ui + "/prompts");
    await workflowLinks.first().waitFor();

    // Model a transport that can finish old reads even after the caller aborts them.
    await page.evaluate(() => {
      const original = window.fetch;
      const pending = new Map();
      window.promptFilterFixture = {
        isHeld: (category) => pending.has(category),
        release: (category) => pending.get(category)(),
      };
      window.fetch = (input, init) => {
        const url = new URL(String(input), location.href);
        const category = url.searchParams.get("category");
        if (url.pathname !== "/api/backend/prompts" || !["Cutting Room", "Repurpose"].includes(category)) {
          return original(input, init);
        }
        return new Promise((resolve) => {
          pending.set(category, () => resolve(Response.json([{ id: 601, title: "Superseded " + category, category,
            prompt_text: "Out-of-order fixture.", is_favorite: false }])));
        });
      };
    });
    for (const category of ["Cutting Room", "Repurpose"]) {
      await page.getByRole("button", { name: category, exact: true }).click();
      await page.waitForFunction((name) => window.promptFilterFixture.isHeld(name), category);
      await promptsLoading.waitFor();
      assert.equal(await workflowLinks.count(), 0);
    }
    const latest = page.getByRole("link", { name: /^Open Prepare/ }).first();
    await page.getByRole("button", { name: "Prepare", exact: true }).click();
    await latest.waitFor();
    for (const category of ["Repurpose", "Cutting Room"]) {
      await page.evaluate(async (name) => {
        window.promptFilterFixture.release(name);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, category);
    }
    assert.equal(await page.getByRole("heading", { name: /^Superseded / }).count(), 0);
    assert((await workflowLinks.evaluateAll((links) => links.map((item) => new URL(item.href).pathname)))
      .every((path) => path === "/prepare"));
    await latest.click();
    await page.waitForURL("**/prepare");
  });

  await step("B25 Partnership source retrieval and follow-up and direct note clipboard", async () => {
    await page.goto(ui + "/partnerships");
    await page.getByLabel(/Brand Name/).fill("Fictional Acoustics");
    const website = page.getByLabel(/Brand Website/);
    await website.fill("https://unavailable.example/");
    const submit = page.getByRole("button", { name: "Draft Outreach Package" });
    await submit.click();
    await page.getByText(/Synthetic website outage/).waitFor();
    const sourceLink = page.getByRole("link", { name: "Source", exact: true });
    assert.equal(await sourceLink.count(), 0);
    const url = "https://fictional-acoustics.example/";
    await website.fill(url);
    await submit.click();
    await page.getByText(/reusable acoustic panels for community recording rooms/).waitFor();
    assert.equal(await sourceLink.getAttribute("href"), url);
    for (const [tab, field] of [["Follow-Up", "Follow-up email draft"], ["Direct Note", "LinkedIn direct note"]]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      const edit = "Reviewed synthetic " + tab + " outreach.";
      await page.getByRole("textbox", { name: field }).fill(edit);
      await page.getByRole("button", { name: "Copy", exact: true }).click();
      await page.getByRole("button", { name: "Copied", exact: true }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), edit);
    }
  });

  await step("B26 Analytics renders measured totals and unavailable cost and demo metrics", async () => {
    await page.goto(ui + "/analytics");
    const actual = await fetch(ui + "/api/backend/analytics").then((res) => res.json());
    assert(actual.total_episodes > 0 && actual.measured_runs > 0);
    assert(actual.token_usage_measured && actual.token_usage >= 19);
    for (const [label, value] of [
      ["Episode Sessions", String(actual.total_episodes)], ["Measured Pipeline Runs", String(actual.measured_runs)],
      ["Provider Token Usage", actual.token_usage.toLocaleString()], ["API Cost", "Unavailable"],
    ]) {
      await page.getByText(label, { exact: true }).locator("..").getByText(value, { exact: true }).waitFor();
    }
    await page.getByText("Avg latency: " + actual.avg_latency_ms + " ms", { exact: true }).waitFor();
    for (const [mode, count] of Object.entries(actual.mode_breakdown)) {
      await page.getByRole("listitem").filter({ has: page.getByText(mode, { exact: true }) })
        .getByText(count + " runs", { exact: true }).waitFor();
    }
    await page.goto(demo + "/analytics");
    await page.getByText("Telemetry is unavailable in the fictional demo.", { exact: true }).waitFor();
    assert.equal(await page.getByText("Episode Sessions", { exact: true }).locator("..").getByText("—", { exact: true }).count(), 1);
    await page.route(ui + "/api/backend/analytics", (route) => route.fulfill({
      status: 503, json: { detail: "Synthetic telemetry outage." },
    }), { times: 1 });
    expectedFailures.add("GET 503 /api/backend/analytics");
    await page.goto(ui + "/analytics");
    await page.getByRole("alert").filter({ hasText: "Synthetic telemetry outage." }).waitFor();
    assert.equal(await page.getByText("Measured Pipeline Runs", { exact: true }).count(), 0);
  });

  await step("B27 Named tab panels, live feedback, and focus after removing a clip", async () => {
    async function checkTabs(groupName) {
      const tabs = page.getByRole("tablist", { name: groupName }).getByRole("tab");
      await tabs.first().waitFor();
      for (const tab of await tabs.all()) {
        await tab.click();
        const panelId = await tab.getAttribute("aria-controls");
        const tabId = await tab.getAttribute("id");
        assert(panelId && tabId, "Every tab names its content panel");
        const panel = page.getByRole("tabpanel").and(page.locator("#" + panelId));
        await panel.waitFor();
        assert.equal(await panel.getAttribute("aria-labelledby"), tabId);
        assert.equal(await tab.getAttribute("aria-selected"), "true");
      }
      for (const inactive of await tabs.and(page.locator('[aria-selected="false"]')).all()) {
        const target = await inactive.getAttribute("aria-controls");
        const panel = page.locator("#" + target);
        assert.equal(await panel.count(), 1, "Inactive tabs also reference an existing panel");
        assert(await panel.isHidden());
      }
    }

    await page.goto(ui + "/cutting-room");
    await page.getByRole("combobox", { name: "Active episode" }).selectOption({ label: "needlevox" });
    await page.getByRole("button", { name: /Load \/ Paste Source/ }).click();
    await checkTabs("Transcript source mode");
    await page.getByRole("button", { name: "Hide Source Form" }).click();
    await checkTabs("Inspector views");
    const edit = page.getByRole("tab", { name: "Edit Package" });
    await page.keyboard.press("Home");
    assert(await edit.evaluate((tab) => tab === document.activeElement));
    await page.emulateMedia({ forcedColors: "active" });
    assert.equal(await edit.evaluate((tab) => getComputedStyle(tab).textDecorationLine), "underline");
    await page.emulateMedia({ forcedColors: null });
    await page.keyboard.press("Tab");
    assert(await page.getByRole("tabpanel", { name: "Edit Package" }).evaluate((panel) => panel === document.activeElement));

    const add = page.getByRole("button", { name: "Add to Shortlist", exact: true });
    await add.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("status").filter({ hasText: "Clip added to shortlist." }).waitFor();
    const shortlist = page.getByRole("tab", { name: /^Shortlist \(/ });
    await shortlist.click();
    const remove = page.getByRole("tabpanel", { name: /^Shortlist \(/ }).getByRole("button", { name: "Remove", exact: true }).first();
    await remove.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("status").filter({ hasText: "Clip removed from shortlist." }).waitFor();
    assert(await shortlist.evaluate((tab) => tab === document.activeElement));

    await page.goto(ui + "/repurpose");
    await page.getByRole("textbox", { name: "Source transcript passage" }).fill(
      "A fictional host explains why leaving a quiet pause helps listeners hear the next sentence.",
    );
    await page.route(ui + "/api/backend/content/repurpose", (route) => route.fulfill({
      status: 503, json: { detail: "Synthetic draft outage." },
    }), { times: 1 });
    expectedFailures.add("POST 503 /api/backend/content/repurpose");
    const draft = page.getByRole("button", { name: "Create Drafts" });
    await draft.click();
    await page.getByRole("alert").filter({ hasText: "Synthetic draft outage." }).waitFor();
    await draft.click();
    await page.getByRole("status").filter({ hasText: "Drafts ready." }).waitFor();
    await checkTabs("Content formats");
    await page.getByRole("textbox", { name: "Short-form video caption" }).waitFor();
    await page.getByRole("tab", { name: "Social Thread" }).click();
    await page.getByRole("textbox", { name: "Thread post 1", exact: true }).waitFor();

    await page.goto(ui + "/partnerships");
    await page.getByRole("button", { name: "Load Fictional Demo Sponsor" }).click();
    await page.getByRole("status").filter({ hasText: "Outreach drafts ready." }).waitFor();
    await checkTabs("Outreach formats");
    await page.getByRole("tabpanel", { name: "Call Agenda" }).getByRole("list").waitFor();
  });

  await step("B28 Local audio waveform uses decoded samples and follows transcript cues", async () => {
    await page.goto(ui + "/cutting-room");
    await page.getByRole("combobox", { name: "Active episode" }).selectOption({ label: "needlevox" });
    const waveform = page.getByRole("img", { name: "Waveform of the attached audio" });
    const attach = page.getByLabel("Attach local audio");
    await attach.waitFor({ state: "attached" });
    assert.equal(await waveform.count(), 0);

    const sampleRate = 8000;
    const samples = sampleRate * 14;
    const wav = Buffer.alloc(44 + samples * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(sampleRate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(samples * 2, 40);
    for (let i = 0; i < samples; i++) {
      wav.writeInt16LE(Math.round(12000 * Math.sin(i * 2 * Math.PI * 220 / sampleRate)), 44 + i * 2);
    }
    await attach.setInputFiles({ name: "editorial-fixture.wav", mimeType: "audio/wav", buffer: wav });
    await waveform.waitFor();
    assert(await waveform.locator('[data-selected="true"]').count() > 0);
    await page.getByRole("region", { name: "Transcript", exact: true }).getByRole("button", { name: /00:10.*place the microphone/ }).click();
    await page.waitForFunction(() => Math.abs(document.querySelector("audio").currentTime - 10) < 0.01);
    await page.getByRole("button", { name: "Remove audio" }).click();
    await waveform.waitFor({ state: "detached" });
  });

  await step("B29 Desktop and mobile editorial flow, persisted cut, SRT provenance and draft", async () => {
    const quote = "Asha: Needlevox calibration matters in this quiet room.";
    const expectedSrt = "1\n00:00:00,000 --> 00:00:02,500\n" + quote + "\n";
    for (const mobile of [false, true]) {
      const editor = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 950 },
        isMobile: mobile, hasTouch: mobile,
      });
      monitor(editor);
      const title = mobile ? "editorial-mobile" : "editorial-desktop";
      const navigate = async (name, target) => {
        if (mobile) await editor.getByRole("button", { name: "Open navigation menu" }).click();
        const links = mobile ? editor.getByRole("dialog", { name: "Workspace navigation" }) : editor.getByRole("navigation");
        await links.getByRole("link", { name, exact: true }).click();
        await editor.waitForURL(ui + target);
      };
      const details = editor.getByRole("button", { name: "Clip details" });
      try {
        await editor.goto(ui);
        await editor.getByRole("button", { name: "Open Curated Demo", exact: true }).click();
        await editor.waitForURL("**/cutting-room");
        await editor.getByRole("region", { name: "Transcript", exact: true }).getByRole("button", { name: /field recording teach you/i }).waitFor();
        await navigate("Studio", "/");
        await editor.getByRole("button", { name: "Import Transcript", exact: true }).click();
        await editor.getByLabel("Import transcript file").setInputFiles({
          name: title + ".srt", mimeType: "application/x-subrip", buffer: Buffer.from(source),
        });
        await editor.getByRole("button", { name: /Open in Cutting Room/ }).click();
        await editor.waitForURL("**/cutting-room");
        const query = editor.getByLabel("Search transcript passages");
        await editor.getByLabel("Search scope").selectOption("episode");
        await query.fill("Needlevox calibration matters");
        const searchPath = "/api/backend/podcastgpt/chat";
        const held = Promise.withResolvers();
        await editor.route((url) => url.pathname === searchPath, async (route) => {
          await held.promise;
          await route.fulfill({ status: 503, json: { detail: "Synthetic transcript search outage." } });
        }, { times: 1 });
        expectedFailures.add("POST 503 " + searchPath);
        const find = editor.getByRole("button", { name: "Find", exact: true });
        try {
          await find.click();
          const waiting = editor.getByRole("button", { name: "...", exact: true });
          await waiting.waitFor();
          assert(await waiting.isDisabled());
        } finally {
          held.resolve();
        }
        const alert = editor.getByRole("alert").filter({ hasText: "Synthetic transcript search outage." });
        await alert.waitFor();
        await alert.getByRole("button", { name: "Dismiss" }).click();
        await query.press("Enter");
        const hit = editor.getByRole("button", { name: new RegExp(title + ".*Needlevox calibration matters", "i") });
        await hit.waitFor();
        await hit.focus();
        await editor.keyboard.press("Enter");
        const cue = editor.getByRole("button", { name: /^00:01\.123 Asha Needlevox calibration matters/ });
        assert.equal(await cue.getAttribute("aria-pressed"), "true");
        assert(await cue.evaluate((node) => node === document.activeElement));
        if (mobile) await details.click();
        await editor.getByLabel("Start seconds").fill("1.5");
        await editor.getByLabel("End seconds").fill("4");
        const bounds = editor.waitForResponse((response) => response.url().endsWith("/shorts/recalculate"));
        await editor.getByRole("button", { name: "Recalculate", exact: true }).click();
        assert((await bounds).ok());
        const inspector = editor.getByRole("complementary", { name: "Clip inspector" });
        await inspector.getByText("00:01.500 → 00:04", { exact: true }).waitFor();
        if (mobile) {
          await editor.getByRole("button", { name: "Back to transcript" }).click();
          assert(await details.evaluate((node) => node === document.activeElement));
        }
        await editor.getByRole("button", { name: "Add to Shortlist", exact: true }).click();
        await editor.getByText("Clip added to shortlist.", { exact: true }).waitFor({ state: "attached" });
        await navigate("Prompt Library", "/prompts");
        await navigate("Cutting Room", "/cutting-room");
        await editor.getByRole("combobox", { name: "Active episode" }).getByRole("option", { name: title, selected: true }).waitFor({ state: "attached" });
        if (mobile) await details.click();
        await editor.getByRole("tab", { name: "Shortlist (1)" }).click();
        const srt = await download(editor, "Download saved .SRT");
        assert.equal(srt, expectedSrt);
        await editor.getByRole("status").filter({ hasText: "SRT download started." }).waitFor();
        const bundle = JSON.parse(await download(editor, "Export JSON"));
        assert.equal(bundle.episode, title);
        assert.equal(bundle.clips.length, 1);
        const [cut] = bundle.clips;
        assert.deepEqual([cut.start_sec, cut.end_sec, cut.cue_ids, cut.original_excerpt, cut.srt_content],
          [1.5, 4, ["cue-1"], quote, expectedSrt]);
        const csv = await download(editor, "Export CSV");
        assert.equal(csv.split("\r\n").length, 2);
        assert(csv.includes('"1.5","4","cue-1","' + quote + '"'));
        assert(!csv.includes("It helps to place the microphone"));
        if (process.env.PODCASTOS_TEST_EVIDENCE_DIR) {
          const folder = process.env.PODCASTOS_TEST_EVIDENCE_DIR;
          await writeFile(join(folder, title + ".srt"), srt);
          await writeFile(join(folder, title + ".csv"), csv);
          await writeFile(join(folder, title + ".json"), JSON.stringify(bundle, null, 2));
        }
        await editor.getByRole("button", { name: /Send to Repurpose/ }).click();
        await editor.waitForURL("**/repurpose");
        const passage = editor.getByRole("textbox", { name: "Source transcript passage" });
        await editor.waitForFunction((expected) => document.querySelector('[aria-label="Source transcript passage"]')?.value === expected, quote);
        assert.equal(await passage.inputValue(), quote);
        await editor.getByRole("button", { name: "Create Drafts" }).click();
        await editor.getByRole("status").filter({ hasText: "Drafts ready." }).waitFor();
        assert.match(await editor.getByLabel("LinkedIn draft").inputValue(), /Needlevox calibration matters/);
        console.log("B29 " + (mobile ? "mobile" : "desktop") + " exact saved SRT, JSON and CSV, and linked draft");
      } finally {
        await editor.close();
      }
    }
  });

  await step("B20 Confirmed deletion clears the disposable workspace across restart", async () => {
    await page.goto(ui + "/settings");
    const clear = page.getByRole("button", { name: "Delete workspace data" });
    await clear.waitFor();
    assert(await clear.isDisabled());
    const confirmation = page.getByLabel("Type DELETE to clear the workspace");
    await confirmation.fill("delete");
    assert(await clear.isDisabled());
    const preflight = JSON.parse(await download(page, "Export workspace JSON"));
    assert(preflight.workspace.episodes.some((row) => row.title === "needlevox"));
    await confirmation.fill("DELETE");
    await clear.click();
    await page.getByText("Workspace cleared.", { exact: true }).waitFor();
    server = await restartBackend(server);
    await page.reload();
    const snapshot = JSON.parse(await download(page, "Export workspace JSON"));
    for (const key of ["episodes", "documents", "uploads", "prompts"]) {
      assert.deepEqual(snapshot.workspace[key], [], key);
    }
    await page.getByText(/Status disconnected/).waitFor();
    await page.goto(ui + "/analytics");
    for (const label of ["Episode Sessions", "Measured Pipeline Runs"]) {
      await page.getByText(label, { exact: true }).locator("..").getByText("0", { exact: true }).waitFor();
    }
    await page.getByText("Provider Token Usage", { exact: true }).locator("..")
      .getByText("Unavailable", { exact: true }).waitFor();
  });

  await step("B31 Intentional standalone plan saves and resumes with an empty episode list", async () => {
    await page.goto(ui + "/prepare");
    await page.getByText("Standalone workspace", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Load Fictional Demo Guest/ }).click();
    await page.getByText("Standalone plan", { exact: true }).waitFor();
    const custom = "What changed once you switched to a standalone plan?";
    await page.getByLabel("Custom interview question").fill(custom);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const pending = page.waitForResponse((response) => response.request().method() === "PUT" && /\/guests\/report\/\d+\/shortlist$/.test(response.url()));
    await page.getByRole("button", { name: "Save interview plan" }).click();
    const write = await pending;
    assert(write.ok());
    assert.equal(write.request().postDataJSON().episode_id, undefined);
    const reportId = Number(write.url().split("/").at(-2));
    await page.getByText("Interview plan saved.", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("Standalone workspace", { exact: true }).waitFor();
    const reports = page.waitForResponse((response) => response.url().endsWith("/guests/reports"));
    await page.getByRole("button", { name: "Resume saved plan" }).click();
    const plans = await (await reports).json();
    assert.deepEqual(plans.find((plan) => plan.id === reportId)?.analysis_raw.shortlist, write.request().postDataJSON().shortlist);
    await page.getByText("Interview plan loaded.", { exact: true }).waitFor();
    await page.getByText("Standalone plan", { exact: true }).waitFor();
    await page.getByText(custom, { exact: true }).waitFor();
  });

  await step("B30/D05b Healthy public KB is sample-only and an actual private outage is visible", async () => {
    await waitFor(demo, "public-demo");
    await page.goto(demo + "/kb");
    await page.getByText(/Sample-only demo/).waitFor();
    assert.equal(await page.getByText(/Backend unavailable/).count(), 0);
    assert.equal(await page.getByLabel("Upload document file").count(), 0);
    assert.equal(await page.getByRole("textbox", { name: /search/i }).count(), 0);
    assert.equal(await page.getByRole("heading", { name: /Session Documents/ }).count(), 0);
    await page.getByRole("button", { name: /Inspect Curated Demo Transcript/ }).click();
    await page.getByRole("dialog").getByText(/field recording teach you/i).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });

    const stopped = once(server, "exit");
    server.kill();
    await stopped;
    const status = await fetch(ui + "/api/health").then((response) => response.json());
    assert.equal(status.runtime, "private");
    assert.equal(status.reachable, false);
    const offline = await browser.newPage();
    try {
      await offline.goto(ui + "/kb");
      await offline.getByRole("status").filter({ hasText: "Backend unavailable." }).waitFor();
      assert.equal(await offline.getByText(/Sample-only demo/).count(), 0);
      assert.equal(await offline.getByLabel("Upload document file").count(), 0);
    } finally {
      await offline.close();
    }
  });

  console.log("Browser release checks passed: " + passed);
} catch (error) {
  if (errors.length) console.error("First-party failures: " + errors.join(", "));
  throw error;
} finally {
  await browser?.close();
  await Promise.all(processes.map(async (child) => {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
  }));
  if (removeSyntheticCredential) {
    await promisify(execFile)(python, ["-c",
      "from pathlib import Path; from sys import argv; from backend.app.credential_store import workspace_credential_store; workspace_credential_store(Path(argv[1])).remove()",
      join(data, "workspace.db")], { cwd: root, windowsHide: true });
  }
  await rm(data, { force: true, recursive: true, maxRetries: 6, retryDelay: 250 });
}
