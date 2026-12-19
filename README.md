# 年度册 · Annual Album

一个"个人年度总结"网页模板：把一年拆成 **十二个问题**，再装进 **八个章节**——年度独白、年度原声、年度剧照、年度滋味、年度群像、年度放映、年度创作、年度拾光。

它原本是一份做完的个人年终总结。这里把内容全部抽走，只留舞台、灯光和交互，换成示例文字、AI 生成的示例照片、示例原声与示例短片，你可以整份换成自己的。

**在线示例**：<https://xiaobai-2.github.io/>（本仓库推送 main 后自动构建部署）

## 它长什么样

| 路由 | 章节 | 画面 |
| --- | --- | --- |
| `/` | 首页 | 舞台光束里浮出 `Memory of 2026` 与八个章节入口 |
| `/questions` | 年度独白 | 打字机打在纸上，十二问依次落键 |
| `/music` | 年度原声 | 唱片柜、转动的黑胶、可播放的示例原声 |
| `/gallery` | 年度剧照 | 照片墙 / 胶卷 / 拼贴三种视图，按五类筛 |
| `/month/:n` | 第 n 问 | 打字机卷纸：问题在纸面，答案在下一页 |
| `/tunnel/:n` | 年度拾光 | 照片散落在暗红里，鼠标经过轻轻浮动 |
| `/videos` | 年度放映 | 老剧场，十二段短片逐段放映 |
| `/tv` | 年度创作 | CRT 电视墙，每台电视一帧年度画面 |

技术栈：Vite 8 + React 19 + TypeScript + Tailwind 4 + framer-motion + three.js（电视墙用 WebGL）。

版式是**电脑横屏**的固定排版，没有做手机竖屏版：`index.html` 用 `<meta name="viewport" content="width=1440">` 让手机把整页缩放着看，竖着拿时先弹一层「请横屏观看」提示，横过来就是和电脑一样的一屏。

## 上手

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # tsc + vite build + 生成 dist/404.html
npm run preview    # 本地预览构建产物
npm run photos     # 手机同 Wi-Fi 上传照片，地址见终端输出
```

需要 Node 20+。照片同步（缩略图、视频封面）会调用 `ffmpeg`，没有装也能构建，只是缩略图退回原图。

## 换成你自己的内容

### 1. 年份、标题、刊号

`src/data/album.json` 的 `meta`：

```json
{
  "year": 2026,
  "yearLabel": "二〇二六",
  "title": "2026 年度册",
  "titleEn": "This is my Memory of 2026",
  "subtitle": "八组东西 …",
  "issue": "VOL. 01",
  "edition": "年度自问 · 十二期",
  "coverCaption": "示例封面：换成你这一年最喜欢的一张照片。",
  "colophon": "…"
}
```

首页的主视觉是一张图：`public/images/hero-bg.webp`（1920×1080，暗色、中间留字位）。换成自己的照片或重做一张即可；`index.html` 里的 `<title>`、`description`、`og:image` 也在这里改。

### 2. 十二个问题与答案

`src/data/questions.json`，每条：

| 字段 | 用途 |
| --- | --- |
| `keyword` / `keywordEn` | 两字页名与英文页名，出现在纸头与唱片上 |
| `question` | 问题本身 |
| `song` | 这一问配的歌名（《歌名》 - 歌手） |
| `lyric` | 从歌里挑的一句，摆在歌手名下面 |
| `content` | 答案正文，`\n` 分段；模板里是三段示例 |

### 3. 照片

照片放 `public/photos/`，然后在 `album.json` 里登记引用：

- 每年的照片写进对应月份 `months[].photos`，例如
  ```json
  { "id": "2026-03-01", "src": "/photos/2026-03-01.jpg", "alt": "三月", "aspect": "landscape" }
  ```
- 另外五类（`categories`：`people` / `scenery` / `food` / `group` / `work`）是照片墙与隧道用的"抽屉"，月份为空、分类由抽屉决定。

登记完跑一次：

```bash
npm run photos:sync
```

它会由 `album.json` 生成 `src/data/photos.json`，顺手压缩 520px 的 WebP 缩略图到 `public/photos/thumbs/`，再从 `public/videos/NN.mp4` 抽 12 张视频封面。删掉的照片会从影集里移除，旧缩略图也会被清掉。

> 只认 jpg / png / webp。文件名随意，`src` 写对就行。示例里那 29 张是 AI 生成的占位图，可以整批删掉换成自己的。

#### 手机上直接传

不用先把手机里的照片倒到电脑。在项目目录里跑：

```bash
npm run photos
```

手机和电脑连同一个 Wi-Fi，用手机浏览器打开终端里打印的 `http://192.168.x.x:5180`。上传页把照片按人、景、吃的、合照、作品五个抽屉排开，选一个类，整批勾选，一次传完。传完一秒左右，服务自动同步清单和缩略图，照片写进 `public/photos/`。电脑上开 `http://localhost:5180/organize` 能改说明、日期和删图，同一个服务的底部入口也能传视频。

> 这个服务只给同一个 Wi-Fi 下的设备用，别把端口映射到公网。传完要上线，再 `npm run build` 并推送一次。

### 4. 音乐

- 音频：`public/audio/01.mp3` … `12.mp3`，替换文件即可，文件名不要变。
- 曲目信息：`src/data/tracks.ts` 的 `TRACKS`（标题、歌手、歌词句、封面），封面默认 `public/covers/NN.jpg`，没有就用这一问的第一张照片。
- 网易云链接：模板默认走"搜索"，不写死歌曲 id；想精确指向某首，填 `questions.json` 里那一问的 `neteaseId`，或维护 `NETEASE_IDS` 表。

### 5. 视频

- 十二段短片放 `public/videos/01.mp4` … `12.mp4`（模板里是 6 秒、1280×720、24fps 的示例推镜，共 3MB）。
- 封面 `public/videos/posters/NN.jpg` 由 `npm run photos:sync` 自动生成；想手换就放同名文件。
- 月份里可以用 `film` 字段换成别的片源；`src/data/clips.json` 是"已上传成片"的列表，空数组时 `/videos` 自动退回这十二段。

### 6. 字体与授权

拉丁与思源系走 npm 上的 Fontsource（Cormorant Garamond、Barlow Condensed、IBM Plex Mono、Noto Serif/Sans SC、LXGW WenKai），随 `npm install` 进来。

另外自托管了一份 **汇文明朝体**（`public/fonts/huiwen-mincho.woff2`，用在打字机纸面与电视墙）。它来自第三方，**商用前请自行确认授权**；不想操心就把它删掉，`--font-huiwen` 的 fallback 会自动落到 Noto Serif SC。

## 部署

构建产物在 `dist/`（约 74MB，大头是中日韩字体的分片，可按需只留用到的字重）。

### GitHub Pages（模板当前用的方式）

仓库：`xiaobai-2.github.io`，推 `main` 后由 `.github/workflows/deploy.yml` 自动构建并发布。因为发布在**用户根站点**下，`base` 保持 `/`，站内所有绝对路径（`/photos/...`）都不用改。

动作流程：

1. 建仓库并推送（工作流文件已在仓库里）。
2. Settings → Pages → Source 选 **GitHub Actions**（若首次运行提示，选一次即可）。
3. 等 Actions 跑完，访问 `https://xiaobai-2.github.io/`。

> GitHub Pages 对深链接（`/month/3` 这类）只能返回 `404.html`，HTTP 状态是 404 但照样渲染页面；这是 Pages 的限制，不影响使用。
> 另外 Pages 的 CDN 在部分网络下首屏会偏慢（首包要拉 2MB 的 JS 和不足 1MB 的 CSS+字体分片），想更快可以换 Cloudflare Pages / Netlify。

### 别的静态托管

- Netlify / Cloudflare Pages / Vercel：build command `npm run build`，发布目录 `dist`。
- 如果站点在**子路径**（例如 `https://example.com/annual/`），把 `vite.config.ts` 的 `base` 改成 `"/annual/"`，并把 `index.html` 里 `og:image`、`preload` 的绝对路径一起改。
- 任何静态托管都要保留 `dist/404.html`：它由 `scripts/postbuild.mjs` 生成，保证刷新 `/month/3` 这类深链接时能回到 SPA。

### 纯本地

```bash
npm run build
npx vite preview --port 8080
```

或把 `dist/` 丢给任意静态服务器。注意 `file://` 直接打开不行，路由与模块都需要 HTTP。

## 目录

```
src/
  data/        album.json（年份/月份/分类）、questions.json、photos.json（生成）、tracks.ts、clips.json
  pages/       Home / Questions / Music / Gallery / Month / Tunnel / Video / TvWall / CategoryReel
  components/  打字机纸面、黑胶、CRT 墙、光束、转场、导航等
  index.css    颜色与字体变量（酒红 / 金 / 纸白）
public/
  images/      主视觉、窗帘、剧场、打字机、唱片机等舞台素材
  photos/      你的照片 + thumbs/ 生成的缩略图
  covers/      唱片封面
  audio/       十二首示例原声
  videos/      十二段短片 + posters/
scripts/
  sync-photos.mjs    照片/缩略图/视频封面同步
  postbuild.mjs      生成 404.html
```

## 已知取舍

- 示例照片、音乐、短片都是为模板现做的占位内容，观感为"暗红 + 金色 + 纸白"的一整套舞台；换内容时尽量保持暗调，否则对比度会失衡。
- CRT 电视墙与隧道是 WebGL：需要 WebGL2，老旧设备会自动降级为静态图。
- 这是一个单页应用，不是内容管理系统：所有内容都在 `src/data/` 与 `public/` 里，改完重新构建。
- `dist/` 体积主要来自字体分片。如果只部署中文，可在 `src/index.css` 里删掉不用的 `@fontsource` 引入。

## 许可

代码以 MIT 发布（见 `LICENSE`）。示例照片为 AI 生成、可自由替换；随附的汇文明朝体与 Fontsource 字体各自遵循其上游授权，商用前请核对。
