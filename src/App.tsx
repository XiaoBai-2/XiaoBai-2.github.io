import { lazy, Suspense, useEffect, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { TurntableProvider } from "@/audio/turntable";
import HomePage from "@/pages/HomePage";
import { EASE } from "@/lib/motion";
import { isCategory } from "@/data/photos";

/* 首屏只留首页，其余页面点进去再下 */
const MonthPage = lazy(() => import("@/pages/MonthPage"));
const QuestionsPage = lazy(() => import("@/pages/QuestionsPage"));
const TunnelPage = lazy(() => import("@/pages/TunnelPage"));
const MusicPage = lazy(() => import("@/pages/MusicPage"));
const GalleryPage = lazy(() => import("@/pages/GalleryPage"));
const CategoryReelPage = lazy(() => import("@/pages/CategoryReelPage"));
const VideoPage = lazy(() => import("@/pages/VideoPage"));

/* 电视墙把 three.js 整个拖上首屏，初次访问不该付这份钱 */
const TvWallPage = lazy(() => import("@/pages/TvWallPage"));

const PageFallback = () => <div className="min-h-[100svh] bg-[#0b0507]" />;

/**
 * 这套画面是按桌面横屏排的，手机上竖着看会把光束和打字机挤没。
 * 所以竖屏时先盖一层提示，横过来就按桌面版整体缩放。
 */
function LandscapeGate() {
  const [portrait, setPortrait] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // 页面按 1440 宽排版，手机上浏览器会把整页缩放着看，
    // 所以「页面被缩放」和「竖着拿」才是这里要判断的信号，不看 pointer。
    const sync = () => {
      const scale = window.visualViewport?.scale ?? 1;
      const vertical = window.innerHeight > window.innerWidth;
      const smallScreen = scale < 0.9 || window.matchMedia("(pointer: coarse)").matches;
      setPortrait(vertical && smallScreen);
      setZoom(scale > 0 && scale < 1 ? scale : 1);
    };
    sync();
    window.visualViewport?.addEventListener("resize", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.visualViewport?.removeEventListener("resize", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  if (!portrait || dismissed) return null;

  return (
    <div className="fixed inset-0 z-[999] bg-[#0b0507]">
      {/*
        页面被浏览器按 1440 宽整体缩小了，这层提示得反着放大回来，
        不然在手机上只剩几个像素高的字。
      */}
      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-10 text-center"
        style={{ transform: `scale(${1 / zoom})` }}
      >
        <div className="relative h-16 w-28 rounded-lg border border-[#c9a87a]/60">
          <div className="absolute inset-y-2 left-1/2 w-px -translate-x-1/2 bg-[#c9a87a]/25" />
        </div>
        <p className="font-serif text-2xl tracking-[0.35em] text-[#e8dcc6]">请横屏观看</p>
        <p className="max-w-xs text-sm leading-7 text-[#8a7a66]">
          这台年度册是按电脑横屏搭的，竖着拿会少掉大半画面。把手机横过来，或者用电脑打开。
        </p>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="mt-2 border-b border-[#8a7a66]/50 pb-1 text-xs tracking-[0.3em] text-[#8a7a66] transition-colors hover:text-[#e8dcc6]"
        >
          还是竖着看
        </button>
      </div>
    </div>
  );
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (hash) {
        const target = document.querySelector(hash);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
      }
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }, 360);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);

  return null;
}

/** 旧的 ?c= 筛选链接统一送到五类影集里对应的一本 */
function GalleryRoute() {
  const [searchParams] = useSearchParams();
  const category = searchParams.get("c");
  if (isCategory(category)) {
    return <Navigate to={`/gallery/${category}`} replace />;
  }
  return <GalleryPage />;
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.32, ease: EASE }}
      >
        <Suspense fallback={<PageFallback />}>
          <Routes location={location}>
            <Route path="/" element={<HomePage />} />
          <Route path="/questions" element={<QuestionsPage />} />
          <Route path="/music" element={<MusicPage />} />
          <Route path="/music/:number" element={<MusicPage />} />
          {/* 照片从十二个月里分出来，按人、景、吃的、合照、作品重排 */}
          <Route path="/gallery" element={<GalleryRoute />} />
          {/* 五类各自一本：横向照片长河 */}
          <Route path="/gallery/:category" element={<CategoryReelPage />} />
          {/* 十二段月度影像，留一页放 */}
          <Route path="/videos" element={<VideoPage />} />
          {/* 旧的悬停瀑布流入口并进影集 */}
          <Route path="/wall" element={<Navigate to="/gallery" replace />} />
          {/* 一百多台老显像管堆成一面墙，横向走进去 */}
          <Route path="/tv" element={<TvWallPage />} />
          {/* 每一问都进同一套详情页：打字机上写问题，长信里写回答 */}
          <Route path="/month/:number" element={<MonthPage />} />
          {/* 3D 照片隧道是拾光的另一种走法，从影集页右上角「全部照片 · 光影隧道」进去 */}
          <Route path="/tunnel/1" element={<TunnelPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  // index.html 里那层 1KB 缩略图只在挂载前顶着，挂载完淡出摘掉
  useEffect(() => {
    const boot = document.getElementById("boot-bg");
    if (!boot) return;
    const timer = window.setTimeout(() => {
      boot.style.transition = "opacity 400ms ease-out";
      boot.style.opacity = "0";
      window.setTimeout(() => boot.remove(), 450);
    }, 120);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <TurntableProvider>
        <BrowserRouter>
          <LandscapeGate />
          <ScrollToTop />
          <AnimatedRoutes />
        </BrowserRouter>
      </TurntableProvider>
    </MotionConfig>
  );
}
