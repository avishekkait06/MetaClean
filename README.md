# MetaClean
Inspects and removes photo metadata entirely in the browser. No dependencies or build step.

## Run
`python -m http.server 8000`, then open http://localhost:8000

## Files
`js/formats.js` reads and strips blocks, `js/details.js` reads text fields, `js/verify.js` independently checks the output, `js/worker.js` runs them off the main thread, `js/app.js` handles the interface and download.

## Scope
- Still JPEG, PNG and WebP, up to 100 MB and 100 megapixels (device memory permitting).
- Only image data and what is needed to display it are kept. HDR gain maps and motion-photo video are removed.
- Visible details, pixel watermarks and text inside colour profiles are not changed.

## Test
- `npm test` (Node 18+)
- `python tests/make_and_check.py` (needs Pillow): GPS, rotated, progressive, plain, transparent PNG and WebP.

### Manual browser checklist (Android Chrome, iPhone Safari, desktop)
- [ ] Choose and drop a photo; rotated photos look upright before and after
- [ ] Download opens, with the `-clean` name
- [ ] Transparent image stays transparent
- [ ] Corrupt, GIF and over-limit files show an error
- [ ] 320px width has no sideways scroll; keyboard and both themes work

## Deploy
All paths are relative, so subfolders work.
- Vercel: import the repository, framework "Other", no build command, output directory `.`
- GitHub Pages: push, then Settings → Pages → Deploy from a branch → `main` / root
