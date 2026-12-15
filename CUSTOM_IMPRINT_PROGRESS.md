# Custom Imprint Build Progress (`c-python-RG/Custom-Keeb`)

## Completed Features & Key Files

1. **Custom Imprint Layout & Wireless Preset**
   - `src/lib/customImprint.ts` & `src/routes/beta/lib/serialize.ts`: Default layout configured with **4 main rows + 5-key bottom row** across 6 finger columns, **6-key curved 2-tier thumb cluster**, and **dual 34mm ZMK trackballs** (`Ball` 1/8" ceramic bearings + `Skree (ZMK)` `PMW3610` optical sensor) = 36 parts per half.
   - Configured for **`nice!nano v2`** (`nrfmicro-or-nicenano`), **USB-C + `MSK-12C02` / `SS12D00` slide power switch cutout** (`7.5 × 3.6 mm`), **`M3` brass heat-set inserts**, and **`4 mm` bottom plate**.

2. **Universal Bottom-Plate CAD Hardware**
   - `src/lib/worker/customHardware.ts`, `src/lib/worker/model.ts`, `src/lib/worker/config.ts`, `src/lib/worker/config.cosmos.ts`:
     - **1/4"-20 UNC Tripod Boss + MagSafe Groove:** `18 mm` OD internal CoG boss (`9 mm` total thickness) with `8.0 × 7.0 mm` heat-set insert pocket + concentric `55.6 mm` OD / `44.6 mm` ID × `0.6 mm` MagSafe ring alignment groove.
     - **4× Corner Magnetic Tilt / Lifter Stations:** 4 quadrant bosses combining **`M3` heat-set insert holes** (`4.0 × 5.0 mm`) and **`10 × 3 mm` neodymium magnet pockets** (`10.25 × 3.1 mm`).
     - **800mAh LiPo (`803040`) + BMS Cradle:** `41.2 × 31.2 mm` internal LiPo bay + attached `15.5 × 24.0 mm` **`MAX17048` / `bq25185` BMS** bay with wire-routing slots.

3. **Thumb-Aware Hand Model, Hybrid Scanner & UI**
   - `src/lib/hand.ts`, `src/routes/scan/lib/hand.ts`, `src/routes/beta/lib/handoptim.ts`: Upgraded `SolvedHand.ik()` and `refineIter()` so the **thumb CMC saddle joint** articulates during 3D hand fitting.
   - `src/lib/handFitEngine.ts` & `src/routes/beta/lib/dialogs/HandFitView.svelte`: Added `/scan2` phone-QR + screen-grid integration, baseline anatomical hand loader, millimeter (`mm`) bone ruler editor, and thumb-aware + trackball-safe hand fitting.
   - `src/routes/beta/App.svelte`: Added the **Custom Imprint Suite** sidebar panel (Load Imprint, QR Hand Scan, Thumb + Hand Fit, Inspect Inside / Base toggle, and live hardware toggles).

---

## Target Universal Hardware BOM (Per Pair)
- **MCU:** `2× nice!nano v2` (+ optional `Seeed XIAO nRF52840` USB central dongle)
- **Batteries & BMS:** `2× 803040` 800mAh 3.7V protected LiPo, `2× Adafruit MAX17048` I2C fuel gauge (or `bq25185` USB-C power-path BMS), `2× MSK-12C02` / `SS12D00` slide switches
- **Trackballs:** `2× 34mm` trackballs, `6× 1/8"` (`3.175 mm`) Si3N4 ceramic balls, `2× PMW3610` ZMK sensors
- **Inserts & Magnets:** `2× 1/4"-20 UNC` brass heat-set inserts, `M3` brass heat-set inserts, `8× 10×3 mm` neodymium disc magnets, `2× 55 mm` MagSafe adhesive steel rings

---

## How to Resume Locally

- **Windows WSL2 (`H:\WSL\Ubuntu`):**
  ```powershell
  wsl -d Ubuntu -- bash -lc "cd ~/Custom-Keeb && make dev"
  ```
- **Ubuntu Laptop:**
  ```bash
  git clone https://github.com/c-python-RG/Custom-Keeb.git
  cd Custom-Keeb && make quickstart && make dev
  ```
- **Live URLs:**
  - 3D Configurator: `http://localhost:5173/beta`
  - Phone QR + Screen Grid Hand Scanner: `http://localhost:5173/scan2`

---

## Pending Next Steps
1. Run `/scan2` hand scan + ruler `mm` verification in **Thumb + Hand Fit** (and clamp deep pinky stagger edge case in `src/lib/handFitEngine.ts`).
2. Choose final switch socket (`MX + 3DP Hotswap` vs `Direct Solder` / Flex PCB) and verify exact `PMW3610` PCB mounting dimensions in `src/model_gen/parametric/trackball-gen.ts`.
3. Optional CAD upgrades: implement sculpted Imprint palm/wrist rest (`src/lib/worker/pro-patch/wristRest.ts`), rounded Bezier walls (`src/lib/worker/pro-patch/rounded.ts`), and companion snap-on magnetic tenting leg STLs.
4. Create `zmk-config` repository for wireless dual-trackball (`zmk-input-split`) + fuel-gauge firmware.
