/* ==========================================================================
   ZAIQA — frontend logic (ethers.js v6, no framework)
   ========================================================================== */
"use strict";

/* ───────────────────────── 1. CONFIG ───────────────────────── */
const CONFIG = {
  TOKEN_ADDRESS: "0xAa304E722A028e92bc474F35c1a6377c4196B4a4",          // ← ZaiqaToken address from Remix
  ZAIQA_ADDRESS: "0xccAf4Ba7ED1Dc41CDd964e406B518da0337f978c",          // ← Zaiqa address from Remix
  CHAIN_ID: 11155111,         // Sepolia
  CHAIN_HEX: "0xaa36a7",
  CHAIN_NAME: "Sepolia",
  RPC_URL: "https://ethereum-sepolia-rpc.publicnode.com",
  EXPLORER: "https://sepolia.etherscan.io",
  CHECKIN_RADIUS_M: 1500,     // how close you must be for a GPS self check-in
  DEMO_SKIP_GPS: true,        // classroom demo: allow self check-in even when far away (clearly labelled)
  CODES_PER_BATCH: 10,        // QR codes a restaurant issues per transaction
};

/* Your 15 Islamabad picks. Public info only (name, sector, cuisine, rough location).
   ⚠ Entries with lat/lng = 0 still need their sector + location confirmed before you seed. */
const SEED = [
  { name: "The Lost Tribe",       area: "F-11 Markaz, Olympus Mall",  cuisine: "Desi",        lat: 33.6844, lng: 72.9889 },
  { name: "Sage Cafe and Grill",  area: "F-7 Markaz",                 cuisine: "Continental", lat: 33.7206, lng: 73.0567 },
  { name: "Street 1 Cafe",        area: "Kohsar Market, F-6/3",       cuisine: "Cafe",        lat: 33.7340, lng: 73.0773 },
  { name: "Umami",                area: "Blue Area",                  cuisine: "Asian",       lat: 33.69289755291989, lng: 73.02481342602552 },
  { name: "Sumo",                 area: "F-6 Markaz",                 cuisine: "Japanese",    lat: 33.7287, lng: 73.0762 },
  { name: "Umai",                 area: "F-8 Markaz",                  cuisine: "Asian",      lat: 33.7176560476752, lng: 73.04218279032125 },
  { name: "Golden Crust",         area: "F-8 Markaz",                  cuisine: "Fast food",  lat: 33.7176560476752, lng: 73.04218279032125 },
  { name: "Omar Khayyam",         area: "Blue Area",                  cuisine: "Persian",     lat: 33.7085, lng: 73.0610 },
  { name: "Antler",               area: "The Townhouse, F-7",         cuisine: "Fine dining", lat: 33.7178, lng: 73.0606 },
  { name: "Xanders",              area: "Blue Area",                  cuisine: "Cafe",        lat: 33.7106, lng: 73.0575 },
  { name: "Jessicas",             area: "I-8 Markaz",                 cuisine: "Cafe",        lat: 33.6686, lng: 73.0752 },
  { name: "Crustology",           area: "I-8 Markaz",                  cuisine: "Pizza",      lat: 33.6686, lng: 73.0752 },
  { name: "Daily Deli Co",        area: "Beverly Centre, F-6",        cuisine: "Burgers",     lat: 33.7232, lng: 73.0760 },
  { name: "Chinese Noodle House", area: "I-8 Markaz",                 cuisine: "Chinese",     lat: 33.6686, lng: 73.0752 },
  { name: "The Doner and Co",     area: "F-11 Markaz",                cuisine: "Turkish",     lat: 33.6840, lng: 72.9880 },
];

/* ───────────────────────── 2. ABIs (human-readable) ───────────────────────── */
const RESTAURANT_T = "tuple(string name,string area,string cuisine,int32 lat,int32 lng,address owner,uint32 visits,uint32 reviews,uint32 ratingSum,uint32 verifiedReviews,uint32 verifiedRatingSum)";
const STAMP_T = "tuple(uint32 restaurantId,uint8 trust,uint64 timestamp,bool reviewed)";
const REVIEW_T = "tuple(address reviewer,uint32 restaurantId,uint256 stampId,uint8 rating,uint8 trust,uint64 timestamp,string dishes,string comment)";
const PERK_T = "tuple(uint32 restaurantId,uint256 cost,uint16 minVisits,bool active,uint32 redeemed,string title)";
const STATS_T = "tuple(uint32 stamps,uint32 verifiedStamps,uint32 reviews,uint256 earned)";

const ZAIQA_ABI = [
  "function owner() view returns (address)",
  "function restaurantCount() view returns (uint256)",
  "function stampCount() view returns (uint256)",
  "function reviewCount() view returns (uint256)",
  "function memberCount() view returns (uint256)",
  `function getAllRestaurants() view returns (${RESTAURANT_T}[])`,
  `function getReviewsOf(uint256) view returns (${REVIEW_T}[])`,
  `function getReviewsBy(address) view returns (${REVIEW_T}[])`,
  `function getStampsOf(address) view returns (uint256[] ids, ${STAMP_T}[] stamps)`,
  `function getPerksOf(uint256) view returns (uint256[] ids, ${PERK_T}[] perks)`,
  `function getLeaderboard() view returns (address[] users, ${STATS_T}[] stats)`,
  "function validCode(uint256,bytes32) view returns (bool)",
  "function visitsAt(address,uint256) view returns (uint32)",
  "function addListings(tuple(string name,string area,string cuisine,int32 lat,int32 lng)[] items)",
  "function assignOwner(uint256 id, address newOwner)",
  "function registerRestaurant(string name,string area,string cuisine,int32 lat,int32 lng) returns (uint256)",
  "function issueVisitCodes(uint256 id, bytes32[] codeHashes)",
  "function claimVisit(uint256 id, string code) returns (uint256)",
  "function selfCheckIn(uint256 id) returns (uint256)",
  "function submitReview(uint256 stampId, uint8 rating, string dishes, string comment) returns (uint256)",
  "function createPerk(uint256 id, string title, uint256 cost, uint16 minVisits) returns (uint256)",
  "function redeemPerk(uint256 perkId)",
  "event VisitStamped(uint256 indexed stampId, uint256 indexed restaurantId, address indexed visitor, uint8 trust)",
];
const TOKEN_ABI = ["function balanceOf(address) view returns (uint256)"];

/* ───────────────────────── 3. State & helpers ───────────────────────── */
const S = {
  read: null, browser: null, signer: null, account: null,
  zaiqa: null, zaiqaW: null, token: null,
  preview: false, isAdmin: false,
  restaurants: [], myStamps: [], myReviews: [], balance: 0,
  filter: "All", query: "", mood: "Any", friends: [],
  qrTimer: null,
};
const TRUST = { NONE: 0, SELF: 1, VERIFIED: 2 };
const RANKS = [
  { name: "Newbie", at: 0 }, { name: "Taster", at: 5 }, { name: "Regular", at: 15 },
  { name: "Connoisseur", at: 35 }, { name: "Zaiqa Legend", at: 70 },
];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const fmtDate = (ts) => new Date(Number(ts) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const daysSince = (ts) => (Date.now() / 1000 - Number(ts)) / 86400;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};
const sanitizeName = (s) => String(s).replace(/&/g, "and").replace(/[<>"\\]/g, "").trim();
const mapsLink = (r) => (r.lat ? `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.name + " Islamabad")}`);
const avg = (r) => (r.verifiedReviews ? r.verifiedRatingSum / r.verifiedReviews : r.reviews ? r.ratingSum / r.reviews : null);
const points = (st) => st.verifiedStamps * 3 + st.reviews * 2 + (st.stamps - st.verifiedStamps);
const rankOf = (p) => { let r = RANKS[0], next = null; for (let i = 0; i < RANKS.length; i++) { if (p >= RANKS[i].at) { r = RANKS[i]; next = RANKS[i + 1] || null; } } return { r, next }; };
const randInt = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const randCode = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return "zq" + [...a].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 18); };

function normRestaurant(r, id) {
  return {
    id, name: r.name, area: r.area, cuisine: r.cuisine,
    lat: Number(r.lat) / 1e6, lng: Number(r.lng) / 1e6, owner: r.owner,
    claimed: r.owner !== ethers.ZeroAddress,
    visits: Number(r.visits), reviews: Number(r.reviews), ratingSum: Number(r.ratingSum),
    verifiedReviews: Number(r.verifiedReviews), verifiedRatingSum: Number(r.verifiedRatingSum),
  };
}
const normReview = (v) => ({
  reviewer: v.reviewer, restaurantId: Number(v.restaurantId), stampId: Number(v.stampId), rating: Number(v.rating),
  trust: Number(v.trust), timestamp: Number(v.timestamp), dishes: parseDishes(v.dishes), comment: v.comment,
});
function parseDishes(s) {
  return String(s || "").split("|").map((p) => { const i = p.lastIndexOf(":"); return i > 0 ? { name: p.slice(0, i).trim(), score: Number(p.slice(i + 1)) } : null; })
    .filter((d) => d && d.name && d.score >= 1 && d.score <= 10);
}

/* ───────────────────────── 4. Toasts, modal, drawer ───────────────────────── */
function toast(html, kind = "", ms = 4500) {
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  t.innerHTML = html;
  $("#toasts").append(t);
  const api = { update: (h) => (t.innerHTML = h), close: () => t.remove() };
  if (ms) setTimeout(api.close, ms);
  return api;
}
function openModal(html) {
  $("#modalBody").innerHTML = html;
  $("#modalScrim").hidden = false;
  setTimeout(() => $("#modal").querySelector("input,button:not(.modal-close),select,textarea")?.focus(), 30);
}
function closeModal() {
  $("#modalScrim").hidden = true;
  $("#modalBody").innerHTML = "";
  clearInterval(S.qrTimer);
}
function openDrawer(html) {
  $("#drawerBody").innerHTML = html;
  $("#drawerScrim").hidden = false;
  $("#drawer").classList.add("open");
  $("#drawer").setAttribute("aria-hidden", "false");
  $("#drawerClose").focus();
}
function closeDrawer() {
  $("#drawer").classList.remove("open");
  $("#drawer").setAttribute("aria-hidden", "true");
  $("#drawerScrim").hidden = true;
}
function slam(verified, label) {
  const s = $("#slam");
  $("#slamStamp").innerHTML = `<svg viewBox="0 0 200 200" style="color:${verified ? "var(--chili)" : "var(--ash)"}"><use href="#stamp-art"/></svg><p>${esc(label)}</p>`;
  s.hidden = false;
  document.body.classList.add("shake");
  setTimeout(() => { s.hidden = true; document.body.classList.remove("shake"); }, 1900);
}

/* ───────────────────────── 5. Chain: connect, reads, writes ───────────────────────── */
function errMsg(e) {
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001 || e?.info?.error?.code === 4001) return "You cancelled the transaction in your wallet.";
  let m = e?.reason || e?.revert?.args?.[0] || e?.info?.error?.data?.message || e?.info?.error?.message || e?.shortMessage || e?.message || "Something went wrong.";
  if (/insufficient funds/i.test(m)) return "Not enough Sepolia ETH for gas. Grab some from a Sepolia faucet.";
  m = m.replace(/^execution reverted:?\s*/i, "").replace(/^"|"$/g, "").replace(/^(Zaiqa|ZQA):\s*/, "");
  return m.charAt(0).toUpperCase() + m.slice(1);
}

async function tx(label, fn, okMsg) {
  if (S.preview) { toast("Contracts aren't connected yet. Add both addresses to CONFIG in script.js.", "err", 6000); return null; }
  if (!S.signer) { await connect(); if (!S.signer) return null; }
  const t = toast(`<span class="spin"></span><span>${esc(label)}: confirm in your wallet</span>`, "", 0);
  try {
    const sent = await fn();
    t.update(`<span class="spin"></span><span>${esc(label)}: waiting for the next block</span>`);
    const rc = await sent.wait();
    t.close();
    toast(`<span>${okMsg || esc(label) + " done."} <a href="${CONFIG.EXPLORER}/tx/${rc.hash}" target="_blank" rel="noopener">View on Etherscan</a></span>`, "ok", 8000);
    return rc;
  } catch (e) {
    t.close();
    toast(esc(errMsg(e)), "err", 8000);
    return null;
  }
}

function stampIdFrom(rc) {
  for (const log of rc?.logs || []) {
    try { const p = S.zaiqaW.interface.parseLog(log); if (p?.name === "VisitStamped") return Number(p.args.stampId); } catch { /* other contract's log */ }
  }
  return null;
}

async function connect(silent = false) {
  if (!window.ethereum) { if (!silent) openModal(noWalletHtml()); return; }
  try {
    S.browser = new ethers.BrowserProvider(window.ethereum);
    const accs = await S.browser.send(silent ? "eth_accounts" : "eth_requestAccounts", []);
    if (!accs.length) return;
    const net = await S.browser.getNetwork();
    if (Number(net.chainId) !== CONFIG.CHAIN_ID) {
      if (silent) { setConnectLabel(`Switch to ${CONFIG.CHAIN_NAME}`); return; }
      await switchNetwork();
      return; // page reloads on chainChanged
    }
    S.signer = await S.browser.getSigner();
    S.account = await S.signer.getAddress();
    setConnectLabel(short(S.account));
    if (!S.preview) {
      S.zaiqaW = new ethers.Contract(CONFIG.ZAIQA_ADDRESS, ZAIQA_ABI, S.signer);
      S.isAdmin = same(await S.zaiqa.owner(), S.account);
      await refreshMine();
    }
    renderCurrent();
  } catch (e) {
    if (!silent) toast(esc(errMsg(e)), "err");
  }
}

async function switchNetwork() {
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CONFIG.CHAIN_HEX }] });
  } catch (e) {
    if (e.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: CONFIG.CHAIN_HEX, chainName: CONFIG.CHAIN_NAME, rpcUrls: [CONFIG.RPC_URL], nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 }, blockExplorerUrls: [CONFIG.EXPLORER] }],
      });
    } else toast(esc(errMsg(e)), "err");
  }
}

function setConnectLabel(t) { $("#connectBtn").textContent = t; }

function noWalletHtml() {
  const dapp = `https://metamask.app.link/dapp/${location.host}${location.pathname}${location.search}`;
  return `<h3>You need a wallet</h3>
    <p>Zaiqa stores your visits and reviews on the Ethereum Sepolia testnet, so you need MetaMask to sign in.</p>
    <div class="d-actions" style="margin-top:1.2rem">
      <a class="btn btn-chili" href="${dapp}">Open in the MetaMask app</a>
      <a class="btn btn-ghost" href="https://metamask.io/download/" target="_blank" rel="noopener">Install MetaMask</a>
    </div>`;
}

async function refreshAll() {
  if (S.preview) return;
  const list = await S.zaiqa.getAllRestaurants();
  S.restaurants = list.map((r, i) => normRestaurant(r, i));
}

async function refreshMine() {
  if (S.preview || !S.account) return;
  const [bal, st, rv] = await Promise.all([
    S.token.balanceOf(S.account),
    S.zaiqa.getStampsOf(S.account),
    S.zaiqa.getReviewsBy(S.account),
  ]);
  S.balance = Number(ethers.formatEther(bal));
  S.myStamps = st.ids.map((id, i) => ({ id: Number(id), restaurantId: Number(st.stamps[i].restaurantId), trust: Number(st.stamps[i].trust), timestamp: Number(st.stamps[i].timestamp), reviewed: st.stamps[i].reviewed }));
  S.myReviews = rv.map(normReview);
  $("#zqaPill").hidden = false;
  $("#zqaBal").textContent = S.balance.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

async function afterWrite() { await Promise.all([refreshAll(), refreshMine()]); renderCurrent(); }

/* ───────────────────────── 6. Router ───────────────────────── */
const VIEWS = ["home", "explore", "hungry", "passport", "leaderboard", "restaurants"];
function currentView() { const v = location.hash.replace("#", "").split("?")[0]; return VIEWS.includes(v) ? v : "home"; }
function route() {
  closeDrawer();
  const v = currentView();
  $$(".view").forEach((s) => (s.hidden = s.dataset.view !== v));
  $$(".tabs a").forEach((a) => (a.dataset.nav === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  renderCurrent();
  window.scrollTo({ top: 0 });
}
function renderCurrent() {
  const v = currentView();
  ({ home: renderHome, explore: renderExplore, hungry: renderHungry, passport: renderPassport, leaderboard: renderLeaderboard, restaurants: renderDash }[v])();
}

/* ───────────────────────── 7. HOME ───────────────────────── */
async function renderHome() {
  const set = (k, v) => ($(`[data-stat="${k}"]`).textContent = v);
  if (S.preview) { set("restaurants", SEED.length); ["stamps", "reviews", "members"].forEach((k) => set(k, 0)); return; }
  try {
    const [r, s, v, m] = await Promise.all([S.zaiqa.restaurantCount(), S.zaiqa.stampCount(), S.zaiqa.reviewCount(), S.zaiqa.memberCount()]);
    set("restaurants", r); set("stamps", s); set("reviews", v); set("members", m);
  } catch { /* RPC hiccup, keep dashes */ }
}

/* ───────────────────────── 8. EXPLORE ───────────────────────── */
function sealSvg(verified) {
  return `<svg class="seal ${verified ? "seal-verified" : "seal-open"}" viewBox="0 0 48 48" role="img" aria-label="${verified ? "Verified restaurant" : "Unclaimed listing"}">
    <path fill="currentColor" d="M24 1l4.6 4.2 6.2-.7 1.8 6 5.6 2.8-1 6.2 3.8 5-3.8 5 1 6.2-5.6 2.8-1.8 6-6.2-.7L24 47l-4.6-4.2-6.2.7-1.8-6-5.6-2.8 1-6.2L3 24l3.8-5-1-6.2 5.6-2.8 1.8-6 6.2.7z"/>
    ${verified ? '<path d="M15 24.5l6 6 12-13" fill="none" stroke="#FFFCF2" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>' : '<circle cx="24" cy="24" r="7" fill="none" stroke="#FFFCF2" stroke-width="3.5"/>'}
  </svg>`;
}
function cuisines() { return ["All", ...new Set(S.restaurants.map((r) => r.cuisine))]; }

function renderExplore() {
  $("#cuisineFilters").innerHTML = cuisines().map((c) => `<button class="chip" data-cuisine="${esc(c)}" aria-pressed="${c === S.filter}">${esc(c)}</button>`).join("");
  const q = S.query.toLowerCase();
  const list = S.restaurants.filter((r) => (S.filter === "All" || r.cuisine === S.filter) && (!q || `${r.name} ${r.area} ${r.cuisine}`.toLowerCase().includes(q)));
  $("#restaurantGrid").innerHTML = list.length ? list.map(boardHtml).join("") : `<p class="board-empty">No restaurant matches that. Try another sector or cuisine.</p>`;
}
function boardHtml(r) {
  const a = avg(r);
  const mine = S.myStamps.filter((s) => s.restaurantId === r.id).length;
  return `<button class="board" data-open="${r.id}">
    <div class="board-top"><span class="board-cuisine">${esc(r.cuisine)}</span>${sealSvg(r.claimed)}</div>
    <div><h3>${esc(r.name)}</h3><p class="board-area">${esc(r.area)}</p>${!r.lat ? '<p class="flag-check">Location not set</p>' : ""}</div>
    <div class="board-foot">
      <div>${a ? `<span class="score">${a.toFixed(1)}<small>/10</small></span>` : `<span class="board-empty">No reviews yet</span>`}</div>
      <div style="text-align:right">${r.reviews} review${r.reviews === 1 ? "" : "s"}<br>${mine ? `you've been ${mine}×` : `${r.visits} visit${r.visits === 1 ? "" : "s"}`}</div>
    </div>
  </button>`;
}

async function openRestaurant(id) {
  const r = S.restaurants[id];
  if (!r) return;
  const a = avg(r);
  const owned = same(r.owner, S.account);
  const unreviewed = S.myStamps.find((s) => s.restaurantId === id && !s.reviewed);
  openDrawer(`
    <div class="d-meta"><span>${esc(r.cuisine)}</span><span>${esc(r.area)}</span><span>${r.claimed ? "Verified restaurant" : "Unclaimed listing"}</span></div>
    <h2 class="d-title" id="drawerTitle">${esc(r.name)}</h2>
    <div class="d-scores">
      <div><b>${a ? a.toFixed(1) : "–"}</b><span>${r.verifiedReviews ? "verified avg" : "average"}</span></div>
      <div><b>${r.verifiedReviews}</b><span>verified reviews</span></div>
      <div><b>${r.visits}</b><span>visits stamped</span></div>
    </div>
    <div class="d-actions">
      ${unreviewed ? `<button class="btn btn-chili" data-review="${unreviewed.id}">Review your visit</button>` : ""}
      ${r.claimed
        ? `<button class="btn btn-ink" data-scan="${r.id}">I'm here: enter counter code</button>`
        : `<button class="btn btn-ink" data-checkin="${r.id}">Check in here</button>`}
      ${owned ? `<a class="btn btn-ghost" href="#restaurants" data-nav="restaurants">Open my dashboard</a>` : ""}
      ${!r.claimed ? `<button class="btn btn-ghost" data-claiminfo="${r.id}">I own this place</button>` : ""}
      <a class="btn btn-ghost" href="${mapsLink(r)}" target="_blank" rel="noopener">Directions</a>
    </div>
    <div class="d-section" id="perkSection"></div>
    <div class="d-section"><h3>Reviews from real visits</h3><div class="reviews" id="reviewList"><p class="board-empty">Loading reviews…</p></div></div>
  `);
  if (S.preview) { $("#reviewList").innerHTML = `<p class="board-empty">Reviews appear here once the contracts are connected.</p>`; return; }
  try {
    const [rv, pk] = await Promise.all([S.zaiqa.getReviewsOf(id), S.zaiqa.getPerksOf(id)]);
    const reviews = rv.map(normReview).sort((x, y) => y.timestamp - x.timestamp);
    $("#reviewList").innerHTML = reviews.length ? reviews.map(reviewSlip).join("") : `<p class="board-empty">No reviews yet. Visit, get your stamp, and write the first one.</p>`;
    const perks = pk.ids.map((pid, i) => ({ id: Number(pid), ...pk.perks[i] })).filter((p) => p.active);
    if (perks.length) {
      const myVisits = S.myStamps.filter((s) => s.restaurantId === id).length;
      $("#perkSection").innerHTML = `<h3>Perks for regulars</h3>` + perks.map((p) => `
        <div class="perk"><div><b>${esc(p.title)}</b><br><span class="small">${ethers.formatEther(p.cost)} ZQA · needs ${p.minVisits} visit${Number(p.minVisits) === 1 ? "" : "s"} (you have ${myVisits})</span></div>
        <button class="btn btn-sm btn-chili" data-redeem="${p.id}" ${myVisits < Number(p.minVisits) ? "disabled" : ""}>Redeem</button></div>`).join("");
    }
  } catch (e) {
    $("#reviewList").innerHTML = `<p class="board-empty">Couldn't load reviews: ${esc(errMsg(e))}</p>`;
  }
}

function reviewSlip(v) {
  const verified = v.trust === TRUST.VERIFIED;
  return `<article class="receipt review-slip">
    <div class="who"><span>${same(v.reviewer, S.account) ? "You" : short(v.reviewer)} <span class="trust ${verified ? "trust-verified" : "trust-self"}">${verified ? "verified visit" : "GPS check-in"}</span></span><span>${fmtDate(v.timestamp)}</span></div>
    ${v.dishes.map((d) => `<div class="receipt-row"><span>${esc(d.name)}</span><span>${d.score}/10</span></div>`).join("")}
    <div class="receipt-row total"><span>Overall</span><span class="big">${v.rating}/10</span></div>
    ${v.comment ? `<p class="comment">“${esc(v.comment)}”</p>` : ""}
  </article>`;
}

/* ── Check-ins ── */
function haversine(a, b, c, d) {
  const R = 6371000, t = (x) => (x * Math.PI) / 180;
  const dl = t(c - a), dg = t(d - b);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dg / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function getPosition() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error("This browser can't share its location."));
    navigator.geolocation.getCurrentPosition((p) => res(p.coords), () => rej(new Error("Location permission was denied.")), { enableHighAccuracy: true, timeout: 12000 });
  });
}

async function startCheckIn(id) {
  closeDrawer();
  const r = S.restaurants[id];
  openModal(`<h3>Check in at ${esc(r.name)}</h3><p>Checking your location…</p>`);
  let note = "";
  if (!r.lat) {
    note = "This listing has no saved location yet, so the GPS check is skipped.";
  } else {
    try {
      const c = await getPosition();
      const dist = haversine(c.latitude, c.longitude, r.lat, r.lng);
      if (dist > CONFIG.CHECKIN_RADIUS_M) {
        if (!CONFIG.DEMO_SKIP_GPS) {
          openModal(`<h3>You're not there yet</h3><p>You're about ${(dist / 1000).toFixed(1)} km from ${esc(r.name)}. Self check-ins only work within ${CONFIG.CHECKIN_RADIUS_M / 1000} km.</p>`);
          return;
        }
        note = `You're ${(dist / 1000).toFixed(1)} km away. Demo mode is on, so you can still check in. The stamp is labelled as a GPS check-in, the lower trust tier.`;
      } else note = `Location confirmed: you're ${Math.round(dist)} m from the restaurant.`;
    } catch (e) {
      if (!CONFIG.DEMO_SKIP_GPS) { openModal(`<h3>Location needed</h3><p>${esc(e.message)}</p>`); return; }
      note = `${e.message} Demo mode is on, so you can still check in.`;
    }
  }
  openModal(`<h3>Check in at ${esc(r.name)}</h3>
    <p>${esc(note)}</p>
    <p class="muted small" style="margin-top:.8rem">GPS can be spoofed, so this stamp counts as a self check-in. Reviews from it are shown with a grey label and earn 5 ZQA instead of 25.</p>
    <div class="d-actions" style="margin-top:1.2rem"><button class="btn btn-chili" data-confirm-checkin="${id}">Stamp my passport</button></div>`);
}

async function doCheckIn(id) {
  const rc = await tx("Self check-in", () => S.zaiqaW.selfCheckIn(id), "Checked in.");
  if (!rc) return;
  closeModal();
  slam(false, `Checked in at ${S.restaurants[id].name}`);
  await afterWrite();
  const sid = stampIdFrom(rc);
  if (sid !== null) setTimeout(() => openReview(sid), 2000);
}

function openCodeEntry(id, code = "") {
  closeDrawer();
  const r = S.restaurants[id];
  openModal(`<h3>Collect your stamp at ${esc(r.name)}</h3>
    <p>Scan the QR code at the counter with your phone camera, or type the code printed under it.</p>
    <form class="form" id="codeForm" data-id="${id}" style="margin-top:1rem">
      <label>Counter code<input name="code" value="${esc(code)}" required autocomplete="off" spellcheck="false" placeholder="zq…" /></label>
      <button class="btn btn-chili" type="submit">Collect verified stamp</button>
    </form>`);
}

async function doClaim(id, code) {
  const rc = await tx("Collecting your stamp", () => S.zaiqaW.claimVisit(id, code.trim()), "Verified visit stamped. +10 ZQA");
  if (!rc) return;
  closeModal();
  history.replaceState(null, "", location.pathname + "#passport");
  slam(true, `Verified visit: ${S.restaurants[id]?.name || ""}`);
  await afterWrite();
  route();
  const sid = stampIdFrom(rc);
  if (sid !== null) setTimeout(() => openReview(sid), 2000);
}

function claimInfo(id) {
  const r = S.restaurants[id];
  openModal(`<h3>Claim ${esc(r.name)}</h3>
    <p>Real owners can take over this listing and start issuing QR codes. Send the Zaiqa team your wallet address and proof you run the restaurant (a business card or the restaurant's official account is enough). We assign the listing to your wallet on-chain.</p>
    <p class="muted small" style="margin-top:.8rem">Listing #${r.id}${S.account ? ` · your wallet ${short(S.account)}` : ""}</p>`);
}

/* ── Reviews ── */
function openReview(stampId) {
  const s = S.myStamps.find((x) => x.id === stampId);
  const r = s ? S.restaurants[s.restaurantId] : null;
  openModal(`<h3>How was ${esc(r?.name || "it")}?</h3>
    <form class="form" id="reviewForm" data-stamp="${stampId}">
      <div><p style="font-weight:600;font-size:.875rem;margin-bottom:.4rem">Overall</p>
        <div class="rating-dial" id="ratingDial">${Array.from({ length: 10 }, (_, i) => `<button type="button" data-rate="${i + 1}" aria-pressed="false">${i + 1}</button>`).join("")}</div></div>
      <div><p style="font-weight:600;font-size:.875rem;margin-bottom:.4rem">What did you eat?</p>
        <div id="dishRows"></div>
        <button type="button" class="btn btn-sm btn-ghost" id="addDish" style="margin-top:.5rem">Add a dish</button></div>
      <label>A line for future you<textarea name="comment" maxlength="240" placeholder="e.g. Pulao was perfect, skip the raita, go after 9pm"></textarea></label>
      <button class="btn btn-chili" type="submit">Post review</button>
      <p class="muted small">Posted reviews are permanent. Nobody can edit or delete them, including you.</p>
    </form>`);
  addDishRow();
}
function addDishRow() {
  const rows = $("#dishRows");
  if (!rows || rows.children.length >= 5) return;
  const d = document.createElement("div");
  d.className = "dish-row";
  d.style.marginBottom = ".4rem";
  d.innerHTML = `<input placeholder="Dish name" maxlength="32" aria-label="Dish name"/><input type="number" min="1" max="10" placeholder="/10" aria-label="Dish score"/><button type="button" class="icon-btn" aria-label="Remove dish">×</button>`;
  d.querySelector("button").onclick = () => d.remove();
  rows.append(d);
}
async function submitReview(form) {
  const stampId = Number(form.dataset.stamp);
  const rating = Number($("#ratingDial [aria-pressed='true']")?.dataset.rate || 0);
  if (!rating) return toast("Pick an overall score from 1 to 10.", "err");
  const dishes = $$(".dish-row", form).map((row) => {
    const [n, s] = row.querySelectorAll("input");
    const name = n.value.replace(/[|:]/g, " ").trim();
    const score = Math.round(Number(s.value));
    return name && score >= 1 && score <= 10 ? `${name}:${score}` : null;
  }).filter(Boolean).join("|");
  const comment = form.elements.comment.value.trim();
  const verified = S.myStamps.find((x) => x.id === stampId)?.trust === TRUST.VERIFIED;
  const rc = await tx("Posting review", () => S.zaiqaW.submitReview(stampId, rating, dishes, comment), `Review posted. +${verified ? 25 : 5} ZQA`);
  if (!rc) return;
  closeModal();
  await afterWrite();
}

/* ── Perks ── */
async function redeem(perkId) {
  const rc = await tx("Redeeming perk", () => S.zaiqaW.redeemPerk(perkId), "Perk redeemed. Show this screen at the counter.");
  if (rc) await afterWrite();
}

/* ───────────────────────── 9. I'M HUNGRY ───────────────────────── */
function renderHungry() {
  $("#moodFilters").innerHTML = ["Any", ...cuisines().slice(1)].map((c) => `<button class="chip" data-mood="${esc(c)}" aria-pressed="${c === S.mood}">${esc(c)}</button>`).join("");
  $("#friendList").innerHTML = S.friends.map((f, i) => `<li>${short(f)}<button aria-label="Remove friend" data-unfriend="${i}">×</button></li>`).join("");
}

async function pick() {
  const btn = $("#pickBtn");
  btn.disabled = true;
  try {
    const pool = S.restaurants.filter((r) => S.mood === "Any" || r.cuisine === S.mood);
    if (!pool.length) return toast("Nothing matches that mood yet. Try Any.", "err");

    // Gather ratings: me + friends (read from chain)
    const people = [];
    if (S.account) people.push({ who: "You", reviews: S.myReviews });
    if (!S.preview) {
      for (const f of S.friends) {
        try { people.push({ who: short(f), reviews: (await S.zaiqa.getReviewsBy(f)).map(normReview) }); } catch { /* skip bad address */ }
      }
    }
    const scored = pool.map((r) => {
      const ratings = people.map((p) => {
        const mine = p.reviews.filter((v) => v.restaurantId === r.id);
        if (!mine.length) return null;
        const latest = mine.reduce((a, b) => (a.timestamp > b.timestamp ? a : b));
        return { who: p.who, rating: mine.reduce((s, v) => s + v.rating, 0) / mine.length, last: latest.timestamp };
      }).filter(Boolean);
      let score = 0, reason = "";
      if (ratings.length) {
        const mean = ratings.reduce((s, x) => s + x.rating, 0) / ratings.length;
        const veto = ratings.some((x) => x.rating < 5);
        const lastVisit = Math.max(...ratings.map((x) => x.last));
        const miss = Math.min(daysSince(lastVisit) / 7, 3);       // up to +3 if you haven't been in weeks
        score = mean + miss + (ratings.length - 1) * 1.5 - (veto ? 6 : 0);
        reason = ratings.map((x) => `${x.who} gave it ${x.rating.toFixed(0)}/10`).join(", ") +
          (daysSince(lastVisit) > 10 ? `, and it's been ${Math.round(daysSince(lastVisit))} days since the last visit.` : ".");
      } else {
        const a = avg(r);
        score = a ? a - 2.5 : 3 + Math.random();                    // community score, but your own memory wins
        reason = a ? `You haven't tried it yet, but verified diners rate it ${a.toFixed(1)}/10.` : "Nobody's reviewed it yet. Be the first.";
      }
      return { r, score, reason, known: ratings.length > 0 };
    }).sort((a, b) => b.score - a.score);

    const top = scored.slice(0, 3);
    const weights = top.map((t, i) => Math.max(0.5, t.score) * (3 - i));
    let x = Math.random() * weights.reduce((a, b) => a + b, 0), w = 0;
    for (let i = 0; i < top.length; i++) { x -= weights[i]; if (x <= 0) { w = i; break; } }
    const winner = top[w];
    await spin(winner.r.name, pool.map((p) => p.r?.name || p.name));
    $("#slotReason").innerHTML = `<b>${esc(winner.r.name)}.</b> ${esc(winner.reason)}`;
    $("#shortlist").innerHTML = top.map((t) => `
      <div class="short-card ${t === winner ? "win" : ""}">
        <h4>${esc(t.r.name)}</h4><p>${esc(t.r.cuisine)}, ${esc(t.r.area)}</p>
        <p style="margin-top:.4rem">${esc(t.reason)}</p>
        <div class="d-actions" style="margin:.7rem 0 0"><button class="btn btn-sm" data-open="${t.r.id}">Open</button><a class="btn btn-sm btn-ghost" href="${mapsLink(t.r)}" target="_blank" rel="noopener">Directions</a></div>
      </div>`).join("");
    if (!people.some((p) => p.reviews.length)) toast("Tip: once you review a few places, Zaiqa picks from your own favourites.", "", 6000);
  } finally {
    btn.disabled = false;
  }
}

function spin(finalName, names) {
  return new Promise((resolve) => {
    $("#slot").hidden = false;
    $("#slotReason").textContent = "";
    $("#shortlist").innerHTML = "";
    const reel = $("#slotReel");
    const seq = [];
    for (let i = 0; i < 24; i++) seq.push(names[randInt(names.length)]);
    seq.push(finalName);
    reel.innerHTML = seq.map((n) => `<div class="slot-item">${esc(n)}</div>`).join("");
    reel.style.transition = "none";
    reel.style.transform = "translateY(0)";
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      reel.style.transition = reduce ? "none" : "transform 2.6s cubic-bezier(.12,.75,.15,1)";
      reel.style.transform = `translateY(-${(seq.length - 1) * 150}px)`;
      setTimeout(resolve, reduce ? 50 : 2700);
    });
  });
}

/* ───────────────────────── 10. PASSPORT ───────────────────────── */
function renderPassport() {
  if (!S.account) {
    $("#ppHolder").textContent = "Connect your wallet";
    $("#ppRank").textContent = "—"; $("#ppBalance").textContent = "— ZQA";
    $("#rankFill").style.width = "0"; $("#rankNext").textContent = "";
    $("#stampPage").innerHTML = `<div class="empty"><p>Your passport is empty until you connect a wallet.</p><button class="btn btn-chili" data-connect>Connect wallet</button></div>`;
    $("#dishMemory").innerHTML = "";
    return;
  }
  const st = { stamps: S.myStamps.length, verifiedStamps: S.myStamps.filter((s) => s.trust === TRUST.VERIFIED).length, reviews: S.myReviews.length };
  const p = points(st);
  const { r, next } = rankOf(p);
  $("#ppHolder").textContent = short(S.account);
  $("#ppRank").textContent = r.name;
  $("#ppBalance").textContent = `${S.balance.toLocaleString(undefined, { maximumFractionDigits: 0 })} ZQA`;
  $("#rankFill").style.width = next ? `${((p - r.at) / (next.at - r.at)) * 100}%` : "100%";
  $("#rankNext").textContent = next ? `${next.at - p} points to ${next.name}` : "Top rank reached";

  const stamps = [...S.myStamps].sort((a, b) => b.timestamp - a.timestamp);
  $("#stampPage").innerHTML = stamps.length ? stamps.map((s, i) => {
    const rest = S.restaurants[s.restaurantId];
    const tilt = ((s.id * 37) % 17) - 8;
    return `<div class="pstamp ${s.trust === TRUST.VERIFIED ? "verified" : "self"}">
      <div class="pstamp-ring" style="transform:rotate(${tilt}deg)">${esc(rest?.name || "Restaurant")}</div>
      <small>${fmtDate(s.timestamp)} · ${s.trust === TRUST.VERIFIED ? "verified" : "check-in"}</small>
      ${s.reviewed ? "" : `<button class="btn btn-sm btn-chili" data-review="${s.id}">Review</button>`}
    </div>`;
  }).join("") : `<div class="empty"><p>No stamps yet. Visit a restaurant on Zaiqa and scan their counter code, or check in at an unclaimed listing.</p><a class="btn btn-ink" href="#explore" data-nav="explore">Find a place</a></div>`;

  const dishes = [];
  for (const v of S.myReviews) for (const d of v.dishes) dishes.push({ ...d, where: S.restaurants[v.restaurantId]?.name || "", when: v.timestamp });
  dishes.sort((a, b) => b.score - a.score || b.when - a.when);
  $("#dishMemory").innerHTML = dishes.length ? dishes.map((d) => `
    <div class="dish-line"><b>${esc(d.name)}</b><b>${d.score}/10</b><span>${esc(d.where)}, ${fmtDate(d.when)}</span><span></span><div class="bar"><i style="width:${d.score * 10}%"></i></div></div>`).join("")
    : `<p class="board-empty">Rate dishes in your reviews and they'll show up here.</p>`;
}

/* ───────────────────────── 11. LEADERBOARD ───────────────────────── */
async function renderLeaderboard() {
  const el = $("#leaderboard");
  if (S.preview) { el.innerHTML = `<p class="board-empty">The leaderboard fills up once the contracts are live.</p>`; return; }
  el.innerHTML = `<p class="board-empty">Reading the chain…</p>`;
  try {
    const { users, stats } = await S.zaiqa.getLeaderboard();
    const rows = users.map((u, i) => {
      const st = { stamps: Number(stats[i].stamps), verifiedStamps: Number(stats[i].verifiedStamps), reviews: Number(stats[i].reviews) };
      return { u, st, p: points(st), earned: Number(ethers.formatEther(stats[i].earned)) };
    }).sort((a, b) => b.p - a.p).slice(0, 25);
    el.innerHTML = rows.length ? rows.map((x) => `
      <li class="lb-row ${same(x.u, S.account) ? "me" : ""}">
        <div><span class="addr">${same(x.u, S.account) ? "You" : short(x.u)}</span><br><span class="rank-name">${rankOf(x.p).r.name} · ${x.st.stamps} stamps, ${x.st.reviews} reviews, ${x.earned.toFixed(0)} ZQA earned</span></div>
        <span></span><span class="pts">${x.p}</span>
      </li>`).join("") : `<p class="board-empty">Nobody's on the board yet. Collect a stamp to be first.</p>`;
  } catch (e) {
    el.innerHTML = `<p class="board-empty">Couldn't read the leaderboard: ${esc(errMsg(e))}</p>`;
  }
}

/* ───────────────────────── 12. RESTAURANT DASHBOARD ───────────────────────── */
function renderDash() {
  const mine = S.restaurants.filter((r) => same(r.owner, S.account));
  $("#myRestaurants").innerHTML = !S.account
    ? `<p class="muted">Connect your wallet to see restaurants you own.</p>`
    : mine.length ? mine.map((r) => `
      <div class="mine">
        <div class="mine-head"><b>${esc(r.name)}</b><span class="small">${r.visits} visits, ${r.reviews} reviews</span></div>
        <div class="mine-actions">
          <button class="btn btn-sm btn-chili" data-qr="${r.id}">Show counter QR</button>
          <button class="btn btn-sm" data-newperk="${r.id}">Create perk</button>
          <button class="btn btn-sm btn-ghost" data-open="${r.id}">View page</button>
        </div>
      </div>`).join("")
    : `<p class="muted">You don't own a restaurant yet. Register one below. A campus café works great for a live demo.</p>`;

  $("#adminPanel").hidden = !S.isAdmin;
  if (S.isAdmin) $("#assignSelect").innerHTML = S.restaurants.map((r) => `<option value="${r.id}">#${r.id} ${esc(r.name)}${r.claimed ? " (claimed)" : ""}</option>`).join("");
}

const codeKey = (id) => `zaiqa-codes-${CONFIG.ZAIQA_ADDRESS}-${id}`;
const codeHash = (id, code) => ethers.solidityPackedKeccak256(["uint256", "string"], [id, code]);
function claimUrl(id, code, viaMetaMask) {
  const base = `${location.host}${location.pathname}?r=${id}&c=${encodeURIComponent(code)}`;
  return viaMetaMask ? `https://metamask.app.link/dapp/${base}` : `${location.protocol}//${base}`;
}

async function openCounterQR(id) {
  const r = S.restaurants[id];
  let codes = store.get(codeKey(id), []);
  // drop codes the chain says are already used
  if (codes.length) {
    const live = await Promise.all(codes.map((c) => S.zaiqa.validCode(id, codeHash(id, c)).catch(() => true)));
    codes = codes.filter((_, i) => live[i]);
    store.set(codeKey(id), codes);
  }
  if (!codes.length) {
    openModal(`<h3>Counter QR for ${esc(r.name)}</h3>
      <p>You need a batch of one-time codes first. Zaiqa makes ${CONFIG.CODES_PER_BATCH} random codes on this device and puts only their hashes on-chain, so nobody can guess them.</p>
      <div class="d-actions" style="margin-top:1.2rem"><button class="btn btn-chili" data-gencodes="${id}">Create ${CONFIG.CODES_PER_BATCH} codes</button></div>`);
    return;
  }
  showQR(id, codes);
}

async function generateCodes(id) {
  const fresh = Array.from({ length: CONFIG.CODES_PER_BATCH }, randCode);
  const rc = await tx("Issuing counter codes", () => S.zaiqaW.issueVisitCodes(id, fresh.map((c) => codeHash(id, c))), `${fresh.length} codes are live.`);
  if (!rc) return;
  store.set(codeKey(id), [...store.get(codeKey(id), []), ...fresh]);
  showQR(id, store.get(codeKey(id), []));
}

function showQR(id, codes) {
  const r = S.restaurants[id];
  const viaMM = store.get("zaiqa-qr-mm", true);
  const code = codes[0];
  const qr = qrcode(0, "M");
  qr.addData(claimUrl(id, code, viaMM));
  qr.make();
  openModal(`<h3>Scan to collect your Zaiqa stamp</h3>
    <p>${esc(r.name)}. Each code works once, and a fresh one appears as soon as it's used.</p>
    <div class="qr-box">${qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true })}</div>
    <p class="qr-meta">Code: <b>${esc(code)}</b><br><span class="code-left">${codes.length}</span> codes left in this batch</p>
    <label class="small" style="display:flex;gap:.5rem;align-items:center;justify-content:center;margin-top:.8rem">
      <input type="checkbox" id="mmToggle" ${viaMM ? "checked" : ""}/> QR opens straight in the MetaMask app (best for phones)
    </label>
    <div class="d-actions" style="justify-content:center;margin-top:1rem"><button class="btn btn-sm btn-ghost" data-gencodes="${id}">Add ${CONFIG.CODES_PER_BATCH} more codes</button></div>`);
  $("#mmToggle").onchange = (e) => { store.set("zaiqa-qr-mm", e.target.checked); showQR(id, codes); };
  clearInterval(S.qrTimer);
  S.qrTimer = setInterval(async () => {
    try {
      const stillValid = await S.zaiqa.validCode(id, codeHash(id, code));
      if (!stillValid) {
        clearInterval(S.qrTimer);
        const left = codes.slice(1);
        store.set(codeKey(id), left);
        toast("A customer just collected a stamp. Fresh code ready.", "ok");
        await refreshAll();
        if (left.length) showQR(id, left); else openCounterQR(id);
      }
    } catch { /* keep polling */ }
  }, 4000);
}

function openPerkForm(id) {
  openModal(`<h3>New perk for ${esc(S.restaurants[id].name)}</h3>
    <form class="form" id="perkForm" data-id="${id}">
      <label>What do they get?<input name="title" maxlength="64" required placeholder="Free doodh patti"/></label>
      <label>Price in ZQA<input name="cost" type="number" min="1" step="1" required value="50"/></label>
      <label>Minimum visits<input name="min" type="number" min="0" step="1" required value="2"/></label>
      <button class="btn btn-chili" type="submit">Create perk</button>
    </form>`);
}

/* ───────────────────────── 13. Events ───────────────────────── */
function bind() {
  window.addEventListener("hashchange", route);
  $("#connectBtn").onclick = () => connect(false);
  $("#drawerClose").onclick = closeDrawer;
  $("#drawerScrim").onclick = closeDrawer;
  $("#modalClose").onclick = closeModal;
  $("#modalScrim").addEventListener("click", (e) => { if (e.target.id === "modalScrim") closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); closeDrawer(); } });
  $("#searchInput").addEventListener("input", (e) => { S.query = e.target.value; renderExplore(); });
  $("#pickBtn").onclick = pick;
  $("#addFriendBtn").onclick = () => {
    const v = $("#friendInput").value.trim();
    if (!ethers.isAddress(v)) return toast("That doesn't look like a wallet address (0x…, 42 characters).", "err");
    if (!S.friends.some((f) => same(f, v)) && !same(v, S.account)) S.friends.push(ethers.getAddress(v));
    $("#friendInput").value = "";
    renderHungry();
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, a");
    if (!t) return;
    const d = t.dataset;
    if (d.nav && t.closest(".drawer")) closeDrawer();
    if (d.connect !== undefined) connect(false);
    else if (d.cuisine) { S.filter = d.cuisine; renderExplore(); }
    else if (d.mood) { S.mood = d.mood; renderHungry(); }
    else if (d.unfriend) { S.friends.splice(Number(d.unfriend), 1); renderHungry(); }
    else if (d.open) { closeModal(); openRestaurant(Number(d.open)); }
    else if (d.checkin) startCheckIn(Number(d.checkin));
    else if (d.confirmCheckin) doCheckIn(Number(d.confirmCheckin));
    else if (d.scan) openCodeEntry(Number(d.scan));
    else if (d.claiminfo) { closeDrawer(); claimInfo(Number(d.claiminfo)); }
    else if (d.review) { closeDrawer(); openReview(Number(d.review)); }
    else if (d.rate) { $$("#ratingDial button").forEach((b) => b.setAttribute("aria-pressed", b === t)); }
    else if (t.id === "addDish") addDishRow();
    else if (d.redeem) { closeDrawer(); redeem(Number(d.redeem)); }
    else if (d.qr) openCounterQR(Number(d.qr));
    else if (d.gencodes) generateCodes(Number(d.gencodes));
    else if (d.newperk) openPerkForm(Number(d.newperk));
  });

  document.addEventListener("submit", async (e) => {
    const f = e.target;
    e.preventDefault();
    const fid = f.getAttribute("id");
    if (fid === "codeForm") doClaim(Number(f.dataset.id), f.elements.code.value);
    if (fid === "reviewForm") submitReview(f);
    if (fid === "perkForm") {
      const id = Number(f.dataset.id);
      const rc = await tx("Creating perk", () => S.zaiqaW.createPerk(id, f.elements.title.value.trim(), ethers.parseEther(String(Math.round(f.elements.cost.value))), Number(f.elements.min.value)), "Perk is live.");
      if (rc) closeModal();
    }
    if (fid === "registerForm") {
      const lat = Math.round(Number(f.lat.value || 0) * 1e6), lng = Math.round(Number(f.lng.value || 0) * 1e6);
      const rc = await tx("Registering restaurant", () => S.zaiqaW.registerRestaurant(sanitizeName(f.name.value), sanitizeName(f.area.value), sanitizeName(f.cuisine.value), lat, lng), "Restaurant registered. You can now show a counter QR.");
      if (rc) { f.reset(); await afterWrite(); }
    }
    if (fid === "assignForm") {
      if (!ethers.isAddress(f.elements.owner.value.trim())) return toast("Owner must be a wallet address.", "err");
      const rc = await tx("Assigning owner", () => S.zaiqaW.assignOwner(Number(f.elements.listing.value), f.elements.owner.value.trim()), "Owner assigned.");
      if (rc) await afterWrite();
    }
  });

  $("#useMyLocation").onclick = async () => {
    try {
      const c = await getPosition();
      const f = $("#registerForm");
      f.lat.value = c.latitude.toFixed(6); f.lng.value = c.longitude.toFixed(6);
      $("#locHint").textContent = `Saved: ${c.latitude.toFixed(4)}, ${c.longitude.toFixed(4)}`;
    } catch (e) { toast(esc(e.message), "err"); }
  };

  $("#seedBtn").onclick = async () => {
    if (S.restaurants.length && !confirm(`There are already ${S.restaurants.length} listings. Add the 15 Islamabad listings again?`)) return;
    const items = SEED.map((r) => ({ name: r.name, area: r.area, cuisine: r.cuisine, lat: Math.round(r.lat * 1e6), lng: Math.round(r.lng * 1e6) }));
    const rc = await tx("Loading Islamabad listings", () => S.zaiqaW.addListings(items), "15 listings are on-chain.");
    if (rc) await afterWrite();
  };
}

/* ───────────────────────── 14. Boot ───────────────────────── */
async function boot() {
  bind();
  S.preview = !CONFIG.ZAIQA_ADDRESS || !CONFIG.TOKEN_ADDRESS;
  if (S.preview) {
    const b = $("#setupBanner");
    b.hidden = false;
    b.innerHTML = `Preview mode: the contracts aren't connected yet. Deploy them in Remix, then paste both addresses into <code>CONFIG</code> at the top of <code>script.js</code>.`;
    S.restaurants = SEED.map((r, i) => ({ id: i, ...r, owner: ethers.ZeroAddress, claimed: false, visits: 0, reviews: 0, ratingSum: 0, verifiedReviews: 0, verifiedRatingSum: 0 }));
  } else {
    S.read = new ethers.JsonRpcProvider(CONFIG.RPC_URL, CONFIG.CHAIN_ID, { staticNetwork: true });
    S.zaiqa = new ethers.Contract(CONFIG.ZAIQA_ADDRESS, ZAIQA_ABI, S.read);
    S.token = new ethers.Contract(CONFIG.TOKEN_ADDRESS, TOKEN_ABI, S.read);
    try { await refreshAll(); } catch (e) { toast(`Couldn't reach Sepolia: ${esc(errMsg(e))}`, "err", 8000); }
  }
  if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", () => location.reload());
    window.ethereum.on?.("chainChanged", () => location.reload());
    await connect(true);
  }
  route();

  // Deep link from a counter QR: ?r=<restaurantId>&c=<code>
  const q = new URLSearchParams(location.search);
  if (q.has("r") && q.has("c")) {
    const id = Number(q.get("r"));
    if (S.restaurants[id]) {
      openCodeEntry(id, q.get("c"));
      if (!S.account) toast("Connect your wallet to collect the stamp.", "", 6000);
    }
  }
}
boot();
