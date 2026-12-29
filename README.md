<p align="center">
  <img src="icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">Web Gallery to PDF</h1>

<p align="center">Save galleries, comics and archives as PDFs, CBZs or ZIPs. Turn a whole series into one bookmarked PDF.</p>

<p align="center">
  <a href="https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/latest"><img src="https://img.shields.io/github/v/release/MohamedAyman-Navigator/web-gallery-to-pdf" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Manifest-V3-2563EB" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Zero_Dependencies-087F70" alt="Zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-6842BC" alt="MIT License"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/latest">Download Latest Release (v1.3.0)</a></strong><br>
  Under <strong>Assets</strong>, choose <a href="https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/download/v1.3.0/web-gallery-to-pdf-v1.3.0.zip"><code>web-gallery-to-pdf-v1.3.0.zip</code></a>. <strong>Code → Download ZIP</strong> gives you the source tree.
</p>

**New in v1.3.0** · [Customize](#customize) your page layout, split spreads, save site presets and try the Comic theme. [Get the release ZIP](https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/tag/v1.3.0) to install it in Chrome, Edge or Brave.

## Screenshots

The gallery and queue examples show the original three-tab panel. [See the new Customize tab](#customize) for the current layout.

**Single gallery** · Select five views of Saturn on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Featured_pictures/Astronomy#Saturn). The panel shows estimated resolutions and reports 100 hidden images.

![Saturn gallery beside the Side Panel with images 89–93 checked and the small-image filter enabled](docs/preview-gallery.png)

**Batch URL queue** · Filter 23 links from [NASA’s Astronomy Picture of the Day archive](https://science.nasa.gov/apod/archive/) to 15 articles, then enter `1-3, 5` to select four.

![NASA archive beside Batch Queue with the article group selected, four pages checked and a two-second delay](docs/preview-collection.png)

### Comics & multi-issue series

**One PDF per issue** · On the [*Secret Wars* (2015–2016) chapters page](https://batcave.biz/24958-secret-wars-2015-2016.html#chapters), **Gallery** automatically switches to **Linked collection**. The 13 entries include individual issues and collected editions. Select the ones you want and click **Export Selected Items to PDF**. If issue #1 is the first checked item, its file is `001 - Secret Wars Issue #1.pdf`.

![Secret Wars chapters beside Linked collection, with all 13 entries checked and issue 0 first](docs/preview-comics-series.png)

**Single issue** · Open an issue to see its full-size images in **Gallery**. In this example, the reader lists 48 pages for issue #1 and the panel detects 49 candidate images. Review the list, then click **Export Gallery to PDF** to save the selected pages as one full-bleed PDF.

![Secret Wars issue 1 beside Gallery, showing 49 selected images from embedded data and the first two page resolutions](docs/preview-comics-reader.png)

## Why use it?

| Feature | What it does |
| --- | --- |
| Persistent Side Panel | Switch tabs or browse while the export runs. Keep the panel open until it finishes. |
| Three workflows | Save a single gallery, choose chapters from a detected collection, or build a batch from links and pasted URLs. |
| Clean selections | Filter out icons, CSS-shrunk avatars, comment images, hidden navigation and extreme banners. Preview the remaining images and drag them into reading order. |
| Modern galleries | Find images in `srcset`, `<picture>`, lazy `data-src` and `data-original` attributes, and embedded JSON. A temporary background tab can render queued pages that require JavaScript. |
| Three formats | Keep portrait images and double-page spreads full-bleed in a PDF, or save numbered JPEGs in a CBZ or ZIP. Merge a series into a bookmarked PDF or an archive with one folder per item. |
| Queue controls | Set a 1, 2 or 4 second delay. Follow warnings in **Activity**, cancel a running job, or retry one failed item or all of them without renumbering your files. |

## Installation · Chrome, Edge and Brave

1. Download [web-gallery-to-pdf-v1.3.0.zip](https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/download/v1.3.0/web-gallery-to-pdf-v1.3.0.zip) and extract it to a permanent folder.
2. Open `chrome://extensions/` in Chrome, `edge://extensions/` in Edge or `brave://extensions/` in Brave.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder containing `manifest.json`.

**Keep the extracted folder in place.** To upgrade an unpacked copy, replace its files in that same folder and click **Reload** on the extension card.

## Quick usage guide

### Single gallery or comic issue

1. Open a gallery, portfolio, comic issue or webcomic chapter. Click the extension icon and use **Rescan Page** after more images load.
2. Switch from **List** to **Thumbnails** for previews. Select the images and drag the **⋮⋮** handles into reading order.
3. Choose **PDF**, **CBZ** or **ZIP** and click the export button. Leave **Ask where to save** checked to pick a location.

### Linked collection or multi-issue series

1. Open an archive or series index. **Gallery** switches to **Linked collection** when it finds a strong group of links with mostly thumbnails or a single cover.
2. Select the items, check the order and set **Collection Name**. Use **Show page images instead** to export the covers.
3. Export individually or check **Merge selected items into one file**. Each PDF bookmark opens the first page of its item.

### Batch URL queue

1. In **Batch Queue**, paste one URL per line and click **Add URLs**, or choose **Scan Links from Page**.
2. Choose a link group and use **Range Filter** (for example, `1-3, 5`) on the visible list. Set the collection name and delay.
3. Choose a format and export. Track downloads, skipped images and retries in **Activity**.

**Reordering works in all three lists.** Click a handle for move buttons, or focus it and press <kbd>↑</kbd>, <kbd>↓</kbd>, <kbd>Home</kbd> or <kbd>End</kbd>. Checked items keep their selections as they move.

### Recovering a partial export

Already using v1.3.0? If you don't see these controls, [download the updated ZIP](https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/download/v1.3.0/web-gallery-to-pdf-v1.3.0.zip), replace the files in your unpacked folder and click **Reload** on the extension card.

**Skip failed images & save partial PDF** is on by default in **Customize → Export**, **Batch Queue** and **Linked collection**. The label changes to **CBZ** or **ZIP** with the format. The same preference applies to single galleries, separate files and merges. Turn it off to require every requested image to succeed.

- For an image that returns HTTP `403`, `404` or `410`, or a network transfer that fails, the exporter retries once. If the image is still unavailable, it saves the remaining usable images in order. Archive entries stay consecutively numbered.
- **Activity** shows a warning such as `Saved · 142/143 images (1 skipped: #143 HTTP 403)`. Expand **Skipped images** for each source index, response status or network error, and URL. The count excludes deliberately filtered images and counts a split spread once.
- If no images succeed, the item fails without creating an empty file. Use **Retry item** beside a failed entry to rerun just that entry or **Retry Failed** to rerun all outstanding failures. A saved partial file counts as a success. To replace it later, select that item again and export it.
- A merge waits for at least one usable image from each selected item. Retrying a failed entry reuses completed parts and keeps the original bookmark or folder order.

## Customize

**Customize** saves changes automatically on this device. The format, quality and minimum width controls in the export panel use the same settings.

<p align="center">
  <img src="docs/preview-customize-comic.png" width="420" alt="Customize with the Comic theme and Crimson accent, split spreads, a merged PDF, a black background and facing pages">
</p>

### Appearance and presets

- Choose **Dark**, **OLED Black**, **Light**, **System** or **Comic**. Pair any theme with **Teal**, **Crimson**, **Amber** or **Indigo**. Comic uses ink borders, halftone dots and local lettering. No theme downloads fonts or assets.
- Select **Save for this site** to copy your current settings to the active hostname. While the **Site preset** badge is visible, changes apply only to that hostname. Switching tabs or rescanning loads the matching preset or the global settings.
- **Clear site preset** restores the global settings for this site. **Reset Defaults** resets the global settings and clears the current site's preset. Presets for other sites stay in place.

### Images and PDF layout

| Setting | Options and behavior |
| --- | --- |
| Page size and margins | **Native** uses a 612 pt width and proportional height. **A4** and **Letter** center the image without cropping. Choose 0, 18 or 36 pt margins. |
| Background | White, black or a custom `#RRGGBB` color fills transparent pixels in every format and unused paper in PDFs. |
| Viewer layout | Continuous scroll is the default. Choose single pages or facing pages with the cover on the right or left. PDF readers may override these preferences. |
| Reading direction | Choose left to right or right to left. **Split double-page spreads** divides images wider than 1.2 times their height into equal halves and exports the left or right half first to match your direction. |
| Image size | Keep original width or cap each output page at 1800, 1400 or 1000 px. Smaller images stay at their original size. JPEG quality options are 92%, 80% and 65%. |
| Filters | Minimum width starts at 300 px and height at 0 px. The banner filter skips images wider than 4.5 times their height or taller than 5 times their width. A 2:1 spread passes. Filters run before splitting and resizing. |

Open **Advanced Selectors** under **Filters** to limit the scan to matching images or containers. For example, include `main .gallery` and exclude `.ad, .sidebar`. A valid selector restricts scanning to the document tree so unrelated embedded data cannot add extra images. Invalid selectors show an inline warning and are ignored until corrected.

### Files and folders

| With default names | Example under Downloads |
| --- | --- |
| Single gallery | `Alpine Sketches.pdf` |
| Separate collection items | `WebGalleryPDF/Field Notes/001 - Part 4.pdf` and `WebGalleryPDF/Field Notes/002 - Part 12.pdf` |
| One bookmarked PDF | `WebGalleryPDF/Field Notes.pdf` |
| One CBZ or ZIP | `WebGalleryPDF/Field Notes.cbz` containing `001 - Part 4/001.jpg` and `002 - Part 12/001.jpg` |

Single archives contain `001.jpg`, `002.jpg` and so on. Both archive types store the converted JPEGs without further compression. Choose 2, 3 or 4 digits for numbering. The exporter adds digits for larger selections as needed.

Use `{index}`, `{title}`, `{collection}`, `{domain}` and `{date}` (local `YYYY-MM-DD`) in the subfolder or filename templates. The defaults are `{title}` for galleries, `{index} - {title}` for collection items and `{collection}` for merged files. The exporter adds the file extension, removes unsafe path characters and treats the subfolder as a single directory name. Enable **Use subfolder for single galleries too** to organize individual exports there.

## Under the hood

- [`manifest.json`](manifest.json) registers the Manifest V3 service worker, toolbar action, Side Panel and permissions.
- [`background.js`](background.js) fetches HTML and images sequentially. It converts image bytes in 32 KiB chunks before Base64 encoding and manages temporary tabs and request rules.
- [`sidepanel.html`](sidepanel.html) and [`sidepanel.css`](sidepanel.css) define the four tabs and offline themes. [`sidepanel.js`](sidepanel.js) scans pages, validates dimensions, splits spreads and normalizes images to JPEG in Canvas.
- [`pdf-builder.js`](pdf-builder.js) embeds JPEGs with `/DCTDecode`, computes `/MediaBox` and draw coordinates, and records each object's byte offset in `xref`. Bookmarks use page references and Unicode titles. The writer uses PDF 1.4 by default. Facing-page layouts declare PDF 1.5 in the catalog.
- [`zip-builder.js`](zip-builder.js) writes classic ZIP records with UTF-8 names, CRC-32 checksums and the STORE method. Both writers work entirely in JavaScript with browser APIs.

The panel releases canvases after encoding and revokes download URLs. Merged jobs retain compressed pages until the file is saved. If an item fails, the panel keeps successful parts available for **Retry Failed** in that session. Canceling a merge or starting a new job discards those parts.

## Privacy & permissions

**All image processing, PDF creation and archive assembly happen locally in your browser.** The extension has no analytics, telemetry or servers of its own.

The browser contacts source pages and image hosts, including when measuring images or loading thumbnails. Requests can include browser-managed cookies where allowed. For an image that returns HTTP `403`, the extension can retry from the matching source page using the browser’s normal referrer and cross-origin rules. If background tabs are enabled for a queue, it can open an inactive source tab to render dynamic content or retry blocked images. Temporary tabs run the site's scripts and may appear in browser history. Settings and site presets stay in local extension storage. The extension does not save your export queue or image content in that storage. Only export material you have permission to save.

| Permission | Why it’s needed |
| --- | --- |
| `activeTab` | Grants temporary access to the current tab when you invoke the extension. |
| `scripting` | Runs the scanner in a page to read image metadata and links. |
| `downloads` | Saves PDFs, CBZs and ZIPs and checks that each download finishes. |
| `sidePanel` | Keeps controls and export progress available as you browse. |
| `declarativeNetRequestWithHostAccess` | Sets the `Referer` for worker image requests to the source origin. Each temporary rule is scoped to the extension and destination origin and cleared after the request. |
| `storage` | Saves global settings and presets keyed by hostname in `chrome.storage.local` on this device. |
| `<all_urls>` | Allows automatic rescans on regular web pages and fetching queued pages and images across different hosts. |

## Verification & quality

**The current source tree has [75 unit tests](tests/export.test.cjs) and 37 Playwright scenarios in Chromium.** Run `node --test` in the source tree for the unit tests. The browser suite and its dependencies live in a separate workspace.

- **5 live sites** include Wikimedia Commons, Wikipedia, NASA APOD, the Library of Congress and Lorem Picsum.
- **20 local stress cases** cover image formats, hidden menus, missing images, rate limits, source-tab recovery, interrupted transfers, cancellation, tab cleanup and a 143-image queue entry.
- **12 customization cases** check preset persistence, all 20 theme and accent combinations, previews, reordering, CSS filters, split order, custom backgrounds, merged retries, Unicode bookmarks and extracted JPEGs.

The final audit reopens each file to check cross-reference offsets, page geometry, bookmark destinations, archive entries and JPEG checksums where applicable.

## Troubleshooting

<details>
<summary>No images met minimum width</summary>

Check the largest width reported in **Activity** and lower **Minimum Width (px)** if needed. If the page contains thumbnails, try **Show linked items**. Also review minimum height, the banner filter and any active selectors in **Customize**.

</details>

<details>
<summary>Side Panel didn’t open after upgrading</summary>

Confirm the new files are in the folder you originally loaded. Open your browser’s extensions page, click **Reload** on the extension card, refresh the gallery and click the toolbar icon again.

</details>

<details>
<summary>Missing images or rate limits on large queues</summary>

Check **Activity → Skipped images** for the affected URLs. Scans of live pages ignore already broken sources and keep lazy images that have a different URL to load. If a file opens normally in the browser, leave its source page open during the retry.

A failed webpage request or an image returning HTTP `429` or `503` still stops that item. Check that you can access the page, wait before retrying and consider setting **Delay between pages** to **4 seconds**.

</details>

<details>
<summary>My merged file hasn’t downloaded</summary>

A merge waits for every selected item to succeed. Check **Activity** and use **Retry Failed** before closing the panel. Large merges need more browser storage and memory. Use a lower **Max Image Width**, choose a smaller selection or save separate files. Classic ZIP and CBZ archives must stay below 4 GiB and 65,535 entries.

</details>

## License

[MIT License](LICENSE) © 2026 Mohamed Ayman
