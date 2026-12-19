#!/usr/bin/env node
/**
 * 手机照片入口：同一个 Wi-Fi 下，用手机浏览器打开终端里打印的地址，
 * 选一类（人 / 景 / 吃的 / 合照 / 作品），整批照片直接写进 public/photos/
 * 并更新 src/data/album.json 的 categories 抽屉（不再绑十二问）。
 *
 *   npm run photos
 *
 * 可选环境变量：
 *   PHOTOS_PORT   端口，默认 5180
 *   PHOTOS_ALBUM  另指一份 album.json（测试用）
 *   PHOTOS_DIR    另指一个照片目录（测试用）
 */
import { createServer } from "node:http";
import { createReadStream, createWriteStream, constants as FS_CONST } from "node:fs";
import {
  copyFile,
  mkdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncPhotos } from "./sync-photos.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const ALBUM_FILE = process.env.PHOTOS_ALBUM
  ? path.resolve(process.env.PHOTOS_ALBUM)
  : path.join(ROOT, "src", "data", "album.json");
const BOOK_FILE = process.env.PHOTOS_BOOK
  ? path.resolve(process.env.PHOTOS_BOOK)
  : path.join(ROOT, "src", "data", "photos.json");
const PHOTOS_DIR = process.env.PHOTOS_DIR
  ? path.resolve(process.env.PHOTOS_DIR)
  : path.join(ROOT, "public", "photos");
const CLIPS_FILE = process.env.PHOTOS_CLIPS
  ? path.resolve(process.env.PHOTOS_CLIPS)
  : path.join(ROOT, "src", "data", "clips.json");
const CLIPS_DIR = process.env.PHOTOS_CLIPS_DIR
  ? path.resolve(process.env.PHOTOS_CLIPS_DIR)
  : path.join(ROOT, "public", "videos", "clips");
const PAGE_FILE = path.join(HERE, "photo-upload.html");
const ORGANIZE_FILE = path.join(HERE, "photo-organize.html");
const CLIPS_PAGE_FILE = path.join(HERE, "clips.html");
const BACKUP_FILE = `${ALBUM_FILE}.upload.bak`;
const BOOK_BACKUP_FILE = `${BOOK_FILE}.organize.bak`;
const PORT = Number(process.env.PHOTOS_PORT || 5180);

const MAX_BODY = 40 * 1024 * 1024;
const MAX_CLIP_BODY = 300 * 1024 * 1024;
const ASPECTS = new Set(["landscape", "portrait", "square"]);
const CATEGORY_IDS = new Set(["people", "scenery", "food", "group", "work"]);
/** 手机上传页的五个抽屉，顺序就是页面上的顺序。 */
const CATEGORY_META = [
  { id: "people", name: "人", nameEn: "PORTRAITS", question: "一个人的照片" },
  { id: "scenery", name: "景", nameEn: "SCENERY", question: "风景、街道、房间" },
  { id: "food", name: "吃的", nameEn: "FOOD", question: "饭、菜、咖啡" },
  { id: "group", name: "合照", nameEn: "TOGETHER", question: "两个人及以上" },
  { id: "work", name: "作品", nameEn: "WORKS", question: "设计、绘画、PPT、摄影" },
];
const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

const pad2 = (n) => String(n).padStart(2, "0");

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function clampText(value, max) {
  if (value === undefined || value === null) return undefined;
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function sanitizeDate(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  if (!text) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return text;
}

function sniffImage(buffer) {
  if (buffer.length < 16) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  const brand = buffer.subarray(4, 12).toString("ascii");
  if (brand.startsWith("ftyp")) {
    const variant = brand.slice(4);
    if (/^avi[fs]$/.test(variant)) return { mime: "image/avif", ext: "avif" };
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(variant)) {
      return { mime: "image/heic", ext: "heic" };
    }
  }
  const gif = buffer.subarray(0, 6).toString("ascii");
  if (gif === "GIF87a" || gif === "GIF89a") {
    return { mime: "image/gif", ext: "gif" };
  }
  return null;
}

/** 从 JPEG / PNG 文件头里读宽高，客户端没能解码时兜底。 */
function measureAspect(buffer, kind) {
  try {
    if (kind.ext === "jpg") {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) return null;
        const marker = buffer[offset + 1];
        if (marker === 0xda || marker === 0xd9) return null;
        const size = buffer.readUInt16BE(offset + 2);
        if (/^0x(c0|c1|c2|c3|c5|c6|c7|c9|ca|cb|cd|ce|cf)$/.test("0x" + marker.toString(16))) {
          const height = buffer.readUInt16BE(offset + 5);
          const width = buffer.readUInt16BE(offset + 7);
          return ratioToAspect(width, height);
        }
        offset += 2 + size;
      }
      return null;
    }
    if (kind.ext === "png") {
      return ratioToAspect(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
    }
  } catch {
    return null;
  }
  return null;
}

function ratioToAspect(width, height) {
  if (!width || !height) return null;
  const ratio = width / height;
  if (ratio >= 1.15) return "landscape";
  if (ratio <= 0.87) return "portrait";
  return "square";
}

async function readBody(req, limit) {
  return await new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(httpError(413, "这张图太大了（上限 40MB），先在相册里压一下再传"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readAlbum() {
  return JSON.parse(await readFile(ALBUM_FILE, "utf8"));
}

/** 串行写入 album.json，避免两次上传互相覆盖。 */
let writeChain = Promise.resolve();
function mutateAlbum(mutator) {
  const run = async () => {
    const album = await readAlbum();
    const result = await mutator(album);
    await writeFile(ALBUM_FILE, JSON.stringify(album, null, 2) + "\n", "utf8");
    return result;
  };
  const next = writeChain.then(run, run);
  writeChain = next.catch(() => {});
  return next;
}

/** photos.json 是影集的台账：分类、精选、每问封面都在这里，和 album.json 分开写。 */
async function readBook() {
  const raw = await readFile(BOOK_FILE, "utf8");
  return JSON.parse(raw.replace(/^\uFEFF/, ""));
}

let bookChain = Promise.resolve();
function mutateBook(mutator) {
  const run = async () => {
    const book = await readBook();
    const result = await mutator(book);
    const temp = `${BOOK_FILE}.tmp`;
    await writeFile(temp, JSON.stringify(book, null, 2) + "\n", "utf8");
    await rename(temp, BOOK_FILE);
    return result;
  };
  const next = bookChain.then(run, run);
  bookChain = next.catch(() => {});
  return next;
}

function bookCounts(book) {
  const counts = { all: book.photos.length, people: 0, scenery: 0, food: 0, group: 0, work: 0, unclassified: 0, featured: 0 };
  for (const photo of book.photos) {
    if (photo.category && counts[photo.category] !== undefined) counts[photo.category] += 1;
    else counts.unclassified += 1;
    if (photo.featured) counts.featured += 1;
  }
  return counts;
}

/**
 * 上传完一张照片就把影集拍平一次。手机连传时会连点，这里等 1.2 秒再跑，
 * 一批只同步一次；同步失败不影响照片本身，整理台里有手动同步按钮。
 */
let syncTimer = null;
let syncRunning = false;
function scheduleBookSync() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    syncTimer = null;
    if (syncRunning) {
      scheduleBookSync();
      return;
    }
    syncRunning = true;
    try {
      const result = await syncPhotos();
      console.log(
        `[影集] 已同步：${result.count} 张照片，新增缩略图 ${result.thumbs} 张`,
      );
    } catch (error) {
      console.error("[影集] 同步失败：", error);
    } finally {
      syncRunning = false;
    }
  }, 1200);
}

/**
 * 删照片要立刻从 photos.json 里消失：整理台读的是影集，不是 album.json，
 * 等 1.2 秒的防抖会让人以为没删掉、再点一次。这里取消待跑的同步、
 * 等正在跑的收尾，然后当场同步一次。
 */
async function flushBookSync() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  while (syncRunning) await new Promise((resolve) => setTimeout(resolve, 60));
  syncRunning = true;
  try {
    return await syncPhotos();
  } finally {
    syncRunning = false;
  }
}

/* ---------- 视频片段 ---------- */

/**
 * 视频和照片走同一个入口，但单独存一份台账：src/data/clips.json。
 * 手机传上来的 MOV / HEVC 在电脑上多半放不出来，所以能用 ffmpeg 时统一转成
 * H.264 MP4（宽不超过 1280），再抽一张封面。
 */
async function readClips() {
  try {
    const raw = await readFile(CLIPS_FILE, "utf8");
    const data = JSON.parse(raw.replace(/^\uFEFF/, ""));
    return {
      version: 1,
      updatedAt: data.updatedAt ?? null,
      clips: Array.isArray(data.clips) ? data.clips : [],
    };
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, updatedAt: null, clips: [] };
    throw error;
  }
}

let clipsChain = Promise.resolve();
function mutateClips(mutator) {
  const run = async () => {
    const data = await readClips();
    const result = await mutator(data);
    data.updatedAt = new Date().toISOString();
    const temp = `${CLIPS_FILE}.tmp`;
    await writeFile(temp, JSON.stringify(data, null, 2) + "\n", "utf8");
    await rename(temp, CLIPS_FILE);
    return result;
  };
  const next = clipsChain.then(run, run);
  clipsChain = next.catch(() => {});
  return next;
}

function runTool(bin, args) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: "ignore", windowsHide: true });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

function runToolJson(bin, args) {
  return new Promise((resolve) => {
    const chunks = [];
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    child.on("error", () => resolve(null));
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("close", (code) => {
      if (code !== 0) return resolve(null);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        resolve(null);
      }
    });
  });
}

async function probeVideo(file) {
  const data = await runToolJson(process.env.FFPROBE_BIN || "ffprobe", [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    file,
  ]);
  const stream = data?.streams?.find((item) => item.codec_type === "video");
  const duration = Number(data?.format?.duration) || 0;
  return {
    duration: Number.isFinite(duration) ? Math.round(duration * 10) / 10 : 0,
    width: Number(stream?.width) || 0,
    height: Number(stream?.height) || 0,
  };
}

/** 只读请求头判断类型：MP4 / MOV 都是 ISO BMFF，WebM 是 Matroska 头。 */
function sniffVideo(header) {
  if (header.length < 12) return null;
  if (header.subarray(4, 8).toString("ascii") === "ftyp") {
    return { ext: "mp4", mime: "video/mp4" };
  }
  if (header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3) {
    return { ext: "webm", mime: "video/webm" };
  }
  return null;
}

/** 边收边写盘，避免把几百 MB 的视频整个塞进内存。 */
async function receiveVideo(req, tempFile) {
  await mkdir(CLIPS_DIR, { recursive: true });
  return await new Promise((resolve, reject) => {
    const out = createWriteStream(tempFile);
    let size = 0;
    let header = Buffer.alloc(0);
    let settled = false;
    const fail = (status, message) => {
      if (settled) return;
      settled = true;
      req.destroy();
      out.destroy();
      unlink(tempFile).catch(() => {});
      reject(httpError(status, message));
    };
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_CLIP_BODY) {
        fail(413, "这段视频太大了（上限 300MB），先在相册里压一下再传");
        return;
      }
      if (header.length < 32) {
        header = Buffer.concat([header, chunk.subarray(0, 32 - header.length)]);
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once("drain", () => req.resume());
      }
    });
    req.on("end", () => {
      out.end(() => {
        if (settled) return;
        settled = true;
        resolve({ size, header });
      });
    });
    req.on("error", (error) => fail(400, error.message));
    out.on("error", (error) => fail(500, `写不进视频文件：${error.message}`));
  });
}

function clipFiles(clip) {
  const files = [];
  if (clip?.src) files.push(path.join(CLIPS_DIR, path.basename(clip.src)));
  if (clip?.poster) files.push(path.join(CLIPS_DIR, path.basename(clip.poster)));
  return files.filter((file) => file.startsWith(CLIPS_DIR + path.sep));
}

async function handleClipUpload(req, url) {
  const caption = clampText(url.searchParams.get("caption"), 200) ?? "";
  const date = sanitizeDate(url.searchParams.get("date")) || "";
  const id = `clip-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const temp = path.join(CLIPS_DIR, `.upload-${id}`);
  const received = await receiveVideo(req, temp);
  if (!received.size) {
    await unlink(temp).catch(() => {});
    throw httpError(400, "没有收到视频数据");
  }
  const kind = sniffVideo(received.header);
  if (!kind) {
    await unlink(temp).catch(() => {});
    throw httpError(415, "只认 MP4 / MOV / WebM 视频，先在相册里导出成 MP4 再传");
  }

  const ffmpeg = process.env.FFMPEG_BIN || "ffmpeg";
  let fileName = `${id}.${kind.ext}`;
  let absolute = path.join(CLIPS_DIR, fileName);
  const encoded = await runTool(ffmpeg, [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    temp,
    "-vf",
    "scale=if(gt(iw\\,1280)\\,1280\\,iw):-2",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    absolute,
  ]);
  if (!encoded) {
    // 没有 ffmpeg（或转码失败）时保留原文件，至少让能解码的浏览器先看到。
    fileName = `${id}.${kind.ext}`;
    absolute = path.join(CLIPS_DIR, fileName);
    await rename(temp, absolute);
  } else {
    await unlink(temp).catch(() => {});
  }

  const probe = await probeVideo(absolute);
  const posterName = `${id}.jpg`;
  const posterAbsolute = path.join(CLIPS_DIR, posterName);
  const seek = probe.duration > 0 ? Math.min(1, probe.duration / 2) : 0;
  const posterOk = await runTool(ffmpeg, [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-ss",
    String(seek),
    "-i",
    absolute,
    "-frames:v",
    "1",
    "-vf",
    "scale=760:-2",
    "-q:v",
    "4",
    posterAbsolute,
  ]);

  const clip = {
    id,
    src: `/videos/clips/${fileName}`,
    poster: posterOk ? `/videos/clips/${posterName}` : null,
    caption,
    date,
    duration: probe.duration,
    width: probe.width,
    height: probe.height,
    size: received.size,
    createdAt: new Date().toISOString(),
  };
  return await mutateClips((data) => {
    data.clips.unshift(clip);
    return { clip, count: data.clips.length };
  });
}

async function handleClipPatch(req, url) {
  const id = String(url.searchParams.get("id") || "");
  if (!id) throw httpError(400, "没有指定视频");
  const raw = await readBody(req, 64 * 1024);
  let payload;
  try {
    payload = raw.length ? JSON.parse(raw.toString("utf8")) : {};
  } catch {
    throw httpError(400, "请求内容不是合法 JSON");
  }
  return await mutateClips((data) => {
    const clip = data.clips.find((item) => item.id === id);
    if (!clip) throw httpError(404, "视频列表里没有这一段");
    if (payload.caption !== undefined) clip.caption = clampText(payload.caption, 200) ?? "";
    if (payload.date !== undefined) clip.date = sanitizeDate(payload.date) ?? "";
    return { clip };
  });
}

async function handleClipDelete(url) {
  const id = String(url.searchParams.get("id") || "");
  if (!id) throw httpError(400, "没有指定视频");
  const clip = await mutateClips((data) => {
    const index = data.clips.findIndex((item) => item.id === id);
    if (index === -1) throw httpError(404, "视频列表里没有这一段");
    const [removed] = data.clips.splice(index, 1);
    return removed;
  });
  for (const file of clipFiles(clip)) {
    await unlink(file).catch(() => {});
  }
  return { removed: clip.id };
}

/** 视频要给 <video> 拖动进度，必须支持 Range，否则 iOS 上只有一帧。 */
async function serveClipFile(req, res, pathname) {
  const name = pathname.slice("/videos/clips/".length);
  if (!name || name !== path.basename(name) || name.startsWith(".")) {
    sendJson(res, 404, { error: "文件不存在" });
    return;
  }
  const absolute = path.join(CLIPS_DIR, name);
  let info;
  try {
    info = await stat(absolute);
  } catch {
    sendJson(res, 404, { error: "文件不存在" });
    return;
  }
  if (!info.isFile()) {
    sendJson(res, 404, { error: "文件不存在" });
    return;
  }
  const type = MIME[path.extname(name).toLowerCase()] ?? "application/octet-stream";
  if (req.method === "HEAD") {
    res.writeHead(200, {
      "content-type": type,
      "content-length": info.size,
      "accept-ranges": "bytes",
    });
    res.end();
    return;
  }
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!match) {
      res.writeHead(416, { "content-range": `bytes */${info.size}` });
      res.end();
      return;
    }
    let start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : info.size - 1;
    if (!match[1] && match[2]) {
      start = Math.max(0, info.size - Number(match[2]));
      end = info.size - 1;
    }
    if (start >= info.size || start > end) {
      res.writeHead(416, { "content-range": `bytes */${info.size}` });
      res.end();
      return;
    }
    end = Math.min(end, info.size - 1);
    res.writeHead(206, {
      "content-type": type,
      "content-length": end - start + 1,
      "content-range": `bytes ${start}-${end}/${info.size}`,
      "accept-ranges": "bytes",
      "cache-control": "no-store",
    });
    createReadStream(absolute, { start, end })
      .on("error", () => res.destroy())
      .pipe(res);
    return;
  }
  res.writeHead(200, {
    "content-type": type,
    "content-length": info.size,
    "accept-ranges": "bytes",
    "cache-control": "no-store",
  });
  createReadStream(absolute)
    .on("error", () => res.destroy())
    .pipe(res);
}

/** 部分名称只在台账里有中文名，页面标题在 album.ts 里，按只读正则取。 */
async function readPageNames() {
  const names = new Map();
  try {
    const source = await readFile(
      path.join(ROOT, "src", "data", "album.ts"),
      "utf8",
    );
    const pattern =
      /(\d{1,2}):\s*\{\s*name:\s*"([^"]+)"\s*,\s*nameEn:\s*"([^"]+)"\s*\}/g;
    for (const match of source.matchAll(pattern)) {
      names.set(Number(match[1]), { name: match[2], nameEn: match[3] });
    }
  } catch {
    /* album.ts 读不到时退回默认标题 */
  }
  return names;
}

async function readQuestions() {
  try {
    const raw = JSON.parse(
      await readFile(path.join(ROOT, "src", "data", "questions.json"), "utf8"),
    );
    return new Map(raw.map((item) => [Number(item.id), item]));
  } catch {
    return new Map();
  }
}

function locatePhoto(album, id) {
  if (!/^[a-z0-9-]+$/.test(id || "")) throw httpError(400, "照片 id 不合法");
  for (const month of album.months) {
    const photo = month.photos.find((item) => item.id === id);
    if (photo) return { photo, list: month.photos, month };
  }
  for (const [slug, list] of Object.entries(album.categories ?? {})) {
    if (!Array.isArray(list)) continue;
    const photo = list.find((item) => item.id === id);
    if (photo) return { photo, list, slug };
  }
  throw httpError(404, "找不到这张照片");
}

function ensureCategories(album) {
  if (!album.categories || typeof album.categories !== "object") album.categories = {};
  for (const meta of CATEGORY_META) {
    if (!Array.isArray(album.categories[meta.id])) album.categories[meta.id] = [];
  }
  return album.categories;
}

function categoryMonth(album, slug) {
  const index = CATEGORY_META.findIndex((meta) => meta.id === slug);
  const meta = CATEGORY_META[index];
  const list = album.categories?.[slug] ?? [];
  return {
    number: index + 1,
    slug,
    name: meta.name,
    nameEn: meta.nameEn,
    sourceKeyword: "",
    question: meta.question,
    photos: list.map((photo) => ({ ...photo, placeholder: photo.src.endsWith(".svg") })),
  };
}

function nextId(month, prefix) {
  const used = new Set(month.photos.map((photo) => photo.id));
  for (const letter of "abcdefghijklmnopqrstuvwxyz") {
    const id = `${prefix}-${letter}`;
    if (!used.has(id)) return id;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

function letterOf(id, prefix) {
  const match = id.match(new RegExp(`^${prefix}-([a-z])$`));
  return match ? match[1] : id.slice(prefix.length + 1) || "x";
}

async function state() {
  const album = await readAlbum();
  const categories = album.categories ?? {};
  const months = CATEGORY_META.map((meta, index) => ({
    number: index + 1,
    slug: meta.id,
    name: meta.name,
    nameEn: meta.nameEn,
    sourceKeyword: "",
    question: meta.question,
    photos: (categories[meta.id] ?? []).map((photo) => ({
      ...photo,
      placeholder: photo.src.endsWith(".svg"),
    })),
  }));
  return {
    year: album.meta.year,
    title: album.meta.title,
    coverPhotoId: album.meta.coverPhotoId,
    months,
  };
}

async function organizeState() {
  const [album, book, pageNames, questions] = await Promise.all([
    readAlbum(),
    readBook(),
    readPageNames(),
    readQuestions(),
  ]);
  const covers = book.covers ?? {};
  const months = [...album.months]
    .sort((a, b) => a.number - b.number)
    .map((month) => {
      const page = pageNames.get(month.number) ?? {
        name: `第 ${month.number} 问`,
        nameEn: `Q${month.number}`,
      };
      const question = questions.get(month.number);
      return {
        number: month.number,
        name: page.name,
        nameEn: page.nameEn,
        question: question?.question ?? "",
        coverId: covers[String(month.number)] ?? null,
        count: book.photos.filter((photo) => photo.month === month.number).length,
      };
    });
  return {
    year: album.meta.year,
    title: album.meta.title,
    updatedAt: book.updatedAt,
    covers,
    counts: bookCounts(book),
    months,
    photos: book.photos,
  };
}

async function handleOrganizePatch(req) {
  const raw = await readBody(req, 64 * 1024);
  let payload;
  try {
    payload = raw.length ? JSON.parse(raw.toString("utf8")) : {};
  } catch {
    throw httpError(400, "请求内容不是合法 JSON");
  }
  const id = String(payload.id ?? "");
  if (!id) throw httpError(400, "没有指定照片");

  return await mutateBook((book) => {
    const photo = book.photos.find((item) => item.id === id);
    if (!photo) throw httpError(404, "影集里没有这张照片，先同步相册");

    if (payload.category !== undefined) {
      if (payload.category === null || payload.category === "") {
        photo.category = null;
      } else if (CATEGORY_IDS.has(payload.category)) {
        photo.category = payload.category;
      } else {
        throw httpError(400, "分类只能是 people / scenery / food / group / work");
      }
    }
    if (payload.featured !== undefined) photo.featured = Boolean(payload.featured);
    if (payload.caption !== undefined) photo.caption = clampText(payload.caption, 200) ?? "";

    if (payload.cover !== undefined) {
      const key = String(photo.month);
      const covers = { ...(book.covers ?? {}) };
      if (payload.cover) {
        covers[key] = photo.id;
      } else if (covers[key] === photo.id) {
        delete covers[key];
      }
      book.covers = covers;
    }

    book.updatedAt = new Date().toISOString();
    return {
      photo: { ...photo },
      covers: book.covers ?? {},
      counts: bookCounts(book),
      updatedAt: book.updatedAt,
    };
  });
}

async function handleOrganizeSync() {
  const result = await syncPhotos();
  return {
    count: result.count,
    thumbs: result.thumbs,
    posters: result.posters,
    missing: result.missing.length,
  };
}

async function handleUpload(req, url) {
  const monthNumber = Number(url.searchParams.get("month"));
  if (!Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > CATEGORY_META.length) {
    throw httpError(400, "month 只能是 1–5：人 / 景 / 吃的 / 合照 / 作品");
  }
  const meta = CATEGORY_META[monthNumber - 1];
  const slot = (url.searchParams.get("slot") || "").trim();
  const aspectParam = url.searchParams.get("aspect");
  const aspect = ASPECTS.has(aspectParam) ? aspectParam : null;
  const widthParam = Number(url.searchParams.get("width"));
  const heightParam = Number(url.searchParams.get("height"));
  const width = Number.isInteger(widthParam) && widthParam > 0 && widthParam <= 30000 ? widthParam : 0;
  const height =
    Number.isInteger(heightParam) && heightParam > 0 && heightParam <= 30000 ? heightParam : 0;
  const dateParam = sanitizeDate(url.searchParams.get("date"));
  const caption = clampText(url.searchParams.get("caption"), 200);
  const location = clampText(url.searchParams.get("location"), 60);

  const body = await readBody(req, MAX_BODY);
  if (!body.length) throw httpError(400, "没有收到图片数据");
  const kind = sniffImage(body);
  if (!kind) {
    throw httpError(415, "只认 JPEG / PNG / WebP / AVIF / HEIC / GIF 图片");
  }
  if (kind.mime === "image/heic") {
    throw httpError(415, "HEIC 原图浏览器多半显示不出来：用 iPhone 分享面板传，或在相机里把格式改成「兼容性最佳」");
  }

  const result = await mutateAlbum(async (album) => {
    const list = ensureCategories(album)[meta.id];

    let target = null;
    if (slot) {
      target = list.find((photo) => photo.id === slot);
      if (!target) throw httpError(404, "这一格已经不在相册里了，刷新页面再试");
    } else {
      target = list.find((photo) => photo.src.endsWith(".svg"));
    }

    const prefix = `c-${meta.id}`;
    const id = target?.id ?? nextId({ photos: list }, prefix);
    const fileName = `${id}.${kind.ext}`;
    const absolute = path.join(PHOTOS_DIR, fileName);
    await mkdir(PHOTOS_DIR, { recursive: true });
    await writeFile(absolute, body);

    // 同一格换成另一种格式时，把上一版文件收走；占位 SVG 保留。
    const previousSrc = target?.src ?? "";
    if (previousSrc && previousSrc !== `/photos/${fileName}` && !previousSrc.endsWith(".svg")) {
      const previous = path.join(PHOTOS_DIR, path.basename(previousSrc));
      if (previous.startsWith(PHOTOS_DIR + path.sep)) {
        await unlink(previous).catch(() => {});
      }
    }

    const entry = {
      id,
      src: `/photos/${fileName}`,
      alt: caption || `${meta.name} · 2026`,
      caption: caption ?? "",
      date: dateParam || "",
      location: location ?? "",
      aspect: aspect ?? measureAspect(body, kind) ?? "landscape",
      width,
      height,
    };

    if (target) {
      Object.assign(target, entry);
    } else {
      list.push(entry);
    }

    return {
      month: categoryMonth(album, meta.id),
      photoId: id,
      replaced: Boolean(target),
    };
  });

  // 相册已经落盘，影集在后台跟上（缩略图也一并生成）。
  scheduleBookSync();

  return result;
}

async function handlePatch(req, url) {
  const id = url.searchParams.get("id") || "";
  const raw = await readBody(req, 64 * 1024);
  let payload;
  try {
    payload = raw.length ? JSON.parse(raw.toString("utf8")) : {};
  } catch {
    throw httpError(400, "请求内容不是合法 JSON");
  }

  const result = await mutateAlbum((album) => {
    const { month, photo } = locatePhoto(album, id);
    if (payload.caption !== undefined) {
      photo.caption = clampText(payload.caption, 200) ?? "";
      photo.alt = photo.caption || (month ? `第 ${month.number} 问的照片` : "照片");
    }
    if (payload.location !== undefined) {
      photo.location = clampText(payload.location, 60) ?? "";
    }
    if (payload.date !== undefined) {
      const date = sanitizeDate(payload.date);
      if (date === undefined) throw httpError(400, "日期要写成 YYYY-MM-DD");
      if (date) photo.date = date;
    }
    return {
      photo: { ...photo, placeholder: photo.src.endsWith(".svg") },
    };
  });

  return result;
}

async function handleDelete(url) {
  const id = url.searchParams.get("id") || "";
  return await mutateAlbum(async (album) => {
    const { month, photo, list, slug } = locatePhoto(album, id);
    if (month && photo.id === album.meta.coverPhotoId) {
      throw httpError(
        409,
        "这张是封面照片（album.meta.coverPhotoId）：先把 src/data/album.json 里的封面换成别的，再回来删",
      );
    }
    const index = list.findIndex((item) => item.id === id);
    if (index >= 0) list.splice(index, 1);
    const base = path.basename(photo.src);
    const absolute = path.join(PHOTOS_DIR, base);
    if (absolute.startsWith(PHOTOS_DIR + path.sep)) {
      await unlink(absolute).catch(() => {});
    }
    return {
      month: slug
        ? categoryMonth(album, slug)
        : {
            number: month.number,
            photos: month.photos.map((item) => ({
              ...item,
              placeholder: item.src.endsWith(".svg"),
            })),
          },
    };
  });
}

/**
 * 整理台的多选删除：一次请求删一批。album.json 只写一次、影集只同步一次，
 * 删 30 张不会串成 30 次全量同步。不认识的 id 记 missing、受保护的封面记
 * skipped，都不打断整批。
 */
async function handleDeleteMany(req) {
  const raw = await readBody(req, 64 * 1024);
  let payload;
  try {
    payload = raw.length ? JSON.parse(raw.toString("utf8")) : {};
  } catch {
    throw httpError(400, "请求内容不是合法 JSON");
  }
  const ids = Array.isArray(payload.ids)
    ? payload.ids.filter((id) => typeof id === "string")
    : [];
  if (!ids.length) throw httpError(400, "没有选中照片");
  if (ids.length > 500) throw httpError(400, "一次最多删 500 张");
  if (ids.some((id) => !/^[a-z0-9-]+$/.test(id))) {
    throw httpError(400, "照片 id 不合法");
  }

  const removed = [];
  const missing = [];
  const skipped = [];
  await mutateAlbum(async (album) => {
    for (const id of [...new Set(ids)]) {
      let found;
      try {
        found = locatePhoto(album, id);
      } catch {
        missing.push(id);
        continue;
      }
      if (found.month && found.photo.id === album.meta?.coverPhotoId) {
        skipped.push(id);
        continue;
      }
      const index = found.list.findIndex((item) => item.id === id);
      if (index >= 0) found.list.splice(index, 1);
      const absolute = path.join(PHOTOS_DIR, path.basename(found.photo.src));
      if (absolute.startsWith(PHOTOS_DIR + path.sep)) {
        await unlink(absolute).catch(() => {});
      }
      removed.push(id);
    }
  });

  return { removed: removed.length, missing: missing.length, skipped: skipped.length };
}

async function handleReorder(req) {
  const raw = await readBody(req, 128 * 1024);
  let payload;
  try {
    payload = raw.length ? JSON.parse(raw.toString("utf8")) : {};
  } catch {
    throw httpError(400, "请求内容不是合法 JSON");
  }
  const number = Number(payload.number);
  const ids = Array.isArray(payload.ids) ? payload.ids : null;
  if (!Number.isInteger(number) || number < 1 || number > CATEGORY_META.length) {
    throw httpError(400, "分类不对");
  }
  if (
    !ids ||
    ids.length > 500 ||
    ids.some((id) => typeof id !== "string" || !/^[a-z0-9-]+$/.test(id))
  ) {
    throw httpError(400, "顺序表不合法");
  }
  if (new Set(ids).size !== ids.length) throw httpError(400, "顺序表里有重复照片");

  return await mutateAlbum((album) => {
    const meta = CATEGORY_META[number - 1];
    const list = ensureCategories(album)[meta.id];
    if (ids.length !== list.length) {
      throw httpError(409, "照片数量变了，刷新页面再调顺序");
    }
    const byId = new Map(list.map((photo) => [photo.id, photo]));
    if (ids.some((id) => !byId.has(id))) {
      throw httpError(409, "顺序表里有不认识的 id，刷新页面再试");
    }
    const next = ids.map((id) => byId.get(id));
    list.splice(0, list.length, ...next);
    return { month: categoryMonth(album, meta.id) };
  });
}

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendError(res, error) {
  const status = error.status ?? 500;
  if (status >= 500) console.error(error);
  sendJson(res, status, { error: error.message ?? "服务器出错了" });
}

async function servePhoto(res, pathname) {
  let name;
  try {
    name = decodeURIComponent(pathname.slice("/photos/".length));
  } catch {
    sendJson(res, 400, { error: "文件名解码失败" });
    return;
  }
  if (!name || name === "." || name === ".." || name !== path.basename(name)) {
    // 整理台只多认一层缩略图目录，其他子路径一律不放行。
    if (/^thumbs\/[a-z0-9-]+\.webp$/i.test(name)) {
      const thumb = path.join(PHOTOS_DIR, "thumbs", name.slice("thumbs/".length));
      await servePhotoFile(res, thumb, name);
      return;
    }
    sendJson(res, 404, { error: "文件不存在" });
    return;
  }
  const absolute = path.join(PHOTOS_DIR, name);
  await servePhotoFile(res, absolute, name);
}

async function servePhotoFile(res, absolute, name) {
  let info;
  try {
    info = await stat(absolute);
  } catch {
    sendJson(res, 404, { error: "文件不存在" });
    return;
  }
  if (!info.isFile()) {
    sendJson(res, 404, { error: "文件不存在" });
    return;
  }
  const type =
    MIME[path.extname(name).toLowerCase()] ?? "application/octet-stream";
  res.writeHead(200, {
    "content-type": type,
    "content-length": info.size,
    "cache-control": "no-store",
  });
  createReadStream(absolute)
    .on("error", () => res.destroy())
    .pipe(res);
}

async function route(req, res) {
  const url = new URL(req.url ?? "/", "http://photo-upload.local");
  const { pathname } = url;

  if (pathname === "/api/state" && req.method === "GET") {
    sendJson(res, 200, await state());
    return;
  }
  if (pathname === "/api/organize" && req.method === "GET") {
    sendJson(res, 200, await organizeState());
    return;
  }
  if (pathname === "/api/organize/photo" && req.method === "PATCH") {
    sendJson(res, 200, await handleOrganizePatch(req));
    return;
  }
  if (pathname === "/api/organize/sync" && req.method === "POST") {
    sendJson(res, 200, await handleOrganizeSync());
    return;
  }
  if (pathname === "/api/upload" && req.method === "POST") {
    const result = await handleUpload(req, url);
    scheduleBookSync();
    sendJson(res, 200, result);
    return;
  }
  if (pathname === "/api/photo" && req.method === "PATCH") {
    const result = await handlePatch(req, url);
    scheduleBookSync();
    sendJson(res, 200, result);
    return;
  }
  if (pathname === "/api/photo" && req.method === "DELETE") {
    const result = await handleDelete(url);
    let synced = null;
    try {
      synced = await flushBookSync();
    } catch (error) {
      console.error("[影集] 删除后同步失败：", error);
    }
    sendJson(res, 200, {
      ...result,
      synced: Boolean(synced),
      count: synced?.count ?? null,
      thumbsRemoved: synced?.thumbsRemoved ?? 0,
    });
    return;
  }
  if (pathname === "/api/photos/delete" && req.method === "POST") {
    const result = await handleDeleteMany(req);
    let synced = null;
    try {
      synced = await flushBookSync();
    } catch (error) {
      console.error("[影集] 批量删除后同步失败：", error);
    }
    sendJson(res, 200, {
      ...result,
      synced: Boolean(synced),
      count: synced?.count ?? null,
      thumbsRemoved: synced?.thumbsRemoved ?? 0,
    });
    return;
  }
  if (pathname === "/api/clips" && req.method === "GET") {
    const data = await readClips();
    sendJson(res, 200, data);
    return;
  }
  if (pathname === "/api/clips" && req.method === "POST") {
    sendJson(res, 200, await handleClipUpload(req, url));
    return;
  }
  if (pathname === "/api/clips" && req.method === "PATCH") {
    sendJson(res, 200, await handleClipPatch(req, url));
    return;
  }
  if (pathname === "/api/clips" && req.method === "DELETE") {
    sendJson(res, 200, await handleClipDelete(url));
    return;
  }
  if (pathname === "/api/reorder" && req.method === "POST") {
    const result = await handleReorder(req);
    scheduleBookSync();
    sendJson(res, 200, result);
    return;
  }
  if (req.method === "GET" && pathname === "/clips") {
    const html = await readFile(CLIPS_PAGE_FILE);
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-length": html.length,
      "cache-control": "no-store",
    });
    res.end(html);
    return;
  }
  if (
    req.method === "GET" &&
    (pathname === "/organize" || pathname === "/organize.html")
  ) {
    const html = await readFile(ORGANIZE_FILE);
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-length": html.length,
      "cache-control": "no-store",
    });
    res.end(html);
    return;
  }
  if (
    req.method === "GET" &&
    (pathname === "/" || pathname === "/upload" || pathname === "/index.html")
  ) {
    const html = await readFile(PAGE_FILE);
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-length": html.length,
      "cache-control": "no-store",
    });
    res.end(html);
    return;
  }
  if (req.method === "GET" && pathname.startsWith("/photos/")) {
    await servePhoto(res, pathname);
    return;
  }
  if (
    (req.method === "GET" || req.method === "HEAD") &&
    pathname.startsWith("/videos/clips/")
  ) {
    await serveClipFile(req, res, pathname);
    return;
  }

  sendJson(res, 404, { error: "没有这个地址" });
}

function lanAddresses() {
  const found = [];
  for (const items of Object.values(networkInterfaces())) {
    for (const item of items ?? []) {
      if (item.family === "IPv4" && !item.internal) found.push(item.address);
    }
  }
  return found;
}

async function main() {
  await mkdir(PHOTOS_DIR, { recursive: true });
  await mkdir(CLIPS_DIR, { recursive: true });
  await copyFile(ALBUM_FILE, BACKUP_FILE, FS_CONST.COPYFILE_EXCL).catch(() => {});
  await copyFile(BOOK_FILE, BOOK_BACKUP_FILE, FS_CONST.COPYFILE_EXCL).catch(() => {});
  await stat(ALBUM_FILE);
  await stat(BOOK_FILE);

  const server = createServer((req, res) => {
    route(req, res).catch((error) => sendError(res, error));
  });

  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(
        `端口 ${PORT} 被占用了：先关掉占用它的程序，或换一个端口，例如  PHOTOS_PORT=5181 npm run photos`,
      );
      process.exit(1);
    }
    throw error;
  });

  server.listen(PORT, "0.0.0.0", () => {
    const addresses = lanAddresses();
    console.log("");
    console.log("  手机照片入口已启动");
    console.log("");
    console.log(`  电脑上整理照片：http://localhost:${PORT}/organize`);
    console.log(`  电脑上预览上传页：http://localhost:${PORT}`);
    console.log(`  电脑上看视频：http://localhost:${PORT}/clips`);
    for (const address of addresses) {
      console.log(`  手机上打开（照片 + 视频）：http://${address}:${PORT}`);
    }
    if (!addresses.length) {
      console.log("  没找到局域网地址：确认电脑已连上 Wi-Fi");
    }
    console.log("");
    console.log("  手机和电脑连同一个 Wi-Fi，用上面的地址打开页面即可。");
    console.log(
      `  照片会写进 ${path.relative(ROOT, PHOTOS_DIR) || "."}，并更新 ${path.relative(ROOT, ALBUM_FILE)}。`,
    );
    console.log(`  整理结果会写进 ${path.relative(ROOT, BOOK_FILE)}。`);
    console.log(`  视频会写进 ${path.relative(ROOT, CLIPS_DIR)}，清单在 ${path.relative(ROOT, CLIPS_FILE)}。`);
    console.log(`  改动前的台账备份在：${path.relative(ROOT, BACKUP_FILE)} / ${path.relative(ROOT, BOOK_BACKUP_FILE)}`);
    console.log("  按 Ctrl+C 停止。");
    console.log("");
  });
}

await main();
