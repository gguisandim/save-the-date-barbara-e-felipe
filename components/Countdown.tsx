"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { getTimeLeft, type TimeLeft } from "@/lib/event";

export function Countdown() {
  const { t } = useI18n();
  const labels: { key: keyof Omit<TimeLeft, "complete">; label: string }[] = [
    { key: "days", label: t.countdown.days },
    { key: "hours", label: t.countdown.hours },
    { key: "minutes", label: t.countdown.minutes },
    { key: "seconds", label: t.countdown.seconds },
  ];
  // Calculado depois da montagem para evitar diferença entre HTML do servidor e navegador.
  const [time, setTime] = useState<TimeLeft | null>(null);

  useEffect(() => {
    const update = () => setTime(getTimeLeft());
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, []);

  if (time?.complete) {
    return <p className="countdown-finished">{t.countdown.finished}</p>;
  }

  return (
    <div className="countdown" role="timer" aria-label={t.countdown.ariaLabel}>
      {labels.map(({ key, label }, index) => (
        <div className="time-slot-with-rule" key={key}>
          {index !== 0 && <span className="time-divider" aria-hidden="true" />}
          <div className="time-slot">
            <span className="time-value" suppressHydrationWarning>
              {time ? String(time[key]).padStart(2, "0") : "--"}
            </span>
            <span className="time-label">{label}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
