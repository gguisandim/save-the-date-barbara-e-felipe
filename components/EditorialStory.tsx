"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { InvitationDialog } from "@/components/InvitationDialog";
import { useI18n } from "@/components/I18nProvider";
import { EVENT, WEDDING_DATE } from "@/lib/event";

function useScrollReveal() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const items = Array.from(section.querySelectorAll<HTMLElement>("[data-scroll-reveal]"));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          (entry.target as HTMLElement).classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -10%", threshold: 0.16 });
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return sectionRef;
}

export function EditorialStory() {
  const sectionRef = useScrollReveal();
  const { t } = useI18n();

  return (
    <section
      className="experience-scene photo-act"
      id="save-the-date"
      ref={sectionRef}
      aria-label={t.event.sectionLabel}
    >
      <div className="photo-wash" aria-hidden="true" />

      <header className="photo-copy" data-scroll-reveal>
        <p className="couple-names">{EVENT.names}</p>
        <h2 className="save-the-date-title">SAVE THE<br /><em>DATE</em></h2>
        <div className="event-details">
          <span>{t.event.date}</span>
          <span className="venue-details"><strong>{EVENT.venueName}</strong><small>{EVENT.venueLocation}</small></span>
        </div>
      </header>

      <figure className="act-photo act-photo-main" data-scroll-reveal>
        <Image
          src="/photos/046.webp"
          alt={t.photos.sunset}
          fill
          sizes="(max-width: 767px) 76vw, 38vw"
          quality={90}
        />
      </figure>
      <figure className="act-photo act-photo-sail" data-scroll-reveal>
        <Image
          src="/photos/img_6354.webp"
          alt={t.photos.sail}
          fill
          sizes="(max-width: 767px) 37vw, 20vw"
          quality={88}
        />
      </figure>
      <figure className="act-photo act-photo-kiss" data-scroll-reveal>
        <Image
          src="/photos/img_6355.webp"
          alt={t.photos.kiss}
          fill
          sizes="(max-width: 767px) 43vw, 22vw"
          quality={88}
        />
      </figure>
      <figure className="act-photo act-photo-look" data-scroll-reveal>
        <Image
          src="/photos/img_6360.webp"
          alt={t.photos.look}
          fill
          sizes="(max-width: 767px) 34vw, 18vw"
          quality={88}
        />
      </figure>
      <figure className="act-photo act-photo-water" data-scroll-reveal>
        <Image
          src="/photos/033.webp"
          alt={t.photos.water}
          fill
          sizes="(max-width: 767px) 36vw, 18vw"
          quality={88}
        />
      </figure>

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
