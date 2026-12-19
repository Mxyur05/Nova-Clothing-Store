# Nova: Clothing Store — Brag Video Plan

- **Output:** `brag.mp4` (1920x1080, 30 fps, 600 frames, 20.00 s, H.264 + AAC)
- **Poster:** `brag.jpg` (frame 65 / 2.17 s)
- **Renderer:** Zero-dependency Node.js + Headless Microsoft Edge (CDP) + `ffmpeg-static`
- **Palette:** `#111214` obsidian, `#f4f5f7` canvas, `#ffffff` cards, `#d5d9e0` borders, amber `#f59e0b` (HTTP 503), emerald `#10b981` (COD live / confirmed), crimson `#dc2626` (cap / cancel)

## Storyboard (5 Beats)

1. **0.0–3.0 s — Hook:** `NOVA.` wordmark + monochrome garment stack + headline (*"Built a full-stack clothing store. Then broke its payment gateway on purpose."*) + stack chips.
2. **3.0–8.0 s — Catalog & Guardrail:** 28 items across Men (7), Women (7), Unisex (7), Accessories (7), promos `NOVA10` / `FIRST200`, swatch switch on Essential Oversized Hoodie, `Add to Bag` morphing into inline `− qty + / Remove` hitting the strict 4/product cap (`400 PRODUCT_LIMIT_REACHED`).
3. **8.0–13.0 s — HTTP 503 Outage → Atomic COD:** UPI selected → `HTTP 503 Payment Server Down` (bag preserved) → one-click `Switch to Cash on Delivery (COD)` → `NV-0506-A4F2` confirmed with atomic SQLite stock decrement (`409` on short stock).
4. **13.0–17.0 s — `/account` Portal:** Rapid cycle across all 5 tabs — Orders (cancel & atomic stock restore), Addresses (CRUD + default auto-fill), Help & Support (`SUP-0506-9C1E`), Settings (demo password locked `403`), About (live stats).
5. **17.0–20.0 s — Outro:** `Nova: Clothing Store` + `github.com/Mxyur05/Nova-Clothing-Store` + `Demo: demo@novastore.in / NovaDemo123`.