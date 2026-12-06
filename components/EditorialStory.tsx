"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type RefObject } from "react";
import { InvitationDialog } from "@/components/InvitationDialog";
import { useI18n } from "@/components/I18nProvider";
import { EVENT, WEDDING_DATE } from "@/lib/event";

const editorialElements = [
  "coconut", "beach-chairs", "palm", "fish", "oars", "sun", "sailboat", "shell", "crab", "wave",
  "archive-01", "archive-02", "archive-03", "archive-04", "archive-05",
  "archive-06", "archive-07", "archive-08", "archive-09", "archive-10",
] as const;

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
    }, { rootMargin: "0px 0px 40px", threshold: 0.02 });
    section.classList.add("reveal-ready");
    items.forEach((item) => observer.observe(item));
    return () => { observer.disconnect(); section.classList.remove("reveal-ready"); };
  }, []);

  return sectionRef;
}

function useEditorialDepth(sectionRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const updateDepth = () => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const viewport = window.innerHeight;
      const progress = Math.max(-0.5, Math.min(1.5, (viewport - rect.top) / (viewport + rect.height)));

      section.style.setProperty("--story-progress", progress.toFixed(3));
      section.querySelectorAll<HTMLElement>(".editorial-engraving").forEach((element, index) => {
        const depth = 8 + (index % 4) * 5;
        const direction = index % 2 === 0 ? 1 : -1;
        element.style.setProperty("--engraving-y", `${(progress - 0.5) * depth * direction}px`);
      });
      section.querySelectorAll<HTMLElement>(".act-photo").forEach((element, index) => {
        const y = (progress - 0.5) * (8 + (index % 3) * 3);
        element.style.setProperty("--photo-y", `${y.toFixed(1)}px`);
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

export function EditorialStory() {
  const sectionRef = useScrollReveal();
  useEditorialDepth(sectionRef);
  const { t } = useI18n();
  const [frontPhoto, setFrontPhoto] = useState<string | null>(null);

  return (
    <section
      className="experience-scene photo-act"
      id="save-the-date"
      ref={sectionRef}
      aria-label={t.event.sectionLabel}
    >
      <div className="photo-wash" aria-hidden="true" />
      <EditorialElements />

      <header className="photo-copy" data-scroll-reveal>
        <h2 className="save-the-date-title">SAVE THE<br /><em>DATE</em></h2>
        <p className="wedding-intro">{t.event.weddingIntro}</p>
        <p className="couple-names">{EVENT.names}</p>
        <div className="event-details">
          <span className="wedding-date-emphasis">{t.event.date}</span>
          <span className="venue-details"><strong>{EVENT.venueName}</strong><small>{EVENT.venueLocation}</small></span>
        </div>
      </header>

      <div className="editorial-photo-stage">
        <button
          className="act-photo act-photo-main"
          data-front={frontPhoto === "main" ? "true" : undefined}
          data-scroll-reveal
          type="button"
          aria-label={t.photos.sunset}
          aria-pressed={frontPhoto === "main"}
          onClick={() => setFrontPhoto((current) => current === "main" ? null : "main")}
        >
          <Image src="/photos/editorial-embrace.webp" alt="" fill sizes="(max-width: 767px) 82vw, 42vw" quality={90} />
        </button>
        <button
          className="act-photo act-photo-sail"
          data-front={frontPhoto === "sail" ? "true" : undefined}
          data-scroll-reveal
          type="button"
          aria-label={t.photos.sail}
          aria-pressed={frontPhoto === "sail"}
          onClick={() => setFrontPhoto((current) => current === "sail" ? null : "sail")}
        >
          <Image src="/photos/img_6354.webp" alt="" fill sizes="(max-width: 767px) 43vw, 20vw" quality={88} />
        </button>
        <button
          className="act-photo act-photo-kiss"
          data-front={frontPhoto === "kiss" ? "true" : undefined}
          data-scroll-reveal
          type="button"
          aria-label={t.photos.kiss}
          aria-pressed={frontPhoto === "kiss"}
          onClick={() => setFrontPhoto((current) => current === "kiss" ? null : "kiss")}
        >
          <Image src="/photos/img_6355.webp" alt="" fill sizes="(max-width: 767px) 50vw, 24vw" quality={88} />
        </button>
        <button
          className="act-photo act-photo-look"
          data-front={frontPhoto === "look" ? "true" : undefined}
          data-scroll-reveal
          type="button"
          aria-label={t.photos.look}
          aria-pressed={frontPhoto === "look"}
          onClick={() => setFrontPhoto((current) => current === "look" ? null : "look")}
        >
          <Image src="/photos/img_6360.webp" alt="" fill sizes="(max-width: 767px) 42vw, 18vw" quality={88} />
        </button>
        <button
          className="act-photo act-photo-water"
          data-front={frontPhoto === "water" ? "true" : undefined}
          data-scroll-reveal
          type="button"
          aria-label={t.photos.water}
          aria-pressed={frontPhoto === "water"}
          onClick={() => setFrontPhoto((current) => current === "water" ? null : "water")}
        >
          <Image src="/photos/033.webp" alt="" fill sizes="(max-width: 767px) 42vw, 18vw" quality={88} />
        </button>
      </div>

      <p className="editorial-quote" data-scroll-reveal>{t.event.quoteLine1}<br /><em>{t.event.quoteLine2}</em></p>
    </section>
  );
}

export function InvitationAct() {
  const [formOpen, setFormOpen] = useState(false);
  const { t } = useI18n();

  return (
    <section className="experience-scene closing-chapter" id="convite">
      <Image
        src="/photos/img_6359.webp"
        alt={t.photos.closing}
        fill
        sizes="100vw"
        quality={90}
      />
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
