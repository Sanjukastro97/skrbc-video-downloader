# SKRBC Video Downloader API

Backend starter for your Blogger tool. It uses Node.js, yt-dlp and FFmpeg in Docker.

## Important use limits
Use only videos you own or have permission to download. The service supports public, unauthenticated URLs only. It does not accept cookies, sign-ins, private links, DRM or paywall bypass. Platform availability and terms can change; a platform may block downloads at any time. Do not use this as a high-volume public service without abuse controls and suitable hosting.

## Deploy to Render
1. Create a GitHub repository and upload all files in this folder.
2. In Render, choose **New > Web Service** and connect the repository.
3. Select **Docker** runtime (Render can detect the Dockerfile).
4. Set the health check path to `/health` if it is not filled automatically.
5. Deploy. Your API will be at `https://YOUR-SERVICE.onrender.com`.
6. Test `https://YOUR-SERVICE.onrender.com/health`.

The included `render.yaml` can also be used as a Render Blueprint.

## Blogger frontend connection
In your Blogger HTML, set:
`const API_BASE = "https://YOUR-SERVICE.onrender.com";`

The frontend should POST JSON `{ "url": "..." }` to:
- `/api/info` to retrieve title and available format details.
- `/api/download` to stream an MP4 download.

Example:
```js
const response = await fetch(API_BASE + "/api/info", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: pastedUrl })
});
const data = await response.json();
```

For production, set `ALLOWED_ORIGINS` in Render to your exact Blogger origin, e.g. `https://skrbc.blogspot.com`. If you use a custom domain, include that origin too, comma-separated.
