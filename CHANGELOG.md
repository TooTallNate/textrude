# textrude

## 0.4.0

### Minor Changes

- 9dcac1f: Cookie stamps: `textrude stamp <file.svg>` (`cookieStamp()` in the API) turns an SVG into a cookie stamp with a handle and a matching cookie cutter, as a 3MF (each part its own object) or STL files. The SVG's outermost shape is the outline, and a solid background shape behind the artwork, or a border drawn around the edge (like a stroked outline), only sets the outline, so an embossed stamp's plate never overhangs the edge. The design is pressed into the cookie (`--style imprinted`, the default) or left standing on it (`--style embossed`), `--depth` mm deep, mirrored so it reads correctly on the cookie. The handle prints with the stamp face-down in one piece (`--handle attached`), or on its own, plugged into a keyed socket in a stamp printed face-up (`--handle separate`, the default for imprinted designs, so a raised design needs no bridging). Every part prints without supports. Lines and gaps thinner than 1 mm get a warning. SVG input supports paths, basic shapes, transforms, `<use>`, styles, both fill rules, strokes, and clip paths, and leaves out a white page background (like the one Canva exports). The web app has a Stamp tab with a 3D preview.
- fd7c3df: Hanger loops: `--hanger` (`hanger: true`) puts a ring on top of the design, to hang it, e.g. as a Christmas tree ornament. The ring is fused to the background plate, or else to the outline or letters it sits on, in the same color and as thick, so it prints flat in one piece with no supports. `--hanger-hole` sets the hole's diameter (4 mm), `--hanger-width` the width of the ring (2.5 mm), `--hanger-position center|left|right` where along the top it goes, and `--hanger-offset` moves it sideways. `--hangers <n>` (`hangerCount`) makes several loops, evenly spaced along the top, with the outer ones `--hanger-edge` mm in from the ends (`hangerEdge`, default the loop's outer radius plus 3 mm); if they don't fit, the outer ones move toward the ends, or fewer are made, with a warning. Over a gap between words or a pointed letter, a ring moves over a little to where it can hold on well, and it warns when it can only join at a thin spot. Parts holding a loop have a `hanger` role, and results have a new `hangers` array with each hole's position. The web app has a matching "Hanger loop" section, with the number of loops and their edge padding.
- 39c1458: Keep raised plates solid under the lettering when adding hangers. Use `--mirror-back` (`mirrorBack: true`) to make inset or raised lettering readable from either side of a background.

### Patch Changes

- ea8f80f: Center the handle and socket on the stamp plate whenever they fit. On irregular shapes, move to the nearest spot with enough room for the stem and socket.
- 538ef60: Keep letters and emoji distinct from their outline or background when making a stamp from a Text mode SVG, so the stamp face doesn't come out flat.

## 0.3.0

### Minor Changes

- 54b1c15: Bitmap fonts in AngelCode BMFont format: pass a `.fnt` file or URL (its page images are read from beside it) or a `.zip` of the `.fnt` and its pages, as `--font`, `font` or `fallbackFonts`. The glyphs are traced into outlines with `@tootallnate/bitmap-font`. The browser demo accepts a `.zip`, or a `.fnt` picked or dropped together with its pages.
- cc577c0: `--bridge-placement top|middle|bottom` (`bridgePlacement`) puts the bridges between pieces side by side at the top, middle, or bottom of the height they share, instead of across the shortest gap (`auto`, the default). Pieces above one another, like the dot on an i, are still joined across the shortest gap. The web app has a matching "Bridge placement" setting.
- 50a0423: Run in browsers: fonts can be passed as bytes (`font` / `fallbackFonts` accept a `Uint8Array` or `ArrayBuffer`), Node's file system is only used when it's available, and PNGs are encoded and decoded without `pngjs`. Adds `toMeshes()` to results and plates, returning each part's triangle mesh (the same geometry as the 3MF) for 3D previews. There's also a web app in `examples/browser` with a live three.js preview.
- b41ed07: `--raised` (`raised: true`) puts the text and outline on top of a solid background plate instead of inset into it, so the back of the print shows only the plate. `--flush face|back` (`flush` in `to3MF()` / `toMeshes()`) picks which side stays flat when parts have different heights, so with `--flip --flush back` a shorter background sits behind the text instead of on the build plate. It defaults to the side on the build plate, as before. `--flip` now turns the model over rather than only mirroring it, so raised designs print face-down with the text on the bed. Parts have a new `z` field: where their bottom sits.

## 0.2.0

### Minor Changes

- aa66ad0: Add multiple texts per plate: each `-t/--text` (or entry in a config file's `texts` array) becomes a separate 3MF object, spaced `--gap` mm apart in rows that fit the printer's bed, with filament slots shared by color. Also adds `arrange()` to the JavaScript API.

## 0.1.0

### Minor Changes

- 84407eb: Initial release: turn text and color emoji into multi-color 3MF models and SVGs for 3D printing.
