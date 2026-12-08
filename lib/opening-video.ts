/** A media event alone is not proof of motion. Observe the playback clock. */
export type OpeningSample = {
  currentTime: number;
  readyState: number;
  paused: boolean;
  seeking: boolean;
  ended: boolean;
};

export function createPlaybackProbe(minimumAdvance = 0.12) {
  let firstTime: number | null = null;
  let previousTime: number | null = null;
  return {
    reset() { firstTime = previousTime = null; },
    sample(video: OpeningSample) {
      if (video.paused || video.seeking || video.ended || video.readyState < 2 || !Number.isFinite(video.currentTime)) {
        firstTime = previousTime = null;
        return false;
      }
      // A seek, source reset or loop wrap must not be mistaken for playback.
      if (firstTime === null || previousTime === null || video.currentTime < previousTime || video.currentTime - previousTime > 1) {
        firstTime = video.currentTime;
      }
      previousTime = video.currentTime;
      return video.currentTime - firstTime >= minimumAdvance;
    },
  };
}
