---
'textrude': minor
---

Hanger loops: `--hanger` (`hanger: true`) puts a ring on top of the design, to hang it, e.g. as a Christmas tree ornament. The ring is fused to the background plate, or else to the outline or letters it sits on, in the same color and as thick, so it prints flat in one piece with no supports. `--hanger-hole` sets the hole's diameter (4 mm), `--hanger-width` the width of the ring (2.5 mm), `--hanger-position center|left|right` where along the top it goes, and `--hanger-offset` moves it sideways. Over a gap between words or a pointed letter, the ring moves over a little to where it can hold on well, and it warns when it can only join at a thin spot. Parts holding the loop have a `hanger` role, and results have a new `hanger` field with the hole's position. The web app has a matching "Hanger loop" section.
