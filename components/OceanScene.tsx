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
import { OpeningLoader } from "@/components/OpeningLoader";
import { useOpeningVideo } from "@/components/useOpeningVideo";
import { EVENT, OCEAN_MEDIA } from "@/lib/event";
import { createPlaybackProbe } from "@/lib/opening-video";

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
  const userMutedRef = useRef(false);
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const audioAttemptRef = useRef(0);
  const audioPendingRef = useRef(false);
  const audioDeadlineRef = useRef<number | undefined>(undefined);
  const audioProbeTimerRef = useRef<number | undefined>(undefined);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  // Select explicitly: some browsers do not honor media on video sources.
  useEffect(() => {
    const mobileQuery = window.matchMedia(OCEAN_MEDIA.mobileQuery);
    const syncVideo = () => {
      setVideoSrc(mobileQuery.matches ? OCEAN_MEDIA.mobile : OCEAN_MEDIA.desktop);
    };
    syncVideo();
    mobileQuery.addEventListener("change", syncVideo);
    return () => mobileQuery.removeEventListener("change", syncVideo);
  }, []);
  const opening = useOpeningVideo(videoRef, videoSrc, reducedMotion);
  const [audioOn, setAudioOn] = useState(false);
  const [audioStatus, setAudioStatus] = useState<"idle" | "loading" | "playing" | "blocked" | "error">("idle");
  const [hasEntered, setHasEntered] = useState(false);
  const experienceReady = opening.ready && (hasEntered || audioOn);
  const openingState = experienceReady ? "ready" : opening.ready
    ? (audioStatus === "blocked" ? "audio-blocked" : audioStatus === "error" ? "audio-error" : "audio-loading")
    : opening.state;

  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(motionQuery.matches);
    syncMotion();
    motionQuery.addEventListener("change", syncMotion);
    return () => {
      motionQuery.removeEventListener("change", syncMotion);
    };
  }, []);

  const startAudio = useCallback((force = false) => {
    const audio = audioRef.current;
    if (!audio || userMutedRef.current) return;
    if (audioPendingRef.current && !force) return;
    const attempt = ++audioAttemptRef.current;
    window.clearTimeout(audioDeadlineRef.current);
    window.clearTimeout(audioProbeTimerRef.current);
    audioPendingRef.current = true;
    setAudioStatus("loading");
    // Do not start at volume zero: iOS does not reliably support scripted volume ramps.
    audio.muted = false;
    audio.volume = 0.8;
    if (audio.error) audio.load();
    const fail = (error: unknown) => {
      if (attempt !== audioAttemptRef.current) return;
      window.clearTimeout(audioDeadlineRef.current);
      window.clearTimeout(audioProbeTimerRef.current);
      audioPendingRef.current = false;
      setAudioOn(false);
      setAudioStatus(error instanceof DOMException && error.name === "NotAllowedError" ? "blocked" : "error");
    };
    audioDeadlineRef.current = window.setTimeout(() => {
      if (attempt !== audioAttemptRef.current) return;
      ++audioAttemptRef.current;
      window.clearTimeout(audioProbeTimerRef.current);
      audioPendingRef.current = false;
      audio.pause();
      setAudioOn(false);
      setAudioStatus("error");
    }, 12000);
    // Crucially, play() runs synchronously inside a trusted button click when one is required.
    try {
      void audio.play().then(() => {
        if (attempt !== audioAttemptRef.current || userMutedRef.current) return;
        const probe = createPlaybackProbe();
        const checkPlayback = () => {
          if (attempt !== audioAttemptRef.current || userMutedRef.current) return;
          if (!audio.muted && audio.volume > 0 && probe.sample(audio)) {
            window.clearTimeout(audioDeadlineRef.current);
            audioPendingRef.current = false;
            setAudioOn(true);
            setAudioStatus("playing");
            return;
          }
          audioProbeTimerRef.current = window.setTimeout(checkPlayback, 80);
        };
        checkPlayback();
      }).catch(fail);
    } catch (error) { fail(error); }
  }, []);

  useEffect(() => {
    if (opening.ready && !userMutedRef.current) startAudio();
  }, [opening.ready, startAudio]);

  useEffect(() => {
    if (experienceReady) setHasEntered(true);
  }, [experienceReady]);

  useEffect(() => () => {
    ++audioAttemptRef.current;
    audioPendingRef.current = false;
    window.clearTimeout(audioDeadlineRef.current);
    window.clearTimeout(audioProbeTimerRef.current);
  }, []);

  const stopAudio = () => {
    userMutedRef.current = true;
    ++audioAttemptRef.current;
    window.clearTimeout(audioDeadlineRef.current);
    window.clearTimeout(audioProbeTimerRef.current);
    audioPendingRef.current = false;
    audioRef.current?.pause();
    setAudioOn(false);
    setAudioStatus("idle");
  };
  const retryOpening = () => {
    userMutedRef.current = false;
    // Start both media elements in the same trusted interaction if video also needs permission.
    if (!opening.ready) opening.retry();
    startAudio(true);
  };
  const toggleSound = () => {
    if (audioOn || audioPendingRef.current) { stopAudio(); return; }
    userMutedRef.current = false;
    startAudio(true);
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
    <>
    <OpeningLoader state={openingState} onRetry={retryOpening} />
    <main className="experience-shell" data-opening-state={openingState} inert={!experienceReady} aria-busy={!experienceReady}>
      <section
        className="experience-scene hero"
        id="inicio"
        ref={heroRef}
        onPointerMove={moveParallax}
        onPointerLeave={() => {
          heroRef.current?.style.setProperty("--parallax-x", "0px");
          heroRef.current?.style.setProperty("--parallax-y", "0px");
        }}
        aria-label={`${EVENT.names} — ${t.event.numericDate}`}
      >
        <div className="film-frame" aria-hidden="true">
          <div className="film-poster" />
          {reducedMotion === false && videoSrc && (
            <video
              key={videoSrc}
              ref={videoRef}
              className="sea-film"
              src={videoSrc}
              muted loop playsInline autoPlay preload="auto"
              aria-hidden="true"
            />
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
          <p className="hero-month reveal-item reveal-3"><span>{t.event.numericDate}</span></p>
          <div className="hero-countdown reveal-item reveal-4"><Countdown /></div>
          <p className="hero-names reveal-item reveal-5">{EVENT.names.toUpperCase()}</p>
        </div>

        <div className="hero-bottom">
          <span className="hero-bottom-note" aria-live="polite">
            {(audioStatus === "blocked" || audioStatus === "error") ? t.hero.autoplayFallback : t.hero.ambience}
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
        src="/media/oceano-instrumental.m4a"
        loop
        preload="auto"
        onPlaying={() => {
          if (hasEntered && !userMutedRef.current && !audioPendingRef.current && !audioRef.current?.paused) {
            setAudioOn(true);
            setAudioStatus("playing");
          }
        }}
        onPause={() => {
          if (audioRef.current?.paused && !audioPendingRef.current) {
            setAudioOn(false);
            if (!userMutedRef.current) setAudioStatus(previous => previous === "error" ? previous : "blocked");
          }
        }}
        onError={() => {
          if (userMutedRef.current) return;
          ++audioAttemptRef.current;
          window.clearTimeout(audioDeadlineRef.current);
          window.clearTimeout(audioProbeTimerRef.current);
          audioPendingRef.current = false;
          setAudioStatus("error");
          setAudioOn(false);
        }}
      />
    </main>
    </>
  );
}
