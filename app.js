// 서울 따릉이 대여소 유형 지도 + 100곳 선발
// 데이터: data.js 의 FIELDS, STATION_ROWS, CLUSTERS, OVERALL

// ---------- 데이터 준비 ----------
const STATIONS = STATION_ROWS.map((r) => Object.fromEntries(FIELDS.map((f, i) => [f, r[i]])));
const TOTAL_PICK = 100;
const COLORS = ["#257de0", "#00b894", "#a35fd1", "#f2a600"]; // styles.css 의 --c0~--c3 과 같은 값
const SELECTED_COLOR = "#d6203a";
const clusterName = (c) => CLUSTERS.find((x) => x.id === c).name;
const fmt = (n, d = 0) => n.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 1) => (v * 100).toFixed(d) + "%";

// 군집 안에서 일평균이용건수 높은 순으로 미리 정렬
const byCluster = CLUSTERS.map((c) =>
  STATIONS.filter((s) => s.c === c.id).sort((a, b) => b.daily - a.daily)
);
const GUS = [...new Set(STATIONS.map((s) => s.gu))].sort((a, b) => a.localeCompare(b, "ko"));

// ---------- 상태 ----------
const state = {
  weights: CLUSTERS.map(() => 25),   // 슬라이더 값(%)
  applied: CLUSTERS.map(() => 25),   // 마지막으로 재계산에 쓴 값
  selected: new Set(),
  rankOf: new Map(),                 // 대여소번호 → 선발 순위
  visible: new Set(CLUSTERS.map((c) => c.id)),
  onlySelected: false,
  gu: "__all__",
  sort: { key: "daily", dir: -1 },
};

// ---------- 배정 계산 ----------
// 가중치 비율대로 100곳을 나누고(최대 나머지 방식), 군집 대여소 수를 넘으면 남는 자리를 다른 군집에 넘깁니다.
function computeQuotas(weights) {
  const cap = byCluster.map((l) => l.length);
  const W = weights.reduce((a, b) => a + b, 0);
  const q = weights.map(() => 0);
  if (W <= 0) return q;
  const raw = weights.map((w) => (TOTAL_PICK * w) / W);
  raw.forEach((r, i) => (q[i] = Math.min(Math.floor(r), cap[i])));
  let left = TOTAL_PICK - q.reduce((a, b) => a + b, 0);
  // 1) 나머지가 큰 군집부터 한 자리씩
  const order = raw
    .map((r, i) => ({ i, rem: r - Math.floor(r), w: weights[i] }))
    .filter((o) => o.w > 0)
    .sort((a, b) => b.rem - a.rem || b.w - a.w);
  for (const o of order) {
    if (left <= 0) break;
    if (q[o.i] < cap[o.i]) { q[o.i]++; left--; }
  }
  // 2) 그래도 남으면(군집 대여소 수 초과) 가중치 큰 군집부터 채움
  const byW = weights.map((w, i) => ({ i, w })).filter((o) => o.w > 0).sort((a, b) => b.w - a.w);
  while (left > 0 && byW.some((o) => q[o.i] < cap[o.i])) {
    for (const o of byW) {
      if (left <= 0) break;
      if (q[o.i] < cap[o.i]) { q[o.i]++; left--; }
    }
  }
  return q;
}

function recalc() {
  state.applied = [...state.weights];
  const q = computeQuotas(state.applied);
  const picked = byCluster.flatMap((list, i) => list.slice(0, q[i]));
  picked.sort((a, b) => b.daily - a.daily);
  state.selected = new Set(picked.map((s) => s.id));
  state.rankOf = new Map(picked.map((s, i) => [s.id, i + 1]));
  updateDirty();
  drawSelection();
  renderSummary();
}

// ---------- 군집 카드 ----------
function renderClusterCards() {
  const keyOf = (c) => {
    // 전체 평균 대비 가장 두드러진 지표
    const m = [
      ["일평균", c.일평균이용건수 / OVERALL.일평균이용건수],
      ["출근비중", c.출근시간비중 / OVERALL.출근시간비중],
      ["퇴근비중", c.퇴근시간비중 / OVERALL.퇴근시간비중],
      ["주말비중", c.주말비중 / OVERALL.주말비중],
    ].sort((a, b) => b[1] - a[1])[0];
    return `${m[0]} <b>전체 평균의 ${m[1].toFixed(1)}배</b>`;
  };
  document.getElementById("cluster-cards").innerHTML = CLUSTERS.map(
    (c) => `
    <div class="cluster-card">
      <div class="top">
        <span class="dot" style="background:${COLORS[c.id]}"></span>
        <span class="name">${c.id}번 ${c.name}</span>
        <span class="count">${fmt(c.count)}곳</span>
      </div>
      <div class="key">${keyOf(c)}</div>
      <div class="stats">
        <div><span>일평균</span><strong>${fmt(c.일평균이용건수, 1)}</strong></div>
        <div><span>출근비중</span><strong>${pct(c.출근시간비중)}</strong></div>
        <div><span>퇴근비중</span><strong>${pct(c.퇴근시간비중)}</strong></div>
        <div><span>주말비중</span><strong>${pct(c.주말비중)}</strong></div>
      </div>
    </div>`
  ).join("");
}

// ---------- 선발 조건 (슬라이더) ----------
function renderSliders() {
  document.getElementById("sliders").innerHTML = CLUSTERS.map(
    (c) => `
    <div class="slider">
      <div class="lab">
        <span class="dot" style="background:${COLORS[c.id]}"></span>
        <span>${c.name}</span>
        <span class="q"><b id="q-${c.id}">25</b>곳</span>
      </div>
      <div class="row">
        <input type="range" min="0" max="100" step="1" value="${state.weights[c.id]}" id="w-${c.id}" aria-label="${c.name} 배정 비율" />
        <input type="number" min="0" max="100" step="1" value="${state.weights[c.id]}" id="n-${c.id}" aria-label="${c.name} 배정 비율 숫자" /><span>%</span>
      </div>
      <div class="warn" id="warn-${c.id}" hidden></div>
    </div>`
  ).join("");

  CLUSTERS.forEach((c) => {
    const r = document.getElementById(`w-${c.id}`);
    const n = document.getElementById(`n-${c.id}`);
    const set = (v) => {
      v = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
      state.weights[c.id] = v; r.value = v; n.value = v;
      updatePreview();
    };
    r.addEventListener("input", (e) => set(e.target.value));
    n.addEventListener("change", (e) => set(e.target.value));
  });

  document.querySelectorAll("[data-preset]").forEach((b) =>
    b.addEventListener("click", () => applyPreset(b.dataset.preset))
  );
  document.getElementById("recalc").addEventListener("click", recalc);
}

function setWeights(ws) {
  ws.forEach((v, i) => {
    state.weights[i] = v;
    document.getElementById(`w-${i}`).value = v;
    document.getElementById(`n-${i}`).value = v;
  });
  updatePreview();
}

function applyPreset(p) {
  if (p === "equal") setWeights(CLUSTERS.map(() => 25));
  if (p === "size") {
    const N = STATIONS.length;
    setWeights(CLUSTERS.map((c) => Math.round((c.count / N) * 100)));
  }
  if (p === "usage") {
    // 군집을 무시하고 일평균 상위 100곳을 뽑았을 때의 군집 구성 = 그대로 비율로 사용
    const top = [...STATIONS].sort((a, b) => b.daily - a.daily).slice(0, TOTAL_PICK);
    setWeights(CLUSTERS.map((c) => top.filter((s) => s.c === c.id).length));
  }
}

function updatePreview() {
  const q = computeQuotas(state.weights);
  const W = state.weights.reduce((a, b) => a + b, 0);
  CLUSTERS.forEach((c) => {
    document.getElementById(`q-${c.id}`).textContent = q[c.id];
    const cap = byCluster[c.id].length;
    const want = W > 0 ? (TOTAL_PICK * state.weights[c.id]) / W : 0;
    const warn = document.getElementById(`warn-${c.id}`);
    warn.hidden = want <= cap;
    warn.textContent = `이 군집은 ${cap}곳뿐이라 남는 자리는 다른 군집에 넘겨요.`;
  });
  document.getElementById("weight-sum").textContent = W;
  document.getElementById("quota-sum").textContent = q.reduce((a, b) => a + b, 0);
  document.getElementById("sum-note").textContent =
    W === 0 ? "비율을 1% 이상 넣어 주세요" : W !== 100 ? "합계가 100%가 아니면 비율대로 환산해요" : "";
  document.getElementById("recalc").disabled = W === 0;
  updateDirty();
}

function updateDirty() {
  const dirty = state.weights.some((w, i) => w !== state.applied[i]);
  document.getElementById("dirty").hidden = !dirty;
  document.getElementById("recalc").classList.toggle("pulse", dirty);
}

// ---------- 지도 ----------
let map, baseMarkers = [], selLayer;
function initMap() {
  map = L.map("map", { preferCanvas: true, zoomSnap: 0.5 }).setView([37.55, 126.99], 11);
  // 자치구 경계: 지도 배경 위에는 얇은 선, 배경을 못 불러오면 채워서 대체 배경으로 사용
  map.createPane("gu").style.zIndex = 350;
  const guLayer = L.geoJSON(SEOUL_GU, {
    pane: "gu", interactive: false,
    style: { color: "#7d7d78", weight: 0.8, dashArray: "3 3", fillOpacity: 0 },
  }).addTo(map);

  // 지도 배경: OpenStreetMap 표준 타일 (API 키 불필요)
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  let tileOk = 0, tileErr = 0;
  tiles.on("tileload", () => tileOk++);
  tiles.on("tileerror", () => {
    if (++tileErr >= 3 && tileOk === 0 && map.hasLayer(tiles)) {
      map.removeLayer(tiles);
      guLayer.setStyle({ color: "#c9c9c3", weight: 1, dashArray: null, fillColor: "#f7f7f4", fillOpacity: 1 });
      document.getElementById("map").classList.add("no-tiles");
    }
  });
  tiles.addTo(map);

  // 선발 대여소는 별도 층(pane)에 그려 항상 위에 보이게
  map.createPane("sel").style.zIndex = 450;
  const selRenderer = L.canvas({ pane: "sel" });

  STATIONS.forEach((s) => {
    const m = L.circleMarker([s.lat, s.lng], {
      radius: 4, weight: 1, color: "#ffffff", fillColor: COLORS[s.c], fillOpacity: 0.85,
    }).bindPopup(() => popupHtml(s));
    m.station = s;
    baseMarkers.push(m);
  });
  selLayer = L.layerGroup().addTo(map);
  selLayer.renderer = selRenderer;

  map.fitBounds(L.latLngBounds(STATIONS.map((s) => [s.lat, s.lng])), { padding: [10, 10] });

  // 범례 (군집 보이기/숨기기)
  document.getElementById("legend").innerHTML =
    CLUSTERS.map(
      (c) => `<label><input type="checkbox" data-cl="${c.id}" checked />
        <span class="dot" style="background:${COLORS[c.id]}"></span>${c.name}</label>`
    ).join("") + `<span class="sel"><span class="ring"></span>선발 100곳</span>`;
  document.querySelectorAll("[data-cl]").forEach((cb) =>
    cb.addEventListener("change", () => {
      const id = Number(cb.dataset.cl);
      cb.checked ? state.visible.add(id) : state.visible.delete(id);
      drawBase();
      drawSelection();
    })
  );
  document.getElementById("only-selected").addEventListener("change", (e) => {
    state.onlySelected = e.target.checked;
    drawBase();
  });
  drawBase();
}

function drawBase() {
  baseMarkers.forEach((m) => {
    const show = !state.onlySelected && state.visible.has(m.station.c);
    if (show && !map.hasLayer(m)) m.addTo(map);
    if (!show && map.hasLayer(m)) map.removeLayer(m);
  });
}

const selMarkers = new Map();
function drawSelection() {
  selLayer.clearLayers();
  selMarkers.clear();
  STATIONS.filter((s) => state.selected.has(s.id) && state.visible.has(s.c)).forEach((s) => {
    const m = L.circleMarker([s.lat, s.lng], {
      renderer: selLayer.renderer, radius: 7, weight: 3.5, color: SELECTED_COLOR,
      fillColor: COLORS[s.c], fillOpacity: 1,
    }).bindPopup(() => popupHtml(s));
    selLayer.addLayer(m);
    selMarkers.set(s.id, m);
  });
}

function popupHtml(s) {
  const rank = state.rankOf.get(s.id);
  return `<div class="pop">
    <div class="t">${s.name}</div>
    <div class="s">${s.gu} · ${s.addr}</div>
    <div class="badge"><span class="dot" style="background:${COLORS[s.c]}"></span>${s.c}번 ${clusterName(s.c)}
      ${rank ? `<span class="picked">선발 ${rank}위</span>` : ""}</div>
    <table>
      <tr><td>대여소번호</td><td>${s.id}</td></tr>
      <tr><td>일평균이용건수</td><td>${fmt(s.daily, 1)}건</td></tr>
      <tr><td>전체이용건수</td><td>${fmt(s.total)}건</td></tr>
      <tr><td>출근 / 퇴근 / 주말 비중</td><td>${pct(s.cr)} / ${pct(s.lr)} / ${pct(s.wr)}</td></tr>
      <tr><td>거치대</td><td>${s.racks}대</td></tr>
    </table></div>`;
}

function focusStation(s) {
  map.flyTo([s.lat, s.lng], 15, { duration: 0.6 });
  const m = selMarkers.get(s.id) || baseMarkers.find((x) => x.station.id === s.id);
  setTimeout(() => m && m.openPopup(), 650);
  document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
}

// ---------- 선발 요약 ----------
const selectedList = () =>
  STATIONS.filter((s) => state.selected.has(s.id)).sort((a, b) => state.rankOf.get(a.id) - state.rankOf.get(b.id));

function renderSummary() {
  const sel = selectedList();
  const byC = CLUSTERS.map((c) => sel.filter((s) => s.c === c.id).length);
  const guCount = new Set(sel.map((s) => s.gu)).size;
  const avgDaily = sel.reduce((a, s) => a + s.daily, 0) / (sel.length || 1);
  const dailySum = sel.reduce((a, s) => a + s.daily, 0);
  const allDaily = STATIONS.reduce((a, s) => a + s.daily, 0);

  document.getElementById("kpis").innerHTML = `
    <div class="kpi"><span class="kpi-label">선발 대여소 (군집별)</span>
      <span class="kpi-value">${sel.length}<small>곳</small></span>
      <div class="chips">${CLUSTERS.map((c) => `<span><span class="dot" style="background:${COLORS[c.id]}"></span>${c.name} ${byC[c.id]}</span>`).join("")}</div></div>
    <div class="kpi"><span class="kpi-label">선발 대여소가 있는 자치구</span>
      <span class="kpi-value">${guCount}<small>/ ${GUS.length}개 구</small></span></div>
    <div class="kpi"><span class="kpi-label">선발 대여소 평균 일평균이용건수</span>
      <span class="kpi-value">${fmt(avgDaily, 1)}<small>건 (전체 평균 ${fmt(OVERALL.일평균이용건수, 1)})</small></span></div>
    <div class="kpi"><span class="kpi-label">하루 이용 중 선발 100곳이 차지하는 비중</span>
      <span class="kpi-value">${pct(dailySum / allDaily)}</span></div>`;

  renderGuTable(sel);
  renderGuSelect(sel);
  renderStationTable();
}

function renderGuTable(sel) {
  const rows = GUS.map((gu) => {
    const all = STATIONS.filter((s) => s.gu === gu).length;
    const picked = sel.filter((s) => s.gu === gu);
    return { gu, all, n: picked.length, byC: CLUSTERS.map((c) => picked.filter((s) => s.c === c.id).length) };
  }).sort((a, b) => b.n - a.n || b.n / b.all - a.n / a.all || a.gu.localeCompare(b.gu, "ko"));
  const maxN = Math.max(1, ...rows.map((r) => r.n));

  document.querySelector("#gu-table tbody").innerHTML = rows
    .map(
      (r) => `<tr data-gu="${r.gu}" class="${r.n === 0 ? "zero" : ""} ${state.gu === r.gu ? "active" : ""}" tabindex="0">
      <td>${r.gu}</td><td class="num">${fmt(r.all)}</td><td class="num"><b>${r.n}</b></td>
      <td class="num">${pct(r.n / r.all)}</td>
      <td><div class="stack" style="width:${(r.n / maxN) * 100}%" title="${CLUSTERS.map((c) => `${c.name} ${r.byC[c.id]}`).join(", ")}">
        ${r.byC.map((v, i) => (v ? `<i style="flex:${v};background:${COLORS[i]}"></i>` : "")).join("")}</div></td></tr>`
    )
    .join("");
  const all = STATIONS.length;
  document.querySelector("#gu-table tfoot").innerHTML =
    `<tr><td>합계</td><td class="num">${fmt(all)}</td><td class="num">${sel.length}</td><td class="num">${pct(sel.length / all)}</td><td></td></tr>`;

  document.querySelectorAll("#gu-table tbody tr").forEach((tr) => {
    const pick = () => {
      state.gu = state.gu === tr.dataset.gu ? "__all__" : tr.dataset.gu;
      document.getElementById("gu-select").value = state.gu;
      renderGuTable(selectedList());
      renderStationTable();
    };
    tr.addEventListener("click", pick);
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
}

function renderGuSelect(sel) {
  const el = document.getElementById("gu-select");
  const counts = Object.fromEntries(GUS.map((g) => [g, sel.filter((s) => s.gu === g).length]));
  const opts = [...GUS].sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, "ko"));
  el.innerHTML =
    `<option value="__all__">전체 (${sel.length})</option>` +
    opts.map((g) => `<option value="${g}">${g} (${counts[g]})</option>`).join("");
  if (state.gu !== "__all__" && !(state.gu in counts)) state.gu = "__all__";
  el.value = state.gu;
}

const COLS = [
  { key: "rank", label: "선발순위", num: true, get: (s) => state.rankOf.get(s.id) },
  { key: "id", label: "대여소번호", num: true, get: (s) => s.id },
  { key: "name", label: "대여소명", get: (s) => s.name, cls: "name" },
  { key: "gu", label: "자치구", get: (s) => s.gu },
  { key: "c", label: "군집", get: (s) => s.c, html: (s) => `<span class="cl"><span class="dot" style="background:${COLORS[s.c]}"></span>${clusterName(s.c)}</span>` },
  { key: "daily", label: "일평균", num: true, get: (s) => s.daily, html: (s) => fmt(s.daily, 1) },
  { key: "total", label: "전체이용", num: true, get: (s) => s.total, html: (s) => fmt(s.total) },
  { key: "commute", label: "평일출근", num: true, get: (s) => s.commute, html: (s) => fmt(s.commute) },
  { key: "leave", label: "평일퇴근", num: true, get: (s) => s.leave, html: (s) => fmt(s.leave) },
  { key: "weekend", label: "주말", num: true, get: (s) => s.weekend, html: (s) => fmt(s.weekend) },
  { key: "cr", label: "출근비중", num: true, get: (s) => s.cr, html: (s) => pct(s.cr) },
  { key: "lr", label: "퇴근비중", num: true, get: (s) => s.lr, html: (s) => pct(s.lr) },
  { key: "wr", label: "주말비중", num: true, get: (s) => s.wr, html: (s) => pct(s.wr) },
];

function tableRows() {
  let rows = selectedList();
  if (state.gu !== "__all__") rows = rows.filter((s) => s.gu === state.gu);
  const col = COLS.find((c) => c.key === state.sort.key);
  return rows.sort((a, b) => {
    const x = col.get(a), y = col.get(b);
    const d = typeof x === "string" ? x.localeCompare(y, "ko") : x - y;
    return d * state.sort.dir;
  });
}

function renderStationTable() {
  const thead = document.querySelector("#st-table thead");
  thead.innerHTML = `<tr>${COLS.map(
    (c) => `<th scope="col" class="sortable ${c.num ? "num" : ""}" data-key="${c.key}">${c.label}${
      state.sort.key === c.key ? `<span class="arrow">${state.sort.dir < 0 ? "▼" : "▲"}</span>` : ""
    }</th>`
  ).join("")}</tr>`;
  thead.querySelectorAll("th").forEach((th) =>
    th.addEventListener("click", () => {
      const k = th.dataset.key;
      state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: COLS.find((c) => c.key === k).num ? -1 : 1 };
      renderStationTable();
    })
  );

  const rows = tableRows();
  const tbody = document.querySelector("#st-table tbody");
  tbody.innerHTML = rows.length
    ? rows.map((s) => `<tr data-id="${s.id}" tabindex="0">${COLS.map(
        (c) => `<td class="${c.num ? "num" : ""} ${c.cls || ""}" ${c.key === "name" ? `title="${s.name}"` : ""}>${c.html ? c.html(s) : c.get(s)}</td>`
      ).join("")}</tr>`).join("")
    : `<tr><td colspan="${COLS.length}" class="muted" style="text-align:center;padding:24px">이 자치구에는 선발된 대여소가 없어요.</td></tr>`;
  tbody.querySelectorAll("tr[data-id]").forEach((tr) => {
    const s = STATIONS.find((x) => x.id === Number(tr.dataset.id));
    tr.addEventListener("click", () => focusStation(s));
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") focusStation(s); });
  });
}

document.getElementById("gu-select").addEventListener("change", (e) => {
  state.gu = e.target.value;
  renderGuTable(selectedList());
  renderStationTable();
});

// CSV 저장 (지금 표에 보이는 행)
document.getElementById("download").addEventListener("click", () => {
  const rows = tableRows();
  const head = ["선발순위", "대여소번호", "대여소명", "자치구", "군집", "군집명", "일평균이용건수", "전체이용건수", "평일출근이용건수", "평일퇴근이용건수", "주말이용건수", "출근시간비중", "퇴근시간비중", "주말비중", "위도", "경도"];
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const lines = rows.map((s) =>
    [state.rankOf.get(s.id), s.id, s.name, s.gu, s.c, clusterName(s.c), s.daily, s.total, s.commute, s.leave, s.weekend, s.cr, s.lr, s.wr, s.lat, s.lng].map(esc).join(",")
  );
  const blob = new Blob(["﻿" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `선발_대여소_${state.applied.join("-")}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
});

// ---------- 시작 ----------
renderClusterCards();
renderSliders();
initMap();
updatePreview();
recalc();
