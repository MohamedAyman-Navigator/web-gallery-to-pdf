# Web Gallery to PDF

**[Download Latest Release](https://github.com/MohamedAyman-Navigator/web-gallery-to-pdf/releases/latest)**

Under **Assets**, download `web-gallery-to-pdf-v1.0.1.zip`. **Code → Download ZIP** and the **Source code** links provide repository snapshots. The release asset is ready to unpack and load.

Web Gallery to PDF is a zero-dependency Manifest V3 extension for Chrome, Edge, and Brave. Turn a gallery, illustrated guide, portfolio, or public-domain archive into PDFs directly in the browser. No package manager, build step, external libraries, or PDF upload service is required.

## Install in four steps

1. Extract the release ZIP to a permanent folder. You should see `manifest.json` immediately inside it.
2. Open `chrome://extensions/` in Chrome, `edge://extensions/` in Edge, or `brave://extensions/` in Brave.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder containing `manifest.json`. Keep the folder in place. Moving or deleting it can prevent the extension from loading.

Click the extension icon to open the Side Panel. **Leave the panel open during export.** Switching tabs is fine. Closing the panel or its window ends the queue and clears its in-memory history.

## Features and usage

### Gallery

- Open an HTTP or HTTPS page. The panel follows the active tab while idle. Choose **Rescan Page** after loading more images.
- The scanner checks standard image and picture elements, high-resolution `srcset` candidates, `data-src` and `data-original`. Repeated URLs appear once in document order.
- **Ignore avatars & small UI images** is on by default. It hides images displayed under 120 CSS pixels wide, even when the original is large. It also hides images in avatars, comments, headers, footers and navigation, and URLs containing `avatar`, `profile`, `emoji` or `icon`. Uncheck it to rescan immediately. Set **Minimum Width** to 0 as well to see every supported image.
- **Minimum Width** starts at 300 pixels. Set it to 0 to include small images. **Check sizes** measures uncertain images before selection. The exporter checks actual dimensions again when decoding.
- Use the checkboxes, **Select All**, **Clear** or **Range Filter**. For example, `1-10, 15` selects the first ten entries and entry 15. **Reverse Order** changes export order without renumbering the list.
- Choose JPEG quality and **Export Gallery to PDF**. Turn off **Ask where to save** to use the browser's downloads folder.

The extension converts browser-decodable images, including JPEG, PNG, WebP and AVIF, to JPEG on white. Each PDF page is 612 points wide with a proportional height. Portrait and landscape images fill the page without margins.

### Batch Queue

1. Paste one page URL per line and choose **Add URLs**, or use **Scan Links from Page**. Add an optional substring such as `/gallery/` to narrow the links. Review the selected URLs before exporting.
2. Choose a collection name, minimum width, quality and delay. The default is 2 seconds between pages.
3. Choose **Export Selected Pages**. Each selected page becomes a separate PDF, for example `WebGalleryPDF/Collection/001 - Portfolio.pdf` under Downloads.

**Activity** shows progress and the outcome of each page. **Cancel** stops after the current step. **Retry Failed** reprocesses only failures from the last job, keeping the original file numbers.

### Missing and small images

In either mode, an image returning HTTP 404 or 410 gets one fresh retry. If it is still missing, **Activity** lists its URL and shows how many images were saved and skipped. The PDF keeps the remaining images in order. Images narrower than **Minimum Width** are silently excluded after decoding. Batch Queue uses the actual image width even when the HTML gives a different size. The Gallery checkbox only applies to the active tab, where the browser can measure the layout. A page with no usable images produces no PDF.

An HTTP 403, 429 or 503 stops that page and leaves it available for **Retry Failed**. This prevents an incomplete download when a site restricts access or limits requests. The rest of the queue continues.

## Troubleshooting

- **Missing images** — Scroll through lazy-loaded sections, rescan, check sizes, or lower the width threshold. Batch mode reads returned HTML without running page scripts. For JavaScript-rendered galleries, open the page and use Gallery. CSS backgrounds, canvas drawings, embedded frames and page-local blob URLs are outside the scanner's scope.
- **Access or download errors** — Confirm the page and its images open normally, check the extension's site access, and allow downloads if prompted. Some sites restrict automated requests. Wait or increase the delay if rate-limited.
- **Large exports** — Try Medium or Compact JPEG quality. Images are processed sequentially and each page's PDF data is released before the next queued page.

## Privacy and permissions

Website access lets the extension scan the active webpage and fetch selected pages and images across domains. Requests include browser-managed session cookies where allowed. Image conversion and PDF assembly happen locally. The extension has no analytics, remote code, or persistent browsing history. Only export material you have permission to save.

## License

[MIT](LICENSE) © 2026 Mohamed Ayman
