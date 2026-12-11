import { getTranslations, type Locale } from "@/lib/i18n";

export const COUNTRIES = ["BR", "CA", "US"] as const;
export type Country = (typeof COUNTRIES)[number];
export const COUNTRY_NAMES: Record<Country, string> = { BR: "Brasil", CA: "Canadá", US: "Estados Unidos" };
export const BRAZILIAN_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
] as const;
export const CANADIAN_PROVINCES = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick",
  NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories",
  NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec",
  SK: "Saskatchewan", YT: "Yukon",
} as const;
export const US_STATES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
} as const;

export type InvitationAddress = {
  country: Country;
  fullName: string;
  // Shared storage keys: cep = postal code, state = state/province, complement = unit/apt.
  cep: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
};
export type InvitationValidation =
  | { success: true; data: InvitationAddress }
  | { success: false; errors: Partial<Record<keyof InvitationAddress, string>> };

function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}
export function isCountry(value: unknown): value is Country {
  return typeof value === "string" && COUNTRIES.some(country => country === value);
}
export function validateInvitationAddress(input: unknown, locale: Locale = "pt-BR"): InvitationValidation {
  const messages = getTranslations(locale).validation;
  const source = typeof input === "object" && input !== null ? input as Record<string, unknown> : {};
  // Old clients did not send country and only supported Brazilian addresses.
  const rawCountry = source.country === undefined ? "BR" : source.country;
  const country = isCountry(rawCountry) ? rawCountry : "BR";
  const rawPostal = typeof source.cep === "string" ? source.cep.trim().toUpperCase() : "";
  const compactCanadian = rawPostal.replace(/ /g, "");
  const validCanadian = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/.test(rawPostal);
  const data: InvitationAddress = {
    country,
    fullName: cleanText(source.fullName, 120),
    cep: country === "BR" ? rawPostal.replace(/\D/g, "") : country === "CA" ? `${compactCanadian.slice(0,3)} ${compactCanadian.slice(3)}` : rawPostal,
    street: cleanText(source.street, 160),
    number: country === "BR" ? cleanText(source.number, 20) : "",
    complement: cleanText(source.complement, 100),
    neighborhood: country === "BR" ? cleanText(source.neighborhood, 100) : "",
    city: cleanText(source.city, 100),
    state: cleanText(source.state, 16).toUpperCase(),
  };
  const errors: Partial<Record<keyof InvitationAddress, string>> = {};
  if (!isCountry(rawCountry)) errors.country = messages.country;
  if (data.fullName.length < 3 || !data.fullName.includes(" ")) errors.fullName = messages.fullName;
  if (data.street.length < 2) errors.street = messages.street;
  if (data.city.length < 2) errors.city = messages.city;
  if (country === "BR") {
    if (!/^\d{5}-?\d{3}$/.test(rawPostal)) errors.cep = messages.cep;
    if (!data.number) errors.number = messages.number;
    if (data.neighborhood.length < 2) errors.neighborhood = messages.neighborhood;
    if (!BRAZILIAN_STATES.some(state => state === data.state)) errors.state = messages.state;
  } else if (country === "CA") {
    if (!validCanadian) errors.cep = messages.canadianPostalCode;
    if (!Object.hasOwn(CANADIAN_PROVINCES, data.state)) errors.state = messages.province;
  } else {
    if (!/^\d{5}(?:-\d{4})?$/.test(rawPostal)) errors.cep = messages.zipCode;
    if (!Object.hasOwn(US_STATES, data.state)) errors.state = messages.state;
  }
  return Object.keys(errors).length ? { success: false, errors } : { success: true, data };
}
