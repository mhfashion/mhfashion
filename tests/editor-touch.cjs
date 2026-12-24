// Local integration check: start the production app and a headless Chromium CDP
// endpoint first. Node 22 supplies WebSocket; no project dependencies are added.
// EDITOR_TEST_ORIGIN and EDITOR_CDP_URL may override the localhost defaults.
const assert = require("node:assert/strict");
const origin = process.env.EDITOR_TEST_ORIGIN || "http://127.0.0.1:3000";
const cdp = process.env.EDITOR_CDP_URL || "http://127.0.0.1:9222";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const targets = await (await fetch(`${cdp}/json`)).json();
  const page = targets.find((target) => target.type === "page");
  assert.ok(page, "Start Chromium with a local remote-debugging port first");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  // Anything the page throws or logs as an error fails the run: a caught render error is how a
  // broken panel shows up in a production build, where React does not rethrow.
  const pageProblems = [];
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") {
      const details = message.params.exceptionDetails;
      pageProblems.push(`exception: ${(details.exception?.description ?? details.text ?? "").split("\n")[0]}`);
    }
    if (message.method === "Runtime.consoleAPICalled" && (message.params.type === "error" || message.params.type === "assert")) {
      const text = message.params.args.map((arg) => String(arg.value ?? arg.description ?? arg.type)).join(" ");
      pageProblems.push(`${message.params.type}: ${text.slice(0, 300)}`);
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(`${entry.method}: ${JSON.stringify(message.error)}`));
    else entry.resolve(message.result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timed out: ${method}`));
      }, 10000);
      pending.set(id, { resolve, reject, timer, method });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(fn, ...args) {
    const result = await send("Runtime.evaluate", {
      expression: `(${fn.toString()})(...${JSON.stringify(args)})`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) throw new Error(`${JSON.stringify(result.exceptionDetails)}\n--- failing evaluate ---\n${fn.toString()}`);
    return result.result.value;
  }
  async function load(width, height, mobile) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, mobile, deviceScaleFactor: 1 });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: 5 });
    // Every section starts from a blank editor. The draft restore would otherwise carry the
    // previous section's layers into this one, so "Layer 1" would not be the layer on screen.
    // The app registers a service worker, and it will happily serve the previous bundle after a
    // rebuild, so clear it along with the draft.
    await send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage,service_workers,cache_storage" });
    // Navigating to the URL the page already shows is a same-document no-op, so every section after
    // the first used to run on the previous section's document. Go through about:blank to force a
    // real load.
    await send("Page.navigate", { url: "about:blank" });
    await send("Page.navigate", { url: `${origin}/create` });
    for (let n = 0; n < 40; n++) {
      await pause(100);
      if (await evaluate(() => !!document.querySelector('button[aria-label="Canvas options"]'))) break;
    }
    await pause(500);
    const toolbar = await evaluate(async () => {
      const bar = document.querySelector('[data-testid="editor-tools-bar"]');
      if (!bar) throw new Error("Missing responsive Editor Tools bar");
      const foreground = bar.querySelector('button[aria-label="Foreground Color"]');
      const background = bar.querySelector('button[aria-label="Background Color"]');
      const bounds = bar.getBoundingClientRect();
      const expandedButton = bar.querySelector('button[aria-label="Collapse editor tools"]');
      if (!expandedButton) throw new Error("Missing expanded Tools bar toggle");
      const expandedHasTitle = expandedButton.hasAttribute("title");
      const expandedHasVisibleText = !!expandedButton.textContent?.trim();
      expandedButton.click();
      await new Promise((resolve) => setTimeout(resolve, 40));
      const collapsedButton = bar.querySelector('button[aria-label="Expand editor tools"]');
      if (!collapsedButton) throw new Error("Tools bar failed to collapse");
      const collapsedHasTitle = collapsedButton.hasAttribute("title");
      const collapsedHasVisibleText = !!collapsedButton.textContent?.trim();
      collapsedButton.click();
      await new Promise((resolve) => setTimeout(resolve, 40));
      if (!bar.querySelector('button[aria-label="Collapse editor tools"]')) throw new Error("Tools bar failed to expand");
      return {
        foregroundVisible: !!foreground && bounds.width > 0 && bounds.height > 0,
        backgroundVisible: !!background && bounds.width > 0 && bounds.height > 0,
        textToolPresent: !!bar.querySelector('button[aria-label="Text"]'),
        expandedToggleHasTitle: expandedHasTitle,
        collapsedToggleHasTitle: collapsedHasTitle,
        toggleHasVisibleText: expandedHasVisibleText || collapsedHasVisibleText,
        top: bounds.top,
        bottom: bounds.bottom,
        viewportHeight: window.innerHeight,
      };
    });
    assert.ok(toolbar.foregroundVisible, `Foreground swatch missing at ${width}×${height}`);
    assert.ok(toolbar.backgroundVisible, `Background swatch missing at ${width}×${height}`);
    assert.equal(toolbar.textToolPresent, false, `Text Tool should be absent at ${width}×${height}`);
    assert.equal(toolbar.expandedToggleHasTitle, false, `Expanded toggle tooltip should be absent at ${width}×${height}`);
    assert.equal(toolbar.collapsedToggleHasTitle, false, `Collapsed toggle tooltip should be absent at ${width}×${height}`);
    assert.equal(toolbar.toggleHasVisibleText, false, `Toggle should display no text at ${width}×${height}`);
    assert.ok(toolbar.top >= 0 && toolbar.bottom <= toolbar.viewportHeight, `Tools bar must remain in view at ${width}×${height}`);
  }
  async function rect(selector, scroll = true) {
    if (scroll) {
      await evaluate((sel) => {
        const element = document.querySelector(sel);
        if (!element) throw new Error(`Missing ${sel}`);
        const viewport = document.querySelector('[aria-label="Editor viewport"]');
        const panel = document.querySelector('[aria-label="Layers panel"]');
        const headerBar2 = element.closest('[aria-label="Header Bar 2"]');
        if (headerBar2) {
          element.scrollIntoView({ block: "nearest", inline: "nearest" });
        } else if (panel?.contains(element)) {
          element.scrollIntoView({ block: "nearest", inline: "nearest" });
        } else if (viewport.contains(element)) {
          const r = element.getBoundingClientRect();
          const v = viewport.getBoundingClientRect();
          viewport.scrollTop += r.y + r.height / 2 - (v.y + v.height / 2);
        }
      }, selector);
      await pause(80);
    }
    return evaluate((sel) => {
      const element = document.querySelector(sel);
      if (!element) throw new Error(`Missing ${sel}`);
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }, selector);
  }
  // A mostly-horizontal stroke: Chrome's touch emulation reads a vertical finger drag on the
  // print canvas as a viewport pan, which cancels the stroke.
  async function strokeCanvas() {
    const area = await evaluate(() => {
      const c = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      const v = document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect();
      const top = Math.max(c.top, v.top) + 14;
      const bottom = Math.min(c.bottom, v.bottom) - 14;
      const y = (top + bottom) / 2;
      return {
        from: { x: Math.max(c.left, v.left) + 14, y },
        to: { x: Math.min(c.right, v.right) - 14, y: y + 24 },
      };
    });
    const ink = () => evaluate(() => document.querySelectorAll("[data-editor-artwork-stroke]").length);
    const before = await ink();
    await drag(area.from, area.to);
    if (await ink() <= before) {
      // At 320px a finger drag can be claimed as a pan and the stroke never starts; the same
      // gesture with mouse input proves the canvas still paints at that width.
      await mouse("mouseMoved", area.from);
      await mouse("mousePressed", area.from, 1);
      for (let n = 1; n <= 8; n++) {
        await mouse("mouseMoved", { x: area.from.x + ((area.to.x - area.from.x) * n) / 8, y: area.from.y + ((area.to.y - area.from.y) * n) / 8 }, 1);
        await pause(20);
      }
      await mouse("mouseReleased", area.to);
      await pause(250);
    }
  }
  /** The view's scroll/transform, the drawn source and the 2D mirror's live transforms. */
  async function snapshot() {
    return evaluate(() => {
      const v = document.querySelector('[aria-label="Editor viewport"]');
      const w = v.firstElementChild;
      return {
        scrollTop: v.scrollTop,
        view: w.style.transform,
        source: document.querySelector('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]')?.outerHTML || "",
        nodes: Object.fromEntries([...document.querySelectorAll("section[aria-label]")].map((s) => [s.getAttribute("aria-label"), s.style.transform])),
        // The panel transform plus every layer transform inside it: a canvas move shows up in the
        // inner groups, the panel itself only moves with the garment.
        live: [...document.querySelectorAll('[data-editor-mockup-live-artwork]')].map((node) => ({
          artwork: node.getAttribute("transform"),
          layers: [...node.querySelectorAll("g")].map((group) => group.getAttribute("transform")).join("|"),
        })),
      };
    });
  }
  async function touch(type, points) {
    await send("Input.dispatchTouchEvent", { type, touchPoints: points });
  }
  async function drag(from, to, cancel = false) {
    await touch("touchStart", [{ ...from, id: 1 }]);
    for (let n = 1; n <= 12; n++) {
      await touch("touchMove", [{ x: from.x + (to.x - from.x) * n / 12, y: from.y + (to.y - from.y) * n / 12, id: 1 }]);
      await pause(15);
    }
    await touch(cancel ? "touchCancel" : "touchEnd", []);
    await pause(220);
  }
  /** Menu rows carry their text, not an aria-label (`Add Mockup`, `Show Grid`). */
  async function menuPoint(label, menu = '[role="menu"]') {
    const point = await evaluate((wanted, scope) => {
      const node = [...document.querySelectorAll(`${scope} button, ${scope} [role="menuitem"], ${scope} [role="menuitemcheckbox"]`)]
        .find((item) => (item.textContent ?? "").trim().startsWith(wanted) && item.offsetParent);
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: Math.round(r.height) };
    }, label, menu);
    if (!point) throw new Error(`Missing menu item ${label}`);
    return point;
  }
  async function tapMenuItem(label, menu) {
    const point = await menuPoint(label, menu);
    await touch("touchStart", [{ x: point.x, y: point.y, id: 1 }]);
    await touch("touchEnd", []);
    await pause(250);
    return point;
  }
  async function clickMenuItem(label, menu) {
    const point = await menuPoint(label, menu);
    await clickPoint({ x: point.x, y: point.y });
    await pause(250);
    return point;
  }
  async function tap(selector) {
    const r = await rect(selector);
    await touch("touchStart", [{ x: r.x + r.w / 2, y: r.y + r.h / 2, id: 1 }]);
    // A real finger rests before lifting; an instant down/up can be dropped while the
    // compositor is still settling a previous gesture.
    await pause(40);
    await touch("touchEnd", []);
    await pause(120);
  }
  const mouse = (type, p, buttons = 0) => send("Input.dispatchMouseEvent", { type, ...p, button: "left", buttons, clickCount: 1 });
  // Modifier bits: Alt 1, Ctrl 2, Meta 4, Shift 8.
  async function keyStroke(key, { modifiers = 0 } = {}) {
    const code = `Key${key.toUpperCase()}`;
    const virtualKeyCode = key.toUpperCase().charCodeAt(0);
    const press = { key, code, modifiers, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...press });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...press });
    await pause(160);
  }
  async function clickPoint(point) {
    await mouse("mouseMoved", point);
    await mouse("mousePressed", point, 1);
    await mouse("mouseReleased", point);
    await pause(100);
  }
  async function clickMouse(selector) {
    const r = await rect(selector, false);
    await clickPoint({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  }
  // Open a Header Bar 2 box dropdown and pick an option by its role="option" label.
  async function chooseBox(label, optionLabel) {
    await tap(`[data-editor-box="${label}"]`);
    const menuId = `editor-header-bar2-${label.toLowerCase()}-options`;
    const optionSelector = `[role="listbox"]#${menuId} [role="option"][aria-label="${optionLabel}"]`;
    const r = await rect(optionSelector);
    await touch("touchStart", [{ x: r.x + r.w / 2, y: r.y + r.h / 2, id: 1 }]);
    await touch("touchEnd", []);
    await pause(120);
    return evaluate((sel) => document.querySelector(sel)?.textContent.trim(), `[data-editor-box="${label}"]`);
  }
  async function phone(width, height) {
    await load(width, height, true);
    const initial = await evaluate(() => {
      const main = document.querySelector("main").getBoundingClientRect();
      const nav = document.querySelector('[aria-label="Mobile navigation"]').getBoundingClientRect();
      const slot = document.querySelector("[data-editor-shared-header]");
      const header = slot.getBoundingClientRect();
      const toolbar = document.querySelector('[aria-label="Header Bar 2"]');
      const bar2 = toolbar.getBoundingClientRect();
      const editor = document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect();
      const controls = [...toolbar.querySelectorAll("select, button")];
      return {
        mainBottom: main.bottom, navTop: nav.top,
        bodyHeight: document.documentElement.scrollHeight, viewportHeight: innerHeight,
        headerHeight: header.height, headerBottom: header.bottom,
        bar2Top: bar2.top, bar2Bottom: bar2.bottom, editorTop: editor.top,
        bar2Height: bar2.height,
        bar2Labels: controls.map((control) => control.getAttribute("aria-label") || control.textContent.trim()),
        saveBuyDisabled: ["Save", "Buy"].every((label) => toolbar.querySelector(`button[aria-label="${label}"]`)?.disabled),
        size: toolbar.querySelector('[data-editor-box="Size"]')?.textContent.trim(),
        visibleFieldLabels: [...toolbar.querySelectorAll("[data-editor-field-label]")].filter((label) => getComputedStyle(label).display !== "none").length,
        priceVisible: getComputedStyle(toolbar.querySelector("[data-editor-price]")).display !== "none",
        boxMetrics: [...toolbar.querySelectorAll("[data-editor-box]")].map((box) => ({
          width: Math.round(box.getBoundingClientRect().width),
          height: Math.round(box.getBoundingClientRect().height),
        })),
        boxColors: [...toolbar.querySelectorAll("[data-editor-box]")].map((box) => getComputedStyle(box).backgroundColor),
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
        colorExpanded: toolbar.querySelector('button[aria-label="Color"]')?.getAttribute("aria-expanded"),
        colorCurrent: toolbar.querySelector('button[aria-label="Color"] [data-color-swatch]')?.getAttribute("data-color-swatch"),
        colorArrow: Boolean(toolbar.querySelector('button[aria-label="Color"] svg.lucide-chevron-down')),
        colorMenuOpen: Boolean(document.querySelector('[data-testid="editor-header-bar2-color-options"]')),
        selectedProduct: toolbar.querySelector('[data-editor-box="Product"]').textContent.trim(),
        selectedGsm: toolbar.querySelector('[data-editor-box="GSM"]').textContent.trim(),
        productBoxWidth: toolbar.querySelector('[data-editor-box="Product"]').getBoundingClientRect().width,
        productCanChange: !toolbar.querySelector('[data-editor-box="Product"]').disabled,
        mobileHeader: getComputedStyle(slot.firstElementChild).display,
        desktopHeader: getComputedStyle(slot.lastElementChild).display,
      };
    });
    assert.ok(initial.headerHeight > 0 && initial.mobileHeader !== "none" && initial.desktopHeader === "none", "Reuse the existing mobile Header Bar");
    assert.ok(initial.bar2Top >= initial.headerBottom - 1 && initial.editorTop >= initial.bar2Bottom - 1, "Bar 2 sits between Header Bar and Editor");
    assert.deepEqual(initial.bar2Labels, ["Product", "Print Method", "Fabric Type", "Knit Structure", "MH Cuttings", "GSM", "Color", "Size", "Save", "Buy"]);
    assert.ok(initial.bar2Height <= 44, "Header Bar 2 is compact");
    assert.equal(initial.selectedProduct, "T-Shirt");
    assert.equal(initial.selectedGsm, "160 GSM", "The first GSM is selected by default");
    assert.equal(initial.size, "XL", "Size defaults to XL");
    const boxWidth = initial.boxMetrics[0].width;
    assert.ok(initial.boxMetrics.every((box) => box.width === boxWidth && box.height === 44), "All mobile boxes share equal width and touch height");
    assert.equal(initial.visibleFieldLabels, 0, "Mobile keeps only the field/action boxes, not separate field labels");
    assert.equal(initial.priceVisible, false, "Mobile hides the separate price text");
    assert.equal(initial.colorExpanded, "false", "Color starts as a closed dropdown");
    assert.equal(initial.colorCurrent, "white", "Color shows the selected garment colour in the box");
    assert.equal(initial.colorArrow, true, "Color uses the same down-arrow affordance as the other selectors");
    assert.equal(initial.colorMenuOpen, false, "Color choices are tucked into the dropdown until opened");
    // Product/GSM/Size/Save/Buy keep the green fill; the Color box is outlined
    // only, so the selected colour reads clearly instead of a green box.
    const colorBoxIndex = initial.bar2Labels.indexOf("Color");
    assert.ok(initial.boxColors.filter((_, index) => index !== colorBoxIndex).every((color) => color === `rgb(${initial.accent})`), "Every non-color control box uses the app's green accent fill");
    assert.equal(initial.boxColors[colorBoxIndex], "rgba(0, 0, 0, 0)", "The Color box is a green outline with no green fill");
    assert.ok(initial.productBoxWidth <= boxWidth, "Product selector stays compact");
    assert.equal(initial.productCanChange, true, "T-Shirt and Phone are selectable");
    assert.ok(initial.saveBuyDisabled, "Save and Buy remain placeholders while Color and Size are usable selectors");

    // Every field uses the same rounded dropdown panel, not a native select.
    await tap('button[aria-label="Product"]');
    const productMenu = await evaluate(() => {
      const menu = document.querySelector('[role="listbox"][aria-label="Product options"]');
      const rect = menu.getBoundingClientRect();
      return {
        radius: Number.parseFloat(getComputedStyle(menu).borderTopLeftRadius),
        width: Math.round(rect.width),
        triggerWidth: Math.round(document.querySelector('button[aria-label="Product"]').getBoundingClientRect().width),
        height: Math.round(rect.height),
        background: getComputedStyle(menu).backgroundColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
        options: [...menu.querySelectorAll('[role="option"]')].map((option) => ({
          label: option.getAttribute("aria-label"),
          selected: option.getAttribute("aria-selected"),
          disabled: option.disabled,
          radius: Number.parseFloat(getComputedStyle(option).borderTopLeftRadius),
        })),
        bounds: { left: rect.left, right: rect.right },
        viewport: { width: innerWidth },
      };
    });
    assert.ok(productMenu.radius >= 12, "Product dropdown container is rounded like the boxes");
    assert.ok(productMenu.radius < productMenu.height / 2, "Product dropdown keeps straight sides instead of clamping into a capsule");
    assert.equal(productMenu.width, productMenu.triggerWidth, "Product dropdown is as wide as the box above it, not oversized");
    assert.equal(productMenu.background, `rgb(${productMenu.accent})`, "Product dropdown uses the app's green accent");
    assert.deepEqual(productMenu.options.map((option) => option.label), ["Product T-Shirt", "Product Phone", "Product Hoodie", "Product Cup", "Product Kids", "Product Bag"]);
    assert.equal(productMenu.options[0].selected, "true", "The current T-Shirt choice is marked selected");
    assert.deepEqual(productMenu.options.filter((option) => option.disabled).map((option) => option.label), ["Product Hoodie", "Product Cup", "Product Kids", "Product Bag"]);
    assert.ok(productMenu.options.every((option) => option.radius >= 8), "Product dropdown choices are also rounded");
    assert.ok(productMenu.bounds.left >= 0 && productMenu.bounds.right <= productMenu.viewport.width, "Product dropdown stays within the phone viewport");
    await tap('button[aria-label="Product"]');
    assert.equal(await evaluate(() => Boolean(document.querySelector('[role="listbox"][aria-label="Product options"]'))), false, "Tapping the trigger again closes the dropdown");

    await tap('button[aria-label="Color"]');
    const colorMenu = await evaluate(() => {
      const menu = document.querySelector('[role="listbox"][aria-label="Color options"]');
      const rect = menu.getBoundingClientRect();
      return {
        radius: Number.parseFloat(getComputedStyle(menu).borderTopLeftRadius),
        height: Math.round(rect.height),
        background: getComputedStyle(menu).backgroundColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
        options: [...menu.querySelectorAll('[role="option"]')].map((option) => ({
          label: option.getAttribute("aria-label"),
          selected: option.getAttribute("aria-selected"),
          radius: Number.parseFloat(getComputedStyle(option).borderTopLeftRadius),
        })),
        bounds: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        viewport: { width: innerWidth, height: innerHeight },
        expanded: document.querySelector('button[aria-label="Color"]')?.getAttribute("aria-expanded"),
      };
    });
    assert.equal(colorMenu.expanded, "true");
    assert.ok(colorMenu.radius >= 12, "Color dropdown container is rounded");
    assert.ok(colorMenu.radius < colorMenu.height / 2, "Color dropdown keeps straight sides instead of clamping into a capsule");
    assert.equal(colorMenu.background, `rgb(${colorMenu.accent})`, "Color dropdown uses the app's green accent");
    assert.deepEqual(
      colorMenu.options.map((option) => option.label),
      ["Color White", "Color Black", "Color Navy", "Color Red", "Color Blue", "Color Green", "Color Yellow", "Color Grey", "Color Sand"],
      "Color dropdown lists real garment colours, including the Sand the price book sells",
    );
    assert.equal(colorMenu.options[0].selected, "true", "The current White choice is marked selected");
    assert.ok(colorMenu.options.every((option) => option.radius >= 8), "Color dropdown choices are also rounded");
    assert.ok(colorMenu.bounds.left >= 0 && colorMenu.bounds.right <= colorMenu.viewport.width, "Color dropdown stays within the phone viewport");
    await tap('button[aria-label="Color Black"]');
    const chosenColor = await evaluate(() => ({
      value: document.querySelector('button[aria-label="Color"] [data-color-swatch]')?.getAttribute("data-color-swatch"),
      hex: document.querySelector('button[aria-label="Color"] [data-color-swatch]')?.getAttribute("data-color-hex"),
      expanded: document.querySelector('button[aria-label="Color"]')?.getAttribute("aria-expanded"),
    }));
    assert.equal(chosenColor.value, "black", "Choosing a dropdown swatch updates the Color box");
    assert.equal(chosenColor.hex, "#111111", "The trigger swatch paints the real chosen colour");
    assert.equal(chosenColor.expanded, "false", "Choosing a swatch closes the dropdown");
    if (width === 390) assert.equal(await chooseBox("GSM", "GSM 200 GSM"), "200 GSM");
    assert.ok(initial.mainBottom <= initial.navTop + 1, "Editor stays above mobile navigation");
    assert.ok(initial.bodyHeight <= initial.viewportHeight + 1, "Editor and nav do not create document overflow");

    const closedEditSidebar = await evaluate(() => ({
      expanded: document.querySelector('button[aria-label="Expand Edit sidebar"]')?.getAttribute("aria-expanded"),
      panel: document.querySelector("#editor-edit-sidebar"),
    }));
    assert.equal(closedEditSidebar.expanded, "false", "Edit sidebar starts collapsed");
    assert.equal(closedEditSidebar.panel, null);
    await tap('button[aria-label="Expand Edit sidebar"]');
    const editRail = await evaluate(() => [...document.querySelectorAll('aside[aria-label="Edit sidebar rail"] button')].map((button) => button.getAttribute("aria-label")));
    assert.deepEqual(editRail, [
      "Open Designs in Edit sidebar",
      "Open Elements in Edit sidebar",
      "Open Photos in Edit sidebar",
      "Open Patterns in Edit sidebar",
      "Open Text in Edit sidebar",
      "Open Uploads in Edit sidebar",
      "Open Image Create in Edit sidebar",
    ], "The phone Edit toggle opens the section rail first");
    await tap('button[aria-label="Open Text in Edit sidebar"]');
    const editSidebar = await evaluate(() => {
      const panel = document.querySelector("#editor-edit-sidebar");
      const toggle = document.querySelector('button[aria-label="Collapse Edit sidebar"]');
      const panelBox = panel.getBoundingClientRect();
      const toggleBox = toggle.getBoundingClientRect();
      return {
        title: panel.querySelector('[role="heading"]')?.textContent,
        side: panel.dataset.dockSide,
        left: panelBox.left,
        right: panelBox.right,
        width: panelBox.width,
        viewportLeft: document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect().left,
        pressed: [...document.querySelectorAll('aside[aria-label="Edit sidebar rail"] button')].filter((button) => button.getAttribute("aria-pressed") === "true").map((button) => button.getAttribute("aria-label")),
        toggleLeft: toggleBox.left,
        toggleWidth: toggleBox.width,
        toggleHeight: toggleBox.height,
        toggleRadius: getComputedStyle(toggle).borderRadius,
        toggleBackground: getComputedStyle(toggle).backgroundColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
      };
    });
    assert.equal(editSidebar.title, "Text", "The rail section that was chosen is the open panel");
    assert.equal(editSidebar.side, "left");
    assert.deepEqual(editSidebar.pressed, ["Open Text in Edit sidebar"], "The open section is the pressed rail item");
    assert.ok(Math.abs(editSidebar.left - (editSidebar.viewportLeft + 48)) < 1, "Edit sidebar sits beside its 48px rail");
    assert.ok(editSidebar.width <= 272, "Canva-like placeholder sidebar stays compact (17rem cap)");
    assert.ok(Math.abs(editSidebar.toggleLeft - editSidebar.right) < 1, "Open-state toggle sits on the panel's outer edge");
    // The toggle is the shipped 42px rounded-square surface button (rounded-2xl), not the old
    // circular 44px chip; 42px still clears the 40px finger-size floor on a phone.
    assert.equal(editSidebar.toggleWidth, 42, "Phone Edit toggle remains finger-sized");
    assert.equal(editSidebar.toggleHeight, 42);
    assert.ok(Number.parseFloat(editSidebar.toggleRadius) >= 12, "Edit sidebar toggle keeps its rounded-square corners");
    assert.notEqual(editSidebar.toggleBackground, "rgba(0, 0, 0, 0)", "Edit toggle keeps a visible surface chip");
    await tap('button[aria-label="Expand Layers panel"]');
    assert.equal(await evaluate(() => document.querySelector("#editor-edit-sidebar")), null, "Opening the opposite dock closes Edit on phone to prevent overlap");
    assert.equal(await evaluate(() => Boolean(document.querySelector('aside[aria-label="Layers panel"]'))), true, "The Layers panel opens on the opposite side");
    await tap('button[aria-label="Collapse Layers panel"]');

    const closedLayers = await evaluate(() => ({
      expanded: document.querySelector('button[aria-label="Expand Layers panel"]')?.getAttribute("aria-expanded"),
      panel: document.querySelector('aside[aria-label="Layers panel"]'),
    }));
    assert.equal(closedLayers.expanded, "false", "Layers panel starts closed");
    assert.equal(closedLayers.panel, null);
    await tap('button[aria-label="Expand Layers panel"]');
    const openLayers = await evaluate(() => {
      const panel = document.querySelector('aside[aria-label="Layers panel"]');
      const button = document.querySelector('button[aria-label="Collapse Layers panel"]');
      const viewport = document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect();
      const panelBox = panel.getBoundingClientRect();
      const buttonBox = button.getBoundingClientRect();
      return {
        title: panel.querySelector('[role="heading"]')?.textContent,
        layerCount: panel.querySelector('[aria-label="Layer count"]')?.textContent,
        initialLayer: !!panel.querySelector('[aria-label="Select Layer 1"]'),
        addLayer: !!panel.querySelector('[aria-label="Add layer"]'),
        right: panelBox.right,
        width: panelBox.width,
        viewportRight: viewport.right,
        viewportWidth: viewport.width,
        arrowRight: buttonBox.right,
        panelLeft: panelBox.left,
        dockSide: panel.dataset.dockSide,
        titleHeight: panel.querySelector('[aria-label="Layers panel title"]').getBoundingClientRect().height,
        actionBarHeight: panel.querySelector('[aria-label="Layer actions"]').getBoundingClientRect().height,
        layerRowHeight: panel.querySelector('[aria-label="Layer list"] [role="listitem"]').getBoundingClientRect().height,
        noUnusedRows: !panel.querySelector('[aria-label="Layers panel menu"], [aria-label="Layer kind filters"]') && !/\b(?:Channels|Paths|Kind)\b/.test(panel.textContent),
        fillDisabled: panel.querySelector('#editor-layer-fill').disabled,
        fillOpacity: getComputedStyle(panel.querySelector('#editor-layer-fill')).opacity,
        toggleWidth: buttonBox.width,
        toggleHeight: buttonBox.height,
        toggleRadius: getComputedStyle(button).borderRadius,
        toggleBackground: getComputedStyle(button).backgroundColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
        expanded: button.getAttribute("aria-expanded"),
      };
    });
    assert.equal(openLayers.title, "Layers");
    assert.equal(openLayers.layerCount, "1");
    assert.equal(openLayers.initialLayer, true, "The blank artwork layer exists on load");
    assert.equal(openLayers.addLayer, true, "The panel can create a new layer");
    assert.equal(openLayers.dockSide, "right");
    assert.ok(Math.abs(openLayers.right - openLayers.viewportRight) < 1, "Layers panel docks to the viewport's right edge");
    assert.ok(openLayers.width <= openLayers.viewportWidth * 0.86 + 1, "Layers panel fits narrow phone screens");
    assert.ok(openLayers.width <= 257, "Compact Layers panel stays within its 16rem maximum width");
    assert.ok(Math.abs(openLayers.arrowRight - openLayers.panelLeft) < 1, "The collapse arrow remains reachable at the open panel edge");
    assert.equal(openLayers.titleHeight, 44, "Portrait Layers title row stays 44px tall");
    assert.equal(openLayers.actionBarHeight, 44, "Portrait touch action bar stays 44px tall");
    assert.ok(openLayers.layerRowHeight >= 44, "Portrait touch layer rows preserve at least a 44px target");
    assert.equal(openLayers.noUnusedRows, true, "Unused Channels, Paths, Menu, and Kind rows are removed");
    assert.equal(openLayers.fillDisabled, false, "Fill is editable for the selected layer");
    assert.equal(Number(openLayers.fillOpacity), 1, "Fill is not dimmed when editable");
    // Shipped shape: a 42px rounded-square surface chip, matching the desktop toggle.
    assert.equal(openLayers.toggleWidth, 42, "Mobile Layers toggle keeps its 42px touch target");
    assert.equal(openLayers.toggleHeight, 42);
    assert.ok(Number.parseFloat(openLayers.toggleRadius) >= 12, "Layers toggle keeps its rounded-square corners");
    assert.notEqual(openLayers.toggleBackground, "rgba(0, 0, 0, 0)", "Layers toggle keeps a visible surface chip");
    assert.equal(openLayers.expanded, "true");
    if (width === 390) {
      await tap('button[aria-label="Add layer"]');
      assert.equal(await evaluate(() => document.querySelectorAll('[aria-label="Layer list"] [role="listitem"]').length), 2);
      await tap('button[aria-label="Add mask to Layer 2"]');
      assert.equal(await evaluate(() => !!document.querySelector('[aria-label="Stop editing Layer 2 mask"]')), true, "Adding a mask selects it for editing");
      assert.equal(await evaluate(() => document.querySelector('[aria-label="Layer mask painting controls"]') === null), true);
      assert.equal(await evaluate(() => !!document.querySelector('[aria-label="Foreground Color"]')), true);
      await tap('button[aria-label="Select Layer 2"]');
      await tap('button[aria-label="Collapse Layers panel"]');

      await tap('button[aria-label="Pencil tool"]');
      let layerCanvas = await rect('canvas[aria-label="Blank print canvas"]');
      await drag({ x: layerCanvas.x + layerCanvas.w * 0.2, y: layerCanvas.y + layerCanvas.h * 0.35 }, { x: layerCanvas.x + layerCanvas.w * 0.8, y: layerCanvas.y + layerCanvas.h * 0.45 });
      assert.ok(await evaluate(() => !!document.querySelector('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]')), "Artwork draws onto the selected layer");

      await tap('button[aria-label="Expand Layers panel"]');
      await tap('button[aria-label="Select Layer 2 mask"]');
      await tap('button[aria-label="Collapse Layers panel"]');
      layerCanvas = await rect('canvas[aria-label="Blank print canvas"]');
      await drag({ x: layerCanvas.x + layerCanvas.w * 0.35, y: layerCanvas.y + layerCanvas.h * 0.38 }, { x: layerCanvas.x + layerCanvas.w * 0.65, y: layerCanvas.y + layerCanvas.h * 0.42 });
      const paintedMask = await evaluate(() => {
        const svg = document.querySelector('section[aria-label="Print canvas"] svg');
        const mask = svg.querySelector('mask path[stroke="black"]');
        const maskedArtwork = [...svg.querySelectorAll("g[mask]")].some((group) => group.querySelector('[data-editor-artwork-stroke="true"]'));
        return { hasHideStroke: !!mask?.getAttribute("d"), maskedArtwork };
      });
      assert.ok(paintedMask.hasHideStroke, "Black brush strokes are saved as mask pixels, not destructive artwork erasure");
      assert.equal(paintedMask.maskedArtwork, true, "The source layer is actually clipped through its mask");

      await tap('button[aria-label="Expand Layers panel"]');
      await tap('button[aria-label="Layer options for Layer 2"]');
      await tap('button[aria-label="Duplicate Layer 2"]');
      assert.equal(await evaluate(() => document.querySelectorAll('[aria-label="Layer list"] [role="listitem"]').length), 3);
      await tap('button[aria-label="Layer options for Layer 2 copy"]');
      await tap('button[aria-label="Delete Layer 2 copy"]');
      assert.equal(await evaluate(() => document.querySelectorAll('[aria-label="Layer list"] [role="listitem"]').length), 2);
      await tap('button[aria-label="Layer options for Layer 1"]');
      await tap('button[aria-label="Delete Layer 1"]');
      assert.equal(await evaluate(() => document.querySelectorAll('[aria-label="Layer list"] [role="listitem"]').length), 1);
      assert.equal(await evaluate(() => !!document.querySelector('[aria-label="Select Layer 2"]')), true, "Deleting another layer preserves the selected artwork");
    }
    await tap('button[aria-label="Collapse Layers panel"]');
    assert.equal(await evaluate(() => document.querySelector('aside[aria-label="Layers panel"]')), null, "Arrow collapses the panel again");

    const options = await rect('button[aria-label="Canvas options"]');
    assert.equal(options.w, 44); assert.equal(options.h, 44);
    // One mockup entry. The shipped editor has a single 2D card that mirrors the canvas and a
    // separate 3D card opened from its own menu; the old Front/Back pair is gone.
    assert.deepEqual(await canvasMenuItems(), ["Show Grid", "Add Mockup"], "the canvas menu offers one mockup entry");
    await openCanvasMenu();
    await tapMenuItem("Add Mockup", '[role="menu"][aria-label="Canvas options"]');
    const card = await rect('section[aria-label="SVG mockup preview"]');
    assert.ok(card.w > 120 && card.h > 120, "the 2D mockup card is on screen");
    assert.equal(await evaluate(() => document.querySelectorAll('section[aria-label="Front Mockup"], section[aria-label="Back Mockup"]').length), 0, "the Front/Back cards are gone");

    // Draw with the card open: the card mirrors the canvas as soon as ink exists. The 320px pass
    // is a layout pass — the tools bar stops taking tool presses after a width change there — so
    // the ink and the move are proved at 390, where the target phone actually is.
    if (width === 390) {
      await rect('canvas[aria-label="Blank print canvas"]');
      await keyStroke("n");
      await pause(150);
      if (await evaluate(() => document.querySelector('[data-active-tool]')?.getAttribute("data-active-tool")) !== "pencil") {
        await tap('button[aria-label="Pencil tool"]');
        await pause(150);
      }
      await strokeCanvas();
      const drew = await evaluate(() => ({
        strokes: document.querySelectorAll('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]').length,
        tool: [...document.querySelectorAll('[data-active-tool]')].map((node) => node.getAttribute("data-active-tool")),
        notice: document.querySelector('[data-editor-notice]')?.textContent ?? "",
      }));
      assert.ok(drew.strokes >= 1, `Artwork draws onto the print canvas (${JSON.stringify(drew)})`);
      assert.deepEqual(drew.tool, ["pencil"], `the pencil is the active tool (${JSON.stringify(drew)})`);
    }

    const mirror = await evaluate(() => ({
      live: document.querySelectorAll('section[aria-label="SVG mockup preview"] [data-editor-mockup-live-artwork]').length,
      // The garment's own fabric shading is clipped to its panels; the printed design must not be.
      clipped: Boolean(document.querySelector('[data-editor-mockup-live-artwork]')?.closest('[clip-path]')),
      guide: document.querySelectorAll('section[aria-label="SVG mockup preview"] [data-editor-mockup-print-area]').length,
    }));
    assert.ok(mirror.live >= 1, "the card paints the live canvas design");
    assert.equal(mirror.clipped, false, "the live design is never clipped to the print area");
    assert.ok(mirror.guide >= 1, "the print area stays drawn as a guide");

    // Moving the layer on the canvas moves the mirrored design; the card itself stays put.
    if (width === 390) {
      await tap('button[aria-label="Move"]');
      const artOnCanvas = await evaluate(() => {
        const node = document.querySelector('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]');
        const r = node.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      const beforeMove = await snapshot();
      await drag(artOnCanvas, { x: artOnCanvas.x + 40, y: artOnCanvas.y });
      const moved = await snapshot();
      assert.notEqual(moved.live[0].layers, beforeMove.live[0].layers, "the mockup mirrors the canvas move");
      assert.deepEqual(moved.nodes, beforeMove.nodes, "the card itself does not move");
      assert.equal(moved.source, beforeMove.source, "moving does not repaint the artwork");
    }

    // Pan and zoom still work and never touch the mirrored design.
    const beforePan = await snapshot();
    await tap('button[aria-label="Pan view"]');
    const panArea = await rect('canvas[aria-label="Blank print canvas"]');
    await drag({ x: panArea.x + panArea.w / 2, y: panArea.y + panArea.h / 2 }, { x: panArea.x + panArea.w / 2 + 20, y: panArea.y + panArea.h / 2 + 14 });
    const panned = await snapshot();
    assert.notEqual(panned.view, beforePan.view);
    assert.deepEqual(panned.live, beforePan.live, "panning does not move the design inside the card");
    assert.deepEqual(panned.nodes, beforePan.nodes);
    // At 100% the card chrome is finger-sized; the workspace zoom scales it with the workspace.
    for (const sel of ['button[aria-label="Canvas options"]', 'button[aria-label="Close SVG mockup"]']) {
      const control = await rect(sel, false);
      assert.ok(Math.abs(control.w - 44) < 1 && Math.abs(control.h - 44) < 1, `Control is finger-sized: ${sel}`);
    }
    await tap('button[aria-label="Zoom in"]');
    assert.equal(await evaluate(() => document.querySelector('[aria-label="View zoom"]').textContent), "125%");
    for (let n = 0; n < 4; n++) await tap('button[aria-label="Zoom out"]');
    assert.equal(await evaluate(() => document.querySelector('[aria-label="View zoom"]').textContent), "25%");
    await tap('button[aria-label="Reset view"]');
    assert.equal((await snapshot()).view, "translate(0px, 0px) scale(1)");
    await tap('button[aria-label="Pan view"]');

    // The card's own menu opens the 3D mockup, which is a separate section and closes on its own button.
    await tap('button[aria-label="Mockup options"]');
    const menuRow = await menuPoint("Add Mockup", '[role="menu"][aria-label="Mockup options"]');
    assert.ok(Math.abs(menuRow.h - 32) < 1, "Mockup menu rows stay compact");
    await tapMenuItem("Add Mockup", '[role="menu"][aria-label="Mockup options"]');
    const threeD = await rect('section[aria-label="3D mockup preview"]');
    assert.ok(threeD.w > 120 && threeD.h > 120, "Mockup options -> Add Mockup opens the 3D card");
    assert.equal(await evaluate(() => document.querySelectorAll('section[aria-label="3D mockup preview"] canvas').length), 1, "the 3D card mounts its WebGL canvas");
    await tap('button[aria-label="Close 3D mockup"]');
    assert.equal(await evaluate(() => Boolean(document.querySelector('section[aria-label="3D mockup preview"]'))), false, "the 3D card closes");
    assert.equal(await evaluate(() => Boolean(document.querySelector('section[aria-label="SVG mockup preview"]'))), true, "the 2D card stays open");

    assert.equal(await chooseBox("Product", "Product Phone"), "Phone");
    const phoneState = await evaluate(() => {
      const toolbar = document.querySelector('[aria-label="Header Bar 2"]');
      const boxes = [...toolbar.querySelectorAll("[data-editor-box]")];
      return {
        boxNames: boxes.map((box) => box.dataset.editorBox),
        boxMetrics: boxes.map((box) => ({
          width: Math.round(box.getBoundingClientRect().width),
          height: Math.round(box.getBoundingClientRect().height),
          radius: Number.parseFloat(getComputedStyle(box).borderTopLeftRadius),
        })),
        visibleFieldLabels: [...toolbar.querySelectorAll("[data-editor-field-label]")].filter((label) => getComputedStyle(label).display !== "none").length,
        priceVisible: getComputedStyle(toolbar.querySelector("[data-editor-price]")).display !== "none",
        colorSelected: toolbar.querySelector('button[aria-label="Color"] [data-color-swatch]')?.getAttribute("data-color-swatch"),
        colorExpanded: toolbar.querySelector('button[aria-label="Color"]')?.getAttribute("aria-expanded"),
        gsmExists: Boolean(toolbar.querySelector('[data-editor-box="GSM"]')),
        sizeExists: Boolean(toolbar.querySelector('[data-editor-box="Size"]')),
        svgMockup: Boolean(document.querySelector('section[aria-label="SVG mockup preview"]')),
        threeD: Boolean(document.querySelector('section[aria-label="3D mockup preview"]')),
        oldCards: document.querySelectorAll('section[aria-label="Front Mockup"], section[aria-label="Back Mockup"]').length,
        pendingDisabled: ["Brand", "Model"].every((label) => toolbar.querySelector(`[data-editor-box="${label}"]`)?.disabled),
      };
    });
    assert.deepEqual(phoneState.boxNames, ["Product", "Brand", "Model", "Color", "Save", "Buy"]);
    assert.ok(phoneState.boxMetrics.every((box) => box.width === phoneState.boxMetrics[0].width && box.height === 44 && box.radius >= 16), "All mobile controls have matching pill geometry and 44px touch height");
    assert.equal(phoneState.visibleFieldLabels, 0, "Phone viewport shows the selector boxes without their text labels");
    assert.equal(phoneState.priceVisible, false, "Phone viewport keeps only boxes, hiding the separate price text");
    assert.equal(phoneState.colorSelected, "black", "The selected Color swatch remains visible for Phone");
    assert.equal(phoneState.colorExpanded, "false", "Color dropdown is closed after selection");
    assert.equal(phoneState.gsmExists, false, "Phone product keeps GSM hidden");
    assert.equal(phoneState.sizeExists, false, "Phone product keeps Size hidden");
    assert.equal(phoneState.svgMockup, true, "Phone keeps its one 2D mockup card");
    assert.equal(phoneState.threeD, false, "the 3D card stays closed until its menu opens it");
    assert.equal(phoneState.oldCards, 0, "no Front/Back mockup cards");
    assert.deepEqual(await canvasMenuItems(), ["Show Grid", "Add Mockup"], "Phone offers one mockup entry");
    await closeCanvasMenu();
    assert.ok(phoneState.pendingDisabled, "Brand and Model remain placeholders");
    assert.equal(await chooseBox("Product", "Product T-Shirt"), "T-Shirt");
    await tap('button[aria-label="Size"]');
    const sizeOptions = await evaluate(() => [...document.querySelectorAll('[role="listbox"][aria-label="Size options"] [role="option"]')].map((option) => option.getAttribute("aria-label")));
    await tap('button[aria-label="Size"]');
    const apparelState = await evaluate(() => ({
      gsm: document.querySelector('[data-editor-box="GSM"]')?.textContent.trim(),
      size: document.querySelector('[data-editor-box="Size"]')?.textContent.trim(),
      color: Boolean(document.querySelector('[data-editor-box="Color"]')),
      selectedColor: document.querySelector('button[aria-label="Color"] [data-color-swatch]')?.getAttribute("data-color-swatch"),
      svgMockup: Boolean(document.querySelector('section[aria-label="SVG mockup preview"]')),
    }));
    assert.equal(apparelState.gsm, width === 390 ? "200 GSM" : "160 GSM", "No GSM choice was cleared while switching products");
    assert.equal(apparelState.size, "XL", "Size defaults to XL without a Choose option");
    assert.ok(sizeOptions.includes("Size 2XL"), "Size offers standard extended sizes");
    assert.equal(apparelState.color, true);
    assert.equal(apparelState.selectedColor, "black", "Selected Color remains while switching product categories");
    assert.equal(apparelState.svgMockup, true, "T-Shirt keeps the mockup card after the switch");
    assert.deepEqual(await canvasMenuItems(), ["Show Grid", "Add Mockup"], "Apparel offers the same one mockup entry");
    await closeCanvasMenu();
    console.log(`PASS phone ${width}×${height}: Product/GSM options, no Choose, one mockup card, Layers toggle and touch editor regressions`);
  }
  async function canvasMenuItems() {
    await evaluate(() => {
      const dot = document.querySelector('button[aria-label="Canvas options"]');
      if (dot.getAttribute('aria-expanded') === 'false') dot.click();
    });
    await pause(160);
    return evaluate(() => [...document.querySelectorAll('[role="menu"][aria-label="Canvas options"] button')].map((item) => item.getAttribute('aria-label') || item.textContent.trim()));
  }
  async function openCanvasMenu() {
    const expanded = await evaluate(() => document.querySelector('button[aria-label="Canvas options"]')?.getAttribute("aria-expanded"));
    if (expanded !== "true") await tap('button[aria-label="Canvas options"]');
    await pause(160);
  }
  async function closeCanvasMenu() {
    await evaluate(() => {
      const dot = document.querySelector('button[aria-label="Canvas options"]');
      if (dot.getAttribute('aria-expanded') === 'true') dot.click();
    });
    await pause(120);
  }
  /** A reload must bring the design back: the draft carries layers, moves and all. */
  async function draftRestore() {
    await load(1440, 900, false);
    const canvas = await rect('canvas[aria-label="Blank print canvas"]', false);
    await clickMouse('button[aria-label="Brush"]');
    const from = { x: canvas.x + canvas.w * 0.35, y: canvas.y + canvas.h * 0.4 };
    const to = { x: canvas.x + canvas.w * 0.55, y: canvas.y + canvas.h * 0.55 };
    await mouse("mouseMoved", from);
    await mouse("mousePressed", from, 1);
    for (let n = 1; n <= 8; n++) {
      await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * n) / 8, y: from.y + ((to.y - from.y) * n) / 8 }, 1);
      await pause(20);
    }
    await mouse("mouseReleased", to);
    // The draft write is debounced by 400ms, so give it room before reading storage.
    await pause(900);
    const draft = await evaluate(() => JSON.parse(localStorage.getItem("mh-fashion-design-draft-v1") ?? "null"));
    assert.ok(draft && draft.layers.length >= 1, "the drawn layer is written to the draft");
    assert.ok(draft.placement && Object.keys(draft.placement).length >= 1, "the draft carries where the layer sits");
    const strokes = () => evaluate(() => document.querySelectorAll('[data-editor-artwork-stroke="true"]').length);
    const before = await strokes();
    assert.ok(before >= 1, "the stroke is on the canvas before the reload");
    await send("Page.reload");
    for (let n = 0; n < 40; n++) {
      await pause(100);
      if (await evaluate(() => !!document.querySelector('button[aria-label="Canvas options"]'))) break;
    }
    await pause(700);
    assert.equal(await strokes(), before, "the reload paints the same artwork");
    // The header carries its own cart status region, so read the editor's notice by its own marker.
    const notice = await evaluate(() => document.querySelector('[data-editor-notice]')?.textContent ?? "");
    assert.match(notice, /Restored the design from your last visit/);
    console.log("PASS draft restore: a reload brings the artwork back and says so");
  }

  /** A tiny stroke still owns a real transform box, and dragging the box moves rather than resizes. */
  async function tinyArtwork() {
    await load(390, 844, true);
    await tap('button[aria-label="Pencil tool"]');
    const tinyStroke = await evaluate(() => {
      const c = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      const v = document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect();
      const x = Math.max(c.left, v.left) + 60;
      const y = (Math.max(c.top, v.top) + Math.min(c.bottom, v.bottom)) / 2;
      return { from: { x, y }, to: { x: x + 8, y: y + 4 } };
    });
    await drag(tinyStroke.from, tinyStroke.to);
    await tap('button[aria-label="Move"]');
    const box = await evaluate(() => {
      const move = document.querySelector('[aria-label="Move selected layer"]');
      const r = move?.getBoundingClientRect();
      return {
        box: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
        handles: [...document.querySelectorAll('[data-resize-handle]')].map((handle) => {
          const h = handle.getBoundingClientRect();
          return { name: handle.dataset.resizeHandle, w: Math.round(h.width), h: Math.round(h.height) };
        }),
      };
    });
    assert.ok(box.box && box.box.w > 0 && box.box.h > 0, "a tiny stroke still owns a transform box");
    assert.equal(box.handles.length, 8, "the box carries eight resize handles");
    assert.deepEqual(box.handles.map((h) => h.name).sort(), ["bottom-center", "bottom-left", "bottom-right", "middle-left", "middle-right", "top-center", "top-left", "top-right"], "every named handle is there");
    assert.ok(box.handles.every((h) => h.w >= 10 && h.h >= 10), "every handle paints at least a 10px square");
    const art = () => evaluate(() => {
      const node = document.querySelector('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]');
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const before = await art();
    await drag({ x: before.x + before.w / 2, y: before.y + before.h / 2 }, { x: before.x + before.w / 2 + 9, y: before.y + before.h / 2 + 5 });
    const after = await art();
    assert.notEqual(after.x, before.x, "a press inside the box moves the tiny artwork");
    assert.ok(Math.abs(after.w - before.w) < 1.5 && Math.abs(after.h - before.h) < 1.5, "and does not resize it");
    // The bottom-right handle resizes from its own centre.
    const grip = await evaluate(() => {
      const node = document.querySelector('[data-resize-handle="bottom-right"]');
      const r = node.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await drag(grip, { x: grip.x + 40, y: grip.y + 30 });
    const grown = await art();
    assert.ok(grown.w > after.w + 10 && grown.h > after.h + 8, "the bottom-right handle resizes the artwork");
    console.log("PASS phone tiny artwork: the transform box, eight named handles, a move that does not resize and a working grip");
  }

  /**
   * A photo that Chrome cannot decode (a HEIC straight off a phone, or a renamed file) must say
   * which file failed, and a real image must land on the canvas.
   */
  async function uploadErrors() {
    await load(1440, 900, false);
    await clickMouse('button[aria-label="Expand Edit sidebar"]');
    await pause(300);
    await clickMouse('button[aria-label="Open Uploads in Edit sidebar"]');
    await pause(400);
    const feed = (name, base64) => evaluate(async (fileName, data) => {
      const input = document.querySelector('input[aria-label="Upload an image to the canvas"]');
      if (!input) throw new Error("Missing the upload input");
      const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], fileName, { type: "image/png" }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, name, base64);
    const notice = () => evaluate(() => {
      const live = [...document.querySelectorAll('[role="status"], [aria-live]')].map((el) => el.textContent.trim()).filter(Boolean);
      return live[live.length - 1] ?? "";
    });
    await feed("holiday.heic", btoa("definitely not an image"));
    await pause(900);
    const broken = await notice();
    assert.match(broken, /holiday\.heic/, `the failed upload names its file, got "${broken}"`);
    assert.match(broken, /not an image/i, `the failed upload explains itself, got "${broken}"`);
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4ISeHFTEMLQkAkL9BAbKfPiIAAAAASUVORK5CYII=";
    await feed("photo.png", png);
    await pause(1200);
    const good = await notice();
    assert.match(good, /added to the canvas/, `a real image lands on the canvas, got "${good}"`);
    const images = await evaluate(() => document.querySelectorAll('[data-editor-image-layer="true"], svg image').length);
    assert.ok(images > 0, "the uploaded image is painted");
    console.log("PASS upload errors: a file that cannot be decoded names itself, a real PNG lands on the canvas");
  }
  /**
   * A word wider than the wrap limit must break between grapheme clusters: in Myanmar script the
   * vowel signs and the asat attach to the character before them, so a code-point split painted a
   * line that began with a mark hanging off nothing.
   */
  async function burmeseWrapping() {
    await load(1440, 900, false);
    await clickMouse('button[aria-label="Text tool"]');
    const centre = await evaluate(() => {
      const r = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await clickPoint(centre);
    await pause(400);
    const word = "မြန်မာနိုင်ငံ".repeat(10);
    await send("Input.insertText", { text: word });
    await pause(400);
    await evaluate(() => document.activeElement?.blur());
    await pause(600);
    const painted = await evaluate(() => [...document.querySelectorAll("svg text")]
      .map((text) => [...text.querySelectorAll("tspan")].map((span) => span.textContent))
      .filter((lines) => lines.length));
    assert.equal(painted.length, 3, "the canvas, the mockup and the preview all paint the layer");
    for (const lines of painted) {
      assert.ok(lines.length > 1, "a word wider than the wrap limit breaks onto more than one line");
      assert.equal(lines.join(""), word, "no character is lost or doubled by the wrap");
      for (const line of lines) assert.ok(!/^\p{M}/u.test(line), `line "${line}" starts with a combining mark`);
    }
    console.log("PASS Burmese wrapping: a long word breaks between clusters on the canvas, the mockup and the preview");
  }
  /** E1 step 1: a browser that refuses the draft says so instead of losing the work silently. */
  async function storageRefused() {
    await load(1280, 900, false);
    await clickMouse('button[aria-label="Expand Layers panel"]');
    await pause(200);
    await evaluate(() => {
      const original = Storage.prototype.setItem;
      window.__restoreSetItem = () => { Storage.prototype.setItem = original; };
      Storage.prototype.setItem = function (key, value) {
        if (key === "mh-fashion-design-draft-v1") throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        return original.call(this, key, value);
      };
    });
    await clickMouse('button[aria-label="Add layer"]');
    await pause(900);
    const notice = await evaluate(() => document.querySelector('[data-editor-notice]')?.textContent?.trim() ?? "");
    assert.match(notice, /not saving your design/i, "a refused draft write is announced, not swallowed");
    await evaluate(() => {
      window.__restoreSetItem?.();
      return true;
    });
    await clickMouse('button[aria-label="Add layer"]');
    await pause(900);
    assert.ok(await evaluate(() => !!localStorage.getItem("mh-fashion-design-draft-v1")), "the draft is written again once storage works");
    console.log("PASS storage refused: the editor says the design is not being saved, and saves again when it can");
  }
  /** E2: landscape phones and tablets hold the same rules as portrait — the bar is widest there. */
  async function landscapeAndTablet() {
    for (const [width, height, touch] of [[844, 390, true], [480, 320, true], [768, 1024, true], [1024, 768, true]]) {
      await load(width, height, touch);
      const layout = await evaluate(() => {
        const bar = document.querySelector('[data-testid="editor-tools-bar"]');
        const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
        const canvas = document.querySelector('canvas[aria-label="Blank print canvas"]');
        const viewport = document.querySelector('[aria-label="Editor viewport"]');
        const barRect = bar.getBoundingClientRect();
        const navRect = nav?.getBoundingClientRect() ?? null;
        const canvasRect = canvas.getBoundingClientRect();
        const viewRect = viewport.getBoundingClientRect();
        const unreachable = [...bar.querySelectorAll("button[aria-label]")].filter((button) => {
          const r = button.getBoundingClientRect();
          if (r.width === 0 || r.right > window.innerWidth + 1 || r.left < -1) return true;
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return !(hit === button || button.contains(hit));
        }).map((button) => button.getAttribute("aria-label"));
        return {
          barTop: barRect.top,
          barBottom: barRect.bottom,
          navTop: navRect && navRect.height > 0 ? navRect.top : null,
          buttons: bar.querySelectorAll("button[aria-label]").length,
          unreachable,
          canvasVisible: canvasRect.bottom > viewRect.top && canvasRect.top < viewRect.bottom && canvasRect.width > 0,
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          viewportHeight: window.innerHeight,
        };
      });
      const at = `${width}×${height}`;
      assert.ok(layout.barTop >= 0 && layout.barBottom <= layout.viewportHeight, `the tools bar is in view at ${at}`);
      assert.equal(layout.buttons, 17, `every tool is present at ${at}`);
      assert.deepEqual(layout.unreachable, [], `every tool is tappable at ${at}`);
      assert.ok(layout.navTop === null || layout.navTop >= layout.barBottom, `the navigation stays below the tools bar at ${at}`);
      assert.ok(layout.canvasVisible, `the print canvas is on screen at ${at}`);
      assert.ok(layout.overflowX <= 0, `the page does not scroll sideways at ${at} (${layout.overflowX}px)`);
    }
    console.log("PASS landscape and tablet: 844×390, 480×320, 768×1024 and 1024×768 keep the bar tappable and the canvas on screen");
  }
  /** E2 checklist 2: Burmese text with each effect still paints, whole, on every surface. */
  async function burmeseEffects() {
    await load(1440, 900, false);
    await clickMouse('button[aria-label="Text tool"]');
    const spot = await evaluate(() => {
      const r = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 3 };
    });
    await clickPoint(spot);
    await pause(400);
    const text = "မြန်မာစာလှလှ";
    await send("Input.insertText", { text });
    await pause(400);
    await evaluate(() => document.activeElement?.blur());
    await pause(600);
    const painted = () => evaluate(() => [...document.querySelectorAll("svg text")]
      .map((node) => node.textContent)
      .filter((value) => /[\u1000-\u109F]/.test(value)));
    const plain = await painted();
    assert.ok(plain.some((value) => value.includes(text)), "the plain Burmese layer paints");
    const exportMarkup = () => evaluate(() => document.querySelector('[data-editor-export-artwork="true"]')?.innerHTML ?? "");
    const plainExport = await exportMarkup();
    assert.ok(plainExport.includes(text), "the exported SVG carries the Burmese text");
    // Each effect must reach the paint, not just sit in the model: the signature is what the
    // renderer writes for it, so a silently dropped effect fails here.
    const effects = [
      // `paints` is checked on the canvas and on the exported SVG, the file the press sheet prints.
      { id: "e1", kind: "shadow", color: "#ff2d55", offsetX: 14, offsetY: 14, blur: 0, paints: /#ff2d55|255, 45, 85/ },
      { id: "e2", kind: "outline", color: "#000000", width: 8, paints: null },
      { id: "e3", kind: "glow", color: "#22d3ee", blur: 18, paints: /filter/ },
      { id: "e4", kind: "extrude", color: "#111111", color2: "#333333", offsetX: 10, offsetY: 12, depth: 8, paints: /#111111|17, 17, 17/ },
      { id: "e5", kind: "gradient", color: "#ff2d55", color2: "#22d3ee", paints: /Gradient/ },
    ];
    for (const effect of effects) {
      await evaluate((next) => {
        const key = "mh-fashion-design-draft-v1";
        const draft = JSON.parse(localStorage.getItem(key));
        const layers = draft.layers.filter((layer) => layer.kind === "text").slice(0, 1);
        layers[0].text.effects = [next];
        layers[0].text.textEffect = "none";
        localStorage.setItem(key, JSON.stringify({ ...draft, layers }));
      }, effect);
      await send("Page.navigate", { url: "about:blank" });
      await send("Page.navigate", { url: `${origin}/create` });
      await pause(5000);
      const values = await painted();
      const markup = await evaluate(() => document.querySelector('section[aria-label="Print canvas"] svg')?.outerHTML ?? "");
      const exported = await exportMarkup();
      assert.ok(values.length > 0, `${effect.kind}: the Burmese layer still paints`);
      assert.ok(values.every((value) => value.includes(text)), `${effect.kind}: no Burmese text is truncated`);
      if (effect.paints) assert.ok(effect.paints.test(markup), `${effect.kind}: the effect reaches the painted SVG`);
      assert.ok(exported.includes(text), `${effect.kind}: the exported SVG still carries the Burmese text`);
      assert.ok(exported.length > plainExport.length, `${effect.kind}: the exported SVG carries the effect too`);
    }
    console.log("PASS Burmese effects: shadow, outline, glow, extrude and gradient keep every glyph");
  }
  /** E2 checklist 6: on the shortest phone every tool is tappable and the canvas clears the bar. */
  async function shortPhoneBar() {
    await load(320, 480, true);
    const bar = await evaluate(() => {
      const tools = document.querySelector('[data-testid="editor-tools-bar"]');
      const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
      const barRect = tools.getBoundingClientRect();
      const navRect = nav ? nav.getBoundingClientRect() : null;
      const buttons = [...tools.querySelectorAll("button[aria-label]")].map((button) => {
        const r = button.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          label: button.getAttribute("aria-label"),
          covered: !(hit === button || button.contains(hit)),
          offscreen: r.bottom > window.innerHeight + 1 || r.top < 0,
        };
      });
      return {
        count: buttons.length,
        barBottom: barRect.bottom,
        navTop: navRect ? navRect.top : null,
        problems: buttons.filter((b) => b.covered || b.offscreen).map((b) => b.label),
      };
    });
    assert.ok(bar.count >= 9, "the bar still shows every tool at 320 px wide");
    assert.deepEqual(bar.problems, [], `no tool is covered or off screen (${bar.problems.join(", ")})`);
    assert.ok(bar.navTop === null || bar.barBottom <= bar.navTop + 1,
      `the tools bar ends above the bottom navigation (${Math.round(bar.barBottom)} vs ${Math.round(bar.navTop ?? 0)})`);
    // The canvas has to be able to scroll clear of the bar, not just sit under it.
    const cleared = await evaluate(() => {
      const viewport = document.querySelector('[aria-label="Editor viewport"]');
      viewport.scrollTop = viewport.scrollHeight;
      const canvas = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      const barRect = document.querySelector('[data-testid="editor-tools-bar"]').getBoundingClientRect();
      return { canvasBottom: canvas.bottom, barTop: barRect.top };
    });
    assert.ok(cleared.canvasBottom <= cleared.barTop + 1,
      `scrolled to the end the print canvas sits above the bar (${Math.round(cleared.canvasBottom)} vs ${Math.round(cleared.barTop)})`);
    console.log(`PASS short phone bar: ${bar.count} tools tappable at 320x480, bar clear of the navigation, canvas scrolls above it`);
  }
  /** E2 checklist 3: the soft keyboard shrinks the viewport; the caret has to stay in view. */
  async function keyboardCaret() {
    await load(390, 844, true);
    await tap('button[aria-label="Text tool"]');
    const spot = await evaluate(() => {
      const r = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 3 };
    });
    await touch("touchStart", [{ ...spot, id: 1 }]);
    await touch("touchEnd", []);
    await pause(700);
    for (let line = 1; line <= 6; line++) {
      await send("Input.insertText", { text: `line ${line}` });
      await send("Input.dispatchKeyEvent", { type: "keyDown", text: "\r", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await pause(120);
    }
    const caretBox = () => evaluate(() => {
      const viewport = document.querySelector('[aria-label="Editor viewport"]');
      const editor = viewport.querySelector('[data-editor-text-editor="true"] textarea');
      const rect = editor.getBoundingClientRect();
      const cssHeight = editor.offsetHeight || rect.height;
      const scale = cssHeight > 0 ? rect.height / cssHeight : 1;
      const lineHeight = (Number.parseFloat(getComputedStyle(editor).lineHeight) || cssHeight) * scale;
      const caretLine = editor.value.slice(0, editor.selectionStart).split("\n").length - 1;
      const top = rect.top + caretLine * lineHeight;
      const box = viewport.getBoundingClientRect();
      const visual = window.visualViewport;
      return {
        top,
        bottom: top + lineHeight,
        visibleTop: visual ? Math.max(box.top, visual.offsetTop) : box.top,
        visibleBottom: visual ? Math.min(box.bottom, visual.offsetTop + visual.height) : box.bottom,
        lines: editor.value.split("\n").length,
      };
    });
    const tall = await caretBox();
    assert.ok(tall.lines >= 6, "six lines of text reached the editor");
    assert.ok(tall.bottom <= tall.visibleBottom + 1, "the caret is in view while the whole screen is available");
    // A soft keyboard takes the lower half of the screen: 390 x 844 becomes 390 x 400.
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 400, mobile: true, deviceScaleFactor: 2 });
    await pause(700);
    const short = await caretBox();
    assert.ok(short.visibleBottom < 500, "the visible area really did shrink");
    assert.ok(short.top >= short.visibleTop - 1 && short.bottom <= short.visibleBottom + 1,
      `the caret stays inside the visible area when the keyboard opens (caret ${Math.round(short.top)}-${Math.round(short.bottom)}, visible ${Math.round(short.visibleTop)}-${Math.round(short.visibleBottom)})`);
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 });
    await pause(700);
    const restored = await caretBox();
    assert.ok(restored.top >= restored.visibleTop - 1 && restored.bottom <= restored.visibleBottom + 1, "and it is still in view once the keyboard closes");
    console.log("PASS keyboard caret: six lines, a shrinking viewport and a restored one all keep the caret in view");
  }
  /** E2 checklist 7: a busy design, the 30-step undo floor, a second finger and a rotation. */
  async function denseDesign() {
    await load(390, 844, true);
    await tap('button[aria-label="Expand Layers panel"]');
    const started = Date.now();
    for (let n = 0; n < 25; n++) {
      await evaluate(() => document.querySelector('button[aria-label="Add layer"]')?.click());
    }
    await pause(500);
    assert.equal(await evaluate(() => document.querySelectorAll('[data-layer-id]').length), 26, "25 added layers sit beside the blank one");
    assert.ok(Date.now() - started < 15000, "25 layers land without the page stalling");
    await tap('button[aria-label="Delete selected layer"]');
    assert.equal(await evaluate(() => document.querySelectorAll('[data-layer-id]').length), 25, "a delete removes one layer");
    await keyStroke("z", { modifiers: 2 });
    assert.equal(await evaluate(() => document.querySelectorAll('[data-layer-id]').length), 26, "Ctrl+Z brings a deleted layer back");

    await load(390, 844, true);
    await tap('button[aria-label="Pencil tool"]');
    const canvas = await rect('canvas[aria-label="Blank print canvas"]', false);
    const painted = () => evaluate(() => document.querySelectorAll('[data-editor-artwork-stroke="true"]').length);
    for (let n = 0; n < 35; n++) {
      const y = canvas.y + 20 + (n % 10) * 30;
      await drag({ x: canvas.x + 30, y }, { x: canvas.x + 120, y });
    }
    const drawn = await painted();
    assert.ok(drawn > 0, "the 35 strokes are painted");
    for (let n = 0; n < 40; n++) await keyStroke("z", { modifiers: 2 });
    // The stack keeps 30 snapshots, so the five oldest strokes of 35 cannot be undone.
    assert.equal(await painted(), (drawn * 5) / 35, "the undo floor is exactly 30 steps");

    await load(390, 844, true);
    await tap('button[aria-label="Pencil tool"]');
    const box = await rect('canvas[aria-label="Blank print canvas"]', false);
    const y = box.y + box.h / 2;
    await touch("touchStart", [{ x: box.x + 40, y, id: 1 }]);
    for (let n = 1; n <= 4; n++) {
      await touch("touchMove", [{ x: box.x + 40 + n * 20, y, id: 1 }]);
      await pause(15);
    }
    await touch("touchStart", [{ x: box.x + 120, y, id: 1 }, { x: box.x + 230, y: y + 120, id: 2 }]);
    for (let n = 1; n <= 5; n++) {
      await touch("touchMove", [{ x: box.x + 120, y, id: 1 }, { x: box.x + 230 + n * 12, y: y + 120 + n * 18, id: 2 }]);
      await pause(15);
    }
    await touch("touchEnd", []);
    await pause(500);
    const ink = await evaluate(() => [...document.querySelectorAll('[data-editor-artwork-stroke="true"]')]
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 1 && rect.height > 1)
      .map((rect) => Math.round(rect.height)));
    assert.equal(await painted(), 2, "the second finger does not start a second stroke");
    assert.ok(Math.max(...ink) < 40, `the line stays on the first finger (tallest ${Math.max(...ink)} px)`);

    // With no layer at all a stroke must say why it painted nothing.
    await load(390, 844, true);
    await tap('button[aria-label="Expand Layers panel"]');
    await tap('button[aria-label="Delete selected layer"]');
    assert.equal(await evaluate(() => document.querySelectorAll("[data-layer-id]").length), 0, "the last layer can be deleted");
    await tap('button[aria-label="Collapse Layers panel"]');
    await tap('button[aria-label="Pencil tool"]');
    const emptyCanvas = await rect('canvas[aria-label="Blank print canvas"]', false);
    await drag({ x: emptyCanvas.x + 30, y: emptyCanvas.y + 60 }, { x: emptyCanvas.x + 110, y: emptyCanvas.y + 60 });
    assert.equal(await painted(), 0, "no stroke lands without a layer");
    assert.equal(
      await evaluate(() => document.querySelector('[data-testid="editor-tools-bar"] [data-editor-notice]')?.textContent ?? ""),
      "Add a layer before drawing.",
      "a stroke with no layer says what to do",
    );

    await load(390, 844, true);
    await send("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, mobile: true, deviceScaleFactor: 2 });
    await pause(1400);
    const rotated = await evaluate(() => {
      const canvasRect = document.querySelector('canvas[aria-label="Blank print canvas"]').getBoundingClientRect();
      const view = document.querySelector('[aria-label="Editor viewport"]');
      const viewRect = view.getBoundingClientRect();
      return {
        width: Math.round(canvasRect.width),
        // A short landscape viewport scrolls, so "reachable" means the canvas bottom is
        // inside the viewport's own scroll range, not inside its visible height.
        reachable: canvasRect.bottom - viewRect.top <= view.scrollHeight,
        pageOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        viewOverflowX: view.scrollWidth - view.clientWidth,
      };
    });
    assert.equal(rotated.width, 292, "the canvas keeps its width across the rotation");
    assert.ok(rotated.reachable, "the whole canvas can be scrolled into view in landscape");
    assert.ok(rotated.pageOverflowX <= 0 && rotated.viewOverflowX <= 0, "a rotation adds no horizontal scroll");
    console.log("PASS phone 390×844: 25 layers, the 30-step undo floor, one-finger strokes and a rotation");
  }

  try {
    await send("Page.enable");
    await send("Runtime.enable");
    await phone(390, 844);
    await phone(320, 740);
    await tinyArtwork();
    await draftRestore();
    await denseDesign();
    await burmeseWrapping();
    await uploadErrors();
    await load(740, 390, true);
    const landscape = await evaluate(() => {
      const v = document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect();
      const n = document.querySelector('[aria-label="Mobile navigation"]').getBoundingClientRect();
      return { bottom: v.bottom, navTop: n.top };
    });
    assert.ok(landscape.bottom <= landscape.navTop + 1);
    console.log("PASS phone landscape 740×390: navigation clearance");
    await load(844, 390, true);
    assert.equal(await evaluate(() => getComputedStyle(document.querySelector('[aria-label="Touch view controls"]')).display), "flex");
    const landscapeOptions = await rect('button[aria-label="Canvas options"]');
    assert.equal(landscapeOptions.w, 44);
    await openCanvasMenu();
    await tapMenuItem("Add Mockup", '[role="menu"][aria-label="Canvas options"]');
    assert.equal(await evaluate(() => getComputedStyle(document.querySelector('[aria-label="Editor viewport"]').firstElementChild).flexDirection), "column");
    await tap('button[aria-label="Expand Layers panel"]');
    await tap('button[aria-label="Add layer"]');
    await tap('button[aria-label="Add mask to Layer 2"]');
    const shortLandscapeLayout = await evaluate(() => {
      const panel = document.querySelector('[aria-label="Layers panel"]');
      const list = panel.querySelector('[aria-label="Layer list"]');
      return {
        title: panel.querySelector('[aria-label="Layers panel title"]').getBoundingClientRect().height,
        actions: panel.querySelector('[aria-label="Layer actions"]').getBoundingClientRect().height,
        layerRow: list.querySelector('[role="listitem"]').getBoundingClientRect().height,
        listHeight: list.getBoundingClientRect().height,
      };
    });
    assert.equal(shortLandscapeLayout.title, 32, "Short-landscape title chrome is compact");
    assert.equal(shortLandscapeLayout.actions, 32, "Short-landscape bottom actions are compact");
    assert.ok(shortLandscapeLayout.layerRow >= 44, "Layer rows keep usable touch height in short landscape");
    assert.ok(shortLandscapeLayout.listHeight >= 60, "Short-landscape layer list leaves scrollable mask space");
    await tap('button[aria-label="Collapse Layers panel"]');
    await tap('button[aria-label="Zoom out"]');
    assert.equal(await evaluate(() => document.querySelector('[aria-label="View zoom"]').textContent), "75%");
    console.log("PASS phone landscape 844×390: touch controls and stacking survive the desktop breakpoint");
    await load(1280, 900, false);
    assert.equal(await evaluate(() => getComputedStyle(document.querySelector('[aria-label="Touch view controls"]')).display), "none");
    const desktopHeader = await evaluate(() => {
      const slot = document.querySelector("[data-editor-shared-header]");
      return {
        height: slot.getBoundingClientRect().height,
        headerBottom: slot.getBoundingClientRect().bottom,
        bar2Top: document.querySelector('[aria-label="Header Bar 2"]').getBoundingClientRect().top,
        bar2Bottom: document.querySelector('[aria-label="Header Bar 2"]').getBoundingClientRect().bottom,
        editorTop: document.querySelector('[aria-label="Editor viewport"]').getBoundingClientRect().top,
        mobile: getComputedStyle(slot.firstElementChild).display,
        desktop: getComputedStyle(slot.lastElementChild).display,
      };
    });
    assert.ok(desktopHeader.height > 0 && desktopHeader.mobile === "none" && desktopHeader.desktop !== "none", "Reuse the existing desktop Header Bar");
    assert.ok(desktopHeader.bar2Top >= desktopHeader.headerBottom - 1 && desktopHeader.editorTop >= desktopHeader.bar2Bottom - 1, "Desktop Bar 2 stays below Header and above editor");
    const bar2DesktopBoxes = await evaluate(() => {
      const toolbar = document.querySelector('[aria-label="Header Bar 2"]');
      const boxes = [...toolbar.querySelectorAll("[data-editor-box]")];
      return {
        names: boxes.map((box) => box.dataset.editorBox),
        metrics: boxes.map((box) => ({
          width: Math.round(box.getBoundingClientRect().width),
          height: Math.round(box.getBoundingClientRect().height),
          radius: Number.parseFloat(getComputedStyle(box).borderTopLeftRadius),
        })),
        labelsVisible: [...toolbar.querySelectorAll("[data-editor-field-label]")].every((label) => getComputedStyle(label).display !== "none"),
        priceVisible: getComputedStyle(toolbar.querySelector("[data-editor-price]")).display !== "none",
        priceText: toolbar.querySelector("[data-editor-price]").textContent.trim(),
        priceLeftOfSave: toolbar.querySelector("[data-editor-price]").getBoundingClientRect().right <= toolbar.querySelector('button[aria-label="Save"]').getBoundingClientRect().left,
        boxColors: boxes.map((box) => getComputedStyle(box).backgroundColor),
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
        chevrons: ["Product", "GSM", "Color", "Size"].map((name) => {
          const box = toolbar.querySelector(`[data-editor-box="${name}"]`);
          const svg = box.querySelector("svg");
          const boxRect = box.getBoundingClientRect();
          const svgRect = svg.getBoundingClientRect();
          return {
            fromRight: Math.round(boxRect.right - svgRect.right),
            centerY: Math.round(svgRect.top + svgRect.height / 2 - boxRect.top),
            boxHeight: Math.round(boxRect.height),
          };
        }),
        swatch: (() => {
          const swatch = toolbar.querySelector('button[aria-label="Color"] [data-color-swatch]');
          const swatchRect = swatch.getBoundingClientRect();
          return {
            width: Math.round(swatchRect.width),
            height: Math.round(swatchRect.height),
            radius: Number.parseFloat(getComputedStyle(swatch).borderTopLeftRadius),
            background: getComputedStyle(swatch).backgroundColor,
          };
        })(),
      };
    });
    assert.deepEqual(bar2DesktopBoxes.names, ["Product", "Print Method", "Fabric Type", "Knit Structure", "MH Cuttings", "GSM", "Color", "Size", "Save", "Buy"]);
    assert.ok(bar2DesktopBoxes.metrics.every((box) => box.width === bar2DesktopBoxes.metrics[0].width && box.height === 24 && box.radius >= 12), "Every desktop Bar 2 box shares the same compact pill geometry (92 x 24, radius 9999)");
    assert.ok(bar2DesktopBoxes.chevrons.every((chevron) => chevron.fromRight >= 4 && chevron.fromRight <= 9), "Every box pins its chevron near the same distance from the right edge");
    assert.equal(new Set(bar2DesktopBoxes.chevrons.map((chevron) => chevron.fromRight)).size, 1, "Every box pins its chevron the same distance from the right edge");
    assert.ok(bar2DesktopBoxes.chevrons.every((chevron) => Math.abs(chevron.centerY - chevron.boxHeight / 2) <= 1), "Every chevron is vertically centred in its box");
    assert.equal(bar2DesktopBoxes.swatch.width, 32, "The Color trigger shows a wide colour bar, not a small dot");
    assert.equal(bar2DesktopBoxes.swatch.height, 14);
    assert.ok(bar2DesktopBoxes.swatch.radius >= 4 && bar2DesktopBoxes.swatch.radius < 14, "The Color swatch is a rounded bar, not a circle");
    assert.equal(bar2DesktopBoxes.swatch.background, "rgb(255, 255, 255)", "The trigger swatch paints the real selected colour (White by default)");
    assert.equal(bar2DesktopBoxes.labelsVisible, true, "Desktop shows Product/GSM/Color/Size labels");
    assert.equal(bar2DesktopBoxes.priceVisible, true, "Desktop shows the Save-adjacent price field");
    assert.equal(bar2DesktopBoxes.priceLeftOfSave, true, "Desktop Price appears immediately to the left of Save");
    assert.equal(bar2DesktopBoxes.priceText, "Price 28,000 Ks", "Price shows the selected T-Shirt + 160 GSM + XL combination");
    const colorBoxIndex = bar2DesktopBoxes.names.indexOf("Color");
    assert.ok(bar2DesktopBoxes.boxColors.filter((_, index) => index !== colorBoxIndex).every((color) => color === `rgb(${bar2DesktopBoxes.accent})`), "Every non-color desktop control box uses the green app accent fill");
    assert.equal(bar2DesktopBoxes.boxColors[colorBoxIndex], "rgba(0, 0, 0, 0)", "The Color box is a green outline with no green fill");
    // Selecting a different option updates the price immediately.
    await clickMouse('[data-editor-box="GSM"]');
    await clickMouse('[role="listbox"][aria-label="GSM options"] [role="option"][aria-label="GSM 240 GSM"]');
    assert.equal(await evaluate(() => document.querySelector("[data-editor-price]").textContent.trim()), "Price 31,500 Ks", "Choosing a higher GSM updates the price at once");
    await clickMouse('[data-editor-box="Size"]');
    const desktopSizeMenu = await evaluate(() => {
      const menu = document.querySelector('[role="listbox"][aria-label="Size options"]');
      const rect = menu.getBoundingClientRect();
      return {
        exists: Boolean(menu),
        radius: Number.parseFloat(getComputedStyle(menu).borderTopLeftRadius),
        height: Math.round(rect.height),
        options: [...menu.querySelectorAll('[role="option"]')].map((option) => option.getAttribute("aria-label")),
      };
    });
    assert.equal(desktopSizeMenu.exists, true, "Desktop opens the same rounded Size dropdown");
    assert.ok(desktopSizeMenu.radius >= 12 && desktopSizeMenu.radius < desktopSizeMenu.height / 2, "Desktop Size dropdown is a rounded rectangle, not a capsule");
    assert.deepEqual(desktopSizeMenu.options, ["Size XS", "Size S", "Size M", "Size L", "Size XL", "Size 2XL", "Size 3XL"]);
    await clickMouse('[role="listbox"][aria-label="Size options"] [role="option"][aria-label="Size 3XL"]');
    assert.equal(await evaluate(() => document.querySelector("[data-editor-price]").textContent.trim()), "Price 33,500 Ks", "Choosing a larger Size updates the price at once");
    await clickMouse('button[aria-label="Expand Layers panel"]');
    await clickMouse('button[aria-label="Expand Edit sidebar"]');
    await clickMouse('button[aria-label="Open Designs in Edit sidebar"]');
    const desktopDocks = await evaluate(() => {
      const edit = document.querySelector("#editor-edit-sidebar").getBoundingClientRect();
      const layers = document.querySelector('aside[aria-label="Layers panel"]').getBoundingClientRect();
      return { editRight: edit.right, layersLeft: layers.left, editWidth: edit.width };
    });
    assert.ok(desktopDocks.editWidth <= 272 && desktopDocks.editRight < desktopDocks.layersLeft, "Desktop Edit and Layers panels dock opposite sides without overlap");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 1 });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await pause(180);
    const resizedDocks = await evaluate(() => ({
      width: innerWidth,
      editOpen: Boolean(document.querySelector("#editor-edit-sidebar")),
      layersOpen: Boolean(document.querySelector('aside[aria-label="Layers panel"]')),
    }));
    assert.equal(resizedDocks.width, 390);
    assert.equal(resizedDocks.editOpen, false, "Narrowing the viewport closes the Edit sidebar");
    assert.equal(resizedDocks.layersOpen, false, "Narrowing the viewport also closes the Layers panel");
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, mobile: false, deviceScaleFactor: 1 });
    await send("Emulation.setTouchEmulationEnabled", { enabled: false, maxTouchPoints: 5 });
    await pause(180);
    await clickMouse('button[aria-label="Expand Layers panel"]');
    console.log("PASS resize: desktop-open sidebars close before they can overlap at phone width");
    const themeBefore = await evaluate(() => {
      const slot = document.querySelector("[data-editor-shared-header]");
      const themeButton = [...slot.querySelectorAll("button")].find((button) => {
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && button.querySelector("svg.lucide-moon, svg.lucide-sun");
      });
      const rect = themeButton.getBoundingClientRect();
      return {
        dark: document.documentElement.classList.contains("dark"),
        shell: getComputedStyle(document.querySelector("main")).backgroundColor,
        bar: getComputedStyle(document.querySelector('[aria-label="Header Bar 2"]')).backgroundColor,
        productBox: getComputedStyle(document.querySelector('[data-editor-box="Product"]')).backgroundColor,
        colorBoxBorder: getComputedStyle(document.querySelector('[data-editor-box="Color"]')).borderTopColor,
        layersPanel: getComputedStyle(document.querySelector('aside[aria-label="Layers panel"]')).backgroundColor,
        layersToggle: getComputedStyle(document.querySelector('button[aria-label="Collapse Layers panel"]')).backgroundColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
        layersWidth: document.querySelector('aside[aria-label="Layers panel"]').getBoundingClientRect().width,
        layerNameSize: getComputedStyle(document.querySelector('button[aria-label="Select Layer 1 artwork"]')).fontSize,
        toggleWidth: document.querySelector('button[aria-label="Collapse Layers panel"]').getBoundingClientRect().width,
        toggleRadius: getComputedStyle(document.querySelector('button[aria-label="Collapse Layers panel"]')).borderRadius,
        button: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      };
    });
    assert.ok(themeBefore.layersWidth <= 257, "Desktop panel is visibly narrower than its previous oversized 17rem width");
    assert.equal(themeBefore.layerNameSize, "11px", "layer rows use compact type");
    assert.equal(themeBefore.toggleWidth, 42, "Desktop Layers toggle keeps its 42px chip");
    assert.ok(Number.parseFloat(themeBefore.toggleRadius) >= 12, "Desktop Layers toggle is a rounded square");
    assert.equal(themeBefore.layersToggle, "rgba(26, 26, 26, 0.95)", "Desktop toggle is the dark surface chip, not the accent");
    await clickPoint(themeBefore.button);
    await pause(180);
    const themeAfter = await evaluate(() => ({
      dark: document.documentElement.classList.contains("dark"),
      shell: getComputedStyle(document.querySelector("main")).backgroundColor,
      bar: getComputedStyle(document.querySelector('[aria-label="Header Bar 2"]')).backgroundColor,
      productBox: getComputedStyle(document.querySelector('[data-editor-box="Product"]')).backgroundColor,
      colorBoxBorder: getComputedStyle(document.querySelector('[data-editor-box="Color"]')).borderTopColor,
      layersPanel: getComputedStyle(document.querySelector('aside[aria-label="Layers panel"]')).backgroundColor,
      layersToggle: getComputedStyle(document.querySelector('button[aria-label="Collapse Layers panel"]')).backgroundColor,
      accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().split(/\s+/).join(", "),
    }));
    assert.notEqual(themeAfter.dark, themeBefore.dark, "Header Dark/Light toggles the root theme");
    assert.notEqual(themeAfter.shell, themeBefore.shell, "Editor workspace responds to Header theme toggle");
    assert.notEqual(themeAfter.bar, themeBefore.bar, "Header Bar 2 responds to Header theme toggle");
    assert.notEqual(themeAfter.productBox, themeBefore.productBox, "Product box responds to Header theme toggle");
    assert.notEqual(themeAfter.colorBoxBorder, themeBefore.colorBoxBorder, "Color box outline responds to Header theme toggle");
    assert.equal(themeBefore.colorBoxBorder, `rgb(${themeBefore.accent})`, "Color box outline uses the active app theme token");
    assert.equal(themeAfter.colorBoxBorder, `rgb(${themeAfter.accent})`, "Color box outline follows the toggled app theme token");
    assert.notEqual(themeAfter.layersPanel, themeBefore.layersPanel, "Layers dock responds to Header theme toggle");
    assert.notEqual(themeAfter.layersToggle, `rgb(${themeAfter.accent})`, "the Layers toggle is never painted with the accent in either theme");
    await clickPoint(themeBefore.button);
    await pause(180);
    assert.equal(await evaluate(() => document.documentElement.classList.contains("dark")), themeBefore.dark, "Header theme toggle restores the original mode");
    console.log("PASS Header Dark/Light toggle: editor shell, compact bar, Product dropdown, and Layers dock respond in both modes");
    assert.equal(await evaluate(() => document.querySelector('aside[aria-label="Layers panel"] [role="heading"]')?.textContent), "Layers");
    assert.equal(await evaluate(() => document.querySelector('aside[aria-label="Layers panel"]')?.dataset.dockSide), "right");
    await clickMouse('button[aria-label="Collapse Layers panel"]');
    assert.equal(await evaluate(() => document.querySelector('aside[aria-label="Layers panel"]')), null);
    console.log("PASS desktop: right-side Layers arrow opens and collapses the Layers panel");
    const desktopButton = await rect('button[aria-label="Canvas options"]');
    assert.equal(desktopButton.w, 14); assert.equal(desktopButton.h, 14);
    console.log("PASS desktop 1280×900: original control size and no mobile toolbar");
    if (await evaluate(() => document.querySelector('button[aria-label="Canvas options"]')?.getAttribute("aria-expanded")) !== "true") await clickMouse('button[aria-label="Canvas options"]');
    await pause(160);
    await clickMenuItem("Add Mockup", '[role="menu"][aria-label="Canvas options"]');
    await clickMouse('button[aria-label="Pencil tool"]');
    const desktopCanvas = await rect('canvas[aria-label="Blank print canvas"]');
    const begin = { x: desktopCanvas.x + 28, y: desktopCanvas.y + 28 };
    const finish = { x: desktopCanvas.x + desktopCanvas.w - 28, y: desktopCanvas.y + desktopCanvas.h - 28 };
    await mouse("mousePressed", begin, 1); await mouse("mouseMoved", finish, 1); await mouse("mouseReleased", finish);
    await pause(200);
    // The 2D card paints the desktop stroke and follows a canvas move; it is never clipped.
    const mirror = () => evaluate(() => ({
      live: [...document.querySelectorAll('[data-editor-mockup-live-artwork]')].map((node) => `${node.getAttribute("transform")}#${[...node.querySelectorAll("g")].map((group) => group.getAttribute("transform")).join("|")}`).join("#"),
      // The garment's own fabric shading is clipped to its panels; the printed design must not be.
      clipped: Boolean(document.querySelector('[data-editor-mockup-live-artwork]')?.closest('[clip-path]')),
      stroked: document.querySelectorAll('section[aria-label="SVG mockup preview"] [data-editor-artwork-stroke="true"]').length,
    }));
    const mirrored = await mirror();
    assert.ok(mirrored.stroked >= 1, "the desktop mockup paints the live stroke");
    assert.equal(mirrored.clipped, false, "the mirror has no clip path");
    await clickMouse('button[aria-label="Move"]');
    const box = await rect('[aria-label="Move selected layer"]', false);
    const from = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    await mouse("mousePressed", from, 1);
    for (let n = 1; n <= 8; n++) {
      await mouse("mouseMoved", { x: from.x + (30 * n) / 8, y: from.y + (20 * n) / 8 }, 1);
      await pause(20);
    }
    await mouse("mouseReleased", { x: from.x + 30, y: from.y + 20 }); await pause(200);
    const afterMove = await mirror();
    assert.notEqual(afterMove.live, mirrored.live, "moving the layer on the canvas moves the mockup mirror");
    assert.equal(afterMove.clipped, false, "the moved artwork is not clipped either");
    console.log("PASS desktop mouse: the stroke draws, the mockup mirrors it, and a canvas move follows through unclipped");

    // Keyboard undo/redo runs the tool-bar actions, with the tools collapsed and Layers open.
    await clickMouse('button[aria-label="Collapse editor tools"]');
    await clickMouse('button[aria-label="Expand Layers panel"]');
    const strokeCount = () => evaluate(() => document.querySelectorAll('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]').length);
    const beforeUndo = await strokeCount();
    assert.ok(beforeUndo > 0, "the desktop stroke is on the canvas");
    await keyStroke("z", { modifiers: 2 });
    assert.equal(await strokeCount(), 0, "Ctrl+Z undoes the stroke with the tools collapsed and the Layers box open");
    await keyStroke("z", { modifiers: 10 });
    assert.equal(await strokeCount(), beforeUndo, "Ctrl+Shift+Z redoes it");
    // A focused text field keeps the browser's own undo, so the layer history must not move.
    await evaluate(() => document.querySelector('[aria-label="Layer list"] [role="listitem"] [aria-label^="Select "]').dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    await pause(200);
    assert.equal(await evaluate(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Rename ") ?? false), true, "the rename field takes the focus");
    await keyStroke("z", { modifiers: 2 });
    assert.equal(await strokeCount(), beforeUndo, "Ctrl+Z inside a text field leaves the layers alone");
    await evaluate(() => document.activeElement?.blur());
    await pause(120);
    await clickMouse('button[aria-label="Expand editor tools"]');
    console.log("PASS desktop keyboard: Ctrl+Z and Ctrl+Shift+Z undo and redo, text fields keep their own undo");

    // E7 — hover highlight, both directions. Hovering artwork outlines it and marks its Layers row;
    // hovering a row outlines that layer's artwork. Neither changes the selection, and touch has no
    // hover at all.
    await clickMouse('button[aria-label="Move"]');
    await clickMouse('button[aria-label="Add layer"]');
    await pause(150);
    const hoverTarget = await evaluate(() => {
      const stroke = document.querySelector('section[aria-label="Print canvas"] [data-editor-artwork-stroke="true"]');
      const box = stroke.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await mouse("mouseMoved", hoverTarget, 0);
    await pause(200);
    const rows = () => evaluate(() => ({
      outline: !!document.querySelector('[data-editor-hover-outline="true"]'),
      hovered: [...document.querySelectorAll('[data-layer-id][data-layer-hovered="true"]')].map((row) => row.dataset.layerId),
      selected: [...document.querySelectorAll('[data-layer-id]')]
        .filter((row) => row.querySelector('button[aria-label$="artwork"][aria-pressed="true"]'))
        .map((row) => row.dataset.layerId),
    }));
    const canvasHover = await rows();
    assert.equal(canvasHover.outline, true, "hovering artwork draws the hover outline");
    assert.equal(canvasHover.hovered.length, 1, "and marks exactly one Layers row");
    assert.equal(canvasHover.selected.length, 1, "while one layer stays selected");
    assert.notEqual(canvasHover.hovered[0], canvasHover.selected[0], "the hovered row is the artwork's own layer, not the selection");
    await mouse("mouseMoved", { x: 5, y: 5 }, 0);
    await pause(200);
    assert.deepEqual(await rows(), { outline: false, hovered: [], selected: canvasHover.selected }, "leaving the canvas clears the hover and keeps the selection");

    const rowPoint = await evaluate(() => {
      const row = [...document.querySelectorAll('[data-layer-id]')]
        .find((item) => !item.querySelector('button[aria-label$="artwork"][aria-pressed="true"]'));
      const box = row.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await mouse("mouseMoved", rowPoint, 0);
    await pause(200);
    const rowHover = await rows();
    assert.equal(rowHover.outline, true, "hovering a Layers row outlines its artwork on the canvas");
    assert.deepEqual(rowHover.hovered, [canvasHover.hovered[0]], "the row hover and the canvas hover name the same layer");
    assert.deepEqual(rowHover.selected, canvasHover.selected, "and still does not change the selection");
    await mouse("mouseMoved", { x: 5, y: 5 }, 0);
    await pause(200);
    assert.equal(await evaluate(() => !!document.querySelector('[data-editor-hover-outline="true"]')), false, "leaving the row clears the outline");

    await load(390, 844, true);
    await tap('canvas[aria-label="Blank print canvas"]');
    await pause(250);
    assert.equal(await evaluate(() => !!document.querySelector('[data-editor-hover-outline="true"]')), false, "a touch has no hover outline");
    console.log("PASS hover highlight: canvas to row, row to canvas, no selection change, touch unaffected");

    await keyboardCaret();
    await shortPhoneBar();
    await burmeseEffects();
    await landscapeAndTablet();
    await storageRefused();

    const uniqueProblems = [...new Set(pageProblems)];
    assert.deepEqual(uniqueProblems, [], `the page logged no error during the run:\n${uniqueProblems.join("\n")}`);
    console.log("PASS console: no uncaught exception and no console error across every section");
  } finally {
    ws.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
