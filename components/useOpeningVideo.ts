"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPlaybackProbe } from "@/lib/opening-video";

export type OpeningState = "loading" | "blocked" | "retry" | "ready";

export function useOpeningVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  source: string | null,
  reducedMotion: boolean | null,
) {
  const [state, setState] = useState<OpeningState>("loading");
  const opened = useRef(false);
  const retryRef = useRef<() => void>(() => {});
  const retry = useCallback(() => retryRef.current(), []);

  useEffect(() => {
    if (reducedMotion === true) {
      opened.current = true;
      setState("ready");
      return;
    }
    const video = videoRef.current;
    if (!source || !video || reducedMotion === null) return;

    let disposed = false;
    let blocked = false;
    let pending = false;
    let timedOut = false;
    let generation = 0;
    let frame = 0;
    let timer: number | undefined;
    const probe = createPlaybackProbe();
    const clearDeadline = () => window.clearTimeout(timer);
    const setDeadline = () => {
      clearDeadline();
      timedOut = false;
      if (!opened.current) timer = window.setTimeout(() => {
        if (!disposed && !opened.current && !blocked) {
          timedOut = true;
          setState("retry");
        }
      }, 15000);
    };
    const fail = () => {
      if (!opened.current && !disposed) {
        clearDeadline();
        setState("retry");
      }
    };
    const play = (force = false) => {
      if (disposed || document.hidden || (blocked && !force) || (pending && !force)) return;
      video.defaultMuted = true;
      video.muted = true;
      video.playsInline = true;
      if (!video.paused && !force) return;
      const attempt = ++generation;
      pending = true;
      void video.play().then(() => {
        if (!disposed && attempt === generation) pending = false;
      }).catch((error: unknown) => {
        if (disposed || attempt !== generation) return;
        pending = false;
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          blocked = true;
          if (!opened.current) {
            clearDeadline();
            setState("blocked");
          }
        } else if (video.error) fail();
      });
    };
    const check = () => {
      if (disposed || opened.current) return;
      if (document.hidden) probe.reset();
      else if (probe.sample(video)) {
        opened.current = true;
        clearDeadline();
        setState("ready");
        return;
      }
      frame = requestAnimationFrame(check);
    };
    const resetProbe = () => probe.reset();
    const resume = () => {
      if (!document.hidden) play();
    };
    const onPause = () => {
      resetProbe();
      const bounds = video.getBoundingClientRect();
      if (bounds.bottom > 0 && bounds.top < window.innerHeight) resume();
    };
    const onVisibility = () => {
      resetProbe();
      resume();
    };
    // On Safari, a trusted click may be required. Do not await before play().
    retryRef.current = () => {
      if (disposed) return;
      const reload = !blocked && (timedOut || Boolean(video.error) || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE);
      blocked = false;
      probe.reset();
      if (!opened.current) setState("loading");
      if (reload) video.load();
      setDeadline();
      play(true);
    };
    if (!opened.current) {
      setState("loading");
      setDeadline();
      frame = requestAnimationFrame(check);
    }
    video.addEventListener("loadeddata", resume);
    video.addEventListener("canplay", resume);
    video.addEventListener("waiting", resetProbe);
    video.addEventListener("seeking", resetProbe);
    video.addEventListener("pause", onPause);
    video.addEventListener("error", fail);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", onVisibility);
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) resume();
    }) : null;
    observer?.observe(video);
    play();
    return () => {
      disposed = true;
      retryRef.current = () => {};
      cancelAnimationFrame(frame);
      clearDeadline();
      observer?.disconnect();
      video.removeEventListener("loadeddata", resume);
      video.removeEventListener("canplay", resume);
      video.removeEventListener("waiting", resetProbe);
      video.removeEventListener("seeking", resetProbe);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("error", fail);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [source, reducedMotion, videoRef]);

  return { state, ready: state === "ready", retry };
}
