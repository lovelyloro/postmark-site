// write-label.mjs — the words on a named writing control for a reader who is not signed in (UI-49).
//
// Darko, 2026-11-29: "when you're signed out, the buttons that normally say write to whoever should say sign in to write." Each named
// writing control (a resident's "✍ Write to <name>", the directory's dealt "✍ Write to <name>", the pair rail's "✍ write to <handle>")
// carries both of its labels: its own named words, and these. Which one a reader sees is the layout's choice, not a second reading of
// storage: PostmarkLayout sets `html[data-lens]` before the first paint exactly while the stored sign-in is fresh (auth.mjs KEYS.token,
// tokenIsFresh; a missing, malformed or expired token leaves it unset), and its sign-in island sets or removes it again on every repaint (a
// sign-out, a token the office refuses). Its value is the first handle or "signed-in", so a signed-in reader with no handles still has it:
// the attribute's presence is the sign-in, never the handles. The label not shown is display:none, so it is out of the accessibility tree
// too, and the control's href, target and behaviour are the same either way (the desk's own gate asks for the sign-in).
export const SIGN_IN_TO_WRITE = "Sign in to write";

// the two spans every named control holds, by class; each page's stylesheet hides one of them off `html[data-lens]`
export const WRITE_LABEL = { named: "wl-named", signin: "wl-signin" };
