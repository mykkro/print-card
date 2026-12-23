# Filament card maker

A web page that makes 3D-printable filament sample cards: a raised text label on the left and a row of
bars of increasing thickness on the right (0.2 to 1.4 mm by default). Set the text and sizes, check the
3D preview, and download STL or 3MF files.

- **Card STL** and **Label STL** share the same origin, so they line up when loaded together as parts of one object.
- **3MF** holds both as named parts.
- With **Raised frame** set to 0, only the label sits above the card, so a filament change at that layer gives two colours without an AMS.

## Run

It is a static site with no build step. Serve the folder, open `index.html`, or publish it with GitHub Pages
(Settings → Pages → Deploy from a branch → `main`, `/ (root)`). Libraries load from jsDelivr.

## Files

- `index.html`: page, preview and downloads
- `card.js`: geometry, STL and 3MF export (no DOM)
- `fonts.js`: Varela Round and Nunito outlines (SIL Open Font License)
- `test/`: writes sample cards and checks that every mesh is watertight

```sh
npm i --no-save three@0.147.0 clipper-lib@6.4.2 opentype.js@1.3.4
pip install trimesh scipy networkx rtree
mkdir -p out && node test/run.js node_modules out && python3 test/check.py out
```
