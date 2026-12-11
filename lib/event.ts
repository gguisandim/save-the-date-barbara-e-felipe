/**
 * Dados centralizados do convite.
 * O horário da cerimônia não foi informado; a contagem usa provisoriamente
 * meia-noite no fuso horário America/Belem (UTC-03:00).
 */
export const WEDDING_DATE = {
  day: "07",
  monthLabel: "AGOSTO",
  year: "2026",
  longLabel: "07 de agosto de 2026",
  numericLabel: "07.08.2026",
  timeZone: "America/Belem",
  dateISO: "2026-08-07T00:00:00-03:00",
} as const;

/** Única fonte de verdade para as duas mídias visuais da abertura. */
export const OCEAN_MEDIA = {
  mobileQuery: "(max-width: 767px)",
  mobile: "https://videos.pexels.com/video-files/32599724/13901186_1080_1920_25fps.mp4",
  desktop: "https://videos.pexels.com/video-files/30970653/13239312_1920_1080_30fps.mp4",
} as const;

const venueName = "Casa Cachoeiri";
const venueLocation = "Av. Farol Velho s/n, Ilha do Ataláia, Salinópolis/PA, Farol Velho, CEP 68.721-000";

export const EVENT = {
  names: "Bárbara & Felipe",
  venueName,
  venueLocation,
  venueMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venueName}, ${venueLocation}, Brasil`)}`,
  ...WEDDING_DATE,
} as const;

export type TimeLeft = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  complete: boolean;
};

export function getTimeLeft(now = Date.now()): TimeLeft {
  const remaining = Math.max(0, new Date(EVENT.dateISO).getTime() - now);
  return {
    days: Math.floor(remaining / 86_400_000),
    hours: Math.floor((remaining / 3_600_000) % 24),
    minutes: Math.floor((remaining / 60_000) % 60),
    seconds: Math.floor((remaining / 1_000) % 60),
    complete: remaining === 0,
  };
}
