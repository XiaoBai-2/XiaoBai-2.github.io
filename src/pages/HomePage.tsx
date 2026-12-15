import ChapterLights from "@/components/ChapterLights";
import { album } from "@/data/album";

/*
 * 首页：一张京剧幕布一样的暗场封面，标题是页面上的字，不烘焙在图里，
 * 所以换年份只改 album.json 的 meta.year。
 * 八个入口散在标题四周的暗处：底下横排四个，左右各两个。
 * 桌面把标题压在画面中上部；窄屏加载不了那张大图，改用同样的三行排版。
 */
export default function HomePage() {
  const { year, title } = album.meta;

  return (
    <main className="relative min-h-[100svh] overflow-hidden bg-[#120609] text-cream">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] hidden lg:block"
        style={{
          backgroundImage: "url('/images/hero-bg.webp')",
          backgroundSize: "cover",
          backgroundPosition: "center 45%",
        }}
      >
        <div className="absolute inset-0 bg-[radial-gradient(120%_100%_at_50%_42%,rgba(8,2,4,0)_34%,rgba(8,2,4,0.28)_72%,rgba(8,2,4,0.82)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-[#080203]/95 via-[#080203]/55 to-transparent" />
        <div className="tex-noise absolute inset-0" />
      </div>

      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[1] lg:hidden">
        <div className="absolute inset-0 bg-[#120609]" />
        <div className="absolute inset-0 bg-[radial-gradient(80%_50%_at_50%_28%,rgba(207,158,88,0.2),transparent_72%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-[#080203]/95 via-[#080203]/60 to-transparent" />
        <div className="tex-noise absolute inset-0" />
      </div>

      <div className="relative z-10 flex min-h-[100svh] flex-col">
        <h1 id="hero-title" className="sr-only">
          {title}：年度原声、年度独白、年度剧照、年度滋味、年度群像、年度放映、年度创作、年度拾光
        </h1>

        {/* 桌面：标题压在幕布中上部，入口在四周暗处，不压字 */}
        <div className="pointer-events-none absolute inset-x-0 top-[30%] hidden text-center lg:block">
          <p className="font-flow text-[clamp(1.2rem,2.2vw,1.8rem)] italic tracking-[0.14em] text-cream/60">
            This is my
          </p>
          <p className="mt-1 font-flow text-[clamp(5rem,11.5vw,10.5rem)] italic leading-[0.9] text-cream-bright [text-shadow:0_0_60px_rgba(255,215,170,0.18)]">
            Memory
          </p>
          <p className="mt-2 font-flow text-[clamp(2rem,3.6vw,3.2rem)] italic tracking-[0.06em] text-brass/80">
            of {year}
          </p>
        </div>

        <div className="px-6 pt-[15svh] text-center lg:hidden">
          <p className="font-flow text-[clamp(1.05rem,4.2vw,1.35rem)] italic tracking-[0.06em] text-cream/60">
            This is my
          </p>
          <p className="mt-1 font-flow text-[clamp(4.2rem,16vw,6.4rem)] italic leading-[0.95] text-cream-bright">
            Memory
          </p>
          <p className="mt-1 font-flow text-[clamp(1.5rem,6.4vw,2rem)] italic tracking-[0.04em] text-brass/80">
            of {year}
          </p>
        </div>

        <div className="min-h-[16svh] flex-1 lg:min-h-[34svh]" />

        <ChapterLights />
      </div>
    </main>
  );
}