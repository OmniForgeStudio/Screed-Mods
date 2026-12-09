# Screed Mods

Free mods for [Screed](https://omniforgestudio.com/screed), the desktop web IDE by OmniForge Studio.

## Install a mod

1. Download the mod's `.srmod` file from the [Releases](../../releases) page.
2. In Screed open the **Mods** panel (puzzle icon) → **Import a .srmod pack** → pick the file.

Mods run inside Screed with the same access as the app, so only install mods you trust.
Everything here is open source: read the code before you install it.

## Mods

### Animations

Choose a motion preset in **Settings → Appearance → Animations** in Screed 1.2.6 or later. Original preserves the platform default. True Screed adds a navigation wheel, pixel tab transitions and animated editing feedback. [Download Animations 1.0.1](../../releases/download/animations-1.0.1/animations.srmod).

### Theme Pack (`themes/`)

[Download Theme Pack 1.0.2](../../releases/download/themes-1.0.2/themes.srmod). Ten themes, picked in **Settings → Appearance → Themes** (needs Screed 1.2.1 or newer):

| Theme | Colours | What changes |
| --- | --- | --- |
| **Glassmorphic** | follows your Dark / Light setting | frosted menus and dialogs, translucent cards and a softly coloured background |
| **Pixelated** | follows your Dark / Light setting | pixel font in the app and the editor, pixel-art icons, square corners, 8-bit buttons, drifting pixel clouds |
| **Ocean** | deep sea blue + teal | rounded font, sea icons, waves and rising bubbles in the side bar |
| **Hell** | black-red + fire orange | tall Oswald font, skull / dragon / fire icons, lava line, glowing buttons |
| **Ultra Dark** | true black (great on OLED) | outline icons, hairline borders, nothing else in the way |
| **Enlighten** | warm and bright | Lexend font, sun / feather / dove icons, golden buttons |
| **Jungle** | deep green + lime | Poppins font, tree / frog / leaf icons, leafy buttons |
| **Candy World** | pastel pink | bubbly Fredoka font, ice cream / candy icons, candy-stripe top bar, rainbow status bar, pill buttons |
| **Hacker** | green phosphor on black | monospace everything, terminal icons, `[ BUTTONS ]`, a root@screed prompt in the status bar |
| **Synthwave** | neon purple + pink | Orbitron titles, retro icons, neon buttons and glow |

Every colour theme also recolours the code editor: background and syntax colours.
Turning the mod off restores Screed's own look. Command: **Theme Pack: Next theme** (Ctrl+Shift+P).

Fonts Pixelify Sans, VT323, Oswald, Fredoka and Orbitron are embedded under the SIL Open Font License 1.1.

## Make your own mod

A mod is a folder with `mod.json` and `main.js` (optional `style.css`). `main.js` gets a `ws` object:
`ws.addStyle`, `ws.addCommand`, `ws.addPanel`, `ws.addSettings`, `ws.on('fileOpen' | 'save' | 'themeChange' …)`,
`ws.storage`, `ws.editor` and more. The full list is in Screed: **Mods panel → API**.

Build the `.srmod` files from this repo:

```bash
node build.js
```
