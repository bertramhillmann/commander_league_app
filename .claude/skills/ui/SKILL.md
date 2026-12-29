---
name: ui
description: UI conventions for this app's overlays. Use whenever building, restyling or reviewing a "modal", "popup", dialog, confirm question or overlay in the Nuxt app, so the word "modal" gets the standard AdminDialog look and "popup" gets the framed trade-dialog look unless the user says otherwise.
---

# UI conventions: modals and popups

Three overlay styles exist. The user's word picks the style, unless they say otherwise.

| User says | Style | Reference |
|---|---|---|
| **modal** (also "confirm", "are you sure?", a yes/no question) | **Standard modal**: frameless, centred on the blurred page | [components/admin/AdminDialog.vue](../../../components/admin/AdminDialog.vue), e.g. "Delete game G0276?" in [components/games/game.vue](../../../components/games/game.vue) |
| **popup** (a bigger window with content: forms, lists, cards) | **Framed popup**: the trade dialog's ornate frame | [components/trades/TradeDialog.vue](../../../components/trades/TradeDialog.vue); the shop's purchase dialog in [pages/shop.vue](../../../pages/shop.vue) copies it |
| **admin popup** (admin work decided on the spot) | **Admin popup**: flat, dark red, no ornate frame | [components/admin/AdminPopup.vue](../../../components/admin/AdminPopup.vue): open it with `useAdminPopup().openAdminTask(task)`; a new kind of task is a panel in `components/admin/tasks` built from its `.admin-task__*` classes |

If the user names a different reference ("like the cardpool dialog"), follow that instead.

## Modal (standard)

Look: no panel or border. Whole page dimmed with a radial black gradient and `backdrop-filter: blur(8px)`. Centred column, max 32rem, text centred:
- eyebrow: small gold spaced capitals (`ui-label`, `letter-spacing: 0.3em`, `$color-accent`), "Please confirm" by default
- title: big gold heading (`$font-size-2xl`)
- note: muted small body text (`.admin-dialog__note`)
- optional warning box (`.admin-dialog__notice`): warning-coloured left border, left-aligned text
- buttons in a centred row, stacked on phones with the main action on top. Square, outlined, small spaced capitals (`.admin-dialog__btn`). The main action goes last: `.admin-dialog__btn--primary` (gold outline) or `.admin-dialog__btn--danger` (red outline, red text) for deleting, declining or removing.

How to build one:
1. **A yes/no question** (most cases): don't write markup. Call `useConfirmDialog()`:
   ```ts
   const { askConfirm } = useConfirmDialog()
   const ok = await askConfirm({
     eyebrow: 'Please confirm',   // optional
     title: `Delete game ${id}?`,
     message: 'What happens if they agree.',
     notice: 'Optional highlighted warning.',
     confirmLabel: 'Delete game',
     danger: true,                // red confirm button
   })
   ```
   [components/UI/ConfirmDialog.vue](../../../components/UI/ConfirmDialog.vue) (mounted once in app.vue) renders it. Never use `window.confirm` or build a page-local confirm dialog.
2. **A modal with its own content** (inputs, a short list): use `<AdminDialog>` with `id`, `open`, `title`, optional `eyebrow`, `layer` (z-index when it opens over another overlay), `@close`. Put content in the default slot, using `.admin-dialog__note` / `.admin-dialog__notice`, and buttons in `#actions` using `.admin-dialog__btn`. It handles teleport, scroll lock, backdrop click, Escape and the fade/scale transition.

## Popup (framed, trade-dialog style)

Look: a dark panel framed like a card:
- backdrop: `radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%), rgba(3,3,3,0.82)`, z-index 1300
- panel: `border: 1px solid rgba($color-accent, 0.28)`; background `radial-gradient(120% 50% at 50% 0%, rgba($color-accent,0.07), transparent 60%), linear-gradient(180deg, #14110e, #0a0908 40%)`; double inset shadow (`inset 0 0 0 4px rgba(10,9,8,.9), inset 0 0 0 5px rgba($color-accent,.12)`) plus a deep drop shadow; width `min(100%, 980px)` (narrower when there's less content); `max-height: calc(100vh - 2 * $spacing-6)`
- four gold corner brackets (`__corner--tl/tr/bl/br`, 22px, 1px `rgba($color-accent, .65)`, 8px in from the edges)
- a `×` close button, top right, muted, gold on hover
- an inner scroll area kept between the corner brackets (`margin: 36px 14px 36px 0`, thin gold scrollbar)
- head, centred: eyebrow (`ui-label`, `0.2em`, gold) → optional sigil/ornament → title in `$font-family-ornament`, `$font-size-3xl`, normal weight, `$color-text` → muted status line
- footer: a top border, a hint on the left, buttons on the right (`.btn`-like rounded buttons; the primary one uses `button-major`)
- motion: fade plus `translateY(12px) scale(0.985)` → none; reduced-motion respected
- behaviour: `<Teleport to="body">`, `role="dialog"`, `aria-modal`, `aria-labelledby`, mousedown on the backdrop closes, Escape closes the topmost layer, `useScrollLock`, focus the panel on open
- full screen on phones

Copy the structure and SCSS from TradeDialog.vue (`.trade-dialog*`) into the new component's own block prefix. Don't import its classes across components.

A yes/no question asked from inside a popup is still a **modal** (`useConfirmDialog`, which sits at z-index 10100 above popups). The popup's own Escape handler must ignore Escape while `useConfirmDialog().question.value` is set.
