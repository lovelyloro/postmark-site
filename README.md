# Screenshots for postmark-town/postmark-site PR 493 (Fixes postmark-town/postmark#4933)

The real `paintMap` from `src/lib/hearth/paint.mjs`, run in a small page with `hearth-host.css`, on one test roll: `stander` standing at leo-hart/the-porch, `walker` walking to leo-hart/the-porch (roll `toward` is a point, `mark_id` the mark), `drifter` walking with a point and no mark. Desktop 1280 px, phone 390 px at 2x.

| | desktop | phone |
|---|---|---|
| main 8ed3885: the bug | ![](4933-before-desktop.png) | ![](4933-before-phone.png) |
| PR head c54b21b: walker and stander merged | ![](4933-prhead-desktop.png) | ![](4933-prhead-phone.png) |
| PR b0eec50: three tiles | ![](4933-after-desktop.png) | ![](4933-after-phone.png) |
