import albumJson from "./album.json";
import questionsJson from "./questions.json";

export type PhotoAspect = "landscape" | "portrait" | "square";

export interface Photo {
  id: string;
  src: string;
  alt: string;
  caption: string;
  date: string;
  location: string;
  aspect: PhotoAspect;
}

/** 《2026 年度十二问》的原始数据，一条问题就是一期。 */
export interface Question {
  id: string;
  /** 首页入口的两字词，也是这一问的关键词（模板里直接读这里，不再另写一张表） */
  keyword: string;
  /** 同一个词的英文，入口下面那行小字 */
  keywordEn: string;
  question: string;
  song: string;
  /** 这首歌里挑出来的一句，音乐页当心情注脚 */
  lyric: string;
  content: string;
}

export interface Month {
  id: number;
  number: number;
  /** 首页上那个两字词，也就是这一问现在显示的关键词（情绪向，不再是月份的替身） */
  name: string;
  nameEn: string;
  /** 和 name 相同，留给按「关键词」取值的旧代码 */
  keyword: string;
  keywordEn: string;
  /** 原始数据里的「X与Y」写法，只作存档，不参与显示 */
  sourceKeyword: string;
  question: string;
  /** 原始写法：《逃亡》 - 蒋敦豪 */
  song: string;
  songTitle: string;
  songArtist: string;
  /** 从歌词里挑的一句，放在音乐页的唱片下面 */
  lyric: string;
  /** public/audio 下的实际文件名（歌与问的对应关系变过，文件名不再等于问号） */
  audio: string;
  /** 长正文，详情页里按信纸排版 */
  content: string;
  photos: Photo[];
  /** 可选：这一期电视里要放的影像；缺省读 /videos/2026-MM.mp4 */
  film?: string;
}

export interface AlbumMeta {
  year: number;
  title: string;
  titleEn: string;
  subtitle: string;
  issue: string;
  edition: string;
  coverPhotoId: string;
  coverCaption: string;
  colophon: string;
  yearLabel: string;
}

export interface Album {
  meta: AlbumMeta;
  months: Month[];
  /** 影集五类（people/scenery/food/group/work）的照片池：手机上传的照片先落在这里，不绑月份。 */
  categories?: Record<string, Photo[]>;
}

/** album.json 里跟照片一起、属于「版式」的那部分。文字一律来自 questions.json。 */
interface PhotoMonth {
  id: number;
  number: number;
  photos: Photo[];
  film?: string;
}

export const questions = questionsJson as Question[];

/**
 * 音频与视频都按「第几问」起名，换素材时替换同名文件即可：
 *   public/audio/01.mp3 … 12.mp3
 *   public/videos/01.mp4 … 12.mp4（也可以在 album.json 里用 film 字段单独指定某一问）
 */
const audioFor = (n: number) => `${String(n).padStart(2, "0")}.mp3`;

/** 把《逃亡》 - 蒋敦豪 拆成曲名和歌手，音乐页的卡片直接用。 */
export function parseSong(song: string): { title: string; artist: string } {
  const matched = song.match(/^《(.+?)》\s*[-－—–]\s*(.+)$/);
  if (matched) {
    return { title: matched[1].trim(), artist: matched[2].trim() };
  }
  return { title: song.replace(/[《》]/g, "").trim(), artist: "" };
}

const byNumber = new Map(questions.map((question) => [Number(question.id), question]));

export const months: Month[] = (albumJson as unknown as { meta: AlbumMeta; months: PhotoMonth[] }).months.map(
  (month) => {
    const question = byNumber.get(month.number);
    if (!question) {
      throw new Error(`questions.json 缺少第 ${month.number} 问`);
    }

    const page = {
      name: question.keyword || `第${month.number}问`,
      nameEn: question.keywordEn || `Q${month.number}`,
    };
    const { title, artist } = parseSong(question.song);

    return {
      id: month.id,
      number: month.number,
      name: page.name,
      nameEn: page.nameEn,
      keyword: page.name,
      keywordEn: page.nameEn,
      sourceKeyword: question.keyword,
      question: question.question,
      song: question.song,
      songTitle: title,
      songArtist: artist,
      lyric: question.lyric,
      audio: audioFor(month.number),
      content: question.content,
      photos: month.photos,
      film: month.film,
    };
  },
);

export const album: Album = {
  meta: (albumJson as unknown as { meta: AlbumMeta }).meta,
  months,
};

export const pad2 = (n: number) => String(n).padStart(2, "0");

export const monthPath = (n: number) => `/month/${n}`;

export function getMonth(n: number): Month | undefined {
  return months.find((m) => m.number === n);
}

/** 这一问的影像：album.json 里写了 film 就用它，否则回到 /videos/01.mp4 这样的默认约定。 */
export function monthFilmSrc(n: number): string {
  return getMonth(n)?.film ?? `/videos/${String(n).padStart(2, "0")}.mp4`;
}

export function getPhotoById(id: string): Photo | undefined {
  for (const month of months) {
    const photo = month.photos.find((p) => p.id === id);
    if (photo) return photo;
  }
  return undefined;
}

export function getAdjacentMonths(n: number) {
  return {
    prev: months.find((m) => m.number === n - 1) ?? null,
    next: months.find((m) => m.number === n + 1) ?? null,
  };
}

const CN_NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

/** 原来的「第X章」改成「第X问」。 */
export function chapterLabel(n: number): string {
  return `第${CN_NUMERALS[n - 1] ?? n}问`;
}

export function formatDotDate(iso: string): string {
  return iso.replaceAll("-", ".");
}

export function formatLongDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
}

export const coverPhoto = getPhotoById(album.meta.coverPhotoId);