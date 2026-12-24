(function () {
  "use strict";

  const DAYS_KEY = "falconry.windowDays";
  const METRIC_KEY = "falconry.metric";
  const DEFAULT_DAYS = 14;
  const COLORS = {
    pre: "#2f5d4a",
    post: "#c07a2c",
    food: "#3f6fa8",
    bio: "#7a4f9a",
    grid: "#e7e2d8",
    axis: "#8b948f",
    text: "#66736d",
  };

  const state = {
    user: null,
    sharing: null,
    myBirds: [],
    shared: [],
    selectedBird: null,
    entries: [],
    days: loadDays(),
    metric: localStorage.getItem(METRIC_KEY) || "preWeight",
    biometricNames: [],
    pendingInvite: null,
    authMode: "login",
    importResult: null,
    importForBirdId: null,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    authScreen: $("auth-screen"),
    inviteBanner: $("invite-banner"),
    authTabs: $("auth-tabs"),
    tabLogin: $("tab-login"),
    tabRegister: $("tab-register"),
    loginForm: $("login-form"),
    loginEmail: $("login-email"),
    loginPassword: $("login-password"),
    registerForm: $("register-form"),
    registerName: $("register-name"),
    registerEmail: $("register-email"),
    registerPassword: $("register-password"),
    authError: $("auth-error"),

    appShell: $("app-shell"),
    userName: $("user-name"),
    userRole: $("user-role"),
    signOut: $("sign-out"),

    myBirdList: $("my-bird-list"),
    addBirdDetails: $("add-bird-details"),
    birdForm: $("bird-form"),
    birdName: $("bird-name"),
    birdSpecies: $("bird-species"),
    birdBand: $("bird-band"),
    birdError: $("bird-error"),
    sharedList: $("shared-list"),

    sponsorNote: $("sponsor-note"),
    createShare: $("create-share"),
    shareLinks: $("share-links"),
    shareViewers: $("share-viewers"),
    createApprenticeInvite: $("create-apprentice-invite"),
    apprenticeLinks: $("apprentice-links"),

    emptyState: $("empty-state"),
    emptyTitle: $("empty-title"),
    emptyText: $("empty-text"),
    birdView: $("bird-view"),
    birdTitle: $("bird-title"),
    birdMeta: $("bird-meta"),
    birdOwnerNote: $("bird-owner-note"),
    readonlyBadge: $("readonly-badge"),
    exportCsv: $("export-csv"),
    archiveZip: $("archive-zip"),
    importPanel: $("import-panel"),
    importBirdName: $("import-bird-name"),
    importFile: $("import-file"),
    downloadTemplate: $("download-template"),
    importError: $("import-error"),
    importPreview: $("import-preview"),
    importSummary: $("import-summary"),
    importErrors: $("import-errors"),
    importPreviewBody: $("import-preview-body"),
    importRun: $("import-run"),
    importStatus: $("import-status"),
    dangerPanel: $("danger-panel"),
    clearRecords: $("clear-records"),
    purgeBird: $("purge-bird"),
    purgeModal: $("purge-modal"),
    purgeBirdName: $("purge-bird-name"),
    purgeInput: $("purge-input"),
    purgeError: $("purge-error"),
    purgeCancel: $("purge-cancel"),
    purgeConfirm: $("purge-confirm"),
    statLatest: $("stat-latest"),
    statLatestNote: $("stat-latest-note"),
    statChange: $("stat-change"),
    statChangeNote: $("stat-change-note"),
    statGain: $("stat-gain"),
    statGainNote: $("stat-gain-note"),
    statFood: $("stat-food"),
    statFoodNote: $("stat-food-note"),

    metricSelect: $("metric-select"),
    daysInput: $("days-input"),
    chart: $("chart"),
    chartWrap: $("chart-wrap"),
    tooltip: $("chart-tooltip"),
    chartEmpty: $("chart-empty"),
    chartEmptyText: $("chart-empty-text"),

    entryPanel: $("entry-panel"),
    entryForm: $("entry-form"),
    entryDay: $("entry-day"),
    entryPre: $("entry-pre"),
    entryFood: $("entry-food"),
    entryPost: $("entry-post"),
    entryNotes: $("entry-notes"),
    entryError: $("entry-error"),
    bioRows: $("bio-rows"),
    bioNames: $("bio-names"),
    addBio: $("add-bio"),

    tableDays: $("table-days"),
    deleteHead: $("records-delete-head"),
    recordsBody: $("records-body"),
    recordsEmpty: $("records-empty"),
  };

  // ------------------------------------------------------------------
  // Small utilities
  // ------------------------------------------------------------------

  function loadDays() {
    const raw = Number(localStorage.getItem(DAYS_KEY));
    if (Number.isInteger(raw) && raw >= 1 && raw <= 365) return raw;
    return DEFAULT_DAYS;
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function localDateString(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function todayString() {
    return localDateString(new Date());
  }

  function windowStartString(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (days - 1));
    return localDateString(d);
  }

  function parseDay(day) {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }

  function formatDay(day, withYear) {
    const d = parseDay(day);
    const opts = { month: "short", day: "numeric" };
    if (withYear) opts.year = "numeric";
    return d.toLocaleDateString(undefined, opts);
  }

  function trimNumber(value) {
    const rounded = Math.round(value * 1000) / 1000;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  }

  function formatGrams(value) {
    if (value === null || value === undefined) return "–";
    const rounded = Math.round(value * 100) / 100;
    return `${trimNumber(rounded)} g`;
  }

  function formatMetric(value, unit) {
    if (value === null || value === undefined) return "–";
    if (unit === "g") return formatGrams(value);
    return unit ? `${trimNumber(value)} ${unit}` : trimNumber(value);
  }

  function formatSigned(value) {
    const rounded = Math.round(value * 100) / 100;
    const abs = Math.abs(rounded);
    const text = trimNumber(abs);
    if (rounded > 0) return `+${text} g`;
    if (rounded < 0) return `−${text} g`;
    return "0 g";
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function api(path, options) {
    const res = await fetch(path, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    let data = null;
    try {
      data = await res.json();
    } catch (_e) {
      data = null;
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || "Something went wrong. Try again.");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function inviteTokenFromPath() {
    const match = window.location.pathname.match(/^\/invite\/([A-Za-z0-9_-]+)\/?$/);
    return match ? match[1] : null;
  }

  function inviteUrl(token) {
    return `${window.location.origin}/invite/${token}`;
  }

  async function copyText(text, button) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (_e) {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        document.body.removeChild(area);
      } catch (_e2) {
        ok = false;
      }
    }
    if (ok && button) {
      const old = button.textContent;
      button.textContent = "Copied";
      setTimeout(() => {
        button.textContent = old;
      }, 1400);
    } else {
      window.prompt("Copy this link:", text);
    }
  }

  // ------------------------------------------------------------------
  // Auth screen
  // ------------------------------------------------------------------

  function setAuthMode(mode) {
    state.authMode = mode;
    const isLogin = mode === "login";
    els.loginForm.hidden = !isLogin;
    els.registerForm.hidden = isLogin;
    els.tabLogin.classList.toggle("active", isLogin);
    els.tabRegister.classList.toggle("active", !isLogin);
    els.authError.textContent = "";
  }

  function setInviteBanner(text, isError) {
    if (!text) {
      els.inviteBanner.hidden = true;
      els.inviteBanner.textContent = "";
      return;
    }
    els.inviteBanner.hidden = false;
    els.inviteBanner.textContent = text;
    els.inviteBanner.classList.toggle("error", !!isError);
  }

  async function showAuth(inviteToken) {
    state.user = null;
    state.pendingInvite = null;
    els.appShell.hidden = true;
    els.authScreen.hidden = false;
    els.authError.textContent = "";
    els.authTabs.hidden = false;
    setInviteBanner("", false);

    if (inviteToken) {
      try {
        const info = await api(`/api/invites/${encodeURIComponent(inviteToken)}`);
        if (info.valid) {
          state.pendingInvite = { token: inviteToken, ...info };
          if (info.kind === "apprentice") {
            setInviteBanner(`${info.inviterName} invited you to be their apprentice. Create your account to get started.`, false);
            els.authTabs.hidden = true;
            setAuthMode("register");
          } else {
            setInviteBanner(`${info.inviterName} invited you to view their bird data. Sign in or create an account to accept.`, false);
            setAuthMode("login");
          }
          return;
        }
        setInviteBanner("This invite link was already used. Sign in or create an account to continue.", true);
      } catch (err) {
        setInviteBanner(err.message, true);
      }
    }
    setAuthMode("login");
  }

  async function finishAuth() {
    if (state.pendingInvite && state.pendingInvite.kind === "share") {
      try {
        await api(`/api/invites/${encodeURIComponent(state.pendingInvite.token)}/accept`, { method: "POST" });
      } catch (err) {
        window.alert(err.message);
      }
    }
    state.pendingInvite = null;
    if (window.location.pathname !== "/") {
      window.history.replaceState({}, "", "/");
    }
    await enterApp();
  }

  els.tabLogin.addEventListener("click", () => setAuthMode("login"));
  els.tabRegister.addEventListener("click", () => setAuthMode("register"));

  els.loginForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    els.authError.textContent = "";
    try {
      state.user = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: els.loginEmail.value.trim(),
          password: els.loginPassword.value,
        }),
      });
      els.loginForm.reset();
      await finishAuth();
    } catch (err) {
      els.authError.textContent = err.message;
    }
  });

  els.registerForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    els.authError.textContent = "";
    const payload = {
      name: els.registerName.value.trim(),
      email: els.registerEmail.value.trim(),
      password: els.registerPassword.value,
    };
    if (state.pendingInvite && state.pendingInvite.kind === "apprentice") {
      payload.inviteToken = state.pendingInvite.token;
    }
    try {
      state.user = await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      els.registerForm.reset();
      await finishAuth();
    } catch (err) {
      els.authError.textContent = err.message;
    }
  });

  els.signOut.addEventListener("click", async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (_e) {
      /* ignore */
    }
    resetState();
    window.history.replaceState({}, "", "/");
    await showAuth(null);
  });

  function resetState() {
    state.user = null;
    state.sharing = null;
    state.myBirds = [];
    state.shared = [];
    state.selectedBird = null;
    state.entries = [];
    state.biometricNames = [];
    state.pendingInvite = null;
    state.metric = "preWeight";
    state.importResult = null;
    state.importForBirdId = null;
  }

  // ------------------------------------------------------------------
  // Enter app and load data
  // ------------------------------------------------------------------

  async function enterApp() {
    els.authScreen.hidden = true;
    els.appShell.hidden = false;
    els.daysInput.value = state.days;
    els.entryDay.value = todayString();
    renderUserChip();

    try {
      const [sharing, names] = await Promise.all([
        api("/api/sharing"),
        api("/api/biometric-names"),
      ]);
      state.sharing = sharing;
      state.biometricNames = names;
      renderSharing();
      renderBioDatalist();
      await refreshLists();
    } catch (err) {
      if (err.status === 401) {
        resetState();
        await showAuth(null);
        return;
      }
      console.error(err);
    }
  }

  function renderUserChip() {
    if (!state.user) return;
    els.userName.textContent = state.user.name;
    els.userRole.textContent = state.user.role === "apprentice" ? "Apprentice" : "Falconer";
  }

  function findBird(birdId) {
    for (const b of state.myBirds) {
      if (b.id === birdId) return b;
    }
    for (const group of state.shared) {
      for (const b of group.birds) {
        if (b.id === birdId) return b;
      }
    }
    return null;
  }

  async function refreshLists() {
    const [mine, shared] = await Promise.all([api("/api/birds"), api("/api/shared")]);
    state.myBirds = mine;
    state.shared = shared;
    renderMyBirds();
    renderShared();

    let bird = state.selectedBird ? findBird(state.selectedBird.id) : null;
    if (!bird) {
      bird = state.myBirds[0] || (state.shared[0] && state.shared[0].birds[0]) || null;
    }
    const changed = (bird ? bird.id : null) !== (state.selectedBird ? state.selectedBird.id : null);
    state.selectedBird = bird;
    if (changed) {
      await loadEntries();
    }
    renderBirdView();
  }

  async function loadEntries() {
    state.entries = [];
    if (!state.selectedBird) return;
    const query = new URLSearchParams({
      from: windowStartString(state.days),
      to: todayString(),
    });
    try {
      state.entries = await api(`/api/birds/${state.selectedBird.id}/weighings?${query}`);
    } catch (err) {
      state.entries = [];
      console.error(err);
    }
  }

  async function selectBird(bird) {
    state.selectedBird = bird;
    renderMyBirds();
    renderShared();
    await loadEntries();
    renderBirdView();
  }

  // ------------------------------------------------------------------
  // Sidebar: my birds + shared
  // ------------------------------------------------------------------

  function makeBirdButton(bird) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bird-item" + (state.selectedBird && state.selectedBird.id === bird.id ? " active" : "");
    btn.dataset.id = bird.id;

    const name = document.createElement("span");
    name.className = "bird-name";
    name.textContent = bird.name;

    const weight = document.createElement("span");
    weight.className = "bird-weight";
    weight.textContent = bird.latestPre !== null && bird.latestPre !== undefined
      ? formatGrams(bird.latestPre)
      : "No records";

    btn.append(name, weight);
    btn.addEventListener("click", () => selectBird(bird));
    return btn;
  }

  function renderMyBirds() {
    els.myBirdList.innerHTML = "";
    state.myBirds.forEach((bird) => {
      const li = document.createElement("li");
      li.appendChild(makeBirdButton(bird));
      els.myBirdList.appendChild(li);
    });
  }

  function renderShared() {
    els.sharedList.innerHTML = "";
    if (!state.shared.length) {
      const p = document.createElement("p");
      p.className = "shared-empty";
      p.textContent = "Nothing shared with you yet. Open an invite link from another falconer to view their birds.";
      els.sharedList.appendChild(p);
      return;
    }

    state.shared.forEach((group) => {
      const wrap = document.createElement("div");
      wrap.className = "shared-group";

      const owner = document.createElement("div");
      owner.className = "shared-owner";

      const name = document.createElement("span");
      name.className = "shared-owner-name";
      name.textContent = group.owner.name;
      owner.appendChild(name);

      const badge = document.createElement("span");
      badge.className = "badge relation" + (group.relation === "shared" ? " shared-badge" : "");
      badge.textContent = group.relation === "apprentice" ? "Apprentice" : "Shared";
      owner.appendChild(badge);

      wrap.appendChild(owner);

      if (!group.birds.length) {
        const none = document.createElement("p");
        none.className = "shared-no-birds";
        none.textContent = "No birds yet.";
        wrap.appendChild(none);
      } else {
        const list = document.createElement("ul");
        list.className = "shared-birds";
        group.birds.forEach((bird) => {
          const li = document.createElement("li");
          li.appendChild(makeBirdButton(bird));
          list.appendChild(li);
        });
        wrap.appendChild(list);
      }
      els.sharedList.appendChild(wrap);
    });
  }

  // ------------------------------------------------------------------
  // Sidebar: sharing
  // ------------------------------------------------------------------

  function makeLinkRow(invite) {
    const url = inviteUrl(invite.token);
    const row = document.createElement("div");
    row.className = "link-row";

    const input = document.createElement("input");
    input.type = "text";
    input.readOnly = true;
    input.value = url;
    input.setAttribute("aria-label", "Invite link");
    input.addEventListener("focus", () => input.select());

    const actions = document.createElement("div");
    actions.className = "link-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn primary small";
    copyBtn.textContent = "Copy link";
    copyBtn.addEventListener("click", () => copyText(url, copyBtn));

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn ghost danger small";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => revokeInvite(invite));

    actions.append(copyBtn, cancelBtn);
    row.append(input, actions);
    return row;
  }

  function renderSharing() {
    const s = state.sharing;
    if (!s) return;

    if (s.sponsor) {
      els.sponsorNote.hidden = false;
      els.sponsorNote.textContent = `Your sponsor, ${s.sponsor.name}, can always view your birds and records. Apprentices must share with their sponsor.`;
    } else {
      els.sponsorNote.hidden = true;
      els.sponsorNote.textContent = "";
    }

    // People with access
    els.shareViewers.innerHTML = "";
    if (s.sponsor) {
      const row = document.createElement("div");
      row.className = "person-row person-fixed";
      row.innerHTML =
        `<span class="person-main"><span class="person-name">${escapeHtml(s.sponsor.name)}</span>` +
        `<span class="person-meta">Sponsor · always has access</span></span>`;
      els.shareViewers.appendChild(row);
    }
    s.viewers.forEach((viewer) => {
      const row = document.createElement("div");
      row.className = "person-row";
      const main = document.createElement("span");
      main.className = "person-main";
      const name = document.createElement("span");
      name.className = "person-name";
      name.textContent = viewer.name;
      const meta = document.createElement("span");
      meta.className = "person-meta";
      meta.textContent = viewer.email;
      main.append(name, meta);

      const revoke = document.createElement("button");
      revoke.type = "button";
      revoke.className = "btn ghost danger small";
      revoke.textContent = "Revoke";
      revoke.addEventListener("click", () => revokeShare(viewer));
      row.append(main, revoke);
      els.shareViewers.appendChild(row);
    });
    if (!s.sponsor && !s.viewers.length) {
      const p = document.createElement("p");
      p.className = "muted small-note";
      p.style.margin = "0";
      p.textContent = "No one else has access to your data.";
      els.shareViewers.appendChild(p);
    }

    // Pending share links
    els.shareLinks.innerHTML = "";
    s.pendingInvites.forEach((invite) => {
      els.shareLinks.appendChild(makeLinkRow(invite));
    });

    // Pending apprentice invites
    els.apprenticeLinks.innerHTML = "";
    s.apprenticeInvites.forEach((invite) => {
      els.apprenticeLinks.appendChild(makeLinkRow(invite));
    });
  }

  async function reloadSharing() {
    try {
      state.sharing = await api("/api/sharing");
      renderSharing();
    } catch (err) {
      window.alert(err.message);
    }
  }

  async function revokeInvite(invite) {
    if (!window.confirm("Cancel this invite link? Anyone who opens it will not get access.")) return;
    try {
      await api(`/api/invites/${invite.id}`, { method: "DELETE" });
      await reloadSharing();
    } catch (err) {
      window.alert(err.message);
    }
  }

  async function revokeShare(viewer) {
    if (!window.confirm(`Revoke access for ${viewer.name}? They will no longer see your birds.`)) return;
    try {
      await api(`/api/shares/${viewer.shareId}`, { method: "DELETE" });
      await reloadSharing();
    } catch (err) {
      window.alert(err.message);
    }
  }

  els.createShare.addEventListener("click", async () => {
    try {
      await api("/api/shares/invite", { method: "POST" });
      await reloadSharing();
    } catch (err) {
      window.alert(err.message);
    }
  });

  els.createApprenticeInvite.addEventListener("click", async () => {
    try {
      await api("/api/apprentice-invites", { method: "POST" });
      await reloadSharing();
    } catch (err) {
      window.alert(err.message);
    }
  });

  // ------------------------------------------------------------------
  // Bird form actions
  // ------------------------------------------------------------------

  els.birdForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    els.birdError.textContent = "";
    const name = els.birdName.value.trim();
    if (!name) {
      els.birdError.textContent = "The bird needs a name.";
      return;
    }
    try {
      const bird = await api("/api/birds", {
        method: "POST",
        body: JSON.stringify({
          name,
          species: els.birdSpecies.value.trim(),
          band: els.birdBand.value.trim(),
        }),
      });
      els.birdForm.reset();
      state.selectedBird = bird;
      await loadEntries();
      await refreshLists();
      els.birdName.focus();
    } catch (err) {
      els.birdError.textContent = err.message;
    }
  });


  // ------------------------------------------------------------------
  // Bird view
  // ------------------------------------------------------------------

  function renderBirdView() {
    const bird = state.selectedBird;
    if (!bird) {
      els.emptyState.hidden = false;
      els.birdView.hidden = true;
      if (!state.myBirds.length && !state.shared.length) {
        els.emptyTitle.textContent = "Add your first bird";
        els.emptyText.textContent = "Use the form on the left to add a bird. Then record weights and other biometrics for it.";
      } else {
        els.emptyTitle.textContent = "No bird selected";
        els.emptyText.textContent = "Pick a bird on the left to see its records.";
      }
      return;
    }

    const editable = bird.ownerId === state.user.id;
    els.emptyState.hidden = true;
    els.birdView.hidden = false;

    els.birdTitle.textContent = bird.name;
    const meta = [bird.species, bird.band ? `Band ${bird.band}` : ""].filter(Boolean);
    els.birdMeta.textContent = meta.length ? meta.join(" · ") : "No species or band recorded";

    els.readonlyBadge.hidden = editable;
    els.birdOwnerNote.hidden = editable;
    els.birdOwnerNote.textContent = editable
      ? ""
      : `${bird.ownerName}'s bird · you have view-only access`;
    els.addBirdDetails.hidden = !editable;
    els.entryPanel.hidden = !editable;
    els.importPanel.hidden = !editable;
    els.dangerPanel.hidden = !editable;
    if (editable) {
      els.importBirdName.textContent = bird.name;
      if (state.importForBirdId !== bird.id) {
        state.importForBirdId = bird.id;
        resetImportUI();
      }
    }

    els.daysInput.value = state.days;
    els.tableDays.textContent = state.days;

    renderStats();
    renderMetricSelect();
    renderChart();
    renderRecords();
  }

  function renderStats() {
    const entries = state.entries;
    if (!entries.length) {
      els.statLatest.textContent = "–";
      els.statLatestNote.textContent = "";
      els.statChange.textContent = "–";
      els.statChangeNote.textContent = "";
      els.statGain.textContent = "–";
      els.statGainNote.textContent = "";
      els.statFood.textContent = "–";
      els.statFoodNote.textContent = "";
      els.statChange.className = "stat-value";
      els.statGain.className = "stat-value";
      return;
    }

    const first = entries[0];
    const last = entries[entries.length - 1];

    els.statLatest.textContent = formatGrams(last.preWeight);
    els.statLatestNote.textContent = formatDay(last.day, false);

    const change = last.preWeight - first.preWeight;
    els.statChange.textContent = formatSigned(change);
    els.statChange.className = "stat-value " + (change > 0 ? "pos" : change < 0 ? "neg" : "");
    els.statChangeNote.textContent = entries.length > 1
      ? `${formatDay(first.day, false)} to ${formatDay(last.day, false)}`
      : "Only one record";

    const gain = last.postWeight - last.preWeight;
    els.statGain.textContent = formatSigned(gain);
    els.statGain.className = "stat-value " + (gain > 0 ? "pos" : gain < 0 ? "neg" : "");
    els.statGainNote.textContent = `Food ${formatGrams(last.foodWeight)} on ${formatDay(last.day, false)}`;

    const totalFood = entries.reduce((sum, e) => sum + e.foodWeight, 0);
    els.statFood.textContent = formatGrams(totalFood);
    els.statFoodNote.textContent = `${entries.length} record${entries.length === 1 ? "" : "s"}`;
  }

  function entriesBiometricNames() {
    const seen = new Map();
    state.entries.forEach((e) => {
      (e.biometrics || []).forEach((b) => {
        const key = b.name.toLowerCase();
        if (!seen.has(key)) seen.set(key, b.name);
      });
    });
    return Array.from(seen.values());
  }

  function renderMetricSelect() {
    const options = [
      { value: "preWeight", label: "Weight before feed (g)" },
      { value: "postWeight", label: "Weight after feed (g)" },
      { value: "foodWeight", label: "Food weight (g)" },
    ];
    entriesBiometricNames().forEach((name) => {
      options.push({ value: `bio:${name}`, label: name });
    });

    let selected = options.find((o) => o.value.toLowerCase() === state.metric.toLowerCase());
    if (!selected) {
      selected = options[0];
    }
    state.metric = selected.value;

    els.metricSelect.innerHTML = "";
    options.forEach((opt) => {
      const el = document.createElement("option");
      el.value = opt.value;
      el.textContent = opt.label;
      if (opt.value === selected.value) el.selected = true;
      els.metricSelect.appendChild(el);
    });
  }

  function metricValue(entry, metric) {
    if (metric.startsWith("bio:")) {
      const name = metric.slice(4).toLowerCase();
      const match = (entry.biometrics || []).find((b) => b.name.toLowerCase() === name);
      return match ? match.value : null;
    }
    return entry[metric];
  }

  function metricUnit(metric) {
    if (!metric.startsWith("bio:")) return "g";
    const name = metric.slice(4).toLowerCase();
    for (const e of state.entries) {
      const match = (e.biometrics || []).find((b) => b.name.toLowerCase() === name);
      if (match) return match.unit || "";
    }
    return "";
  }

  function metricColor(metric) {
    if (metric === "preWeight") return COLORS.pre;
    if (metric === "postWeight") return COLORS.post;
    if (metric === "foodWeight") return COLORS.food;
    return COLORS.bio;
  }

  function metricLabel(metric) {
    if (metric === "preWeight") return "Weight before feed";
    if (metric === "postWeight") return "Weight after feed";
    if (metric === "foodWeight") return "Food weight";
    return metric.slice(4);
  }

  function niceStep(range, targetTicks) {
    const rough = range / Math.max(1, targetTicks);
    const power = Math.pow(10, Math.floor(Math.log10(rough)));
    const fraction = rough / power;
    let nice;
    if (fraction <= 1) nice = 1;
    else if (fraction <= 2) nice = 2;
    else if (fraction <= 2.5) nice = 2.5;
    else if (fraction <= 5) nice = 5;
    else nice = 10;
    return nice * power;
  }

  function renderChart() {
    const svg = els.chart;
    svg.innerHTML = "";
    hideTooltip();

    const metric = state.metric;
    const unit = metricUnit(metric);
    const entries = state.entries.filter((e) => {
      const v = metricValue(e, metric);
      return v !== null && v !== undefined;
    });

    if (!entries.length) {
      svg.style.display = "none";
      els.chartEmpty.hidden = false;
      els.chartEmptyText.textContent = state.entries.length
        ? `No values for "${metricLabel(metric)}" in the last ${state.days} days.`
        : `No records in the last ${state.days} days.`;
      return;
    }
    svg.style.display = "block";
    els.chartEmpty.hidden = true;

    const color = metricColor(metric);
    const W = 760;
    const H = 330;
    const pad = { top: 18, right: 18, bottom: 42, left: 62 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");

    const DAY_MS = 86400000;
    const today = parseDay(todayString()).getTime();
    const start = parseDay(windowStartString(state.days)).getTime();

    // Spread multiple records on the same day across that day.
    const byDay = new Map();
    entries.forEach((entry) => {
      if (!byDay.has(entry.day)) byDay.set(entry.day, []);
      byDay.get(entry.day).push(entry);
    });
    const points = entries.map((entry) => {
      const siblings = byDay.get(entry.day);
      const idx = siblings.indexOf(entry);
      const fraction = (idx + 1) / (siblings.length + 1);
      const xTime = parseDay(entry.day).getTime() + (fraction - 0.5) * DAY_MS;
      return { entry, xTime, value: metricValue(entry, metric) };
    });

    const xMin = start;
    const xMax = today + DAY_MS;
    const xOf = (t) => pad.left + ((t - xMin) / (xMax - xMin)) * plotW;

    let minVal = Infinity;
    let maxVal = -Infinity;
    points.forEach((p) => {
      minVal = Math.min(minVal, p.value);
      maxVal = Math.max(maxVal, p.value);
    });
    const span = maxVal - minVal;
    if (span < (unit === "g" ? 10 : 1)) {
      const bump = unit === "g" ? 5 : 0.5;
      minVal -= bump;
      maxVal += bump;
    }
    const valPad = (maxVal - minVal) * 0.12;
    minVal -= valPad;
    maxVal += valPad;
    const step = niceStep(maxVal - minVal, 5);
    const yMin = Math.floor(minVal / step) * step;
    const yMax = Math.ceil(maxVal / step) * step;
    const yOf = (v) => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    const NS = "http://www.w3.org/2000/svg";
    const make = (tag, attrs, text) => {
      const node = document.createElementNS(NS, tag);
      Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
      if (text !== undefined) node.textContent = text;
      return node;
    };

    // Y grid and labels
    const tickCount = Math.round((yMax - yMin) / step);
    for (let i = 0; i <= tickCount; i++) {
      const value = yMin + i * step;
      const y = yOf(value);
      svg.appendChild(make("line", {
        x1: pad.left, x2: W - pad.right, y1: y, y2: y,
        stroke: COLORS.grid, "stroke-width": 1,
      }));
      const labelValue = Math.round(value * 1000) / 1000;
      svg.appendChild(make("text", {
        x: pad.left - 10, y: y + 4, "text-anchor": "end",
        "font-size": 12, fill: COLORS.text,
      }, trimNumber(labelValue)));
    }
    svg.appendChild(make("text", {
      x: 15, y: pad.top + plotH / 2,
      transform: `rotate(-90 15 ${pad.top + plotH / 2})`,
      "text-anchor": "middle", "font-size": 11, fill: COLORS.text,
      "letter-spacing": "0.04em",
    }, `${metricLabel(metric)}${unit ? ` (${unit})` : ""}`.toUpperCase()));

    // X ticks
    const dayCount = state.days;
    let dayStep = Math.ceil(dayCount / 6);
    dayStep = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 120, 180].find((s) => s >= dayStep) || dayStep;
    const tickTimes = [];
    for (let offset = 0; offset < dayCount; offset += dayStep) {
      tickTimes.push(start + offset * DAY_MS);
    }
    if (tickTimes[tickTimes.length - 1] !== today) tickTimes.push(today);

    tickTimes.forEach((t) => {
      const x = xOf(t + DAY_MS / 2);
      svg.appendChild(make("line", {
        x1: x, x2: x, y1: pad.top, y2: pad.top + plotH,
        stroke: COLORS.grid, "stroke-width": 1, "stroke-dasharray": "2 4",
      }));
      svg.appendChild(make("text", {
        x, y: H - 16, "text-anchor": "middle", "font-size": 11.5, fill: COLORS.text,
      }, formatDay(localDateString(new Date(t)), false)));
    });

    // Axis line
    svg.appendChild(make("line", {
      x1: pad.left, x2: W - pad.right, y1: pad.top + plotH, y2: pad.top + plotH,
      stroke: COLORS.axis, "stroke-width": 1,
    }));

    // Line
    const path = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(p.xTime).toFixed(2)} ${yOf(p.value).toFixed(2)}`)
      .join(" ");
    svg.appendChild(make("path", {
      d: path, fill: "none", stroke: color,
      "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round",
    }));

    // Markers and hover areas
    points.forEach((p) => {
      const cx = xOf(p.xTime);
      const cy = yOf(p.value);
      svg.appendChild(make("circle", {
        cx, cy, r: 4.2, fill: "#fff", stroke: color, "stroke-width": 2.2,
      }));
      const hit = make("circle", { cx, cy, r: 14, fill: "transparent", style: "cursor: pointer" });
      hit.addEventListener("pointerenter", () => showTooltip(p, cx, cy));
      hit.addEventListener("pointermove", () => showTooltip(p, cx, cy));
      hit.addEventListener("pointerleave", hideTooltip);
      hit.addEventListener("click", () => showTooltip(p, cx, cy));
      svg.appendChild(hit);
    });
  }

  function showTooltip(point, cx, cy) {
    const e = point.entry;
    const gain = e.postWeight - e.preWeight;
    const lines = [
      `Before feed: ${formatGrams(e.preWeight)}`,
      `Food weight: ${formatGrams(e.foodWeight)}`,
      `After feed: ${formatGrams(e.postWeight)}`,
      `Gain / loss: ${formatSigned(gain)}`,
    ];
    (e.biometrics || []).forEach((b) => {
      lines.push(`${escapeHtml(b.name)}: ${escapeHtml(formatMetric(b.value, b.unit))}`);
    });

    els.tooltip.innerHTML =
      `<strong>${escapeHtml(formatDay(e.day, true))}</strong>` +
      lines.join("<br>") +
      (e.notes ? `<br><em>${escapeHtml(e.notes)}</em>` : "");

    const svgRect = els.chart.getBoundingClientRect();
    const wrapRect = els.chartWrap.getBoundingClientRect();
    const vb = els.chart.viewBox.baseVal;
    const scaleX = svgRect.width / vb.width;
    const scaleY = svgRect.height / vb.height;
    const px = svgRect.left - wrapRect.left + cx * scaleX;
    const py = svgRect.top - wrapRect.top + cy * scaleY;

    els.tooltip.hidden = false;
    const tipW = els.tooltip.offsetWidth;
    const half = tipW / 2;
    const clampedX = Math.min(Math.max(px, half + 4), wrapRect.width - half - 4);
    els.tooltip.style.left = `${clampedX}px`;
    els.tooltip.style.top = `${py}px`;
  }

  function hideTooltip() {
    els.tooltip.hidden = true;
  }

  function renderRecords() {
    const entries = state.entries;
    const editable = state.selectedBird && state.selectedBird.ownerId === state.user.id;
    els.recordsBody.innerHTML = "";
    els.recordsEmpty.hidden = entries.length > 0;
    els.deleteHead.hidden = !editable;

    entries.slice().reverse().forEach((e) => {
      const gain = e.postWeight - e.preWeight;
      const tr = document.createElement("tr");

      const day = document.createElement("td");
      day.className = "date-cell";
      day.textContent = formatDay(e.day, true);

      const pre = document.createElement("td");
      pre.className = "num";
      pre.textContent = formatGrams(e.preWeight);

      const food = document.createElement("td");
      food.className = "num";
      food.textContent = formatGrams(e.foodWeight);

      const post = document.createElement("td");
      post.className = "num";
      post.textContent = formatGrams(e.postWeight);

      const gainCell = document.createElement("td");
      gainCell.className = "num gain " + (gain > 0 ? "pos" : gain < 0 ? "neg" : "");
      gainCell.textContent = formatSigned(gain);

      const bioCell = document.createElement("td");
      bioCell.className = "bio-cell";
      bioCell.textContent = (e.biometrics || []).length
        ? e.biometrics.map((b) => `${b.name}: ${formatMetric(b.value, b.unit)}`).join("; ")
        : "–";

      const notes = document.createElement("td");
      notes.className = "notes-cell";
      notes.textContent = e.notes || "–";

      tr.append(day, pre, food, post, gainCell, bioCell, notes);

      if (editable) {
        const actions = document.createElement("td");
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn ghost danger small";
        del.textContent = "Delete";
        del.addEventListener("click", () => removeEntry(e));
        actions.appendChild(del);
        tr.appendChild(actions);
      }
      els.recordsBody.appendChild(tr);
    });
  }

  async function removeEntry(entry) {
    if (!window.confirm(`Delete the record from ${formatDay(entry.day, true)}?`)) return;
    try {
      await api(`/api/weighings/${entry.id}`, { method: "DELETE" });
      await loadEntries();
      await refreshLists();
    } catch (err) {
      window.alert(err.message);
    }
  }

  // ------------------------------------------------------------------
  // Biometrics input rows
  // ------------------------------------------------------------------

  function renderBioDatalist() {
    els.bioNames.innerHTML = "";
    state.biometricNames.forEach((b) => {
      const opt = document.createElement("option");
      opt.value = b.name;
      els.bioNames.appendChild(opt);
    });
  }

  function addBioRow() {
    const row = document.createElement("div");
    row.className = "bio-row";
    row.innerHTML =
      `<label>Biometric<input type="text" class="bio-name" list="bio-names" maxlength="80" placeholder="e.g. Wing chord"></label>` +
      `<label>Value<input type="number" class="bio-value" step="any" min="0" placeholder="e.g. 215"></label>` +
      `<label>Unit<input type="text" class="bio-unit" maxlength="20" placeholder="mm"></label>` +
      `<button type="button" class="btn ghost danger small bio-remove" aria-label="Remove biometric">Remove</button>`;
    row.querySelector(".bio-remove").addEventListener("click", () => row.remove());
    els.bioRows.appendChild(row);
    const nameInput = row.querySelector(".bio-name");
    if (nameInput) nameInput.focus();
    return row;
  }

  els.addBio.addEventListener("click", () => addBioRow());

  // ------------------------------------------------------------------
  // Entry form
  // ------------------------------------------------------------------

  els.entryForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    els.entryError.textContent = "";
    const bird = state.selectedBird;
    if (!bird) return;

    // All number checks and rounding happen here in the browser.
    let payload;
    try {
      const day = els.entryDay.value;
      if (!day) throw new Error("Pick a date for the record.");
      const pre = roundTo(readNumber(els.entryPre.value, "Weight before feed", 0), 2);
      const food = roundTo(readNumber(els.entryFood.value, "Food weight", 0, true), 2);
      const post = roundTo(readNumber(els.entryPost.value, "Weight after feed", 0), 2);

      const biometrics = [];
      const seen = new Set();
      for (const row of els.bioRows.querySelectorAll(".bio-row")) {
        const name = row.querySelector(".bio-name").value.trim();
        const valueText = row.querySelector(".bio-value").value.trim();
        const unit = row.querySelector(".bio-unit").value.trim();
        if (!name && !valueText && !unit) continue;
        if (!name) throw new Error("Give each biometric a name.");
        if (name.length > 80) throw new Error("Biometric names must be 80 characters or fewer.");
        if (seen.has(name.toLowerCase())) throw new Error(`Biometric "${name}" is listed more than once.`);
        seen.add(name.toLowerCase());
        const value = roundTo(readNumber(valueText, `Value for ${name}`, 0, true, 1000000), 3);
        if (unit.length > 20) throw new Error("Biometric units must be 20 characters or fewer.");
        biometrics.push({ name, value, unit });
      }

      payload = {
        day,
        preWeight: pre,
        foodWeight: food,
        postWeight: post,
        notes: els.entryNotes.value.trim(),
        biometrics,
      };
    } catch (err) {
      els.entryError.textContent = err.message;
      return;
    }

    try {
      await api(`/api/birds/${bird.id}/weighings`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      els.entryPre.value = "";
      els.entryFood.value = "";
      els.entryPost.value = "";
      els.entryNotes.value = "";
      els.bioRows.innerHTML = "";
      els.entryPre.focus();
      try {
        state.biometricNames = await api("/api/biometric-names");
        renderBioDatalist();
      } catch (_e) {
        /* ignore */
      }
      await loadEntries();
      await refreshLists();
    } catch (err) {
      els.entryError.textContent = err.message;
    }
  });

  // ------------------------------------------------------------------
  // Client-side number helpers (all math runs in the browser)
  // ------------------------------------------------------------------

  function roundTo(value, places) {
    const factor = Math.pow(10, places);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function readNumber(raw, label, minimum, allowEqual, maximum) {
    const text = String(raw === null || raw === undefined ? "" : raw).trim();
    if (text === "") throw new Error(`${label} is required.`);
    const number = Number(text);
    if (!Number.isFinite(number)) throw new Error(`${label} must be a number.`);
    if (allowEqual ? number < minimum : number <= minimum) {
      throw new Error(`${label} must be ${allowEqual ? "at least" : "more than"} ${minimum}.`);
    }
    if (maximum !== undefined && number > maximum) throw new Error(`${label} is too large.`);
    return number;
  }

  // ------------------------------------------------------------------
  // CSV and spreadsheet helpers (client side)
  // ------------------------------------------------------------------

  function csvCell(value) {
    const s = value === null || value === undefined ? "" : String(value);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function csvLine(values) {
    return values.map(csvCell).join(",");
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function safeFileName(name) {
    return String(name).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "bird";
  }

  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/).find((line) => line.trim().length) || "";
    let best = ",";
    let bestCount = -1;
    for (const delim of [",", ";", "\t"]) {
      let count = 0;
      let inQuotes = false;
      for (const ch of firstLine) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count += 1;
      }
      if (count > bestCount) {
        bestCount = count;
        best = delim;
      }
    }
    return best;
  }

  function parseCsv(text) {
    const source = text.replace(/^\uFEFF/, "");
    const delim = detectDelimiter(source);
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (inQuotes) {
        if (ch === '"') {
          if (source[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(field);
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[i + 1] === "\n") i += 1;
        row.push(field);
        field = "";
        rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.map((r) => r.map((cell) => String(cell).trim()));
  }

  async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function unzip(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const u8 = new Uint8Array(arrayBuffer);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("This file is not a valid .xlsx workbook.");
    const count = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true);
    if (offset === 0xffffffff) throw new Error("This workbook is too large to read here. Save it as CSV instead.");
    const decoder = new TextDecoder("utf-8");
    const files = {};
    for (let n = 0; n < count; n++) {
      if (offset + 46 > u8.length || view.getUint32(offset, true) !== 0x02014b50) break;
      const method = view.getUint16(offset + 10, true);
      const compSize = view.getUint32(offset + 20, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = decoder.decode(u8.subarray(offset + 46, offset + 46 + nameLen));
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const compressed = u8.subarray(dataStart, dataStart + compSize);
      let data;
      if (method === 0) {
        data = compressed.slice();
      } else if (method === 8) {
        data = await inflateRaw(compressed);
      } else {
        throw new Error("This workbook uses a compression type the app cannot read. Save it as CSV instead.");
      }
      files[name] = data;
      offset += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  function excelSerialToDay(serial) {
    if (!Number.isFinite(serial)) return null;
    const ms = Math.round((serial - 25569) * 86400000);
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  }

  function parseFlexibleDate(text) {
    const t = String(text).trim();
    const m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return `${String(y).padStart(4, "0")}-${pad(mo)}-${pad(d)}`;
  }

  async function parseXlsx(arrayBuffer) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("This browser cannot read .xlsx files. Save the spreadsheet as CSV and import that instead.");
    }
    const files = await unzip(arrayBuffer);
    const decoder = new TextDecoder("utf-8");
    const decode = (name) => (files[name] ? decoder.decode(files[name]) : null);
    const parser = new DOMParser();

    const shared = [];
    const sharedXml = decode("xl/sharedStrings.xml");
    if (sharedXml) {
      const doc = parser.parseFromString(sharedXml, "application/xml");
      Array.from(doc.getElementsByTagName("si")).forEach((si) => {
        shared.push(Array.from(si.getElementsByTagName("t")).map((t) => t.textContent).join(""));
      });
    }

    let sheetPath = null;
    const wbXml = decode("xl/workbook.xml");
    const relsXml = decode("xl/_rels/workbook.xml.rels");
    if (wbXml && relsXml) {
      const wbDoc = parser.parseFromString(wbXml, "application/xml");
      const relDoc = parser.parseFromString(relsXml, "application/xml");
      const sheet = wbDoc.getElementsByTagName("sheet")[0];
      if (sheet) {
        const rid = sheet.getAttribute("r:id") || sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
        const rel = Array.from(relDoc.getElementsByTagName("Relationship")).find((r) => r.getAttribute("Id") === rid);
        if (rel) {
          const target = rel.getAttribute("Target") || "";
          sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
        }
      }
    }
    if (!sheetPath || !files[sheetPath]) sheetPath = "xl/worksheets/sheet1.xml";
    const sheetXml = decode(sheetPath);
    if (!sheetXml) throw new Error("The workbook has no worksheet to read.");

    const sheetDoc = parser.parseFromString(sheetXml, "application/xml");
    const rows = [];
    Array.from(sheetDoc.getElementsByTagName("row")).forEach((rowEl) => {
      const cells = [];
      let colCursor = 0;
      Array.from(rowEl.getElementsByTagName("c")).forEach((c) => {
        const ref = c.getAttribute("r") || "";
        const letters = ref.replace(/[0-9]/g, "");
        let col = colCursor;
        if (letters) {
          col = 0;
          for (const ch of letters) col = col * 26 + (ch.charCodeAt(0) - 64);
          col -= 1;
        }
        colCursor = col + 1;
        const type = c.getAttribute("t") || "n";
        const vEl = c.getElementsByTagName("v")[0];
        let text = "";
        let numeric = false;
        if (type === "s") {
          if (vEl) text = shared[parseInt(vEl.textContent, 10)] || "";
        } else if (type === "inlineStr") {
          text = Array.from(c.getElementsByTagName("t")).map((t) => t.textContent).join("");
        } else if (type === "b") {
          text = vEl && vEl.textContent === "1" ? "TRUE" : "FALSE";
        } else if (type === "str" || type === "e") {
          text = vEl ? vEl.textContent : "";
        } else {
          text = vEl ? vEl.textContent : "";
          numeric = text.trim() !== "" && Number.isFinite(Number(text));
        }
        while (cells.length < col) cells.push({ text: "", numeric: false });
        cells[col] = { text: String(text).trim(), numeric };
      });
      rows.push(cells);
    });
    return rows;
  }

  const HEADER_ALIASES = {
    date: "date",
    day: "date",
    weight_before_feed: "pre",
    weight_before: "pre",
    pre_weight: "pre",
    before_feed: "pre",
    weight_before_being_fed: "pre",
    before_feed_weight: "pre",
    food_weight: "food",
    food: "food",
    amount_fed: "food",
    food_fed: "food",
    fed: "food",
    weight_after_feed: "post",
    weight_after: "post",
    post_weight: "post",
    after_feed: "post",
    weight_after_being_fed: "post",
    after_feed_weight: "post",
    notes: "notes",
    note: "notes",
  };

  const REQUIRED_LABELS = {
    date: "date",
    pre: "weight_before_feed",
    food: "food_weight",
    post: "weight_after_feed",
  };

  function normalizeImportRows(rawRows) {
    const nonEmpty = rawRows.filter((r) => r && r.some((c) => c && String(c.text).trim() !== ""));
    if (!nonEmpty.length) throw new Error("The file is empty.");

    const headerRow = nonEmpty[0];
    const used = {};
    const bioCols = [];
    const seenBio = new Set();

    headerRow.forEach((cell, i) => {
      const header = cell ? String(cell.text).trim() : "";
      if (!header) return;
      const key = header.toLowerCase().replace(/\s+/g, "_");
      const alias = HEADER_ALIASES[key];
      if (alias) {
        if (used[alias] !== undefined) throw new Error(`The column "${header}" appears more than once.`);
        used[alias] = i;
        return;
      }
      let name = header;
      let unit = "";
      const match = header.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
      if (match && match[1].trim()) {
        name = match[1].trim();
        unit = match[2].trim();
      }
      const lower = name.toLowerCase();
      if (seenBio.has(lower)) throw new Error(`The biometric column "${name}" appears more than once.`);
      seenBio.add(lower);
      bioCols.push({ i, name, unit });
    });

    const missing = ["date", "pre", "food", "post"].filter((k) => used[k] === undefined);
    if (missing.length) {
      throw new Error(`Missing required column(s): ${missing.map((k) => REQUIRED_LABELS[k]).join(", ")}. Check the format guide above.`);
    }

    const records = [];
    const errors = [];

    for (let r = 1; r < nonEmpty.length; r++) {
      const row = nonEmpty[r];
      const rowNumber = r + 1;
      const cell = (i) => row[i] || { text: "", numeric: false };
      const textAt = (i) => String(cell(i).text).trim();
      const problems = [];

      // Date
      let day = null;
      const dateCell = cell(used.date);
      const dateText = String(dateCell.text).trim();
      if (!dateText) {
        problems.push("date is empty");
      } else if (dateCell.numeric) {
        day = excelSerialToDay(Number(dateText));
        if (!day) problems.push(`date "${dateText}" is not a valid date`);
      } else {
        day = parseFlexibleDate(dateText);
        if (!day) problems.push(`date "${dateText}" must be YYYY-MM-DD`);
      }

      const readImportNumber = (idx, label, minimum, allowEqual) => {
        const text = textAt(idx);
        if (text === "") {
          problems.push(`${label} is empty`);
          return null;
        }
        const number = Number(text);
        if (!Number.isFinite(number)) {
          problems.push(`${label} "${text}" is not a number`);
          return null;
        }
        if (allowEqual ? number < minimum : number <= minimum) {
          problems.push(`${label} must be ${allowEqual ? "at least" : "more than"} ${minimum}`);
          return null;
        }
        if (number > 100000) {
          problems.push(`${label} is too large`);
          return null;
        }
        return roundTo(number, 2);
      };

      const pre = readImportNumber(used.pre, "weight_before_feed", 0, false);
      const food = readImportNumber(used.food, "food_weight", 0, true);
      const post = readImportNumber(used.post, "weight_after_feed", 0, false);
      const notes = used.notes !== undefined ? textAt(used.notes).slice(0, 500) : "";

      const biometrics = [];
      bioCols.forEach((bc) => {
        const text = textAt(bc.i);
        if (text === "") return;
        const number = Number(text);
        if (!Number.isFinite(number) || number < 0) {
          problems.push(`${bc.name} "${text}" is not a valid number`);
          return;
        }
        if (number > 1000000) {
          problems.push(`${bc.name} value is too large`);
          return;
        }
        biometrics.push({ name: bc.name.slice(0, 80), value: roundTo(number, 3), unit: bc.unit.slice(0, 20) });
      });

      if (problems.length) {
        errors.push(`Row ${rowNumber}: ${problems.join("; ")}.`);
      } else {
        records.push({ day, preWeight: pre, foodWeight: food, postWeight: post, notes, biometrics });
      }
    }

    return { records, errors, totalRows: nonEmpty.length - 1 };
  }

  function buildRecordsCsv(entries) {
    const bioCols = [];
    const seen = new Set();
    entries.forEach((entry) => {
      (entry.biometrics || []).forEach((b) => {
        const key = b.name.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          bioCols.push({ key, header: b.unit ? `${b.name} (${b.unit})` : b.name });
        }
      });
    });
    const lines = [];
    lines.push(csvLine(["date", "weight_before_feed", "food_weight", "weight_after_feed", "notes", ...bioCols.map((c) => c.header)]));
    entries.forEach((entry) => {
      const row = [entry.day, trimNumber(entry.preWeight), trimNumber(entry.foodWeight), trimNumber(entry.postWeight), entry.notes || ""];
      bioCols.forEach((col) => {
        const match = (entry.biometrics || []).find((b) => b.name.toLowerCase() === col.key);
        row.push(match ? trimNumber(match.value) : "");
      });
      lines.push(csvLine(row));
    });
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function resetImportUI() {
    state.importResult = null;
    els.importFile.value = "";
    els.importError.textContent = "";
    els.importPreview.hidden = true;
    els.importSummary.textContent = "";
    els.importErrors.hidden = true;
    els.importErrors.innerHTML = "";
    els.importPreviewBody.innerHTML = "";
    els.importRun.disabled = false;
    els.importRun.textContent = "Import records";
    els.importStatus.hidden = true;
    els.importStatus.textContent = "";
  }

  function showImportPreview(result, fileName) {
    const valid = result.records.length;
    const total = result.totalRows;
    const bad = result.errors.length;
    els.importPreview.hidden = false;
    els.importErrors.innerHTML = "";
    els.importErrors.hidden = bad === 0;
    els.importPreviewBody.innerHTML = "";

    if (!total) {
      els.importSummary.textContent = `${fileName} has a header row but no data rows.`;
      els.importRun.disabled = true;
      els.importRun.textContent = "Nothing to import";
      return;
    }

    let summary = `${valid} of ${total} data row${total === 1 ? "" : "s"} ready to import.`;
    if (bad) summary += ` ${bad} row${bad === 1 ? "" : "s"} will be skipped.`;
    els.importSummary.textContent = summary;

    result.errors.slice(0, 12).forEach((msg) => {
      const li = document.createElement("li");
      li.textContent = msg;
      els.importErrors.appendChild(li);
    });
    if (bad > 12) {
      const li = document.createElement("li");
      li.textContent = `...and ${bad - 12} more row${bad - 12 === 1 ? "" : "s"} with problems.`;
      els.importErrors.appendChild(li);
    }

    result.records.slice(0, 5).forEach((r) => {
      const tr = document.createElement("tr");
      const cells = [
        formatDay(r.day, true),
        formatGrams(r.preWeight),
        formatGrams(r.foodWeight),
        formatGrams(r.postWeight),
        r.biometrics.length ? r.biometrics.map((b) => `${b.name}: ${formatMetric(b.value, b.unit)}`).join("; ") : "–",
        r.notes || "–",
      ];
      cells.forEach((text, i) => {
        const td = document.createElement("td");
        if (i >= 1 && i <= 3) td.className = "num";
        td.textContent = text;
        tr.appendChild(td);
      });
      els.importPreviewBody.appendChild(tr);
    });

    els.importRun.disabled = valid === 0;
    els.importRun.textContent = valid ? `Import ${valid} record${valid === 1 ? "" : "s"}` : "Nothing to import";
  }

  async function handleImportFile() {
    if (!state.selectedBird) return;
    state.importResult = null;
    els.importError.textContent = "";
    els.importPreview.hidden = true;
    els.importErrors.hidden = true;
    els.importErrors.innerHTML = "";
    els.importPreviewBody.innerHTML = "";
    els.importStatus.hidden = true;
    els.importRun.disabled = true;

    const file = els.importFile.files && els.importFile.files[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    try {
      let rawRows;
      if (lower.endsWith(".xlsx")) {
        const buffer = await file.arrayBuffer();
        rawRows = await parseXlsx(buffer);
      } else if (lower.endsWith(".csv")) {
        const text = await file.text();
        rawRows = parseCsv(text).map((row) => row.map((cellText) => ({ text: cellText, numeric: false })));
      } else {
        throw new Error("Use a .csv or .xlsx file.");
      }
      const result = normalizeImportRows(rawRows);
      state.importResult = result;
      showImportPreview(result, file.name);
    } catch (err) {
      els.importPreview.hidden = true;
      els.importError.textContent = err.message;
    }
  }

  async function runImport() {
    const bird = state.selectedBird;
    if (!bird || !state.importResult || !state.importResult.records.length) return;
    els.importRun.disabled = true;
    els.importError.textContent = "";
    const records = state.importResult.records;
    const skipped = state.importResult.errors.length;
    try {
      const res = await api(`/api/birds/${bird.id}/weighings/bulk`, {
        method: "POST",
        body: JSON.stringify({ records }),
      });
      let message = `Imported ${res.imported} record${res.imported === 1 ? "" : "s"}`;
      if (skipped) message += ` and skipped ${skipped} row${skipped === 1 ? "" : "s"} with problems`;
      message += ".";
      resetImportUI();
      els.importStatus.hidden = false;
      els.importStatus.textContent = message;
      try {
        state.biometricNames = await api("/api/biometric-names");
        renderBioDatalist();
      } catch (_e) {
        /* ignore */
      }
      await loadEntries();
      await refreshLists();
    } catch (err) {
      els.importError.textContent = err.message;
      els.importRun.disabled = false;
    }
  }

  async function exportCsv() {
    const bird = state.selectedBird;
    if (!bird) return;
    try {
      const entries = await api(`/api/birds/${bird.id}/weighings`);
      if (!entries.length) {
        window.alert(`${bird.name} has no records to export yet.`);
        return;
      }
      const csv = buildRecordsCsv(entries);
      downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${safeFileName(bird.name)}-records.csv`);
    } catch (err) {
      window.alert(err.message);
    }
  }

  function downloadTemplate() {
    const today = todayString();
    const yesterday = localDateString(new Date(Date.now() - 86400000));
    const rows = [
      ["date", "weight_before_feed", "food_weight", "weight_after_feed", "notes", "Wing chord (mm)"],
      [yesterday, "610", "70", "680", "quail", "215"],
      [today, "615", "68", "678", "", "216"],
    ];
    const csv = "\uFEFF" + rows.map(csvLine).join("\r\n") + "\r\n";
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "falconry-import-template.csv");
  }

  function archiveBird() {
    const bird = state.selectedBird;
    if (!bird) return;
    const a = document.createElement("a");
    a.href = `/api/birds/${bird.id}/archive.zip`;
    a.download = `${safeFileName(bird.name)}-archive.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ------------------------------------------------------------------
  // Delete and purge
  // ------------------------------------------------------------------

  async function clearRecords() {
    const bird = state.selectedBird;
    if (!bird) return;
    if (!window.confirm(`Delete all records for ${bird.name}? This cannot be undone.`)) return;
    try {
      await api(`/api/birds/${bird.id}/weighings`, { method: "DELETE" });
      resetImportUI();
      await loadEntries();
      await refreshLists();
    } catch (err) {
      window.alert(err.message);
    }
  }

  function openPurgeModal() {
    const bird = state.selectedBird;
    if (!bird) return;
    els.purgeBirdName.textContent = bird.name;
    els.purgeInput.value = "";
    els.purgeError.textContent = "";
    els.purgeConfirm.disabled = true;
    els.purgeModal.hidden = false;
    els.purgeInput.focus();
  }

  function closePurgeModal() {
    els.purgeModal.hidden = true;
  }

  async function purgeBird() {
    const bird = state.selectedBird;
    if (!bird) return;
    if (els.purgeInput.value.trim() !== bird.name) {
      els.purgeError.textContent = "Type the bird's name exactly to confirm.";
      return;
    }
    els.purgeConfirm.disabled = true;
    try {
      await api(`/api/birds/${bird.id}`, { method: "DELETE" });
      closePurgeModal();
      state.selectedBird = null;
      resetImportUI();
      await refreshLists();
    } catch (err) {
      els.purgeError.textContent = err.message;
      els.purgeConfirm.disabled = false;
    }
  }

  els.exportCsv.addEventListener("click", exportCsv);
  els.archiveZip.addEventListener("click", archiveBird);
  els.importFile.addEventListener("change", handleImportFile);
  els.downloadTemplate.addEventListener("click", downloadTemplate);
  els.importRun.addEventListener("click", runImport);
  els.clearRecords.addEventListener("click", clearRecords);
  els.purgeBird.addEventListener("click", openPurgeModal);
  els.purgeCancel.addEventListener("click", closePurgeModal);
  els.purgeInput.addEventListener("input", () => {
    const bird = state.selectedBird;
    els.purgeConfirm.disabled = !bird || els.purgeInput.value.trim() !== bird.name;
  });
  els.purgeInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !els.purgeConfirm.disabled) purgeBird();
  });
  els.purgeConfirm.addEventListener("click", purgeBird);
  els.purgeModal.addEventListener("click", (ev) => {
    if (ev.target === els.purgeModal) closePurgeModal();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !els.purgeModal.hidden) closePurgeModal();
  });

  // ------------------------------------------------------------------
  // Chart controls
  // ------------------------------------------------------------------

  els.daysInput.addEventListener("change", async () => {
    let value = Math.round(Number(els.daysInput.value));
    if (!Number.isFinite(value) || value < 1) value = 1;
    if (value > 365) value = 365;
    state.days = value;
    els.daysInput.value = value;
    localStorage.setItem(DAYS_KEY, String(value));
    await loadEntries();
    renderBirdView();
  });

  els.metricSelect.addEventListener("change", () => {
    state.metric = els.metricSelect.value;
    localStorage.setItem(METRIC_KEY, state.metric);
    renderChart();
  });

  window.addEventListener("resize", () => {
    if (state.selectedBird && state.entries.length) renderChart();
  });

  // ------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------

  async function boot() {
    const inviteToken = inviteTokenFromPath();
    try {
      state.user = await api("/api/auth/me");
    } catch (_e) {
      state.user = null;
    }

    if (!state.user) {
      await showAuth(inviteToken);
      return;
    }
    if (inviteToken) {
      await finishAuth();
      return;
    }
    await enterApp();
  }

  boot();
})();
