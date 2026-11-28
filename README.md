# ذائقہ Zaiqa — your taste, remembered. Reviews that can't be faked.

**MG3012 Blockchain Technology for Business — Final Project (Fall 2026)**

> **Live site:** `https://zaiqablockchain-frontend.vercel.app` &nbsp;·&nbsp; **Network:** Ethereum Sepolia
> **ZaiqaToken (ZQA):** `0xAa304E722A028e92bc474F35c1a6377c4196B4a4` &nbsp;·&nbsp; **Zaiqa (main + Visit Stamp NFT):** `0xccAf4Ba7ED1Dc41CDd964e406B518da0337f978c`
> **GitHub:** `https://github.com/alimureh/zaiqa_blockchain/tree/main`

---

## 1. The theme & the problem

*Zaiqa* (ذائقہ) is Urdu for **taste**. The project solves two everyday problems in Islamabad's food scene:

| Problem | How Zaiqa fixes it |
|---|---|
| **"Where should we eat?" → blank out.** We've all tried dozens of restaurants but can't remember how any of them were. | Every visit and every dish you rate is stored in your **Taste Memory**. The **I'm Hungry** button picks from places *you* already loved (and haven't been to in a while), or finds a place a whole group of friends rated well. |
| **Fake reviews.** Restaurants buy 5-star reviews on Google/Foodpanda; nobody can prove a reviewer actually ate there. | You can only review a place if you hold an on-chain **proof of visit** — a soulbound Visit Stamp NFT. One stamp = one review. Reviews can't be edited, deleted or bought — not even by the restaurant or by us. |

This fits a *Blockchain for Business* course because the value comes from what a normal database can't promise: **an operator-proof, publicly verifiable record of who visited and what they said.**

## 2. Features

- **Wallet connect** (MetaMask), auto-switch to Sepolia, deep link for MetaMask mobile.
- **Explore** 15 pre-loaded real Islamabad restaurants + any restaurant that registers itself. Filters by cuisine and search by sector.
- **Two trust tiers**
  - 🟢 **Verified visit** — the restaurant shows a one-time QR code at the counter. Scan → soulbound stamp + **10 ZQA**. Review → **+25 ZQA**.
  - ⚪ **GPS self check-in** — for unclaimed listings; browser checks you're within 1.5 km. Lower trust → review earns **5 ZQA** and is labelled grey.
- **Verified reviews** — overall score (1–10) + per-dish scores + a short note, displayed as receipts.
- **Food Passport** — your stamps (fully on-chain SVG NFTs), rank (Newbie → Zaiqa Legend), ZQA balance, and **Taste Memory** (every dish you've rated, best first).
- **I'm Hungry** — mood filter + optional friends' wallets → shortlist of 3 → slot-machine pick with an explanation ("You gave it 9/10, and it's been 23 days").
- **Leaderboard** — read straight from the contract.
- **Restaurant dashboard** — register a restaurant/campus café, show a **live counter QR** that auto-refreshes the moment a customer uses it, create **loyalty perks** (e.g. *Free chai — 50 ZQA, min 2 visits*).
- **Admin** — load the 15 Islamabad listings in one transaction; assign a listing to its verified real-world owner.

## 3. Smart contracts (`contracts/`)

### `ZaiqaToken.sol` — ERC-20 **Zaiqa (ZQA)**
Reward currency. 100,000 ZQA treasury minted to the deployer. Only the Zaiqa engine can mint rewards (`mintReward`) and move ZQA when a customer redeems a perk (`engineTransfer`) — so customers never need a separate `approve()` transaction.

### `Zaiqa.sol` — main contract + ERC-721 **Zaiqa Visit Stamp (ZSTAMP)**

**7 core functions**

| # | Function | Who | What it does |
|---|---|---|---|
| 1 | `registerRestaurant(name, area, cuisine, lat, lng)` | Restaurant / café | Lists a restaurant owned by the caller |
| 2 | `issueVisitCodes(id, bytes32[] hashes)` | Restaurant owner | Posts **hashes** of one-time QR codes (codes themselves never touch the chain until used) |
| 3 | `claimVisit(id, code)` | Customer | Checks `keccak256(id, code)`, burns the code, mints a **Verified** soulbound stamp, +10 ZQA |
| 4 | `selfCheckIn(id)` | Customer | Unclaimed listings only; 12h cooldown; mints a **Self check-in** stamp |
| 5 | `submitReview(stampId, rating, dishes, comment)` | Stamp holder | One review per stamp; updates restaurant averages; pays 25 or 5 ZQA |
| 6 | `createPerk(id, title, cost, minVisits)` | Restaurant owner | Loyalty reward priced in ZQA |
| 7 | `redeemPerk(perkId)` | Customer | Requires enough visits; moves ZQA customer → restaurant |

Admin helpers: `addListings(...)` (batch-seed unclaimed listings), `assignOwner(id, wallet)`.
Views: `getAllRestaurants`, `getReviewsOf`, `getReviewsBy`, `getStampsOf`, `getPerksOf`, `getLeaderboard`, `tokenURI` (fully on-chain SVG stamp art).

**Design decisions worth mentioning in the demo**
- **Soulbound stamps** — `_update` override blocks every transfer, so proof of visit can't be sold.
- **Hash-committed codes** — the restaurant publishes `keccak256(id, code)`; the plain code only appears on the QR. Guessing a code is infeasible.
- **On-chain art** — `tokenURI` returns Base64 JSON + SVG built inside the contract; no IPFS/server needed.
- **Why GPS is a lower tier** — a contract can't verify a phone's location (the *oracle problem*), so GPS stamps are labelled and rewarded less.

**Known limitations (and how production would fix them)**
- *Front-running a counter code*: a code is visible in the mempool for a few seconds. Fix: commit-reveal or a restaurant signature bound to the customer's address.
- *GPS spoofing*: fix with restaurant-issued codes only, or a location oracle.
- *Admin assigns owners*: centralised step; production could use a DAO vote or document attestation.
- *Strings on-chain cost gas*: fine on testnet; production would store review text on IPFS and keep only the hash on-chain.

## 4. Tools used

| Layer | Tool |
|---|---|
| Contracts | Solidity 0.8.24, OpenZeppelin Contracts 5 (ERC20, ERC721, Ownable, Base64, Strings) |
| Compile & deploy | **Remix IDE** + MetaMask (Injected Provider) → Sepolia |
| Frontend | HTML, CSS, vanilla JavaScript, **ethers.js v6** (bundled locally), qrcode-generator |
| Hosting | Vercel (static) |
| Testing | Local Ganache chain + ethers test script (`tests/`) and full browser walkthroughs |
| Fonts | Shrikhand, Schibsted Grotesk, Noto Nastaliq Urdu, Courier Prime (self-hosted) |

## 5. Deployment details

Full step-by-step: **`remix/DEPLOY.md`**. Summary:

1. Remix → compile with **Solidity 0.8.24 + optimization ON (200 runs)** (needed: `Zaiqa` is 22.9 KB, under the 24 KB limit only with the optimizer).
2. Deploy `ZaiqaToken` → deploy `Zaiqa(tokenAddress)` → call `ZaiqaToken.setEngine(zaiqaAddress)`.
3. Paste both addresses into `CONFIG` at the top of `frontend/script.js`.
4. Open the site with the deployer wallet → **For restaurants → Load 15 Islamabad listings**.
5. Push to GitHub → import in Vercel with **Root Directory = `frontend`**.

| Item | Value |
|---|---|
| Network | Sepolia (chainId 11155111) |
| ZaiqaToken | `0x…` |
| Zaiqa | `0x…` |
| Deployer / admin | `0x…` |

## 6. Testing

`tests/run-tests.js` deploys both contracts to a local chain and checks every rule (output in `tests/test-output.txt`):

- ✅ review **without a stamp** is rejected
- ✅ a counter code **can't be reused**
- ✅ self check-in at a **claimed** restaurant is rejected; **12h cooldown** enforced
- ✅ a stamp **can't be reviewed twice**
- ✅ stamps **can't be transferred** (soulbound)
- ✅ perks need enough visits; ZQA moves customer → restaurant on redeem
- ✅ rewards: verified visit 10 + verified review 25 = 35 ZQA; self check-in review 5 ZQA
- ✅ on-chain `tokenURI` returns valid JSON + SVG

Run it: `cd tests && npm install && npm test`.

## 7. Demo script (2–3 minutes)

1. **The problem (20s)** — "Ever been asked *where should we eat* and blanked? And can you trust a 4.8 on Google?"
2. **Restaurant side (30s)** — groupmate's laptop is *Campus Café* → **Show counter QR**.
3. **Customer side (45s)** — teacher scans with MetaMask on a phone → stamp slams down → leaves a review with dish scores → +35 ZQA.
4. **The proof (30s)** — try reviewing without a stamp → contract rejects it. Open the transaction on Etherscan.
5. **The payoff (30s)** — **I'm Hungry** → slot machine picks from *your* history and explains why.

## 8. Folder structure

```
zaiqa/
├── contracts/
│   ├── ZaiqaToken.sol        ERC-20 (ZQA)
│   └── Zaiqa.sol             main contract + soulbound ERC-721 stamps
├── frontend/
│   ├── index.html
│   ├── script.js             ← CONFIG (addresses) at the top
│   ├── style.css
│   ├── vendor/               ethers.js, qrcode (local, works offline)
│   └── fonts/
├── remix/
│   ├── DEPLOY.md             Remix + Vercel + campus café guide
│   └── compiler-settings.json
├── tests/                    local test suite + output
├── screenshots/
└── README.md
```

## 9. Notes on real restaurants

The 15 Islamabad listings contain public information only (name, sector, cuisine, approximate location) and are shown as **unclaimed** until the real owner claims them. No logos, no partnership implied, and every review on the platform must come from a real visit.

## 10. Team

- Member 1 — `Alishba Mughees`, `24I-5520`
- Member 2 — `Maryam Adil`, `24I-5629`
- Member 3 — `Khudija Irshad`, `24I-5548`
