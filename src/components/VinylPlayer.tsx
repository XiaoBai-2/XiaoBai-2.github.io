import { useTurntable } from "@/audio/turntable";

/**
 * 页脚的小唱片机。
 *
 * 不写任何文案，整块就是一个开关：盘面转不转、唱针落不落，
 * 全部由播放状态驱动，一眼能看出“在唱 / 没在唱”。
 */
export default function VinylPlayer() {
  const { isPlaying, toggle } = useTurntable();

  return (
    <button
      type="button"
      onClick={toggle}
      data-playing={isPlaying}
      aria-label={isPlaying ? "暂停" : "播放"}
      className="vinyl-mini fixed bottom-[max(18px,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 outline-none focus-visible:ring-1 focus-visible:ring-brass/60"
    >
      <span className="vinyl-mini-deck">
        <span className="vinyl-mini-platter">
          <span className="vinyl-mini-disc">
            <span className="vinyl-mini-label">
              <span className="vinyl-mini-hole" />
            </span>
          </span>
        </span>
        <span className="vinyl-mini-arm" aria-hidden>
          <span className="vinyl-mini-arm-head" />
        </span>
      </span>
    </button>
  );
}