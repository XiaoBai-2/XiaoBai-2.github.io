import { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { TurntableProvider } from "@/audio/turntable";
import HomePage from "@/pages/HomePage";
import MonthPage from "@/pages/MonthPage";
import QuestionsPage from "@/pages/QuestionsPage";
import TunnelPage from "@/pages/TunnelPage";
import MusicPage from "@/pages/MusicPage";
import GalleryPage from "@/pages/GalleryPage";
import CategoryReelPage from "@/pages/CategoryReelPage";
import VideoPage from "@/pages/VideoPage";
import { EASE } from "@/lib/motion";
import { isCategory } from "@/data/photos";

/* 电视墙把 three.js 整个拖上首屏，初次访问不该付这份钱 */
const TvWallPage = lazy(() => import("@/pages/TvWallPage"));

const PageFallback = () => <div className="min-h-[100svh] bg-[#0b0507]" />;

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
  return (
    <MotionConfig reducedMotion="user">
      <TurntableProvider>
        <BrowserRouter>
          <ScrollToTop />
          <AnimatedRoutes />
        </BrowserRouter>
      </TurntableProvider>
    </MotionConfig>
  );
}
