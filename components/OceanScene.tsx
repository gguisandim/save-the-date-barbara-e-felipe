"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { Countdown } from "@/components/Countdown";
import { LanguageToggle, useI18n } from "@/components/I18nProvider";
import { OceanCanvas, type OceanCanvasHandle } from "@/components/OceanCanvas";
import { EditorialStory, InvitationAct } from "@/components/EditorialStory";
import { EVENT, OCEAN_MEDIA } from "@/lib/event";

function WaveIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 14.3c2.1 0 2.1-2.5 4.2-2.5s2.1 2.5 4.2 2.5 2.1-2.5 4.2-2.5 2.1 2.5 4.2 2.5 2.1-2.5 4.2-2.5" />
      <path d="M2.5 19c2.1 0 2.1-2.5 4.2-2.5s2.1 2.5 4.2 2.5 2.1-2.5 4.2-2.5 2.1 2.5 4.2 2.5 2.1-2.5 4.2-2.5" />
      {active ? <path d="M7 5.3c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0" /> : <path d="M12 3.5v4" />}
    </svg>
  );
}

export function OceanScene() {
  const { t } = useI18n();
  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<OceanCanvasHandle>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fadeRef = useRef<number | null>(null);
  const userMutedRef = useRef(false);
  const audioPlayingRef = useRef(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [audioError, setAudioError] = useState(false);

  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(motionQuery.matches);
    syncMotion();
    motionQuery.addEventListener("change", syncMotion);
    return () => {
      motionQuery.removeEventListener("change", syncMotion);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reducedMotion) return;

    const playVideo = () => {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      if (video.paused) void video.play().catch(() => undefined);
    };
    const resumeWhenVisible = () => {
      if (document.visibilityState === "visible") playVideo();
    };

    playVideo();
    video.addEventListener("loadeddata", playVideo);
    video.addEventListener("canplay", playVideo);
    window.addEventListener("pageshow", playVideo);
    document.addEventListener("visibilitychange", resumeWhenVisible);
    return () => {
      video.removeEventListener("loadeddata", playVideo);
      video.removeEventListener("canplay", playVideo);
      window.removeEventListener("pageshow", playVideo);
      document.removeEventListener("visibilitychange", resumeWhenVisible);
    };
  }, [reducedMotion]);

  const fadeAudio = useCallback((target: number, duration: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (fadeRef.current !== null) cancelAnimationFrame(fadeRef.current);
    const beginning = audio.volume;
    const startAt = performance.now();
    const update = (now: number) => {
      const progress = Math.min((now - startAt) / duration, 1);
      const eased = progress * progress * (3 - 2 * progress);
      audio.volume = Math.max(0, Math.min(1, beginning + (target - beginning) * eased));
      if (progress < 1) fadeRef.current = requestAnimationFrame(update);
      else {
        fadeRef.current = null;
        if (target === 0) audio.pause();
      }
    };
    fadeRef.current = requestAnimationFrame(update);
  }, []);

  const startAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || userMutedRef.current || audioPlayingRef.current) return;
    try {
      if (fadeRef.current !== null) cancelAnimationFrame(fadeRef.current);
      audio.volume = 0;
      await audio.play();
      audioPlayingRef.current = true;
      setAudioOn(true);
      setAudioError(false);
      fadeAudio(0.24, 3600);
    } catch {
      setAudioError(true);
    }
  }, [fadeAudio]);

  useEffect(() => {
    void startAudio();
    const unlockAudio = () => { void startAudio(); };
    document.addEventListener("pointerdown", unlockAudio, { capture: true });
    document.addEventListener("keydown", unlockAudio, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", unlockAudio, { capture: true });
      document.removeEventListener("keydown", unlockAudio, { capture: true });
      if (fadeRef.current !== null) cancelAnimationFrame(fadeRef.current);
    };
  }, [startAudio]);

  const toggleSound = () => {
    if (audioOn) {
      userMutedRef.current = true;
      audioPlayingRef.current = false;
      setAudioOn(false);
      fadeAudio(0, 1600);
      return;
    }
    userMutedRef.current = false;
    void startAudio();
  };

  const moveParallax = (event: PointerEvent<HTMLElement>) => {
    if (reducedMotion || event.pointerType !== "mouse") return;
    const area = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - area.left) / area.width - 0.5;
    const y = (event.clientY - area.top) / area.height - 0.5;
    heroRef.current?.style.setProperty("--parallax-x", `${x * -15}px`);
    heroRef.current?.style.setProperty("--parallax-y", `${y * -9}px`);
  };

  const createRipple = (event: PointerEvent<HTMLDivElement>) => {
    const area = heroRef.current?.getBoundingClientRect();
    if (!area) return;
    canvasRef.current?.rippleAt(event.clientX - area.left, event.clientY - area.top);
  };

  return (
    <main className="experience-shell">
      <section
        className="experience-scene hero"
        id="inicio"
        ref={heroRef}
        onPointerMove={moveParallax}
        onPointerLeave={() => {
          heroRef.current?.style.setProperty("--parallax-x", "0px");
          heroRef.current?.style.setProperty("--parallax-y", "0px");
        }}
        aria-label={`${EVENT.names} — ${EVENT.numericLabel}`}
      >
        <div className="film-frame" aria-hidden="true">
          <div className="film-poster" />
          {!reducedMotion && (
            <video
              ref={videoRef}
              className="sea-film"
              muted loop playsInline autoPlay preload="auto"
              aria-hidden="true"
            >
              <source src={OCEAN_MEDIA.mobile} media={OCEAN_MEDIA.mobileQuery} type="video/mp4" />
              <source src={OCEAN_MEDIA.desktop} type="video/mp4" />
            </video>
          )}
          <div className="sea-color-grade" />
          <div className="light-leak" />
          <OceanCanvas ref={canvasRef} />
          <div className="film-vignette" />
        </div>

        <div className="ocean-touch-surface" aria-hidden="true" onPointerDown={createRipple} />

        <div className="hero-content">
          <div className="hero-identity reveal-item reveal-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="bf-monogram" src="/media/bf-monogram.svg" alt="Monograma B e F" draggable="false" />
          </div>
          <p className="hero-month reveal-item reveal-3"><span>{EVENT.numericLabel}</span></p>
          <div className="hero-countdown reveal-item reveal-4"><Countdown /></div>
          <p className="hero-names reveal-item reveal-5">{EVENT.names.toUpperCase()}</p>
        </div>

        <div className="hero-bottom">
          <span className="hero-bottom-note" aria-live="polite">
            {audioError ? t.hero.autoplayFallback : t.hero.ambience}
          </span>
        </div>
      </section>

      <EditorialStory />
      <InvitationAct />

      <LanguageToggle />

      <button
        className={`sound-toggle global-sound-toggle ${audioOn ? "is-on" : ""}`}
        data-audio-state={audioOn ? "playing" : "paused"}
        type="button"
        aria-label={audioOn ? t.audio.turnOff : t.audio.listen}
        aria-pressed={audioOn}
        onClick={toggleSound}
      >
        <WaveIcon active={audioOn} />
        <span>{audioOn ? t.audio.turnOff : t.audio.listen}</span>
        {audioOn && <span className="sound-live" aria-hidden="true"><i /><i /><i /></span>}
      </button>

      <audio
        ref={audioRef}
        src="/media/mare-ambiente-suave.mp3"
        loop
        preload="auto"
        onPlay={() => { audioPlayingRef.current = true; setAudioOn(true); }}
        onPause={() => { audioPlayingRef.current = false; }}
        onError={() => { setAudioError(true); setAudioOn(false); audioPlayingRef.current = false; }}
      />
    </main>
  );
}
