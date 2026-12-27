# Species photographs

The cut explorer (stage 4) is ready for real photographs. Until a file exists, its frame shows a
"Photo coming soon" placeholder with the pins already in place. Put the files in
`public/images/species/` and rebuild. No code changes.

**No photographs ship with this version.** The build environment could not download any, and nothing
else was substituted for them.

## File names

Any of `.avif`, `.webp`, `.jpg`, `.jpeg` or `.png` (upper or lower case). If one name exists in several
formats, the first in that order wins. iPhone `.heic` files are not picked up: export them as JPG.

| Meat (tab)                         | Photo     | Optional close-ups (`<name>-<cut>`)                                                              |
| ---------------------------------- | --------- | ------------------------------------------------------------------------------------------------ |
| Beef                               | `beef`    | `beef-chuck` `beef-ribeye` `beef-sirloin` `beef-round` `beef-brisket` `beef-ribs` `beef-shank`   |
| Goat                               | `goat`    | `goat-neck` `goat-shoulder` `goat-rack` `goat-loin` `goat-leg` `goat-breast` `goat-shank`        |
| Sheep (`mutton` in the database)   | `sheep`   | `sheep-neck` `sheep-shoulder` `sheep-rack` `sheep-loin` `sheep-leg` `sheep-breast` `sheep-shank` |
| Poultry                            | `poultry` | `poultry-back` `poultry-breast` `poultry-wing` `poultry-thigh` `poultry-drumstick`               |
| Pork                               | `pork`    | `pork-shoulder` `pork-loin` `pork-ribs` `pork-belly` `pork-ham` `pork-hock`                      |
| Rabbit (switched off; no pins yet) | `rabbit`  |                                                                                                  |

For example: `public/images/species/beef.jpg` and `public/images/species/beef-ribeye.jpg`.

## The main photo

- **Shape and size:** 4:3 landscape, ideally 2400 × 1800 (at least 1600 × 1200), under about 1 MB. The site
  makes the AVIF or WebP sizes each screen needs.
- **Subject:** one living animal, whole, standing side on, **facing left**. Sharp, with soft depth of field.
- **Backdrop:** plain off-white or pale slate, or a very soft pasture. Even, bright light.
- **Framing**, as a share of the frame from the left and the top. The default pins expect this:

| Animal                  | Head                              | Body                                       | Feet     |
| ----------------------- | --------------------------------- | ------------------------------------------ | -------- |
| Beef, goat, sheep, pork | nose about 10% from the left      | back line 30% down, belly 65%, rump at 85% | 88% down |
| Chicken                 | 25 to 35% from the left, 20% down | from 30% to 75% across, tail ending at 80% | 88% down |

- **Keep the bottom 15% quiet:** the caption bar sits there.
- **Leave out:** blood, carcasses, slaughter, watermarks and other companies' branding.

## Close-ups (optional)

A square picture of the raw or vacuum-packed cut on a neutral tray, at least 256 × 256. It appears as a
small thumbnail beside the cut's name, cropped to a square.

## Moving the pins

Default positions, `[from the left, from the top]` in percent of the frame:

| Meat    | Pins                                                                                                  |
| ------- | ----------------------------------------------------------------------------------------------------- |
| beef    | chuck [34,40] ribeye [49,35] sirloin [63,35] round [77,43] brisket [32,61] ribs [50,56] shank [37,74] |
| goat    | neck [27,33] shoulder [37,46] rack [48,42] loin [60,42] leg [74,48] breast [47,60] shank [38,74]      |
| sheep   | neck [27,39] shoulder [37,46] rack [49,40] loin [61,40] leg [75,48] breast [47,61] shank [39,75]      |
| pork    | shoulder [33,46] loin [53,34] ribs [47,52] belly [59,64] ham [76,46] hock [74,72]                     |
| poultry | back [58,37] breast [36,57] wing [53,50] thigh [62,63] drumstick [56,75]                              |

If your photo is framed differently, add `public/images/species/hotspots.json`. List only what changes:

```json
{
  "beef": { "pins": { "chuck": [32, 41], "round": [79, 44] } },
  "sheep": { "focus": [50, 40], "pins": { "leg": [73, 50] } }
}
```

- Open the page with `?calibrate` (for example `/en?calibrate`) and click the photo: it shows the
  `[x, y]` to copy.
- `focus` matters only for a photo that is not 4:3: it says which part to keep when cropping.
- A file with a mistake is ignored, with a warning in the build log.

**Have your cutting team check the pin positions** on the real photos. The pins point at general areas,
not at exact butchery lines.

## After adding or changing photos

1. Rebuild (`pnpm build`) or restart `pnpm dev`. On a host such as Vercel, a new deployment picks them up.
2. Replacing a file under the same name: an older optimised copy can be served for up to 4 hours. Locally,
   delete `.next/cache/images` before rebuilding and hard-refresh the browser.
3. Look at it on a phone: pins on the right places, no pin hidden under the caption bar.

## Rights and privacy

- Use your own photos (best), public-domain or CC0 pictures, or stock licensed for commercial use. Check the
  licence of each picture. Generated pictures: check the generator's terms.
- The original files are public, at `/images/species/<name>`, **with any hidden data they carry**. Remove
  location data first (Windows: right-click, Properties, Details, "Remove Properties and Personal
  Information").
- `.gitattributes` already treats these formats as binary, so line-ending settings cannot damage them.
- Record where each one came from:

| File | Source or photographer | Licence | Date added |
| ---- | ---------------------- | ------- | ---------- |
|      |                        |         |            |
