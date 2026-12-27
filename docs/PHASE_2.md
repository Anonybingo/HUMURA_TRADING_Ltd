# Phase 2: the 3D cold-chain landing page

## What is in it

- **Landing page** (`/en`, `/rw`, `/fr`): a drawing sheet stays in view while five stages scroll past:
  intake, overhead rail, blast chilling, cut explorer, delivery from Kamonyi to Kigali.
- **3D processing line** built in code with React Three Fiber (no downloaded models, textures or light maps).
  Crates glide onto the weighbridge, carcass trolleys pass an inspection scan, frosted chambers hold drifting
  cold mist with turning fans, trays move along the cutting conveyor, and the truck's route runs to Kigali.
  The mouse tilts the camera and moves a crosshair; a ruler shows progress and jumps between stages.
- **Overhead rail (stage 2):** each trolley carries dressed beef sides or a whole lamb on a steel gambrel,
  drawn as smooth, clean forms. Each batch has a tag plate whose band is amber before the inspection scan and
  turns green, with a tick, once it has passed. The load sways slightly as it travels.
- **View switch** in the title block: **3D** or **Lite**. There is no flat (2D) version.
- **Cut explorer:** one tab per meat, a photo frame with a pin on each cut, and a panel with the description,
  packing, storage temperature, retail price and stock level. It reads `get_public_catalog_preview` through a
  server-only data layer and refreshes about every 60 seconds. **The photographs are not included:** see
  `docs/IMAGE_ASSETS.md`.
- **Database:** `20261222000100_public_catalog_species.sql` (the preview returns every active species) and
  `20261225000100_enable_pork.sql` (pork switched on; rabbit stays off). Both are **already applied** to the
  hosted HUMURA project.

## The two views

Both are the same live, interactive 3D line.

| View              | Who starts there                                                                                                                        | What it does                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **3D** (`full`)   | Computers with a mouse, a window at least 768 px wide, more than 4 CPU cores and 4 GB of memory, and graphics other than Intel HD / UHD | Shadows, reflections, smooth scrolling                                                                        |
| **Lite** (`lite`) | Phones, tablets, every iPhone and iPad, Intel HD / UHD graphics, software rendering, small windows, data saver, 2G and Reduce Motion    | A lighter line that draws at full rate while you scroll or point, idles gently for up to a minute, then rests |

- iPhones and iPads report only 2 cores and no memory size to web pages, so those two numbers are not used to
  judge them.
- **Reduce Motion** stays in Lite: nothing loops or sways, the camera moves gently from stage to stage, the 3D
  button is disabled and `Reduced motion on · Lite` stays beside the switch.
- **Slow frames** step 3D down to Lite, with a short note. Lite then makes itself lighter if it must: one pixel
  per CSS pixel and drawing only on change, then three quarters of a pixel without the mist. A 3D view chosen
  by hand is never taken away.
- **Lost graphics context:** the sheet shows `3D view paused` with **Retry**, and also comes back by itself
  when the browser restores it.
- **No WebGL 2 at all:** a short card, `3D view unavailable on this browser`, with **Retry**. The rest of the
  page works.
- The switch is remembered for the browser tab. `?quality=full` or `?quality=lite` also selects a view.

The 3D code is loaded only after the page is up and is never stored by the service worker. Every visitor with
WebGL 2 now downloads it, including data saver and 2G connections.

## How to verify

1. `pnpm install`, then `pnpm check`: lint and types clean, 160 unit tests pass.
2. `pnpm build`, then `pnpm start`.
3. On a computer: open `http://localhost:3000/en`, scroll through the five stages, move the mouse, click the
   ruler numbers and switch between 3D and Lite. Older Intel HD graphics (such as an EliteBook 840 G3) start
   in **Lite**; press 3D to try the full view.
4. On an iPhone on the same Wi-Fi (`http://<your computer's address>:3000/en`): with Reduce Motion off it starts
   in **Lite** and both buttons work. With Reduce Motion on it stays in Lite, 3D is disabled and the reason is
   written under the switch.
5. Stage 2: trolleys carry carcasses and tags; a tag turns from amber to green as it passes the scan.
6. Cut explorer (stage 4): switch meat, tap a pin or a cut button, check the panel. Add `?calibrate` to read pin
   positions off a photo.
7. Halfway down, switch EN / RW / FR: you stay at the same place.
8. Header links **Cold chain**, **Products** and **Delivery** jump to stages 1, 4 and 5.
9. In a second terminal, `pnpm check:hygiene http://localhost:3000` prints `Bundle hygiene OK`.
10. Database (WSL2 or Ubuntu): `sudo bash scripts/db/db-test.sh` ends with `TOTAL 360 360 0`, and the same
    with `--seed`.

**Prices.** With no keys in `.env.local` the explorer shows the meats with a note that prices are
unavailable. With your project's URL and publishable key it shows live data, but no demo products were loaded
into the hosted database, so there are no prices until real products are listed (Phase 4 console). To see
prices now, use a local Supabase stack (needs Docker) with `pnpm db:seed:local`. Never load the demo seed into
the hosted project.

**Copying this over an earlier folder:** delete `src/components/home/` and
`src/components/experience/poster.tsx` first. Phase 2 removed them, and a plain copy leaves them behind.

## Not measured

- **Frame rate on real hardware.** Testing used headless Chromium with software rendering, so 60 FPS is a
  design target, not a measured result. The Intel HD 520 rule is checked by name only.
- **Real Safari / iOS, and Firefox.** The iPhone was simulated in Chromium (user agent, 2 cores, no memory size,
  touch, 390 × 844, Reduce Motion both ways).

## Decided

- Visitors see retail prices and a stock level (in stock, low, out), never exact kilograms.
- Pork is on, rabbit is off.
- The cold-chain and halal statements on the site stay as written.

## Please confirm

1. **Packing:** the cut panel says "Sealed vacuum tray, billed at the actual weight". Change it if that is not
   how you pack.
2. **Halal wording:** the photo frames say "Kept separate from pork" (pork: "Non-halal, kept separate"). With
   pork on, a cart mixing pork and halal items is flagged for separate sealed crates. Setting
   `segregation.mixed_cart_policy` to `block` refuses such carts instead.
3. **Pin positions** are approximate. Have your cutting team check them on the real photos.
4. **Logo** is still a stand-in; no HUMURA logo was provided.
5. **Kinyarwanda** needs a native speaker: `pnpm i18n:review` lists the flagged phrases.

## Next

Phase 3: sign-in and the business onboarding studio.
