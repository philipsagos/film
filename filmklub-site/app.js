// Filmklub – vanilla JS, ingen build-step
// Data flow:
// - data.json (seed) ligger ved siden af filerne
// - første gang bruger vi seed og gemmer i localStorage
// - derefter er localStorage 'source of truth'

const LS_KEY = "filmklub:data:v1";
const LOGIN_KEY = "filmklub:login:v1";
const LOGIN_PASSWORD = "film"; // Simple password for demo

let state = {
  criteriaByGenre: {},
  films: [],
  createdAt: null,
  isLoggedIn: false,
};

const el = (id) => document.getElementById(id);

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(2).replace(/\.00$/, "") : "–");

function uid() {
  return "f_" + Math.random().toString(16).slice(2) + "_" + Date.now().toString(16);
}

// Simple debounce to smooth rapid filter updates
function debounce(fn, wait = 160) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

function computeOverall(genre, ratings) {
  const crit = state.criteriaByGenre[genre] || [];
  const vals = crit
    .map((k) => Number(ratings?.[k]))
    .filter((v) => Number.isFinite(v));
  if (!vals.length) return null;
  const sum = vals.reduce((a, b) => a + b, 0);
  return sum / vals.length;
}

function persist() {
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

async function loadSeed() {
  const res = await fetch("./data.json", { cache: "no-store" });
  if (!res.ok) throw new Error("Kunne ikke hente data.json");
  return await res.json();
}

async function init() {
  // Load from localStorage or seed
  const raw = localStorage.getItem(LS_KEY);
  if (raw) {
    try { state = JSON.parse(raw); } catch { /* ignore */ }
  } else {
    const seed = await loadSeed();
    state.criteriaByGenre = seed.criteriaByGenre || {};
    state.films = (seed.films || []).map((f) => ({ ...f, createdAt: Date.now() }));
    state.createdAt = Date.now();
    persist();
  }

  // Check login status
  const loginData = localStorage.getItem(LOGIN_KEY);
  if (loginData) {
    try {
      const parsed = JSON.parse(loginData);
      if (parsed.token && parsed.expiry > Date.now()) {
        state.isLoggedIn = true;
      } else {
        localStorage.removeItem(LOGIN_KEY);
      }
    } catch { /* ignore */ }
  }

  buildGenreSelects();
  bindUI();
  updateLoginUI();
  render();
}

function buildGenreSelects() {
  const genres = ["Ukendt", ...Object.keys(state.criteriaByGenre)];
  const genre = el("genre");
  const genrePick = el("genrePick");
  const filterGenre = el("filterGenre");

  genre.innerHTML = `<option value="">Alle</option>` + genres.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("");
  genrePick.innerHTML = genres.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("");
  filterGenre.innerHTML = `<option value="">Alle</option>` + genres.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("");

  // Build criteria dropdown
  const allCriteria = new Set();
  Object.values(state.criteriaByGenre).forEach(crit => crit.forEach(c => allCriteria.add(c)));
  el("filterCriteria").innerHTML = `<option value="">Alle</option>` + Array.from(allCriteria).map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
}

// Genre pills removed from sidebar — management lives in the modal now.

function bindUI() {
  const debouncedRender = debounce(render, 160);

  el("filterSearch").addEventListener("input", debouncedRender);
  el("filterGenre").addEventListener("change", render);
  el("filterMinScore").addEventListener("input", debouncedRender);
  el("filterMaxScore").addEventListener("input", debouncedRender);
  el("filterCriteria").addEventListener("change", debouncedRender);
  el("filterCritScore").addEventListener("input", debouncedRender);
  el("filterDateFrom").addEventListener("change", debouncedRender);
  el("filterDateTo").addEventListener("change", debouncedRender);
  el("btnResetFilters").addEventListener("click", resetFilters);

  // Login buttons
  el("btnLogin").addEventListener("click", () => el("loginModal").showModal());
  el("btnLogout").addEventListener("click", () => logout());
  el("loginModal").addEventListener("close", () => {
    if (el("loginModal").returnValue === "login") handleLogin();
  });

  const btnHeaderAdd = el("btnAdd");
  if (btnHeaderAdd) btnHeaderAdd.addEventListener("click", () => {
    if (!state.isLoggedIn) { alert("Du skal være logget ind for at tilføje film"); return; }
    openModalForCreate();
  });
  const btnAddTop = el("btnAddTop");
  if (btnAddTop) btnAddTop.addEventListener("click", () => {
    if (!state.isLoggedIn) { alert("Du skal være logget ind for at tilføje film"); return; }
    openModalForCreate();
  });

  // export/import removed — handled entirely inside the app now
  el("genrePick").addEventListener("change", () => rebuildCriteriaInputs());
  const btnAddCriterion = el("btnAddCriterion");
  const newCriterionInput = el("newCriterion");
  if (btnAddCriterion && newCriterionInput) {
    btnAddCriterion.addEventListener("click", () => {
      const name = newCriterionInput.value.trim();
      if (!name) return alert("Indtast et kriterium");
      const genre = el("genrePick").value || "Ukendt";
      state.criteriaByGenre[genre] = state.criteriaByGenre[genre] || [];
      if (state.criteriaByGenre[genre].includes(name)) return alert("Kriteriet findes allerede for denne genre");
      state.criteriaByGenre[genre].push(name);
      persist();
      rebuildCriteriaInputs();
      buildGenreSelects();
      newCriterionInput.value = "";
    });
    newCriterionInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); btnAddCriterion.click(); }
    });
  }
  el("btnDelete").addEventListener("click", () => deleteCurrentFilm());
  el("filmForm").addEventListener("close", () => {});

  const imgInput = el("imageFile");
  if (imgInput) {
    imgInput.addEventListener("change", () => {
      const file = imgInput.files[0];
      const prev = el("imagePreview");
      if (!prev) return;
      if (!file) { prev.innerHTML = ""; return; }
      const reader = new FileReader();
      reader.onload = (e) => {
        prev.innerHTML = `<img src="${e.target.result}" alt="preview" style="width:100%;height:100%;object-fit:cover;border-radius:10px;" />`;
      };
      reader.readAsDataURL(file);
    });
  }

  el("modal").addEventListener("close", () => {
    if (el("modal").returnValue === "save") {
      if (!state.isLoggedIn) {
        alert("Du skal være logget ind for at gemme film");
        return;
      }
      saveFilmFromForm();
    }
  });
}

function getFilters() {
  const q = el("filterSearch").value.trim().toLowerCase();
  const genre = el("filterGenre").value;
  const minScoreRaw = el("filterMinScore").value.trim();
  const maxScoreRaw = el("filterMaxScore").value.trim();
  const minScore = minScoreRaw === "" ? null : Number(minScoreRaw);
  const maxScore = maxScoreRaw === "" ? null : Number(maxScoreRaw);
  const criteria = el("filterCriteria").value;
  const criteriaScore = el("filterCritScore").value.trim() === "" ? null : Number(el("filterCritScore").value);
  const dateFrom = el("filterDateFrom").value;
  const dateTo = el("filterDateTo").value;
  const sort = el("sort").value;
  
  return { q, genre, minScore: Number.isFinite(minScore) ? minScore : null, maxScore: Number.isFinite(maxScore) ? maxScore : null, criteria, criteriaScore, dateFrom, dateTo, sort };
}

function resetFilters() {
  el("filterSearch").value = "";
  el("filterGenre").value = "";
  el("filterMinScore").value = "";
  el("filterMaxScore").value = "";
  el("filterCriteria").value = "";
  el("filterCritScore").value = "";
  el("filterDateFrom").value = "";
  el("filterDateTo").value = "";
  render();
}

function applyFiltersAndSort(films) {
  const { q, genre, minScore, maxScore, criteria, criteriaScore, dateFrom, dateTo, sort } = getFilters();

  let out = films.slice();

  if (q) out = out.filter(f => (f.title || "").toLowerCase().includes(q));
  if (genre) out = out.filter(f => (f.genre || "Ukendt") === genre);
  if (minScore !== null) out = out.filter(f => Number.isFinite(f.overall) ? f.overall >= minScore : false);
  if (maxScore !== null) out = out.filter(f => Number.isFinite(f.overall) ? f.overall <= maxScore : false);
  if (criteria && criteriaScore !== null) out = out.filter(f => {
    const rating = f.ratings?.[criteria];
    return rating !== undefined && Number(rating) >= criteriaScore;
  });
  if (dateFrom) out = out.filter(f => f.seenDate && f.seenDate >= dateFrom);
  if (dateTo) out = out.filter(f => f.seenDate && f.seenDate <= dateTo);

  const cmpTitle = (a,b) => (a.title||"").localeCompare(b.title||"", "da");
  const cmpScore = (a,b) => (Number(b.overall)-Number(a.overall));
  const cmpCreated = (a,b) => (Number(b.createdAt||0)-Number(a.createdAt||0));

  if (sort === "overall_desc") out.sort(cmpScore);
  if (sort === "overall_asc") out.sort((a,b)=>-cmpScore(a,b));
  if (sort === "title_asc") out.sort(cmpTitle);
  if (sort === "title_desc") out.sort((a,b)=>-cmpTitle(a,b));
  if (sort === "newest") out.sort(cmpCreated);
  if (sort === "oldest") out.sort((a,b)=>-cmpCreated(a,b));

  return out;
}

function render() {
  renderTopMovies();
  
  const rows = el("rows");
  const films = applyFiltersAndSort(state.films);
  el("count").textContent = `${films.length} film${films.length===1?"":"s"}`;

  rows.innerHTML = films.map(f => {
    const score = Number.isFinite(f.overall) ? fmt(f.overall) : "–";
    const notes = (f.notes || "").trim();
    return `
      <tr>
        <td>
          <div class="title">${escapeHtml(f.title || "")}</div>
          <div class="muted" style="font-size:12px">${escapeHtml(f.seenDate || "")}</div>
        </td>
        <td>${escapeHtml(f.genre || "Ukendt")}</td>
        <td class="num">Score: ${score}</td>
        <td class="muted">${escapeHtml(notes ? (notes.length>70 ? notes.slice(0,70)+'…' : notes) : "")}</td>
        <td class="actions">
          <button class="btn" data-edit="${escapeHtml(f.id)}">Redigér</button>
        </td>
      </tr>
    `;
  }).join("");

  rows.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!state.isLoggedIn) { alert("Du skal være logget ind for at redigere film"); return; }
      openModalForEdit(btn.getAttribute("data-edit"));
    });
  });
}

function renderTopMovies() {
  // Use current filters so top area reflects sidebar selections
  const filters = getFilters();
  const filmsFiltered = applyFiltersAndSort(state.films).filter(f => Number.isFinite(f.overall));

  // If the user selected "Alle" (empty genre) we show all available films in the top area.
  // Otherwise we keep the curated Top 3 behavior for focused selections.
  const sortedByScore = filmsFiltered
    .sort((a, b) => Number(b.overall) - Number(a.overall))
    .slice(filters.genre === "" ? 0 : 0, filters.genre === "" ? undefined : 3);

  const carousel = el("topMoviesCarousel");
  
  if (sortedByScore.length === 0) {
    carousel.innerHTML = `<div class="muted">Ingen film matcher filtrene</div>`;
    return;
  }

  carousel.innerHTML = sortedByScore.map((f) => {
    const score = fmt(f.overall);
    const imageContent = f.imageUrl 
      ? `<img src="${escapeHtml(f.imageUrl)}" alt="${escapeHtml(f.title || '')}" style="width:100%; height:100%; object-fit:cover; display:block;" />`
      : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:120px; color:var(--muted);">📽️</div>`;
    const idx = sortedByScore.indexOf(f) + 1;
    return `
      <div class="topMovies__item" data-edit="${escapeHtml(f.id)}">
        <div class="topMovies__badge">TOP ${idx}</div>
        <div class="topMovies__image">${imageContent}</div>
        <div class="topMovies__info">
          <div class="topMovies__infoInner">
            <div class="topMovies__title">${escapeHtml(f.title || "")}</div>
            <div class="topMovies__score">Score: ${score}</div>
          </div>
        </div>
        <div class="topMovies__base"></div>
      </div>
    `;
  }).join("");

  carousel.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!state.isLoggedIn) { alert("Du skal være logget ind for at redigere film"); return; }
      openModalForEdit(btn.getAttribute("data-edit"));
    });
  });
}

function openModalForCreate() {
  el("modalTitle").textContent = "Tilføj film";
  el("filmId").value = "";
  el("title").value = "";
  el("seenDate").value = "";
  el("imageFile").value = "";
  el("notes").value = "";
  el("genrePick").value = "Ukendt";
  el("btnDelete").style.display = "none";
  rebuildCriteriaInputs({});
  el("overallPreview").textContent = "–";
  const prev = el("imagePreview"); if (prev) prev.innerHTML = "";
  el("modal").showModal();
}

function openModalForEdit(id) {
  const film = state.films.find(f => f.id === id);
  if (!film) return;

  el("modalTitle").textContent = "Redigér film";
  el("filmId").value = film.id;
  el("title").value = film.title || "";
  el("seenDate").value = film.seenDate || "";
  el("imageFile").value = "";
  const prev = el("imagePreview"); if (prev) {
    prev.innerHTML = film.imageUrl ? `<img src="${escapeHtml(film.imageUrl)}" alt="preview" style="width:100%;height:100%;object-fit:cover;" />` : "";
  }
  el("notes").value = film.notes || "";
  el("genrePick").value = film.genre || "Ukendt";
  el("btnDelete").style.display = "inline-flex";

  rebuildCriteriaInputs(film.ratings || {});
  const overall = Number.isFinite(film.overall) ? film.overall : computeOverall(film.genre, film.ratings);
  el("overallPreview").textContent = overall === null ? "–" : fmt(overall);

  el("modal").showModal();
}

function rebuildCriteriaInputs(existingRatings = {}) {
  const genre = el("genrePick").value;
  const crit = state.criteriaByGenre[genre] || [];
  const area = el("criteriaArea");

  if (!crit.length) {
    area.innerHTML = `<div class="muted">Ingen kriterier for denne genre endnu. (Du kan stadig gemme filmen.)</div>`;
    return;
  }

  area.innerHTML = crit.map((name) => {
    const val = Number(existingRatings?.[name]);
    const start = Number.isFinite(val) ? val : 50;
    return `
      <div class="critRow">
        <div class="critRow__top">
          <div class="critRow__name">${escapeHtml(name)}</div>
          <div class="critRow__controls">
            <input class="critRow__input" type="number" min="1" max="100" value="${start}" data-crit="${escapeHtml(name)}" />
            <button class="critRow__del" data-crit-del="${escapeHtml(name)}" aria-label="Fjern kriterium">✕</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  area.querySelectorAll("input[data-crit]").forEach(r => {
    r.addEventListener("input", () => {
      const val = Math.max(1, Math.min(100, Number(r.value)));
      r.value = val;
      updateOverallPreview();
    });
  });

  // Wire delete buttons for criteria
  area.querySelectorAll("[data-crit-del]").forEach(btn => {
    btn.addEventListener("click", () => {
      const k = btn.getAttribute("data-crit-del");
      if (!k) return;
      if (!confirm(`Fjern kriterium "${k}" fra genren "${genre}"?`)) return;
      const arr = state.criteriaByGenre[genre] || [];
      state.criteriaByGenre[genre] = arr.filter(x => x !== k);
      persist();
      buildGenreSelects();
      rebuildCriteriaInputs();
    });
  });

  updateOverallPreview();
}

function updateOverallPreview() {
  const genre = el("genrePick").value;
  const ratings = readRatingsFromForm();
  const overall = computeOverall(genre, ratings);
  el("overallPreview").textContent = overall === null ? "–" : fmt(overall);
}

function readRatingsFromForm() {
  const ratings = {};
  el("criteriaArea").querySelectorAll("input[data-crit]").forEach(r => {
    ratings[r.getAttribute("data-crit")] = Number(r.value);
  });
  return ratings;
}

function saveFilmFromForm() {
  const id = el("filmId").value || uid();
  const isNew = !el("filmId").value;

  const title = el("title").value.trim();
  const genre = el("genrePick").value;
  const seenDate = el("seenDate").value.trim();
  const imageFile = el("imageFile").files[0];
  // if editing, preserve existing image unless a new file is uploaded
  const existing = state.films.find(f => f.id === id);
  let imageData = existing?.imageUrl || "";
  const notes = el("notes").value.trim();
  const ratings = readRatingsFromForm();
  const overall = computeOverall(genre, ratings);

  // Handle file upload
  if (imageFile) {
    const reader = new FileReader();
    reader.onload = (e) => {
      imageData = e.target.result;
      saveFilm(id, isNew, title, genre, seenDate, imageData, notes, ratings, overall);
    };
    reader.readAsDataURL(imageFile);
  } else {
    saveFilm(id, isNew, title, genre, seenDate, imageData, notes, ratings, overall);
  }
}

function saveFilm(id, isNew, title, genre, seenDate, imageUrl, notes, ratings, overall) {
  const next = {
    id,
    title,
    genre,
    seenDate,
    imageUrl,
    notes,
    ratings,
    overall: overall === null ? null : Number(overall.toFixed(2)),
    createdAt: isNew ? Date.now() : (state.films.find(f=>f.id===id)?.createdAt || Date.now()),
  };

  if (isNew) state.films.unshift(next);
  else state.films = state.films.map(f => f.id === id ? next : f);

  persist();
  el("modal").close();
  render();
}

function deleteCurrentFilm() {
  if (!state.isLoggedIn) {
    alert("Du skal være logget ind for at slette film");
    return;
  }
  
  const id = el("filmId").value;
  const film = state.films.find(f => f.id === id);
  
  if (!id || !film) {
    alert("Der er ingen film valgt at slette");
    return;
  }
  
  if (!confirm(`Slet "${film.title}"?`)) return;

  state.films = state.films.filter(f => f.id !== id);
  persist();
  el("modal").close();
  render();
  alert("Slettet ✓");
}
// export/import functionality removed per request

// --- helpers ---
function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function cssEscape(s){
  // basic escape for attribute selector usage
  return String(s).replaceAll('"','\\"');
}

// Login functions
function handleLogin() {
  const password = el("loginPassword").value.trim();
  if (!password) return alert("Indtast adgangskode");
  
  if (password === LOGIN_PASSWORD) {
    state.isLoggedIn = true;
    const loginData = {
      token: Math.random().toString(36).substr(2),
      expiry: Date.now() + (30 * 24 * 60 * 60 * 1000) // 30 days
    };
    localStorage.setItem(LOGIN_KEY, JSON.stringify(loginData));
    updateLoginUI();
    el("loginModal").close();
    el("loginPassword").value = "";
  } else {
    alert("Forkert adgangskode");
  }
}

function logout() {
  state.isLoggedIn = false;
  localStorage.removeItem(LOGIN_KEY);
  updateLoginUI();
}

function updateLoginUI() {
  if (state.isLoggedIn) {
    el("btnLogin").style.display = "none";
    el("btnLogout").style.display = "inline-block";
    el("loginStatus").textContent = "✓ Logget ind";
  } else {
    el("btnLogin").style.display = "inline-block";
    el("btnLogout").style.display = "none";
    el("loginStatus").textContent = "";
  }
}

// Start
init().catch(err => {
  console.error(err);
  alert("Noget gik galt ved init: " + (err?.message || err));
});
