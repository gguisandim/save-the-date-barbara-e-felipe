"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import { InvitationDialog } from "@/components/InvitationDialog";
import { useI18n } from "@/components/I18nProvider";
import { EVENT, WEDDING_DATE } from "@/lib/event";

const editorialElements = [
  "coconut", "beach-chairs", "palm", "fish", "oars", "sun", "sailboat", "shell", "crab", "wave",
  "archive-01", "archive-02", "archive-03", "archive-04", "archive-05",
  "archive-06", "archive-07", "archive-08", "archive-09", "archive-10",
] as const;

type PhotoKey = "main" | "sail" | "kiss" | "look" | "water";
type EditorialPhoto = { key: PhotoKey; src: string; className: string; label: string; sizes: string };

function EditorialElements() {
  return (
    <div className="editorial-elements" aria-hidden="true">
      {editorialElements.map((name) => (
        <span key={name} className={`editorial-engraving engraving-${name}`}>
          <Image src={`/media/editorial/${name}.webp`} alt="" fill sizes="(max-width: 767px) 48vw, 24vw" quality={88} />
        </span>
      ))}
    </div>
  );
}

function useScrollReveal() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const items = Array.from(section.querySelectorAll<HTMLElement>("[data-scroll-reveal]"));
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      items.forEach((item) => item.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          (entry.target as HTMLElement).classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -7%", threshold: 0.08 });
    section.classList.add("reveal-ready");
    items.forEach((item) => observer.observe(item));
    return () => { observer.disconnect(); section.classList.remove("reveal-ready"); };
  }, []);

  return sectionRef;
}

function useEditorialDepth(sectionRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const updateDepth = () => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const progress = Math.max(-0.25, Math.min(1.25, (window.innerHeight - rect.top) / (window.innerHeight + rect.height)));
      section.querySelectorAll<HTMLElement>(".editorial-engraving").forEach((element, index) => {
        const depth = 5 + (index % 4) * 3;
        const direction = index % 2 === 0 ? 1 : -1;
        element.style.setProperty("--engraving-y", `${(progress - 0.5) * depth * direction}px`);
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(updateDepth);
    };
    updateDepth();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sectionRef]);
}

function PhotoButton({ photo, onOpen }: { photo: EditorialPhoto; onOpen: (key: PhotoKey, trigger: HTMLButtonElement) => void }) {
  return (
    <button
      className={`act-photo ${photo.className}`}
      data-scroll-reveal
      type="button"
      aria-label={photo.label}
      onClick={(event) => onOpen(photo.key, event.currentTarget)}
    >
      <Image src={photo.src} alt="" fill sizes={photo.sizes} quality={90} loading="lazy" />
      <span className="photo-expand-mark" aria-hidden="true" />
    </button>
  );
}

function PhotoLightbox({ photo, onClose }: { photo: EditorialPhoto | null; onClose: () => void }) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!photo) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [photo, onClose]);

  if (!photo) return null;

  const closeOnBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return createPortal(
    <div className="photo-lightbox" role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={closeOnBackdrop}>
      <p className="sr-only" id={titleId}>{photo.label}</p>
      <button ref={closeRef} className="lightbox-close" type="button" aria-label="Fechar fotografia" onClick={onClose}>
        <span aria-hidden="true" />
      </button>
      <div className="lightbox-frame">
        <Image src={photo.src} alt={photo.label} fill sizes="100vw" quality={90} priority />
      </div>
    </div>,
    document.body,
  );
}

export function EditorialStory() {
  const sectionRef = useScrollReveal();
  useEditorialDepth(sectionRef);
  const { t } = useI18n();
  const [activePhoto, setActivePhoto] = useState<PhotoKey | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const photos: EditorialPhoto[] = [
    { key: "main", src: "/photos/editorial-embrace.webp", className: "act-photo-main", label: t.photos.sunset, sizes: "(max-width: 767px) 82vw, (max-width: 1024px) 68vw, 42vw" },
    { key: "sail", src: "/photos/img_6354.webp", className: "act-photo-sail", label: t.photos.sail, sizes: "(max-width: 767px) 47vw, (max-width: 1024px) 34vw, 24vw" },
    { key: "look", src: "/photos/img_6360.webp", className: "act-photo-look", label: t.photos.look, sizes: "(max-width: 767px) 70vw, (max-width: 1024px) 48vw, 28vw" },
    { key: "water", src: "/photos/033.webp", className: "act-photo-water", label: t.photos.water, sizes: "(max-width: 767px) 44vw, (max-width: 1024px) 38vw, 22vw" },
    { key: "kiss", src: "/photos/img_6355.webp", className: "act-photo-kiss", label: t.photos.kiss, sizes: "(max-width: 767px) 78vw, (max-width: 1024px) 60vw, 34vw" },
  ];
  const byKey = Object.fromEntries(photos.map((photo) => [photo.key, photo])) as Record<PhotoKey, EditorialPhoto>;

  const openPhoto = (key: PhotoKey, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setActivePhoto(key);
  };
  const closePhoto = () => {
    setActivePhoto(null);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  return (
    <section className="experience-scene photo-act" id="save-the-date" ref={sectionRef} aria-label={t.event.sectionLabel}>
      <div className="photo-wash" aria-hidden="true" />
      <EditorialElements />

      <div className="editorial-inner">
        <header className="photo-copy" data-scroll-reveal>
          <h2 className="save-the-date-title">SAVE THE<br /><em>DATE</em></h2>
          <p className="wedding-intro">{t.event.weddingIntro}</p>
          <p className="couple-names">{EVENT.names}</p>
          <div className="event-details">
            <span className="wedding-date-emphasis">{t.event.date}</span>
            <span className="venue-details"><strong>{EVENT.venueName}</strong><small>{EVENT.venueLocation}</small></span>
          </div>
        </header>

        <div className="editorial-sailboat-mark" data-scroll-reveal aria-hidden="true">
          {/* The original PNG is intentionally served as-is: Next's image optimizer rejects its embedded profile. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/media/bf-sailboat.png"
            alt=""
            width={394}
            height={481}
            draggable="false"
          />
        </div>

        <div className="editorial-spread editorial-spread-opening">
          <PhotoButton photo={byKey.main} onOpen={openPhoto} />
          <PhotoButton photo={byKey.sail} onOpen={openPhoto} />
        </div>

        <p className="editorial-quote" data-scroll-reveal>{t.event.quoteLine1}<br /><em>{t.event.quoteLine2}</em></p>

        <div className="editorial-spread editorial-spread-closing">
          <PhotoButton photo={byKey.look} onOpen={openPhoto} />
          <PhotoButton photo={byKey.water} onOpen={openPhoto} />
          <PhotoButton photo={byKey.kiss} onOpen={openPhoto} />
        </div>
      </div>

      <PhotoLightbox photo={activePhoto ? byKey[activePhoto] : null} onClose={closePhoto} />
    </section>
  );
}

export function InvitationAct() {
  const [formOpen, setFormOpen] = useState(false);
  const { t } = useI18n();

  return (
    <section className="experience-scene closing-chapter" id="convite">
      <Image src="/photos/img_6359.webp" alt={t.photos.closing} fill sizes="100vw" quality={90} />
      <div className="closing-grade" aria-hidden="true" />
      <div className="closing-copy">
        <h2>{t.closing.titleLine1}<br /><em>{t.closing.titleLine2}</em></h2>
        <p className="closing-date">{WEDDING_DATE.numericLabel}</p>
        <p>{t.closing.invitationCopy}</p>
        <button className="invitation-cta" type="button" onClick={() => setFormOpen(true)}>
          <span>{t.closing.cta}</span><span className="button-rule" aria-hidden="true" />
        </button>
        <small>{t.closing.disclaimer}</small>
      </div>
      <a className="back-to-top" href="#inicio">{t.closing.backToStart}</a>
      <InvitationDialog open={formOpen} onClose={() => setFormOpen(false)} />
    </section>
  );
}
