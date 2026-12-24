// Switcher between "Agent sessions" and "Recent tabs", plus the recent tabs list:
// open tabs across all windows, most recently used first. The chosen view is remembered.
(() => {
  const LIMIT = 7;
  const VIEW_KEY = "workView"; // localStorage: read synchronously, so no flicker
  const buttons = [...document.querySelectorAll(".view-tabs [role=tab]")];
  const listEl = document.getElementById("tabs-list");
  const emptyEl = document.getElementById("tabs-empty");

  function show(view) {
    for (const b of buttons) {
      const on = b.dataset.view === view;
      b.setAttribute("aria-selected", on);
      b.tabIndex = on ? 0 : -1;
      document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
    }
    // Status + refresh belong to agent sessions; the tabs list updates itself.
    document.getElementById("sessions-status").hidden = view !== "agents";
    document.getElementById("sessions-refresh").hidden = view !== "agents";
  }

  function select(view) {
    localStorage.setItem(VIEW_KEY, view);
    show(view);
  }

  buttons.forEach((b, i) => {
    b.addEventListener("click", () => select(b.dataset.view));
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const next = buttons[(i + 1) % buttons.length];
      next.focus();
      select(next.dataset.view);
    });
  });
  show(localStorage.getItem(VIEW_KEY) === "tabs" ? "tabs" : "agents");

  function ago(ms) {
    const mins = Math.round((Date.now() - ms) / 60000);
    if (mins < 1) return "now";
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
    return `${Math.round(mins / 1440)}d ago`;
  }

  // Browsers don't expose page descriptions for tabs, so show the address.
  function address(url) {
    try {
      const u = new URL(url);
      const path = u.pathname === "/" ? "" : u.pathname;
      return (u.host.replace(/^www\./, "") + path) || url;
    } catch {
      return url;
    }
  }

  function icon(tab) {
    const letter = document.createElement("span");
    letter.className = "favicon";
    letter.textContent = (address(tab.url)[0] || "?").toUpperCase();
    if (!tab.favIconUrl || !/^(https?|data):/.test(tab.favIconUrl)) return letter;
    const img = document.createElement("img");
    img.className = "favicon";
    img.alt = "";
    img.addEventListener("error", () => img.replaceWith(letter));
    img.src = tab.favIconUrl;
    return img;
  }

  function row(tab) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "session";
    btn.title = tab.url;
    btn.innerHTML = `
      <span class="tool"></span>
      <span class="what"><b></b><span class="sub"></span></span>
      <span class="when"><span class="ago"></span><span class="hint">Switch ↗</span></span>`;
    btn.querySelector(".tool").replaceWith(icon(tab));
    btn.querySelector(".what b").textContent = tab.title || tab.url;
    btn.querySelector(".sub").textContent = address(tab.url);
    btn.querySelector(".ago").textContent = tab.lastAccessed ? ago(tab.lastAccessed) : "";
    btn.addEventListener("click", async () => {
      try {
        await chrome.tabs.update(tab.id, { active: true });
        await chrome.windows.update(tab.windowId, { focused: true });
        // This dashboard is the empty new tab: once we've switched away, close it.
        const me = await chrome.tabs.getCurrent();
        if (me && me.id !== tab.id) await chrome.tabs.remove(me.id);
      } catch {
        refresh(); // the tab was closed in the meantime
      }
    });
    // A sibling of the row button: buttons can't be nested.
    const close = document.createElement("button");
    close.type = "button";
    close.className = "tab-close";
    close.title = "Close tab";
    close.setAttribute("aria-label", `Close tab: ${tab.title || tab.url}`);
    close.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
    close.addEventListener("click", async () => {
      try {
        await chrome.tabs.remove(tab.id);
      } catch {
        // already closed
      }
      refresh();
    });
    li.append(btn, close);
    return li;
  }

  // Skip dashboards and blank new tabs.
  const own = chrome.runtime.getURL("");
  const isNoise = (url) => !url || url.startsWith(own) || /^(edge|chrome):\/\/newtab/.test(url);

  async function refresh() {
    const tabs = (await chrome.tabs.query({}))
      .filter((t) => !isNoise(t.url))
      .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
      .slice(0, LIMIT);
    listEl.replaceChildren(...tabs.map(row));
    emptyEl.hidden = tabs.length > 0;
  }

  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => !document.hidden && refresh(), 200);
  };
  for (const ev of ["onActivated", "onUpdated", "onRemoved", "onCreated"]) {
    chrome.tabs[ev].addListener(schedule);
  }
  document.addEventListener("visibilitychange", schedule);
  refresh();
})();
