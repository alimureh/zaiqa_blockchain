# Deploying Zaiqa — Remix → Sepolia → Vercel

Total time: ~30 minutes. You need MetaMask with some **Sepolia ETH** (free from a Sepolia faucet — e.g. Google Cloud Web3 faucet, Alchemy or Infura faucet).

---

## Part A — Deploy the contracts in Remix

1. Open **https://remix.ethereum.org**.
2. In the File Explorer, create `ZaiqaToken.sol` and `Zaiqa.sol` and paste in the files from `contracts/`.
   Remix automatically downloads the `@openzeppelin/...` imports.
3. **Solidity Compiler** tab:
   - Compiler: **0.8.24** (any 0.8.20+ works)
   - Open **Advanced Configurations** → tick **Enable optimization**, runs = **200**
     ⚠️ Without the optimizer `Zaiqa` is too big to deploy (37 KB > 24 KB limit). With it: 22.9 KB ✔
   - EVM version: default (or `shanghai`/`cancun`)
   - Compile `ZaiqaToken.sol`, then `Zaiqa.sol`.
4. **Deploy & Run** tab:
   - Environment: **Injected Provider – MetaMask**. Make sure MetaMask is on **Sepolia**.
   - Contract `ZaiqaToken` → **Deploy** → confirm. Copy its address.
   - Contract `Zaiqa` → paste the token address into the `token` field next to Deploy → **Deploy** → confirm. Copy its address.
5. Connect them: under the deployed **ZaiqaToken**, open `setEngine`, paste the **Zaiqa** address → transact.
   (Without this step rewards fail with "caller is not the Zaiqa engine".)
6. *(Recommended)* Verify both contracts on Etherscan with the **Contract Verification – Etherscan** plugin in Remix (needs a free Etherscan API key). Verified source looks great in the demo.

Write down:
```
ZaiqaToken: 0x...
Zaiqa:      0x...
Deployer:   0x...   (this wallet is the platform admin)
```

## Part B — Connect the frontend

1. Open `frontend/script.js` and fill in the top of `CONFIG`:
   ```js
   TOKEN_ADDRESS: "0x...ZaiqaToken",
   ZAIQA_ADDRESS: "0x...Zaiqa",
   ```
2. **Before seeding**, check the `SEED` list just below it. Five entries still need their sector and location
   (Umani, Umai, Golden Crust, Jessicas, Crustology). Put in the real sector and the restaurant's coordinates
   (Google Maps → right-click the place → click the coordinates to copy them). Listings are permanent once seeded.
3. Test locally: in VS Code, right-click `frontend/index.html` → **Open with Live Server**
   (opening the file directly with `file://` won't work with MetaMask).
4. Connect with the **deployer** wallet → **For restaurants** → **Load 15 Islamabad listings** → confirm.

## Part C — Put it on Vercel

1. Push the whole project to a GitHub repo.
2. Go to **vercel.com** → *Add New → Project* → import the repo.
3. **Root Directory: `frontend`**. Framework preset: **Other**. No build command.
4. Deploy → you get `https://<name>.vercel.app`. Put this link in the README.

## Part D — The campus café (live QR demo)

1. On a groupmate's laptop (a **different wallet** from yours), open the site → **For restaurants**.
2. Register: *Name* `Campus Café` (or the real café name, with their permission), *Area* your campus, *Cuisine* `Cafe`.
   Press **Use my current location** while standing in the café.
3. Click **Show counter QR** → **Create 10 codes** (one transaction). The QR appears full-size.
4. Customers scan with their phone camera → it opens directly in the **MetaMask app** → **Collect verified stamp**.
   The counter screen notices the code was used and shows a fresh one automatically.
5. Create a perk: **Create perk** → `Free chai`, 50 ZQA, min visits 1.

**If the real café agrees:** print the QR page or leave the laptop at the counter for a day, so classmates can collect real
stamps before your demo. **If not:** run it as "Zaiqa Test Kitchen" from your groupmate's laptop during the demo.

## Part E — Demo-day checklist

- [ ] 3 wallets funded with Sepolia ETH (you, groupmate = café owner, a spare for the teacher).
- [ ] MetaMask app installed on the phone you'll hand to your teacher, set to Sepolia, with a little ETH.
- [ ] A few real reviews posted by the group at places you actually ate at (no fake reviews of real restaurants).
- [ ] `DEMO_SKIP_GPS: true` in `CONFIG`, so GPS check-ins work inside the classroom (they are labelled as the lower trust tier).
      Set it to `false` for real-world use.
- [ ] Etherscan open in a tab on your Zaiqa contract → *Events* to show live proof.
- [ ] Try the "review without a stamp" moment once before the demo: connect a fresh wallet → open a restaurant → there is no review button,
      and calling `submitReview` directly in Remix reverts with *"no visit stamp - visit first!"*.

## Troubleshooting

| Message | Fix |
|---|---|
| *"Not enough Sepolia ETH for gas"* | Use a faucet. |
| *"caller is not the Zaiqa engine"* | You skipped `setEngine` (Part A step 5). |
| *"invalid or already-used code"* | That QR was already scanned. The counter screen shows the next one. |
| *"claimed restaurant - scan their QR instead"* | Self check-in only works on unclaimed listings. |
| Contract too large in Remix | Turn on the optimizer (Part A step 3). |
| Site shows the "Preview mode" banner | `CONFIG` addresses are still empty. |
| Data doesn't load | Public RPC hiccup. Refresh, or change `RPC_URL` to another Sepolia RPC (e.g. `https://rpc.sepolia.org`). |
