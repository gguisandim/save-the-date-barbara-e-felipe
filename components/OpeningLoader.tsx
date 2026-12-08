"use client";

import { useI18n } from "@/components/I18nProvider";
import type { OpeningState } from "@/components/useOpeningVideo";

type LoaderState = OpeningState | "audio-loading" | "audio-blocked" | "audio-error";

export function OpeningLoader({ state, onRetry, onSkipAudio }: { state: LoaderState; onRetry: () => void; onSkipAudio: () => void }) {
  const { t } = useI18n();
  const ready = state === "ready";
  const audioAction = state === "audio-blocked" || state === "audio-error";
  const needsAction = state === "blocked" || state === "retry" || audioAction;
  return (
    <div className="opening-loader" data-state={state} aria-hidden={ready} inert={ready}>
      <div className="opening-loader-inner">
        <div className="opening-loader-art" aria-hidden="true">
          <div className="opening-loader-boat">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/media/bf-sailboat-loader.webp" alt="" width={480} height={586} fetchPriority="high" draggable={false} />
          </div>
          <svg className="opening-loader-waves" viewBox="0 0 280 34" fill="none" focusable="false">
            <path d="M-35 9Q-21 2 -7 9T21 9T49 9T77 9T105 9T133 9T161 9T189 9T217 9T245 9T273 9T301 9T329 9" />
            <path d="M-35 24Q-21 17 -7 24T21 24T49 24T77 24T105 24T133 24T161 24T189 24T217 24T245 24T273 24T301 24T329 24" />
          </svg>
        </div>
        <p className="opening-loader-names">Bárbara <span>&amp;</span> Felipe</p>
        <div className="opening-loader-message" role="status" aria-live="polite">
          <p>{state === "audio-blocked" ? t.loading.audioBlocked : state === "audio-error" ? t.loading.audioError : state === "blocked" ? t.loading.blocked : state === "retry" ? t.loading.slow : t.loading.preparing}</p>
        </div>
        {needsAction && <button className="opening-loader-retry" type="button" onClick={onRetry}>{audioAction ? t.loading.startMusic : state === "blocked" ? t.loading.startMusic : t.loading.retry}</button>}
        {audioAction && <button className="opening-loader-silent" type="button" onClick={onSkipAudio}>{t.loading.withoutMusic}</button>}
        {!needsAction && <div className="opening-loader-indicator" aria-hidden="true"><span /></div>}
      </div>
    </div>
  );
}
