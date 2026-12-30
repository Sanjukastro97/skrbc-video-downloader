const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const { spawn } = require("child_process");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 10000;

// Restrict the API to common public social-media domains.
// Add/remove domains only after reviewing the provider's terms.
const ALLOWED_HOSTS = [
  "youtube.com", "youtu.be", "m.youtube.com", "www.youtube.com",
  "instagram.com", "www.instagram.com",
  "facebook.com", "www.facebook.com", "fb.watch",
  "tiktok.com", "www.tiktok.com", "vm.tiktok.com",
  "x.com", "www.x.com", "twitter.com", "www.twitter.com",
  "pinterest.com", "www.pinterest.com", "pin.it"
];

app.use(cors({
  origin: (origin, callback) => {
    // Blogger pages and local development. Set ALLOWED_ORIGINS in Render
    // to a comma-separated list for stricter production control.
    const configured = process.env.ALLOWED_ORIGINS;
    const allowed = configured
      ? configured.split(",").map(x => x.trim())
      : [];
    if (!origin || allowed.length === 0 || allowed.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed"));
  }
}));
app.use(express.json({ limit: "10kb" }));
app.use(rateLimit({ windowMs: 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false }));

app.get("/health", (_req, res) => res.json({ ok: true, service: "SKRBC Video Downloader API" }));

function validateUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error("Please enter a valid video URL."); }
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Only HTTP/HTTPS links are supported.");
  const host = u.hostname.toLowerCase();
  const ok = ALLOWED_HOSTS.some(domain => host === domain || host.endsWith("." + domain));
  if (!ok) throw new Error("This platform is not currently supported.");
  if (u.username || u.password) throw new Error("Links containing credentials are not allowed.");
  return u.toString();
}

function runYtDlp(args, res, mode) {
  const proc = spawn("yt-dlp", args, { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", chunk => { stderr += chunk.toString(); if (stderr.length > 12000) stderr = stderr.slice(-12000); });

  if (mode === "json") {
    let stdout = "";
    proc.stdout.on("data", chunk => { stdout += chunk.toString(); if (stdout.length > 2_000_000) proc.kill("SIGKILL"); });
    proc.on("close", code => {
      if (code !== 0) return res.status(422).json({ error: "Unable to retrieve this video. It may be private, unavailable, or blocked by the platform." });
      try {
        const info = JSON.parse(stdout);
        const formats = (info.formats || [])
          .filter(f => f.url && (f.ext === "mp4" || f.ext === "webm"))
          .map(f => ({ format_id: f.format_id, ext: f.ext, quality: f.height ? `${f.height}p` : (f.format_note || "Available"), size: f.filesize || f.filesize_approx || null }))
          .slice(-30);
        res.json({ title: info.title || "Video", thumbnail: info.thumbnail || null, duration: info.duration || null, formats });
      } catch {
        res.status(502).json({ error: "The platform returned an unexpected response." });
      }
    });
  } else {
    let sentHeaders = false;
    proc.stdout.on("data", chunk => {
      if (!sentHeaders) {
        sentHeaders = true;
        res.setHeader("Content-Type", "video/mp4");
        res.setHeader("Content-Disposition", 'attachment; filename="skrbc-video.mp4"');
        res.setHeader("X-Content-Type-Options", "nosniff");
      }
      res.write(chunk);
    });
    proc.on("close", code => {
      if (!res.headersSent) return res.status(422).json({ error: "Download failed. This video may be unavailable or unsupported." });
      if (code === 0) res.end(); else res.destroy();
    });
    reqCleanup(res, proc);
  }
  proc.on("error", () => {
    if (!res.headersSent) res.status(503).json({ error: "Downloader engine is unavailable. Please try again later." });
  });
}

function reqCleanup(res, proc) {
  res.on("close", () => { if (!res.writableEnded) proc.kill("SIGKILL"); });
}

app.post("/api/info", (req, res) => {
  try {
    const url = validateUrl(req.body?.url);
    runYtDlp(["--no-warnings", "--no-playlist", "--dump-single-json", "--skip-download", url], res, "json");
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post("/api/download", (req, res) => {
  try {
    const url = validateUrl(req.body?.url);
    // Only public, unauthenticated content. No cookies, login, DRM, or paywall bypass.
    runYtDlp([
      "--no-warnings", "--no-playlist", "--no-part",
      "--max-filesize", "500M",
      "-f", "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b",
      "--merge-output-format", "mp4",
      "-o", "-", url
    ], res, "stream");
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.use((err, _req, res, _next) => {
  res.status(403).json({ error: err.message || "Request blocked." });
});

app.listen(PORT, "0.0.0.0", () => console.log(`SKRBC API listening on ${PORT}`));
