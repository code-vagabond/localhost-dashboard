// "Claude usage": how much of the plan's session / weekly limits is used, read by the
// native host (native/usage.js). Cached so a new tab paints at once, then refreshes.
(() => {
  const STALE_AFTER = 5 * 60 * 1000;
  const listEl = document.getElementById("usage-list");
  const emptyEl = document.getElementById("usage-empty");
  const statusEl = document.getElementById("usage-status");
  const refreshBtn = document.getElementById("usage-refresh");
  let data = null;
  let loading = false;

  // "session" -> "Session", "week (all models)" -> "Week · all models"
  const label = (name) => (name[0].toUpperCase() + name.slice(1)).replace(/ \((.+)\)$/, " · $1");

  function row({ name, used, resets }) {
    const li = document.createElement("li");
    li.className = "usage-row";
    li.classList.toggle("high", used >= 80);
    li.innerHTML = `
      <span class="k"></span>
      <span class="meter" role="meter" aria-valuemin="0" aria-valuemax="100"><i></i></span>
      <span class="v"></span>
      <span class="d"></span>`;
    li.querySelector(".k").textContent = label(name);
    const meter = li.querySelector(".meter");
    meter.setAttribute("aria-label", label(name));
    meter.setAttribute("aria-valuenow", used);
    meter.firstElementChild.style.width = `${Math.min(100, used)}%`;
    li.querySelector(".v").textContent = `${used}%`;
    li.querySelector(".d").textContent = resets ? `resets ${resets}` : "";
    return li;
  }

  function render() {
    if (!data) return;
    // the per-model Fable limit is left out on purpose
    listEl.replaceChildren(...data.limits.filter((l) => !/fable/i.test(l.name)).map(row));
    emptyEl.hidden = true;
  }

  function refresh() {
    if (loading) return;
    loading = true;
    refreshBtn.classList.add("spinning");
    chrome.runtime.sendNativeMessage("com.linh.localhost_dashboard", { type: "usage" }, (res) => {
      loading = false;
      refreshBtn.classList.remove("spinning");
      const error = chrome.runtime.lastError?.message || (!res?.ok && (res?.error || "no response"));
      if (error) {
        // keep cached numbers, just flag the failed refresh
        statusEl.textContent = data ? "Couldn't refresh" : "";
        statusEl.title = error;
        emptyEl.hidden = !!data;
        emptyEl.textContent = `Couldn't load usage: ${error}`;
        return;
      }
      data = { at: res.at, limits: res.limits };
      statusEl.textContent = "";
      statusEl.title = "";
      render();
      chrome.storage.local.set({ usageCache: data });
    });
  }

  const stale = () => !data || Date.now() - data.at > STALE_AFTER;
  refreshBtn.addEventListener("click", refresh);
  document.addEventListener("visibilitychange", () => !document.hidden && stale() && refresh());
  setInterval(() => !document.hidden && stale() && refresh(), 60 * 1000);

  chrome.storage.local.get("usageCache", ({ usageCache }) => {
    if (Array.isArray(usageCache?.limits)) data = usageCache;
    render();
    if (stale()) refresh();
  });
})();
