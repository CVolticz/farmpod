# FarmPod 🌾

A 3D mobile farm tycoon game: run through the wheat field to harvest bales,
stack them in a wobbling tower on your back, unload them at the market
table beside each field for the customers queued there, collect the cash
pile beside the table, and buy upgrades.

Built with **Three.js + TypeScript + Vite**, wrapped for iOS/Android with
**Capacitor**. All models are chunky low-poly primitives built in code — no
external art or audio assets. Progress saves to `localStorage`.

## How to play

- **Drag on the right side** — a floating joystick appears under your thumb
  and steers the farmer (WASD / arrow keys work on desktop). Left-handed?
  Open **⚙️ Settings** and switch **Joystick side** to **Left**; the choice
  applies immediately and is saved.
- **Run through the wheat field** (through the yard's west gate) to harvest it. Bales stack on your back; the
  cleared swath regrows over time.
- **Each product sells at a market table beside its own field** — a wooden
  table with a sign and the product's bin on top, right by that field's
  gate (🌾 wheat table by the wheat field, 🥚 egg table by the coop, …).
  Stand in the white ring at the matching table to unload: unloading is
  unconditional, goods fly onto the table in parallel batches whether or
  not a customer wants them yet, and stock visibly piles up on the
  tabletop under an icon + count label. Each table holds **100 units**
  (`DROP_AREA_CAPACITY` in `src/config.ts`); producer stockpiles also
  hold 100. Backpack carry capacity is separate and upgradeable. A locked
  field's table sits covered with a price tag until you buy the field.
- **Customers line up at the table for what they want.** Order wheat and
  they queue in front of the wheat table; buy the 🥚 coop and egg
  customers start lining up at the egg table — no central market row.
  Each lane holds 3; total footfall grows with every table you open, and
  tables serve their lane fronts in parallel, even while you're off
  harvesting. When an order is done, payment appears as a **cash pile on
  the green pad beside that table** — walk over it to collect.
- Spend cash in **⬆ Upgrades**: taller stack, faster boots, wider harvester,
  and better prices. The panel also has **🤖 Helpers** — automation NPCs
  (teal shirts, straw hats) who walk from fields/producers carrying goods
  to the matching table and collect cash from the table pads into your
  balance, routing through field gates. Hire up to 8 helpers ($500,
  ×1.8 each), upgrade their speed (+10%/level, $300) and carry capacity
  (+4/level, $250). A maxed crew keeps every table stocked and the cash
  collected with no player carrying — the endgame is a **fully automated
  farm** while you explore and set up more stations.
- The panel also has **🌻 Placeables** — items you buy
  and place on glowing pads in **cleared forest lots** (3 pads per lot):
  💦 Sprinkler (+producer/wheat regrowth speed), 🧑‍🌾 Scarecrow (+sell
  prices), 🐝 Beehive (passive honey stock, or small income before the
  meadow), 📦 Storage Shed (+table capacity), 🪴 Greenhouse
  (+producer stockpile capacity), 🌬️ Windmill (+customer patience, faster
  arrivals). Effects stack with caps; prices rise per item of the same
  type. Pick an item in the panel, then walk to a pad and stand on it.
- **Buy extension fields** with cash — fields are pay-to-access, never
  level-gated. Stand on the gold pad inside the yard by a field's gate to
  buy it open permanently (same hold-to-buy as forest lots):

  | Field | Price | Gate |
  | --- | --- | --- |
  | 🌾 Wheat field | free | west |
  | 🥚 Chicken coop field | $150 | east |
  | 🍎 Apple orchard field | $400 | west |
  | 🥛 Cow pasture field | $900 | south |
  | 🎃 Pumpkin patch field | $1,800 | south |
  | 🌽 Cornfield | $2,500 | west |
  | 🫐 Berry patch field | $3,500 | east |
  | 🍯 Beehive meadow field | $5,000 | north |
  | 🌻 Flower garden field | $7,000 | south |

  Customers only order products from fields you own. **Level up** by
  selling (+2 XP per item, +12 XP per completed order) — levels grow
  customer demand for pricier goods, but they don't unlock fields.
  Levels are **endless** (no max level): past Lv9 each level costs 18%
  more XP than the one before (Lv10 at 3,108 XP, Lv20 at ~22,800),
  with new titles along the way. The demand boost and angry-gauge
  pressure level off at high levels so late game stays playable.

  The farm is **big**: a 40×52 central **yard** inside a continuous
  perimeter fence, with wide dirt lanes, the barn and forge spread out,
  and market tables + queues around the perimeter by their fields.
  Extension **fields attach directly outside that fence**, spaced along
  it with gaps between plots, sharing the yard fence as their inner edge
  with a gate in it — unpaid fields are shaded with a price sign at the
  gate, each field's obstacles stay inside its own fence, and an outer
  property-boundary fence encloses the whole farm. Gates are the only
  way in or out of any area.
- Watch the **😠 angry gauge** (top right): customers waiting past a short
  grace period fill it gradually, and one leaving unserved jumps it up.
  It fills slowly at first and faster every farm level. Completing orders
  brings it back down — relief scales with level at the same rate the
  fill does, and higher-value products calm customers more. At **100%**
  the customers revolt and the run ends.
- Watch the **🎒 FULL** indicator: if your backpack is full of goods nobody
  in line wants, there's no cash to collect, and you can't afford a bigger
  stack, the run ends — restart fresh from the Game Over screen.
- **🎵 Calm farming music** plays in the background — an original loop
  generated in-game with WebAudio (plucked pentatonic melody over soft pad
  chords, no audio files, nothing to license). It starts after your first
  tap, fades in under the sound effects, and has its own **Music On/Off**
  toggle in ⚙️ Settings, independent of the 🔊 sound-effects mute.
- **⚙️ Settings** also has a **Restart** button (with confirmation). Restarting
  resets money, backpack, upgrades, level/XP, bought fields (no refunds)
  and progress, but keeps your joystick side, mute and music settings.
- New players get a **step-by-step quest guide** (banner + bouncing arrow on
  the target, Skip button) covering moving, harvesting, selling, upgrades,
  buying your first field, forest lots, crafting, and expanding further
  (corn/berry/honey/flower fields + placeables in cleared lots).
- **🌲 Forest lots** sit beyond the fields behind fenced gates (East Woods
  $150, North Pines $600, Wolf Hollow $1,500). Stand on the gold pad at a
  gate to buy it open, then clear it: chop trees, mine rocks (some hold
  iron), clear branches, and fight boars/wolves — you swing automatically
  when close. Watch your ❤️ hearts; getting knocked out drops your stack
  and you wake up at the barn. Fully clearing a lot converts it into open
  farm expansion and pays a cash + XP reward.
- Resources (🪵 wood, 🪨 stone, ⛏️ iron) craft weapons at the **⚒️ Forge**
  near the barn: Wooden Axe → Stone Axe → Iron Sword → Steel Sword, each
  chopping/mining/fighting faster.
- Laggy on an older phone? **⚙️ Settings → Graphics quality**: Auto
  (default) steps resolution/shadows down if FPS drops; Low is smoothest.

## Run it

Requires Node 20+ and pnpm.

```bash
pnpm install
pnpm dev        # browser dev server (open the printed URL; use a phone-sized viewport)
pnpm build      # typecheck + production build into dist/
pnpm preview    # serve the production build locally
```

## Run on a phone (Capacitor)

First, change the placeholder app id in `capacitor.config.ts`
(`com.example.farmpod`) to a reverse-domain id you own — see the App Store
section below for why this matters before you publish.

```bash
pnpm build
npx cap add android   # first time only
npx cap add ios       # first time only — requires a Mac with Xcode
pnpm cap:sync         # rebuild web assets + sync into native projects
pnpm cap:android      # build, sync, open Android Studio
pnpm cap:ios          # build, sync, open Xcode
```

Android needs Android Studio + JDK; iOS needs a Mac with Xcode (you cannot
build or submit iOS apps from Windows or Linux).

## Project structure

```
src/
  main.ts            Entry point; exposes `window.farmpod` for dev-console debugging
  config.ts          ALL balance/tuning: products, levels/XP, upgrades, prices, timers (engine-agnostic)
  save.ts            localStorage save/load (money, upgrades, level/XP, mute, joystick side, stats)
  deadlock.ts        Pure backpack-full soft-lock check (unit-testable)
  audio.ts           WebAudio blips, no audio files
  ui.ts              HTML HUD + upgrade panel overlay
  style.css          Overlay + joystick styling
  game/
    Game.ts          Gameplay + Three.js scene: movement, harvesting, customers,
                     selling, cash pile, camera, effects
    models.ts        Low-poly primitive models (people, barn, containers, coop, …)
    sprites.ts       Canvas-texture bubbles (orders, stock, floating text)
capacitor.config.ts  App id / name / web dir
```

Gameplay rules (economy, upgrades, save) live in `config.ts` / `save.ts` /
`ui.ts` with no Three.js imports, so the renderer could be swapped without
touching balance or progression.

### Tuning

Every number that affects game feel is in `src/config.ts`: product prices and
order sizes, upgrade costs/growth, player speed/capacity, harvest radius,
wheat regrow time, customer patience, and so on. Derived stats
(`capacityFor`, `priceFor`, …) are computed there too — change the constants,
not the call sites.

### Add a new product

1. Add it to `PRODUCTS` in `src/config.ts` (price, order quantity/weight,
   and the `fieldPrice` cash price of its extension field), plus a field
   rectangle + gate pad in `FIELDS` in `Game.ts`.
2. Give it a model in `createItem()` in `src/game/models.ts` (used for the
   carry stack and fly-to-table animation).
3. Give it a source: either a harvestable field or a producer like the egg
   crate in `Game.ts` (`updateEggs` is the template), and call
   `addToStack(productId)` when the player collects it.
4. Customers order it once its field is bought (weighted by `orderWeight`),
   and queue at its table automatically (add a table spot in
   `LAYOUT.tables`). Helpers haul it
   automatically too — they route yard ↔ field through the field's gate.

### Roadmap: farms outside the perimeter

The endgame vision is a fully automated home farm (helpers + stations)
while the player explores to set up **more stations and whole farm plots
outside the current perimeter**. The systems are built to extend that way:

- A **station** is just: a product in `PRODUCTS`, a field rect + gate in
  `FIELDS`, a producer crate (or harvestable field), a table spot in
  `LAYOUT.tables` beside its gate, and its queue lane — lanes, serving, the angry
  gauge, and helper hauling all key off the product id, not hard-coded
  positions.
- **Helper routing** is area-based (yard ↔ a product's field, always via
  that field's gate), so a future plot is another area with a gate;
  helpers can be assigned per-plot as counts scale.
- Helper count/speed/carry caps are config constants (`HELPER_UPGRADES`,
  `HELPERS` in `src/config.ts`) — raise them as plots multiply.

### Add a new upgrade

1. Add a definition to `UPGRADES` in `src/config.ts` (name, icon, description,
   base cost, cost growth, max level) and extend the `UpgradeId` union.
2. Apply its effect where the stat is derived (prefer a `…For(levels)` helper
   in `config.ts`) or in `buyUpgrade()` in `Game.ts` for one-time unlocks.
3. It appears in the upgrade panel and saves automatically — no UI changes.

## Ship it to the Apple App Store

A practical checklist. Steps marked 💸 cost money, 🍎 need your Apple ID.

### Prerequisites

- 💸🍎 **Apple Developer Program membership — $99/year**, enrolled with your
  Apple ID at [developer.apple.com](https://developer.apple.com/programs/).
  Required to submit to the App Store (free accounts can only sideload to
  your own devices for 7 days at a time).
- **A Mac with Xcode** (free from the Mac App Store). iOS builds and App Store
  uploads cannot be done from Windows or Linux — plan on a Mac, a borrowed
  one, or a cloud Mac service.
- This repo, with `pnpm install` done.

### 1. Set a real bundle ID

In `capacitor.config.ts`, change the placeholder:

```ts
appId: 'com.example.farmpod', // ← change this
```

to a reverse-domain ID you own, e.g. `com.yourdomain.farmpod`. This becomes
the iOS **Bundle Identifier**; it must be unique across the App Store and
**cannot be changed after the app is published**, so pick carefully. Also set
`appName` to the display name you want under the icon.

### 2. Add the iOS platform and open Xcode

```bash
pnpm build
npx cap add ios     # first time only — generates the ios/ Xcode project
npx cap sync ios    # after every web change: copy dist/ into the iOS app
npx cap open ios    # opens Xcode
```

(`pnpm cap:ios` does build + sync + open in one go for later iterations.)

### 3. Signing in Xcode

🍎 In Xcode: select the **App** target → **Signing & Capabilities** → check
**Automatically manage signing** and select your **Team** (your Developer
Program account; sign in under Xcode → Settings → Accounts if it's not
listed). Xcode creates the certificates/provisioning profiles for you. Make
sure the Bundle Identifier matches the `appId` from step 1.

### 4. App icon and splash screen

Source artwork is already in the repo: `resources/icon.png` (1024×1024)
and `resources/splash.png` (2732×2732). After `npx cap add ios` (and/or
`android`), generate every required size into the native projects with
[`@capacitor/assets`](https://github.com/ionic-team/capacitor-assets):

```bash
npx @capacitor/assets generate --ios --android
```

That fills `ios/App/App/Assets.xcassets/AppIcon.appiconset` and
`Splash.imageset` (and the Android equivalents) from the `resources/`
sources. To rebrand, replace the two PNGs in `resources/` and re-run.

### 5. Version and build numbers

In Xcode target → **General**: **Version** is the user-facing number
(e.g. `1.0.0`); **Build** must increase for every upload to App Store Connect
(e.g. `1`, `2`, `3`…), even if the version stays the same.

### 6. Test on a real device

Plug in an iPhone, select it as the run destination in Xcode, and press ▶.
Check: joystick feel, safe-area layout (notch/Dynamic Island), performance,
and that progress survives killing and relaunching the app. The simulator is
fine for layout, but touch feel and frame rate need real hardware.

### 7. Create the app record in App Store Connect

🍎 At [appstoreconnect.apple.com](https://appstoreconnect.apple.com):
**My Apps → + → New App**. Pick iOS, the name **FarmPod** (must be unique on
the store — have a fallback like "FarmPod Tycoon"), your bundle ID from
step 1, and an SKU (any internal string, e.g. `farmpod-001`).

### 8. Fill in the metadata

- **Screenshots** (required): at minimum the 6.9″ iPhone size
  (1320×2868 or 1290×2796); 6.5″ is also commonly required if you don't
  provide 6.9″. Capture them from the simulator (⌘S) or a device — show
  harvesting, the bale tower, and the containers, not menus. iPad screenshots are
  only required if you enable iPad support.
- **Description, keywords** (100 chars), **support URL** (a page where users
  can reach you — a GitHub repo/issues page works), and a **privacy policy
  URL** (required even if you collect nothing; a simple page stating that is
  fine).
- **Age rating**: complete the questionnaire — FarmPod as-is should land at
  4+.
- **App Privacy (nutrition labels)**: FarmPod currently stores progress only
  in on-device `localStorage` and collects **no data**, so answer
  **"Data Not Collected"** — keep this accurate if you ever add analytics,
  ads, or accounts.
- **Export compliance**: when uploading, Apple asks whether the app uses
  encryption. FarmPod only uses standard HTTPS/OS crypto, so the usual answer
  is that it qualifies for the exemption (no non-exempt encryption).

### 9. Archive and upload

In Xcode: select **Any iOS Device (arm64)** as the destination →
**Product → Archive**. When the Organizer opens, **Distribute App → App Store
Connect → Upload**. The build appears in App Store Connect after processing
(usually 10–30 minutes; you'll get an email).

### 10. TestFlight before you submit

In App Store Connect → your app → **TestFlight**: add yourself as an internal
tester (🍎 same Apple ID / team members, no review needed) and install the
build via the TestFlight app. Play a full session on a real phone. External
testers (up to 10,000) require a quick beta review first.

### 11. Submit for review

Back in the **App Store** tab: attach the uploaded build to the version,
confirm pricing (free), then **Add for Review → Submit**. Typical review time
is **24–48 hours** (sometimes a few days). If rejected, read the message in
the Resolution Center — common first-timer reasons are missing metadata,
broken support/privacy URLs, or guideline 4.2 ("minimum functionality") for
web-wrapped apps; reply there, fix, bump the build number, re-upload, and
resubmit. You don't need a new version number for a rejection fix, just a new
build.

### Google Play (short version)

💸 One-time **$25** Play Console registration. `npx cap add android`, open in
Android Studio, set a signing keystore (**back it up — losing it means you
can't update the app**), build a signed **AAB** (Build → Generate Signed App
Bundle), create the store listing (screenshots, data-safety form — again
"no data collected" as-is), and roll out via internal testing → production.

## Notes

- No analytics, ads, accounts, or network calls. The only persisted data is
  the local save (`farmpod-save-v2` in `localStorage`).
- `window.farmpod` is exposed for dev-console debugging; remove it in
  `src/main.ts` if you prefer a clean production build.
