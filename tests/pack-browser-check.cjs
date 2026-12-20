// Browser verification for the pack round, at 1440x900 and 390x844: the editor's 3D card wears the
// pack (T-shirt red, phone case light with a dark print on its opening view), nothing overflows, and
// /admin/pack-check lists the packs. Run with a server on 3000 and Chromium on 9222.
const CDP = process.env.EDITOR_CDP_URL ?? "http://127.0.0.1:9222";
const ORIGIN = process.env.MH_TEST_ORIGIN ?? "http://localhost:3000";

async function newTarget(url) {
  const response = await fetch(`${CDP}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  return response.json();
}

function connect(wsUrl) {
  const socket = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const events = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method) {
      events.push(message);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  return new Promise((resolve) => socket.addEventListener("open", () => resolve({ send, events, close: () => socket.close() })));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const evaluate = async (session, expression, awaitPromise = false) => {
  const result = await session.send("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + " " + JSON.stringify(result.exceptionDetails.exception?.description ?? ""));
  return result.result.value;
};

const click = (session, label) => evaluate(session, `(() => {
  const el = [...document.querySelectorAll('button, [role="button"], [role="menuitem"], a')]
    .find((node) => (node.getAttribute("aria-label") || node.textContent || "").trim() === ${JSON.stringify(label)} && node.offsetParent);
  if (!el) return false;
  el.click();
  return true;
})()`);

/** Share of pixels that are red (the tee), light grey (the case) or dark ink, from a screenshot. */
async function pixelProfile(session, selector) {
  // A phone puts the card below the fold, and a clip outside the viewport captures the page's backdrop.
  const rect = await evaluate(session, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })()`);
  await sleep(400);
  if (!rect || rect.width < 20) return { error: "no card" };
  const shot = await session.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height), scale: 1 },
  });
  // The page's CSP blocks a data: fetch, so decode the screenshot through an <img> (img-src data: is allowed).
  return evaluate(session, `(async () => {
    const image = new Image();
    image.src = "data:image/png;base64,${shot.data}";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let red = 0, light = 0, dark = 0, total = 0;
    for (let at = 0; at < data.length; at += 4) {
      const r = data[at], g = data[at + 1], b = data[at + 2];
      total += 1;
      if (r > 150 && g < 110 && b < 110) red += 1;
      else if (r > 200 && g > 200 && b > 200) light += 1;
      else if (r < 90 && g < 90 && b < 90) dark += 1;
    }
    return { red: red / total, light: light / total, dark: dark / total, width: canvas.width, height: canvas.height };
  })()`, true);
}

/** Canvas options → Add Mockup (2D) → its menu → Add Mockup (3D), then wait for the model. */
async function openThreeDCard(session) {
  await click(session, "Canvas options");
  await sleep(500);
  await click(session, "Add Mockup");
  await sleep(1500);
  await click(session, "Mockup options");
  await sleep(500);
  await click(session, "Add Mockup");
  await sleep(10000);
}

async function switchToPhone(session) {
  const opened = await evaluate(session, `(() => {
    const box = [...document.querySelectorAll('[data-editor-box]')].find((el) => /product/i.test(el.getAttribute("aria-label") ?? el.textContent ?? ""));
    if (!box) return false;
    box.click();
    return true;
  })()`);
  if (!opened) return "no product box";
  await sleep(700);
  const chosen = await evaluate(session, `(() => {
    const option = [...document.querySelectorAll('[role="option"], button, [role="menuitem"]')].find((el) => /^phone$/i.test((el.textContent ?? "").trim()) && el.offsetParent);
    if (!option) return "no phone option";
    option.click();
    return option.textContent.trim();
  })()`);
  await sleep(11000);
  return chosen;
}

async function editorPass(session, problems, label) {
  await session.send("Page.navigate", { url: `${ORIGIN}/create` });
  await sleep(2000);
  await session.send("Page.reload");
  await sleep(9000);
  await openThreeDCard(session);

  const tee = await pixelProfile(session, "[data-editor-mockup-3d-surface]");
  console.log(label, "tee", tee);
  if (!(tee.red > 0.05)) problems.push(`${label}: the T-shirt card is not red (${JSON.stringify(tee)})`);

  const switched = await switchToPhone(session);
  if (switched !== "Phone") problems.push(`${label}: the product box did not switch (${switched})`);
  const phone = await pixelProfile(session, "[data-editor-mockup-3d-surface]");
  console.log(label, "phone", phone);
  if (phone.red > 0.02) problems.push(`${label}: the phone card still paints the red tee (${JSON.stringify(phone)})`);
  if (!(phone.light > 0.15)) problems.push(`${label}: the phone case is not on screen (${JSON.stringify(phone)})`);
  if (!(phone.dark > 0.002)) problems.push(`${label}: the phone shows no printed design — it may be facing away (${JSON.stringify(phone)})`);

  const overflow = await evaluate(session, `({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })`);
  if (overflow.scrollWidth > overflow.innerWidth + 1) problems.push(`${label}: the editor overflows sideways (${JSON.stringify(overflow)})`);
}

async function packCheckPass(session, problems, label) {
  await session.send("Page.navigate", { url: `${ORIGIN}/admin/login` });
  await sleep(1500);
  await evaluate(session, `localStorage.setItem("mh-fashion-admin-demo-session-v1", JSON.stringify({ name: "Preview Admin", email: "admin@mhfashion.mm", role: "Administrator", expiresAt: Date.now() + 7 * 864e5 })); true`);
  await session.send("Page.navigate", { url: `${ORIGIN}/admin/pack-check` });
  await sleep(2000);
  await session.send("Page.reload");
  await sleep(9000);
  const check = await evaluate(session, `(() => {
    const rows = [...document.querySelectorAll("[data-pack-check-row]")];
    const texts = rows.map((row) => row.textContent.replace(/\\s+/g, " ").trim());
    return {
      rows: rows.length,
      source: document.querySelector("[data-pack-check-source]")?.getAttribute("data-pack-check-source") ?? null,
      phone: texts.find((text) => text.startsWith("Phone")) ?? null,
      tee: texts.find((text) => text.startsWith("T-Shirt")) ?? null,
      overflow: { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth },
    };
  })()`);
  console.log(label, "pack check", JSON.stringify(check, null, 1));
  if (!check.rows) problems.push(`${label}: the pack check lists no pack`);
  if (check.phone && !/1\.6 %/.test(check.phone)) problems.push(`${label}: the phone row does not carry the 1.6 % measurement`);
  if (check.tee && !/OK/.test(check.tee)) problems.push(`${label}: the T-shirt row is not OK (${check.tee})`);
  if (check.overflow.scrollWidth > check.overflow.innerWidth + 1) problems.push(`${label}: the pack check overflows sideways (${JSON.stringify(check.overflow)})`);
}

async function main() {
  const problems = [];
  const target = await newTarget("about:blank");
  const session = await connect(target.webSocketDebuggerUrl);
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  await session.send("Log.enable");

  await session.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await editorPass(session, problems, "desktop 1440");
  await packCheckPass(session, problems, "desktop 1440");

  await session.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await editorPass(session, problems, "phone 390");
  await packCheckPass(session, problems, "phone 390");

  const errors = session.events.filter((event) => event.method === "Runtime.exceptionThrown").map((event) => event.params.exceptionDetails.text);
  const logs = session.events.filter((event) => event.method === "Runtime.consoleAPICalled" && event.params.type === "error").map((event) => event.params.args.map((arg) => arg.value ?? arg.description).join(" "));
  if (errors.length) problems.push(`uncaught: ${errors.join(" | ")}`);
  if (logs.length) problems.push(`console.error: ${logs.slice(0, 3).join(" | ")}`);

  await fetch(`${CDP}/json/close/${target.id}`);
  session.close();
  console.log(problems.length ? `\nPROBLEMS:\n- ${problems.join("\n- ")}` : "\nBrowser check passed.");
  process.exit(problems.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
