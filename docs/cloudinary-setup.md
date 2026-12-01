# Cloudinary Setup (Image Uploads)

> Moved from the README.

Every image picker in the app (sermon thumbnails, hero image, minister and congregation photos, leader avatars, gallery photos) follows the same flow:

1. User picks or drops a file.
2. The file is POSTed to Cloudinary using an **unsigned upload preset**.
3. Cloudinary returns a `secure_url`.
4. That URL is saved to Firestore — never the raw file or a base64 string.
5. The URL is what's read back whenever the image is rendered.

## Setting up Cloudinary

The free tier is more than enough for a single church. Setup takes a few minutes:

**1. Get your Cloud Name**

Sign up at [cloudinary.com](https://cloudinary.com/) and open the dashboard. The top of the page shows **Product Environment Credentials** — copy the **Cloud name** (something like `dxxxx1234`). You don't need the API key or secret because uploads from the browser are unsigned.

**2. Create an unsigned upload preset**

This is the access token that lets the browser POST images directly without exposing your API secret.

1. Click the **gear icon** (Settings) in the left sidebar of the dashboard.
2. Open the **Upload** tab → scroll to **Upload presets** → click **Add upload preset**.
3. Fill in:
   - **Preset name** — anything memorable, e.g. `congregation_unsigned`. Copy this exact string into `.env`.
   - **Signing Mode** — set to **Unsigned**. This is the critical setting.
   - **Folder** — leave blank. The app already files uploads into sub-folders like `congregation/sermons`, `congregation/leaders`, `congregation/gallery`.
   - **Allowed formats** — leave empty, or if you restrict them include the document types too: `jpg, png, webp, gif, pdf, doc, docx, odt, rtf, txt`. Business meeting minutes and lesson handouts are uploaded through the same preset (see [Documents](#documents-minutes-and-handouts) below).
   - **Max file size** (recommended) — `20000000` (20 MB). Images are capped at 5 MB in the browser after compression; documents at 20 MB.
4. Click **Save**.

**3. Fill in `.env`**

```env
VITE_CLOUDINARY_CLOUD_NAME=dxxxx1234
VITE_CLOUDINARY_UPLOAD_PRESET=congregation_unsigned
VITE_CLOUDINARY_FOLDER=congregation        # optional — defaults to "congregation"
```

`VITE_CLOUDINARY_FOLDER` is the root namespace under which every image lives. Individual uploaders pin sub-folders on top (e.g. the hero uploader uses `congregation/hero`, leaders use `congregation/leaders`).

**4. Restart the dev server**

Vite only reads `.env` at startup:

```bash
npm run dev
```

**5. Verify it works**

1. Open `/admin/settings` → **Homepage** tab.
2. Drag an image into **Building Photo**. You should see a progress overlay (`Uploading… 42%`), then a preview.
3. Click **Save Settings**.
4. Check your Cloudinary **Media Library** — the file should be under `congregation/hero/`.
5. Check Firestore (`settings/church` document) — `heroImageUrl` should hold the `https://res.cloudinary.com/...` URL.

## Troubleshooting

| Symptom                                          | Fix                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `Cloudinary is not configured` error             | You didn't restart `npm run dev` after editing `.env`.                                 |
| `Upload preset must be whitelisted for unsigned` | The preset is set to **Signed** mode. Edit it and switch Signing Mode to **Unsigned**. |
| `Invalid cloud name`                             | Typo, or you copied the dashboard URL instead of just the cloud name string.           |
| Image uploads but doesn't persist after refresh  | Firestore save failed. Check the browser console and your Firestore security rules.    |

## Documents (minutes and handouts)

Not everything uploaded is an image. Two features upload documents as Cloudinary **raw** files, using the same unsigned preset:

| Feature                                              | Folder                  | Accepted                                                                    | Limit |
| ---------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------- | ----- |
| Business meeting minutes (Admin → Business Meetings) | `congregation/minutes`  | PDF, Word (`.doc`, `.docx`), `.odt`, `.rtf`, `.txt`, and JPG/PNG/WebP scans | 20 MB |
| Sunday School lesson handouts                        | `congregation/handouts` | PDF, Word, PowerPoint                                                       | 20 MB |

Only the file's URL is stored in Firestore. For minutes, a `.docx` or `.txt` is also read in the browser when it is uploaded, and its text (with headings, bold, lists and tables) is saved alongside the link so the minutes can be read and searched on the page. Images in a Word file stay in the uploaded file only.

If minutes fail to upload with `Invalid file format` or similar, the preset's **Allowed formats** list is excluding the document type. Clear it or add the formats above.

Removing a file from the minutes only removes the link. Unsigned uploads cannot delete from Cloudinary, so the file stays in your Media Library until you delete it there.

## Where the integration lives

- [`composables/useCloudinaryUpload.ts`](../composables/useCloudinaryUpload.ts) — handles the upload, exposes `uploading` / `progress` / `error` reactive state, and returns the `secure_url`.
- [`components/ui/ImageUpload.vue`](../components/ui/ImageUpload.vue) — drag-and-drop image picker with live progress, replace/remove overlay, and `shape="circle"` / `compact` variants. Drop it anywhere with `v-model` bound to a URL string.
