<p align="center">
  <img src="icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">Web Gallery to PDF</h1>

<p align="center">Save galleries, comics, multi-issue series and archives as full-bleed PDFs right in your browser.</p>

<p align="center">
  <a href="https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/latest"><img src="https://img.shields.io/github/v/release/MohamedAyman-Navigator/web-gallery-to-pdf" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Manifest-V3-2563EB" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Zero_Dependencies-087F70" alt="Zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-6842BC" alt="MIT License"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/latest">Download Latest Release (v1.2.1)</a></strong><br>
  Under <strong>Assets</strong>, choose <code>web-gallery-to-pdf-v1.2.1.zip</code>. <strong>Code → Download ZIP</strong> gives you the source tree.
</p>

## Screenshots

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
| Persistent Chrome Side Panel | Keep browsing or switch tabs during an export. Leave the panel open until it finishes. |
| Three workflows | Use **Gallery** for portfolios, comic books and webcomics. **Linked collection** detects chapter and issue links automatically. Paste URLs into **Batch Queue** to build your own list. |
| Clean selections | The default filters skip small icons, avatars shrunk by CSS, comment images and graphics in hidden navigation menus. Minimum width starts at 300 px. |
| Modern galleries | Find images in `srcset`, `<picture>`, lazy `data-src` and `data-original` attributes, and embedded JSON state. A temporary background tab can render queued pages that need JavaScript. |
| Full-bleed PDFs | The built-in JavaScript PDF 1.4 engine fits each page to its image. Portrait pages and double-page spreads keep their proportions without cropping or margins. |
| Queue controls | Wait 1, 2 or 4 seconds between pages. Each image request gets a temporary `Referer` rule. **Cancel** stops the queue. **Retry Failed** preserves numbering and skips completed files. |

After one retry, the exporter skips missing images (HTTP `404` or `410`) and logs their URLs in **Activity**. For HTTP `403`, `429` or `503`, it marks the page for retry, saves no partial PDF and continues with the queue.

## Installation · Chrome, Edge and Brave

1. Download the [release ZIP](https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/latest) and extract it to a permanent folder.
2. Open `chrome://extensions/` in Chrome, `edge://extensions/` in Edge or `brave://extensions/` in Brave.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder containing `manifest.json`.

**Keep the extracted folder in place.** Moving or deleting it can stop the extension from loading.

## Quick usage guide

### Single gallery or comic issue

1. Open a gallery, portfolio, comic issue or webcomic chapter and click the extension icon.
2. Use **Rescan Page** after loading more images. Select the pages, check their order and choose **JPEG Quality**.
3. Click **Export Gallery to PDF**. Leave **Ask where to save** checked to pick a location.

### Linked collection or multi-issue series

1. Open an archive or series index. **Gallery** switches to **Linked collection** when it finds repeated chapter or issue links and mostly thumbnails.
2. Select the issues or archive entries you want, use **Reverse Order** if needed and set **Collection Name**.
3. Click **Export Selected Items to PDF**. To select a cover image, use **Show page images instead**.

### Batch URL queue

1. In **Batch Queue**, paste one URL per line and click **Add URLs**, or choose **Scan Links from Page**.
2. For scanned links, choose a group. Use **Range Filter** on the visible list. Set the collection name and delay.
3. Click **Export Selected Pages** and follow each result in **Activity**.

Both collection workflows save one PDF per selected page under `Downloads/WebGalleryPDF/<Collection Name>/`. Select parts 4 and 12 to get `001 - Part 4.pdf` and `002 - Part 12.pdf`.

## Under the hood

- [`manifest.json`](manifest.json) registers the Manifest V3 service worker, toolbar action, Side Panel and permissions.
- [`background.js`](background.js) fetches HTML and images. It converts image bytes to a binary string in 32 KiB chunks, then Base64-encodes it once for the panel.
- [`sidepanel.html`](sidepanel.html) defines the image and link checklists, settings, progress bars and activity log.
- [`sidepanel.js`](sidepanel.js) checks decoded widths and uses Canvas to convert images to JPEG on a white background. It clears image buffers and revokes Blob URLs between PDFs.
- [`pdf-builder.js`](pdf-builder.js) embeds baseline JPEG bytes directly with `/DCTDecode`. Each `/MediaBox` is 612 pt wide with a proportional height. The writer counts bytes as it goes to record exact object offsets in `xref`.

## Privacy & permissions

**Image processing and PDF creation are 100% local to your browser.** The extension uses zero analytics, zero telemetry and no external servers of its own.

It contacts source pages and image hosts, including when it measures previews. Requests can include browser-managed cookies where allowed. Temporary tabs run the site’s scripts and may appear in your browser history. Only export material you have permission to save.

| Permission | Why it’s needed |
| --- | --- |
| `activeTab` | Grants temporary access to the current tab when you invoke the extension. |
| `scripting` | Runs the scanner in a page to read image metadata and links. |
| `downloads` | Saves PDFs and checks whether each download finished. |
| `sidePanel` | Keeps the controls and export queue available as you browse. |
| `declarativeNetRequestWithHostAccess` | Sets the image `Referer` to the source origin only. The session rule applies to this extension and the destination origin, then clears on success, error or cancellation. |
| `<all_urls>` | Allows automatic rescans on regular web pages and fetching queued pages and images across different hosts. |

## Verification & quality

**v1.2.1 passed [41 unit tests](tests/export.test.cjs) and all 18 Playwright scenarios in Chromium.** Run `node --test` from the source tree for the unit tests. The end-to-end suite lives separately.

- The **5 live sites** were Wikimedia Commons, Wikipedia, NASA APOD, the Library of Congress and Lorem Picsum.
- **13 local stress tests** covered transparency, thumbnail detection, missing images, rate limits, cancellation, tab cleanup and a 50-page PDF.

The run produced **30 PDFs with 172 pages**. Checks included every cross-reference offset, JPEG stream and page aspect ratio.

## Troubleshooting

<details>
<summary>No images met minimum width</summary>

Check the largest width reported in **Activity**. Lower **Minimum Width (px)** to that value or below. If the page contains thumbnails, choose **Show linked items** to look for full-size images on the linked pages.

</details>

<details>
<summary>Side Panel didn’t open after upgrading</summary>

Confirm the new files are in the folder you originally loaded. Open your browser’s extensions page, click **Reload** on the extension card, refresh the gallery and click the toolbar icon again.

</details>

<details>
<summary>Rate-limited (HTTP 403/429) on large queues</summary>

Open the affected page to confirm you have access. Wait for the site to accept requests again, then click **Retry Failed**. For the next queue, set **Delay between pages** to **4 seconds**.

</details>

## License

[MIT License](LICENSE) © 2026 Mohamed Ayman
