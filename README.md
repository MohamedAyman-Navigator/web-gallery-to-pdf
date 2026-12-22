# Web Gallery to PDF

**[Download Latest Release](../../releases/latest)**

Under **Assets**, download `web-gallery-to-pdf-v1.1.0.zip`. Choose the release asset for installation. **Code → Download ZIP** and the **Source code** links contain repository snapshots.

Turn galleries, illustrated guides, portfolios and public-domain archives into PDFs in the browser. This Manifest V3 extension runs in the side panel of Chrome, Edge and Brave. It needs no external libraries, build step or PDF service.

## Install in four steps

1. Extract the release ZIP to a permanent folder. You should see `manifest.json` directly inside it.
2. Open `chrome://extensions/` in Chrome, `edge://extensions/` in Edge or `brave://extensions/` in Brave.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder containing `manifest.json`. Keep that folder in place. Moving or deleting it can prevent the extension from loading.

To update, replace the files in the installed folder and click **Reload**. Review the new permission for temporary request-header rules.

Click the extension icon and **leave the side panel open during export**. You can switch tabs. Closing the panel or its window ends the queue and clears its in-memory history.

## Gallery

1. Open an HTTP or HTTPS page. The idle panel follows the active tab. Choose **Rescan Page** after loading more content.
2. Check the **Source** badge. The scanner prefers one ordered image list found in embedded JSON or application state. If both sources are available, **Use DOM images** and **Use embedded data** let you compare them. Each source keeps its own selection.
3. Choose images with the checkboxes, **Select All**, **Clear** or **Range Filter**. For example, `1-10, 15` selects the first ten entries and entry 15. **Reverse Order** changes gallery order without renumbering.
4. Choose JPEG quality and **Export Gallery to PDF**. Turn off **Ask where to save** to use the downloads folder.

The DOM scanner checks image and picture elements, high-resolution `srcset` candidates, `data-src` and `data-original`. The embedded scanner looks for lists of at least two distinct images and resolves relative paths from the page origin. The two lists stay separate so page decoration is kept out of the embedded gallery.

**Ignore avatars & small UI images** is on by default. It hides DOM images rendered under 120 CSS pixels wide and common avatars, comment images and navigation graphics. To inspect all supported page images, uncheck the filter, choose the DOM source and set **Minimum Width** to 0. **Check sizes** measures uncertain dimensions before export.

## Batch Queue

1. Paste one page URL per line and click **Add URLs**, or use **Scan Links from Page**. An optional substring such as `/albums/` limits the links collected.
2. Click a path group to see matching pages and its count. **All** restores the entire queue. Select the order in which pages were added, reverse it, or choose **Ascending** or **Descending** for numeric title or URL sorting. Apply a range after ordering. Only checked pages in the visible group are exported.
3. Choose a collection name, minimum width, quality and delay. The default delay is 2 seconds between pages.
4. Choose **Export Selected Pages**. Each page becomes a separate PDF, for example `WebGalleryPDF/Collection/001 - Portfolio.pdf` under Downloads.

**Use background tab fallback for JS-rendered pages** is checked by default. The queue reads each page's HTML and embedded JSON first. If the page needs JavaScript or no usable images remain, the extension opens one inactive tab, waits for rendering, scans again and closes it before downloading the images. The page runs its normal scripts in this tab and may appear in browser history. Disable the option to use only the fetched HTML.

**Activity** reports progress, saved files, missing URLs and errors. **Cancel** stops the current work and closes a temporary tab. **Retry Failed** keeps original file numbers and leaves completed files alone.

## Images and troubleshooting

- **Image size and format** — Both modes check decoded width against **Minimum Width**, which defaults to 300 pixels. Smaller images are omitted. JPEG, PNG, WebP, AVIF and other browser-decodable images are converted to JPEG on white. Each PDF page is 612 points wide and fills the proportional height without margins.
- **Missing files** — An image returning HTTP 404 or 410 gets one fresh retry. If still missing, its URL appears in Activity and the other images stay in order. A page with no usable images produces no PDF.
- **Access errors** — HTTP 403, 429 or 503 stops that page for **Retry Failed**. Other pages continue. Confirm normal access, wait or increase the delay if rate-limited.
- **Slow or interactive viewers** — The fallback has a time limit. If a page requires scrolling or interaction, open it in Gallery, reveal the images and rescan. CSS backgrounds, embedded frames, canvas drawings and page-local blob URLs are outside the scanner's scope.
- **Large exports** — Try Medium or Compact JPEG quality. Images are processed sequentially, and PDF data is released between pages.

## Privacy and permissions

Website access lets the extension scan the active tab and fetch selected pages and images across origins. Requests include browser-managed session cookies where allowed. For each image request a temporary session rule sets the `Referer` header to the source page's origin with a trailing slash. Its scope is limited to this extension and the destination origin. The rule excludes the source path, query and fragment and is removed after the request, including cancellation and errors.

Only image and link metadata is returned from the scanner. The extension assembles PDFs locally and has no analytics or persistent browsing history of its own. Export only material you have permission to save.

## License

[MIT](LICENSE) © 2026 Mohamed Ayman
