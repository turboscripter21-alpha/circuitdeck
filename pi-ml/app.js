(() => {
  "use strict";
  const qs = new URLSearchParams(location.search);
  if (qs.get("server")) localStorage.setItem("circuitsim:ml-server", qs.get("server"));
  const SERVER = (localStorage.getItem("circuitsim:ml-server") || window.CIRCUITSIM_ML_SERVER || "").replace(/\/$/, "");
  const STAGES = ["queued", "downloading", "verifying", "loading", "running"];
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "on") for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  };
  let token = localStorage.getItem("circuitsim:ml-token");
  let devices = [], models = [], csvFile = null, activeJob = null;

  async function api(path, opts = {}) {
    if (!token && path !== "/api/workspace") await ensureToken();
    const headers = Object.assign({}, opts.headers || {}, token ? { Authorization: "Bearer " + token } : {});
    const res = await fetch(SERVER + path, Object.assign({}, opts, { headers }));
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    if (res.status === 401 && path !== "/api/workspace") { localStorage.removeItem("circuitsim:ml-token"); token = null; }
    if (!res.ok) throw new Error((body && (body.message || body.detail || body.error)) || ("HTTP " + res.status));
    return body;
  }
  async function ensureToken() {
    const r = await api("/api/workspace", { method: "POST" });
    token = r.token;
    localStorage.setItem("circuitsim:ml-token", token);
  }
  const post = (p, data) => api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data || {}) });
  const showErr = (box, e) => { box.replaceChildren(el("div", { class: "err" }, String(e.message || e))); };

  async function checkServer() {
    const pill = $("srv");
    try {
      const r = await fetch(SERVER + "/", { cache: "no-store" });
      if (!r.ok) throw new Error();
      pill.textContent = "server: online"; pill.className = "pill on";
      return true;
    } catch (e) {
      pill.textContent = "server: waking up / offline"; pill.className = "pill off";
      return false;
    }
  }

  // ---- 1. pairing and devices
  $("btnCode").addEventListener("click", async () => {
    try {
      const r = await post("/api/pair/start");
      $("codeBox").replaceChildren(el("span", { class: "code" }, r.code), el("span", { class: "muted" }, "  valid 10 min, single use"));
      $("pairCmd").replaceChildren("On the Pi run:", el("pre", {}, "cd ~/circuitdeck && source ~/circuitsim-venv/bin/activate\npython -m ml.pi.helper pair --server " + SERVER + " --code " + r.code + "\nsudo systemctl restart circuitsim-helper@$USER"));
    } catch (e) { showErr($("codeBox"), e); }
  });

  function renderDevices() {
    const box = $("devices");
    if (!devices.length) { box.textContent = "No Pi paired yet."; }
    else box.replaceChildren(el("table", {}, el("tr", {}, el("th", {}, "Pi"), el("th", {}, "Model"), el("th", {}, "Image generator"), el("th", {}, "")),
      devices.map((d) => el("tr", {},
        el("td", {}, el("span", { class: "dot" + (d.online ? " on" : "") }), d.name, " #" + d.id),
        el("td", {}, d.current_version ? "v" + d.current_version : "none"),
        el("td", {}, d.gen_ready ? "ready" : "not running"),
        el("td", {}, el("button", { class: "ghost", on: { click: async () => { if (confirm("Remove " + d.name + "? It will need a new pairing code.")) { await api("/api/devices/" + d.id, { method: "DELETE" }); refresh(); } } } }, "Remove"))))));
    const sel = $("devSel"), keep = sel.value;
    sel.replaceChildren(...devices.map((d) => el("option", { value: d.id }, d.name + " #" + d.id + (d.online ? "" : " (offline)"))));
    if (keep && devices.some((d) => String(d.id) === keep)) sel.value = keep;
    renderStages();
  }
  const curDevice = () => devices.find((d) => String(d.id) === $("devSel").value);

  // ---- 2. CSV + training
  $("csv").addEventListener("change", async (ev) => {
    csvFile = ev.target.files[0];
    $("trainRow").hidden = true; $("trainOut").textContent = "";
    if (!csvFile) return;
    const fd = new FormData(); fd.append("file", csvFile);
    try {
      const r = await api("/api/datasets/inspect", { method: "POST", body: fd });
      $("cols").replaceChildren(el("div", { class: "muted" }, r.rows + " rows"),
        el("table", {}, el("tr", {}, el("th", {}, "Column"), el("th", {}, "Type"), el("th", {}, "Distinct"), el("th", {}, "Empty")),
          r.columns.map((c) => el("tr", {}, el("td", {}, c.name), el("td", {}, c.type), el("td", {}, c.unique), el("td", {}, c.missing)))));
      $("target").replaceChildren(...r.columns.map((c) => el("option", { value: c.name }, c.name)));
      $("target").value = r.columns[r.columns.length - 1].name;
      $("mname").value = csvFile.name.replace(/\.csv$/i, "").slice(0, 40);
      $("trainRow").hidden = false;
    } catch (e) { showErr($("cols"), e); }
  });
  $("btnTrain").addEventListener("click", async () => {
    const fd = new FormData(); fd.append("file", csvFile); fd.append("target", $("target").value); fd.append("name", $("mname").value || "model");
    $("btnTrain").disabled = true; $("trainOut").replaceChildren(el("div", { class: "muted" }, "Training… (the first run on a sleeping free server can take a minute)"));
    try {
      const r = await api("/api/models/train", { method: "POST", body: fd });
      const m = r.meta.metrics;
      $("trainOut").replaceChildren(el("div", {}, "Saved as ", el("b", {}, "v" + r.version), " · ",
        r.meta.task === "classification" ? "validation accuracy " + (m.accuracy * 100).toFixed(1) + "%" : "MAE " + m.mae.toFixed(3) + ", R² " + m.r2.toFixed(3),
        " · " + r.meta.bytes + " bytes"));
      await refresh();
    } catch (e) { showErr($("trainOut"), e); }
    $("btnTrain").disabled = false;
  });

  // ---- 3. versions, load, stages, predict
  function renderModels() {
    const box = $("models");
    if (!models.length) { box.textContent = "No models yet."; return; }
    box.replaceChildren(el("table", {}, el("tr", {}, el("th", {}, "Version"), el("th", {}, "Target"), el("th", {}, "Score"), el("th", {}, "sha256"), el("th", {}, "")),
      models.map((m) => {
        const s = m.meta.metrics, d = curDevice();
        return el("tr", {},
          el("td", {}, el("b", {}, "v" + m.version), " " + m.name, d && d.current_version === m.version ? " (on Pi)" : ""),
          el("td", {}, m.meta.target + " (" + m.meta.task + ")"),
          el("td", {}, m.meta.task === "classification" ? (s.accuracy * 100).toFixed(0) + "%" : "R² " + s.r2.toFixed(2)),
          el("td", { title: m.sha256 }, m.sha256.slice(0, 10) + "…"),
          el("td", {}, el("button", { on: { click: () => load(m) }, disabled: !(d && d.online) || undefined }, "Load on Pi"), " ",
            el("button", { class: "ghost", on: { click: () => download(m) } }, ".tflite"), " ",
            el("button", { class: "ghost", on: { click: () => predictForm(m) } }, "Try")));
      })));
  }
  async function download(m) {
    const res = await fetch(SERVER + "/api/models/" + m.id + "/file", { headers: { Authorization: "Bearer " + token } });
    const url = URL.createObjectURL(await res.blob());
    el("a", { href: url, download: "model-v" + m.version + ".tflite" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async function load(m) {
    const d = curDevice();
    try {
      const r = await post("/api/devices/" + d.id + "/load", { model_id: m.id });
      activeJob = r.job_id; poll();
    } catch (e) { showErr($("stageDetail"), e); }
  }
  function renderStages() {
    const d = curDevice(), box = $("stages");
    const st = d && d.status ? d.status : {};
    const hist = (st.history || []).map((h) => h.stage);
    box.replaceChildren(...STAGES.map((s) => {
      let cls = "stage";
      if (st.stage === "failed" && s === hist[hist.length - 2]) cls += " failed";
      else if (st.stage === s && s !== "running") cls += " active";
      else if (hist.includes(s)) cls += " done";
      return el("div", { class: cls }, s);
    }), el("div", { class: "stage" + (st.stage === "failed" ? " failed" : "") }, "failed"));
    const tp = st.test_prediction;
    $("stageDetail").textContent = st.stage ? (st.stage + (st.detail ? ": " + st.detail : "") + (st.stage === "running" && tp ? " · test prediction " + JSON.stringify(tp.label !== undefined ? tp.label : tp.value) : "")) : "";
  }
  function predictForm(m) {
    const box = $("predictBox");
    const inputs = m.meta.inputs.map((spec) => spec.type === "categorical"
      ? el("select", { "data-k": spec.name }, spec.categories.map((c) => el("option", { value: c }, c)))
      : el("input", { "data-k": spec.name, type: "number", step: "any", value: m.meta.sample_input[spec.name], style: "width:90px" }));
    const out = el("div", {});
    box.replaceChildren(el("h2", { style: "margin-top:14px" }, "Predict on the Pi (v" + m.version + " must be loaded)"),
      el("div", { class: "row" }, m.meta.inputs.map((s, i) => el("label", {}, s.name + " ", inputs[i]))),
      el("button", { on: { click: async () => {
        const row = {}; inputs.forEach((i) => { row[i.dataset.k] = i.value; });
        try {
          const r = await post("/api/devices/" + curDevice().id + "/predict", { row });
          if (!r.ok) throw new Error(r.error);
          out.replaceChildren(el("div", {}, "Pi (v" + r.result.version + ") says: ", el("b", {}, r.result.label !== undefined ? r.result.label + " (" + (r.result.confidence * 100).toFixed(0) + "%)" : r.result.value)));
        } catch (e) { showErr(out, e); }
      } } }, "Predict"), out);
  }

  // ---- 4. image generation
  let parseTimer = null;
  $("prompt").addEventListener("input", () => {
    clearTimeout(parseTimer);
    parseTimer = setTimeout(async () => {
      const q = $("prompt").value.trim();
      if (!q) { $("chips").textContent = "Type a prompt to see which words the model understands."; return; }
      try {
        const r = await (await fetch(SERVER + "/api/prompt/parse?q=" + encodeURIComponent(q))).json();
        $("chips").replaceChildren("Understood: ", ...(r.understood.length ? r.understood.map((w) => el("span", { class: "chip" }, w)) : ["nothing yet "]),
          ...(r.ignored.length ? [" · not in the vocabulary: ", ...r.ignored.map((w) => el("span", { class: "chip ign" }, w))] : []),
          el("div", { class: "muted" }, "Model words: " + (r.words.join(", ") || "none (random image)")));
      } catch (e) { $("chips").textContent = "Parser unavailable: server offline."; }
    }, 250);
  });
  $("btnGen").addEventListener("click", async () => {
    const d = curDevice(), out = $("genOut");
    if (!d) return showErr(out, "Pair a Pi first.");
    $("btnGen").disabled = true;
    try {
      const r = await post("/api/devices/" + d.id + "/generate", { prompt: $("prompt").value, steps: +$("steps").value, guidance: +$("guid").value, seed: $("seed").value });
      out.replaceChildren(el("div", { class: "muted" }, "Queued on the Pi…"));
      for (let i = 0; i < 240; i++) {
        await new Promise((ok) => setTimeout(ok, 1000));
        const j = await api("/api/jobs/" + r.job_id);
        if (j.status === "done") {
          out.replaceChildren(el("img", { src: "data:image/png;base64," + j.png_b64, alt: $("prompt").value }),
            el("div", { class: "muted" }, "Made on the Pi in " + j.seconds + " s · words: " + (j.parsed.words || []).join(", ")));
          break;
        }
        if (j.status === "failed") throw new Error(j.error);
        out.replaceChildren(el("div", { class: "muted" }, "Generating on the Pi… " + (i + 1) + " s"));
      }
    } catch (e) { showErr(out, e); }
    $("btnGen").disabled = false;
  });

  // ---- refresh loop
  async function refresh() {
    try {
      const [dv, md] = await Promise.all([api("/api/devices"), api("/api/models")]);
      devices = dv.devices; models = md.models;
      renderDevices(); renderModels();
    } catch (e) { /* server asleep: retry on next tick */ }
  }
  let polling = false;
  async function poll() {
    if (polling) return; polling = true;
    for (let i = 0; i < 180; i++) {
      await refresh();
      const d = curDevice();
      if (!d || !activeJob || (d.status.job_id === activeJob && ["running", "failed"].includes(d.status.stage))) break;
      await new Promise((ok) => setTimeout(ok, 1000));
    }
    polling = false; activeJob = null;
  }
  $("devSel").addEventListener("change", () => { renderStages(); renderModels(); });
  (async () => {
    if (await checkServer()) await refresh();
    else setTimeout(async () => { if (await checkServer()) refresh(); }, 15000);
    setInterval(refresh, 10000);
  })();
})();
