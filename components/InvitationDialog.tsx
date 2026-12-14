"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useI18n } from "@/components/I18nProvider";
import {
  BRAZILIAN_STATES,
  CANADIAN_PROVINCES,
  US_STATES,
  IRISH_COUNTIES,
  isCountry,
  type Country,
  validateInvitationAddress,
  type InvitationAddress,
} from "@/lib/invitation";

type FormStatus = "idle" | "submitting" | "success" | "error";
type FieldErrors = Partial<Record<keyof InvitationAddress, string>>;

type AddressForm = Omit<InvitationAddress, "country"> & { country: Country | "" };
const INITIAL_FORM: AddressForm = {
  country: "",
  fullName: "",
  cep: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
};

function formatCep(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

export function InvitationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale, t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const lookupVersion = useRef(0);
  const submittingRef = useRef(false);
  const submissionKeyRef = useRef<string | null>(null);
  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "found" | "error">("idle");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  useEffect(() => {
    if (status !== "error" || Object.keys(errors).length === 0) return;
    const validation = validateInvitationAddress(form, locale);
    if (!validation.success) setErrors(validation.errors);
    setMessage(t.form.reviewFields);
    // The locale change is the only trigger: typed values must remain untouched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  const update = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const key = event.target.name as keyof InvitationAddress;
    if (key === "country") {
      const country = isCountry(event.target.value) ? event.target.value : "";
      lookupVersion.current++;
      setForm(current => ({ ...INITIAL_FORM, fullName: current.fullName, country }));
      setErrors({});
      setMessage("");
      setCepStatus("idle");
      setStatus("idle");
      return;
    }
    if (key === "cep") {
      lookupVersion.current++;
      setCepStatus("idle");
    }
    const value = key === "cep" && form.country === "BR" ? formatCep(event.target.value)
      : key === "cep" && (form.country === "CA" || form.country === "IE") ? event.target.value.toUpperCase() : event.target.value;
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    if (status === "error") setStatus("idle");
  };

  const lookupCep = async () => {
    if (form.country !== "BR") return;
    const cep = form.cep.replace(/\D/g, "");
    if (cep.length !== 8) {
      setCepStatus("idle");
      return;
    }
    const version = ++lookupVersion.current;
    setCepStatus("loading");
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(7000) });
      const address = await response.json();
      if (!response.ok || address.erro) throw new Error("CEP não encontrado");
      if (version !== lookupVersion.current) return;
      setForm((current) => current.country !== "BR" || current.cep.replace(/\D/g, "") !== cep ? current : ({
        ...current,
        street: address.logradouro || current.street,
        neighborhood: address.bairro || current.neighborhood,
        city: address.localidade || current.city,
        state: address.uf || current.state,
        complement: current.complement,
      }));
      setCepStatus("found");
    } catch {
      if (version === lookupVersion.current) setCepStatus("error");
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || status === "submitting") return;
    setErrors({});
    setMessage("");
    const formElement = event.currentTarget;
    const company = new FormData(formElement).get("company")?.toString() || "";
    const validation = validateInvitationAddress(form, locale);

    if (!validation.success) {
      setErrors(validation.errors);
      setStatus("error");
      setMessage(t.form.reviewFields);
      const firstInvalidField = Object.keys(validation.errors)[0];
      formElement.querySelector<HTMLElement>(`[name="${firstInvalidField}"]`)?.focus();
      return;
    }

    submittingRef.current = true;
    setStatus("submitting");
    submissionKeyRef.current ||= typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, "0")).join("");

    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept-Language": locale, "Idempotency-Key": submissionKeyRef.current },
        body: JSON.stringify({ ...validation.data, company }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setErrors(result.fields || {});
        if (response.status === 409) submissionKeyRef.current = null;
        throw new Error(result.message || t.form.genericError);
      }
      lookupVersion.current++;
      submissionKeyRef.current = null;
      setStatus("success");
      setForm(INITIAL_FORM);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : t.form.genericError);
    } finally {
      submittingRef.current = false;
    }
  };

  const close = () => {
    if (status === "submitting") return;
    lookupVersion.current++;
    setStatus("idle");
    setErrors({});
    setMessage("");
    setCepStatus("idle");
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="invitation-dialog"
      aria-labelledby="invitation-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === dialogRef.current) close(); }}
    >
      <div className="invitation-sheet">
        <button className="dialog-close" type="button" onClick={close} aria-label={t.form.close}>×</button>
        {status === "success" ? (
          <div className="form-success" role="status">
            <span className="success-mark" aria-hidden="true">BF</span>
            <p className="form-kicker">{t.form.successKicker}</p>
            <h2>{t.form.successTitle}</h2>
            <p>{t.form.successMessage}</p>
            <button className="text-button" type="button" onClick={close}>{t.form.successBack}</button>
          </div>
        ) : (
          <>
            <header className="form-header">
              <p className="form-kicker">BÁRBARA &amp; FELIPE · {t.event.numericDate}</p>
              <h2 id="invitation-title">{t.form.titleLine1}<br /><em>{t.form.titleLine2}</em></h2>
              <p>{t.form.description}</p>
            </header>
            <form className="address-form" onSubmit={submit} noValidate>
              <label className={`form-field ${errors.country ? "has-error" : ""}`}>
                <span>{t.form.countryQuestion}</span>
                <select id="invitation-country" name="country" autoComplete="country" value={form.country}
                  onChange={update} required disabled={status === "submitting"}
                  aria-invalid={Boolean(errors.country)} aria-describedby={errors.country ? "invitation-country-error" : undefined}>
                  <option value="">{t.form.countryPlaceholder}</option>
                  <option value="BR">{t.form.countryBrazil}</option>
                  <option value="CA">{t.form.countryCanada}</option>
                  <option value="US">{t.form.countryUS}</option>
                  <option value="IE">{t.form.countryIreland}</option>
                </select>
                {errors.country && <small id="invitation-country-error">{errors.country}</small>}
              </label>
              <div className="honeypot" aria-hidden="true">
                <label>Empresa<input name="company" tabIndex={-1} autoComplete="off" /></label>
              </div>
              {form.country && <>
              <Field label={t.form.fullName} placeholder={t.form.fullNamePlaceholder} name="fullName" value={form.fullName} error={errors.fullName} onChange={update} autoComplete="name" />
              {form.country === "BR" ? <>
              <div className="form-grid form-grid-cep">
                <Field label={t.form.postalCode} placeholder={t.form.postalCodePlaceholder} name="cep" value={form.cep} error={errors.cep} onChange={update} onBlur={lookupCep} inputMode="numeric" autoComplete="postal-code" />
                <p className={`cep-feedback cep-${cepStatus}`} aria-live="polite">
                  {cepStatus === "loading" && t.form.searchingAddress}
                  {cepStatus === "found" && t.form.addressFound}
                  {cepStatus === "error" && t.form.addressNotFound}
                </p>
              </div>
              <div className="form-grid form-grid-street">
                <Field label={t.form.street} placeholder={t.form.streetPlaceholder} name="street" value={form.street} error={errors.street} onChange={update} autoComplete="address-line1" />
                <Field label={t.form.number} placeholder={t.form.numberPlaceholder} name="number" value={form.number} error={errors.number} onChange={update} autoComplete="address-line2" />
              </div>
              <Field label={t.form.complement} placeholder={t.form.complementPlaceholder} name="complement" value={form.complement} error={errors.complement} onChange={update} autoComplete="address-line3" required={false} />
              <div className="form-grid form-grid-place">
                <Field label={t.form.neighborhood} placeholder={t.form.neighborhoodPlaceholder} name="neighborhood" value={form.neighborhood} error={errors.neighborhood} onChange={update} />
                <Field label={t.form.city} placeholder={t.form.cityPlaceholder} name="city" value={form.city} error={errors.city} onChange={update} autoComplete="address-level2" />
                <label className={`form-field ${errors.state ? "has-error" : ""}`}>
                  <span>{t.form.state}</span>
                  <select
                    id="invitation-state"
                    name="state"
                    value={form.state}
                    onChange={update}
                    autoComplete="address-level1"
                    required
                    aria-invalid={Boolean(errors.state)}
                    aria-describedby={errors.state ? "invitation-state-error" : undefined}
                  >
                    <option value="">{t.form.statePlaceholder}</option>
                    {BRAZILIAN_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                  </select>
                  {errors.state && <small id="invitation-state-error">{errors.state}</small>}
                </label>
              </div>
              </> : form.country === "IE" ? <>
                <Field label={t.form.irishStreet} placeholder={t.form.irishStreetPlaceholder} name="street" value={form.street} error={errors.street} onChange={update} autoComplete="address-line1" />
                <Field label={t.form.irishAddressLine2} placeholder={t.form.irishAddressLine2Placeholder} name="complement" value={form.complement} error={errors.complement} onChange={update} autoComplete="address-line2" required={false} />
                <Field label={t.form.irishTown} name="city" value={form.city} error={errors.city} onChange={update} autoComplete="address-level2" />
                <label className={`form-field ${errors.state ? "has-error" : ""}`}>
                  <span>{t.form.county}</span>
                  <select id="invitation-state" name="state" value={form.state} onChange={update} autoComplete="address-level1" aria-invalid={Boolean(errors.state)} aria-describedby={errors.state ? "invitation-state-error" : undefined}>
                    <option value="">{t.form.countyPlaceholder}</option>
                    {IRISH_COUNTIES.map(county => <option key={county} value={county.toUpperCase()}>{county}</option>)}
                  </select>
                  {errors.state && <small id="invitation-state-error">{errors.state}</small>}
                </label>
                <Field label={t.form.eircode} placeholder="D6W P993" name="cep" value={form.cep} error={errors.cep} onChange={update} autoComplete="postal-code" required={false} />
              </> : <>
                <Field label={t.form.internationalStreet} placeholder={t.form.internationalStreetPlaceholder} name="street" value={form.street} error={errors.street} onChange={update} autoComplete="address-line1" />
                <Field label={t.form.unit} placeholder={t.form.unitPlaceholder} name="complement" value={form.complement} error={errors.complement} onChange={update} autoComplete="address-line2" required={false} />
                <Field label={t.form.city} placeholder={locale === "en" ? "City" : "Cidade"} name="city" value={form.city} error={errors.city} onChange={update} autoComplete="address-level2" />
                <label className={`form-field ${errors.state ? "has-error" : ""}`}>
                  <span>{form.country === "CA" ? t.form.province : t.form.state}</span>
                  <select id="invitation-state" name="state" value={form.state} onChange={update} autoComplete="address-level1" required
                    aria-invalid={Boolean(errors.state)} aria-describedby={errors.state ? "invitation-state-error" : undefined}>
                    <option value="">{form.country === "CA" ? t.form.provincePlaceholder : (locale === "en" ? "Select state" : "Selecione o estado")}</option>
                    {Object.entries(form.country === "CA" ? CANADIAN_PROVINCES : US_STATES).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
                  </select>
                  {errors.state && <small id="invitation-state-error">{errors.state}</small>}
                </label>
                <Field label={form.country === "CA" ? t.form.canadianPostalCode : t.form.zipCode} placeholder={form.country === "CA" ? "K1A 0B1" : "02108-1234"} name="cep" value={form.cep} error={errors.cep} onChange={update} autoComplete="postal-code" />
              </>}
              {status === "error" && <p className="form-error" role="alert">{message}</p>}
              <button className="submit-address" type="submit" disabled={status === "submitting"} aria-busy={status === "submitting"}>
                <span>{status === "submitting" ? t.form.submitting : t.form.submit}</span>
                <span className="button-rule" aria-hidden="true" />
              </button>
              </>}
              <p className="form-disclaimer">{t.form.disclaimer}</p>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}

type FieldProps = {
  label: string;
  placeholder?: string;
  name: keyof InvitationAddress;
  value: string;
  error?: string;
  required?: boolean;
  inputMode?: "numeric";
  autoComplete?: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
};

function Field({ label, name, value, error, required = true, placeholder, ...inputProps }: FieldProps) {
  const fieldId = `invitation-${name}`;
  const errorId = `${fieldId}-error`;
  return (
    <label className={`form-field ${error ? "has-error" : ""}`}>
      <span>{label}</span>
      <input
        id={fieldId}
        name={name}
        value={value}
        placeholder={placeholder}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        {...inputProps}
      />
      {error && <small id={errorId}>{error}</small>}
    </label>
  );
}
