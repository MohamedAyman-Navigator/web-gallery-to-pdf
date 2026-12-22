# Web Gallery to PDF

**[Download Latest Release](../../releases/latest)**

Under **Assets**, download `web-gallery-to-pdf-v1.2.1.zip`. Choose the release asset for installation. **Code → Download ZIP** and the **Source code** links contain repository snapshots.

Export a gallery as one PDF or select items on an index page to save one PDF per linked page. Use it for illustrated guides, portfolios and public-domain archives. This Manifest V3 extension runs in the side panel of Chrome, Edge and Brave. It needs no external libraries, build step or PDF service.

## Install in four steps

1. Extract the release ZIP to a permanent folder. You should see `manifest.json` directly inside it.
2. Open `chrome://extensions/` in Chrome, `edge://extensions/` in Edge or `brave://extensions/` in Brave.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder containing `manifest.json`. Keep that folder in place. Moving or deleting it can prevent the extension from loading.

To update, replace the files in the installed folder and click **Reload** on the extension card.

Click the extension icon and **leave the side panel open during export**. You can switch tabs. Closing the panel or its window ends the queue and clears its in-memory history.

## Gallery

Open a regular HTTP or HTTPS page. The idle panel follows the active tab. Choose **Rescan Page** after loading more content.

### Export a linked collection

On index pages, **Gallery** looks for at least three related links in a repeated list or grid. It checks the parent structure, shared URL path and numbered labels, leaving out headers, navigation, sidebars, comments and footers. It favors the main list over navigation and account links.

With **Gallery** open, the panel can fetch and measure up to two previews when image sizes are uncertain. A strong collection with mostly thumbnails or only one or two full-size images opens as **Linked collection**. If the samples indicate a full gallery, the image list stays open. Use **Show page images instead** for the cover, or **Show linked items** to return to a detected collection.

1. Review the checked items. The panel puts a descending numbered list in ascending order. Use **Reverse Order** to flip it.
2. Use the checkboxes, **Select All**, **Clear** or **Range Filter**. For example, `1-10, 15` selects the first ten visible items and item 15.
3. Edit **Collection Name** if needed. It starts with the main heading or a cleaned page title. Set the delay, minimum width and JPEG quality.
4. Click **Export Selected Items to PDF**. Each selected item becomes a separate file under **Downloads → WebGalleryPDF → Collection Name**.

### Export page images

Check the source badge. The scanner prefers one ordered list from embedded JSON or application state. If both sources are available, **Use DOM images** and **Use embedded data** let you compare them. Each source keeps its own selection.

Choose the images and order, set JPEG quality and click **Export Gallery to PDF**. Turn off **Ask where to save** to use the downloads folder.

The DOM scanner checks image and picture elements, high-resolution `srcset` candidates, `data-src` and `data-original`. The embedded scanner looks for lists of at least two distinct images and resolves relative paths from the page origin. The two lists stay separate so page decoration is kept out of the embedded gallery.

**Ignore avatars & small UI images** is on by default. It hides DOM images rendered under 120 CSS pixels wide and common avatars, comment images and navigation graphics. To inspect all supported page images, uncheck the filter, choose the DOM source and set **Minimum Width** to 0. **Check sizes** measures uncertain dimensions before export.

## Batch Queue

1. Paste one page URL per line and click **Add URLs**, or use **Scan Links from Page**. An optional substring such as `/albums/` limits the scan.
2. The highlighted group contains the highest-scoring list. Choose **All** or another path chip to review other links. Common account and navigation paths stay unchecked on a fresh scan.
3. Choose the order, then select items. Selection controls and export apply only to the visible list. Hidden groups retain their checkboxes.
4. Set the collection name and export options, then click **Export Selected Pages**.

## How multi-page exports work

Both collection views save one PDF per selected page in display order. If you select items 4 and 12, the files might be `001 - Part 4.pdf` and `002 - Part 12.pdf`. Names use the cleaned link label, falling back to the page title for pasted or unlabeled URLs. The default delay is two seconds between pages.

Queued exports skip images in hidden sections, navigation menus and page-wide headers and footers. They keep photos in article headers. This also prevents hidden menu images from blocking the fallback on a page that needs JavaScript.

**Use background tab fallback for JS-rendered pages** is checked by default. The queue reads each page's HTML and embedded JSON first. If the page needs JavaScript or no usable images remain, the extension opens one inactive tab, waits for rendering, scans again and closes it before downloading the images. The page runs its normal scripts in this tab and may appear in browser history. Disable the option to use only the fetched HTML.

**Activity** reports progress, saved files, missing URLs and errors. **Cancel** stops the current work and closes a temporary tab. **Retry Failed** keeps original file numbers and leaves completed files alone.

## Images and troubleshooting

- **Image size and format** — Both modes check decoded width against **Minimum Width**, which defaults to 300 pixels. Smaller images are omitted. When every decoded image is too small, the panel reports the largest width it found. Lower the minimum or check for full-size images on the linked pages. JPEG, PNG, WebP, AVIF and other browser-decodable images are converted to JPEG on white. Each PDF page is 612 points wide and fills the proportional height without margins.
- **Missing files** — An image returning HTTP 404 or 410 gets one fresh retry. If still missing, its URL appears in Activity and the other images stay in order. A page with no usable images produces no PDF.
- **Access errors** — HTTP 403, 429 or 503 stops that page for **Retry Failed**. Other pages continue. Confirm normal access, wait or increase the delay if rate-limited.
- **Slow or interactive viewers** — The fallback has a time limit. If a page requires scrolling or interaction, open it in Gallery, reveal the images and rescan. CSS backgrounds, embedded frames, canvas drawings and page-local blob URLs are outside the scanner's scope.
- **Large exports** — Try Medium or Compact JPEG quality. Images are processed sequentially, and PDF data is released between pages.

## Privacy and permissions

Website access lets the extension inspect the active tab, measure image samples during scanning and fetch selected pages and images across origins. Requests include browser-managed session cookies where allowed. For each image request a temporary session rule sets the `Referer` header to the source page's origin with a trailing slash. Its scope is limited to this extension and the destination origin. The rule excludes the source path, query and fragment and is removed after the request, including cancellation and errors.

Only image and link metadata is returned from the scanner. The extension assembles PDFs locally and has no analytics or persistent browsing history of its own. Export only material you have permission to save.

## License

[MIT](LICENSE) © 2026 Mohamed Ayman
