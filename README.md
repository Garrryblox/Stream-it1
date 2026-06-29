# MyStreams — Nuvio Provider

A Nuvio plugin provider that scrapes streaming links from **movies2watch.biz** for movies and TV shows.

---

## 📦 Project Structure

```
mystreams-nuvio/
├── src/
│   └── mystreams/
│       └── index.js        ← scraper source (edit this)
├── providers/
│   └── mystreams.js        ← compiled output (auto-generated, don't edit)
├── manifest.json           ← provider registry (loaded by Nuvio)
├── build.js                ← build/transpile script
└── package.json
```

---

## 🚀 Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Build the provider
```bash
npm run build
```

### 3. Test locally
```bash
npm start
```
This serves the repo at `http://<your-local-ip>:3000`.

In Nuvio (debug build), go to **Settings → Developer → Plugin Tester** and enter:
```
http://192.168.X.X:3000/manifest.json
```

---

## 🛠 Development

### Edit the scraper
All scraper logic is in `src/mystreams/index.js`. The key function is:

```js
function getStreams(tmdbId, mediaType, season, episode)
```

- `tmdbId` — TMDB ID (number or string)
- `mediaType` — `"movie"` or `"tv"`
- `season` / `episode` — numbers (TV only, otherwise undefined)

Must return a Promise that resolves to an array of stream objects:
```js
[
  {
    name: "MyStreams",       // Provider label shown in Nuvio
    title: "HD Stream",      // Stream label (quality, server name, etc.)
    url: "https://...",      // Direct .m3u8 or .mp4 URL
    quality: "HD"            // Optional quality tag
  }
]
```

### Build in watch mode
```bash
npm run build:watch
```

### ⚠️ Hermes Limitations
The Nuvio app runs JavaScript via the **Hermes engine**, which has some gotchas:
- **No native `async/await`** in plugins — the build script transpiles these to ES5 generators automatically
- **No Node.js built-ins** — `crypto`, `fs`, `path`, `Buffer` are not available
- **No `import`** — use `require()` or let esbuild handle bundling

Always test in the actual app (Plugin Tester), not just in Node.js.

---

## 🔧 Deploying to GitHub

1. Push this repo to GitHub
2. Your manifest URL will be:
   ```
   https://raw.githubusercontent.com/<you>/<repo>/main/manifest.json
   ```
3. In Nuvio → **Settings → Plugins → Add Repository**, paste the URL above

---

## 🐛 Troubleshooting

| Problem | Fix |
|---|---|
| No streams returned | The site may have changed its embed structure. Check the browser's Network tab on movies2watch.biz and update `extractEmbed()` in index.js |
| `async is not a function` error in app | Run `npm run build` — the transpiled file in `providers/` must be used, not the `src/` file |
| Streams found in browser but not in app | The site likely checks the User-Agent or Referer header. Update the headers in `fetchHtml()` |
| CORS errors | movies2watch.biz may block cross-origin requests. You may need a proxy server or server-side fetching |

---

## 📝 Notes

- This provider does **not** host any content
- All streams are fetched live from the source site
- You are responsible for compliance with local laws regarding streaming
- The embed extraction may need updating if movies2watch.biz changes its player
