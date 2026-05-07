# Page Decorator

[中文](./README.zh-CN.md)

Page Decorator adds a lightweight Notion-like visual layer to Obsidian. It supports page covers, emoji icons, uploaded image icons, file and folder colors, folder overview pages, and file count display in the file explorer.

## Features

### Page covers

- Set local covers for Markdown notes.
- Choose covers from existing images in the vault.
- Drag to adjust the vertical cover position.
- Use solid or gradient cover display styles.
- Set different cover heights for desktop and mobile.
- Automatically sync cover filenames when notes are renamed or moved.
- Clean old cover files when a note cover is replaced.

### Page icons

- Use an emoji as a page icon.
- Upload an image as a page icon.
- Show custom icons in the page header only when a page icon is set.
- Show default Obsidian icons in the file explorer and folder overview.
- Use a Notion-like overlapping icon layout when a page has a cover.
- Adjust page icon size, icon-title spacing, and title top margin when no icon is set.

### Page colors

- Set colors for files and folders.
- Pick colors from a color palette, standard colors, recent colors, or a `#RRGGBB` input.
- Show color indicators in the file explorer.

### Folder overview

- Open a folder overview from the folder context menu.
- Display a folder overview as a virtual page without creating extra Markdown files.
- Show item name and modified time.
- Sort by name or modified time.
- Open the original file when clicking an item.
- Avoid opening duplicate tabs for the same folder overview.

### File counts

- Show note counts beside folders in the file explorer.
- Exclude the plugin asset folder from counting.

### Asset folder

By default, the plugin stores covers and uploaded icons in:

```text
_assets
```

Common structure:

```text
_assets
├── covers
└── icons
```

The asset folder can be shown or hidden in the plugin settings. Hiding it does not affect cover or icon loading.

## Frontmatter fields

Page Decorator stores page decoration data in the following frontmatter fields:

```yaml
pageIcon: 😀
pageCover: _assets/covers/example.png
pageCoverPosition: 50
pageColor: '#4e83b4'
```

| Field | Description |
|---|---|
| `pageIcon` | Page icon. It can be an emoji or an uploaded image path. |
| `pageCover` | Page cover image path. |
| `pageCoverPosition` | Vertical position of the cover image. |
| `pageColor` | Page color. |

## Settings

| Setting | Description |
|---|---|
| Show page header | Show or hide page covers and page icons. |
| Hide properties | Hide the Properties area at the top of a note. |
| Show file explorer icons | Show icons in the file explorer. |
| Show file explorer colors | Show color indicators in the file explorer. |
| Show file counts | Show note counts beside folders. |
| Show cover files | Show or hide the plugin asset folder in the file explorer. |
| Desktop cover height | Set the cover height on desktop. |
| Mobile cover height | Set the cover height on mobile. |
| Cover display style | Switch between solid and gradient cover styles. |
| Page icon size | Adjust the page icon size. |
| Icon-title spacing | Adjust the spacing between the icon and the title. |
| Title top margin without icon | Adjust the title margin when no custom icon is set. |
| Asset folder | Set the folder used for plugin assets. |

## Installation

For manual installation, place the following files in:

```text
.obsidian/plugins/page-decorator
```

Required files:

```text
main.js
manifest.json
styles.css
README.md
```

Then open Obsidian, go to `Settings` → `Community plugins`, and enable `Page Decorator`.

## Compatibility

- Works on desktop, Android, and iOS.
- Does not modify note body content.
- Writes decoration data to frontmatter.
- Stores plugin assets in `_assets` by default.
- Regular images inserted into notes are still managed by Obsidian's own attachment settings.

## Author

Daiscon
