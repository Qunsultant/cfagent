### Fixed

- **S1 inset correction — top-level cards keep their padding (#7520, sub-issue of #7320):** the #7320 S1 rule that stripped inline padding from every top-level card is removed. The content inset now aligns containers (title, scope note, tabs, card borders at `--content-inset`); a card keeps its own `pad-*` padding, so its text sits one card-pad inside its border instead of flush against it. The one-inset gate pins the corrected doctrine. #cpo-dhmp
