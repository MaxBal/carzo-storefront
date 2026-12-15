'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, FileUp, Paperclip, X } from 'lucide-react';
import { uk } from 'date-fns/locale';
import PhoneInput from '@/components/PhoneInput';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { corporateSchema, kyivToday } from '@/lib/corporate/validation';
import { checkClientLogo, corporatePost, createCredential, describeLogo, uploadCorporateLogo } from '@/lib/corporate/client';
import { CORPORATE_CONTACT_METHODS, CORPORATE_DESIGNS, CORPORATE_SIZES, LOGO_ACCEPT,
  toggleCorporateDesign, toggleCorporateSize, type CorporateFormInput, type LogoDescriptor,
  type RequestCredential } from '@/lib/corporate/types';
import '@/app/corporate/corporate-quote.css';

const INITIAL: CorporateFormInput = { customerName: '', customerPhone: '', company: '', contactMethod: 'whatsapp',
  quantity: '', sizes: [], designs: ['undecided'], desiredDate: '', comment: '' };
type FieldErrors = Partial<Record<keyof CorporateFormInput | 'logo', string>>;
type Attempt = { credential: RequestCredential; input: CorporateFormInput; logo: LogoDescriptor | null; file: File | null; stage: 'prepare' | 'submit' };

function dateObject(value: string) { const [year, month, day] = value.split('-').map(Number); return new Date(year, month - 1, day); }
function isoDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function revealControl(container: HTMLElement | null, target: HTMLElement) {
  if (!container?.contains(target)) return; // Calendar content is portalled, not part of the form scroll area.
  const bounds = container.getBoundingClientRect(), control = target.getBoundingClientRect();
  if (control.top < bounds.top + 12) container.scrollTop -= bounds.top + 12 - control.top;
  else if (control.bottom > bounds.bottom - 12) container.scrollTop += control.bottom - bounds.bottom + 12;
}

function Accordion({ id, title, subtitle, open, onToggle, children }: {
  id: string; title: string; subtitle: string; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return <div className={`cm-quote-accordion${open ? ' cm-quote-accordion--open' : ''}`}>
    <button id={`${id}-trigger`} type="button" className="cm-quote-accordion-trigger" aria-expanded={open}
      aria-controls={`${id}-content`} onClick={onToggle}>
      <span className="cm-quote-accordion-copy"><strong>{title}</strong><span>{subtitle}</span></span>
      <span className="cm-quote-disclosure" aria-hidden="true"><ChevronDown size={19} /></span>
    </button>
    <div id={`${id}-content`} className="cm-quote-accordion-content" role="region" aria-labelledby={`${id}-trigger`} aria-hidden={!open}
      {...(!open ? { inert: '' } : {})}>
      <div className="cm-quote-accordion-content-inner">{children}</div>
    </div>
  </div>;
}

export default function CorporateQuoteModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [form, setForm] = useState<CorporateFormInput>(INITIAL);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [designsOpen, setDesignsOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [readingLogo, setReadingLogo] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [retryable, setRetryable] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [website, setWebsite] = useState('');
  const panel = useRef<HTMLElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const calendarRef = useRef(calendarOpen);
  const successRef = useRef(false);
  const busy = useRef(false);
  const startedAt = useRef(Date.now());
  const attempt = useRef<Attempt | null>(null);
  const fileSelection = useRef(0);
  const readingLogoRef = useRef(false);
  closeRef.current = onClose;
  calendarRef.current = calendarOpen;

  useEffect(() => {
    if (!isOpen) return;
    if (successRef.current) {
      successRef.current = false; setSubmitted(false); setForm(INITIAL); setLogo(null); setErrors({}); setError('');
      setFrozen(false); setRetryable(true); setSizesOpen(false); setDesignsOpen(false); attempt.current = null;
    }
    startedAt.current = Date.now();
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const oldOverflow = document.body.style.overflow;
    const oldInert = Array.from(document.body.children).filter((element): element is HTMLElement => element instanceof HTMLElement && element !== overlay.current)
      .map(element => ({ element, inert: element.inert }));
    oldInert.forEach(({ element }) => { element.inert = true; });
    document.body.style.overflow = 'hidden';
    const focusFrame = requestAnimationFrame(() => closeButton.current?.focus());
    const viewport = window.visualViewport;
    let viewportFrame = 0;
    const updateViewport = () => {
      cancelAnimationFrame(viewportFrame);
      viewportFrame = requestAnimationFrame(() => {
        panel.current?.style.setProperty('--corporate-viewport-height', `${viewport?.height ?? window.innerHeight}px`);
        panel.current?.style.setProperty('--corporate-viewport-top', `${viewport?.offsetTop ?? 0}px`);
        if (document.activeElement instanceof HTMLElement) revealControl(content.current, document.activeElement);
      });
    };
    updateViewport(); viewport?.addEventListener('resize', updateViewport); viewport?.addEventListener('scroll', updateViewport);
    const keydown = (event: KeyboardEvent) => {
      if (calendarRef.current) return;
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== 'Tab' || !panel.current) return;
      const elements = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([tabindex="-1"]), select:not(:disabled), textarea:not(:disabled)'))
        .filter(element => element.offsetParent !== null && !element.closest('[inert]'));
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', keydown);
    return () => {
      cancelAnimationFrame(focusFrame); cancelAnimationFrame(viewportFrame);
      viewport?.removeEventListener('resize', updateViewport); viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('keydown', keydown);
      oldInert.forEach(({ element, inert }) => { element.inert = inert; });
      document.body.style.overflow = oldOverflow;
      previousFocus.current?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const update = <K extends keyof CorporateFormInput>(key: K, value: CorporateFormInput[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: undefined }));
  };
  const fieldError = (key: keyof FieldErrors) => errors[key] ? <span className="corporate-field-error" id={`corporate-error-${key}`}>{errors[key]}</span> : null;
  const chooseFile = async (file?: File) => {
    if (!file || frozen || busy.current) return;
    const selection = ++fileSelection.current;
    readingLogoRef.current = true; setReadingLogo(true);
    const message = await checkClientLogo(file).catch(() => 'Не вдалося прочитати файл. Оберіть його ще раз.');
    if (selection !== fileSelection.current) return;
    readingLogoRef.current = false; setReadingLogo(false);
    setErrors(current => ({ ...current, logo: message ?? undefined }));
    if (!message) setLogo(file);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy.current || !retryable) return;
    if (readingLogoRef.current) { setError('Зачекайте завершення перевірки логотипа.'); return; }
    const parsed = corporateSchema().safeParse(form);
    if (!frozen && (!parsed.success || errors.logo)) {
      const next: FieldErrors = { logo: errors.logo };
      if (!parsed.success) for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof CorporateFormInput;
        next[key] = issue.message.startsWith('Invalid') || issue.message.startsWith('Expected') ? 'Перевірте значення поля.' : issue.message;
      }
      setErrors(next);
      const first = Object.keys(next).find(key => next[key as keyof FieldErrors]);
      panel.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    busy.current = true; setSubmitting(true); setError(''); setErrors({});
    try {
      if (!attempt.current) attempt.current = { credential: createCredential(), input: form, logo: logo ? await describeLogo(logo) : null, file: logo, stage: 'prepare' };
      const current = attempt.current;
      if (current.stage === 'prepare') {
        const prepared = await corporatePost('prepare', { credential: current.credential, input: current.input, logo: current.logo, website, startedAt: startedAt.current });
        if (!prepared.ok) {
          setError(prepared.message); setErrors(prepared.fieldErrors ?? {});
          setFrozen(Boolean(prepared.saved)); setRetryable(prepared.retryable !== false);
          if (!prepared.saved) attempt.current = null;
          return;
        }
        if (prepared.stage === 'delivered') { successRef.current = true; setSubmitted(true); return; }
        if (prepared.stage === 'upload' && current.file && prepared.uploadUrl) await uploadCorporateLogo(prepared.uploadUrl, current.file);
        current.stage = 'submit'; setFrozen(true);
      }
      const result = await corporatePost('submit', { credential: current.credential });
      if (result.ok && result.stage === 'delivered') { successRef.current = true; setSubmitted(true); }
      else if (!result.ok) {
        setError(result.message); setErrors(result.fieldErrors ?? {}); setRetryable(result.retryable !== false);
        if (!result.saved) { attempt.current = null; setFrozen(false); }
      } else setError('Надсилання ще триває. Спробуйте повторити запит трохи пізніше.');
    } catch {
      if (attempt.current?.stage === 'prepare') attempt.current = null;
      setError('Не вдалося підтвердити надсилання. Ваші дані збережені у формі. Спробуйте ще раз.');
    } finally { busy.current = false; setSubmitting(false); }
  };
  const today = dateObject(kyivToday());
  const sizeSubtitle = form.sizes.length === 4 ? 'Цікавлять усі розміри' : CORPORATE_SIZES.filter(item => form.sizes.includes(item.value)).map(item => item.short).join(', ') || 'Оберіть один або декілька розмірів';
  const designSubtitle = CORPORATE_DESIGNS.filter(item => form.designs.includes(item.value)).map(item => item.short).join(', ') || 'Оберіть один або декілька дизайнів';

  return createPortal(<div ref={overlay} className={`cm-quote-overlay corporate-quote-overlay${isOpen ? ' cm-quote-overlay--open' : ''}`}
    aria-hidden={!isOpen} {...(!isOpen ? { inert: '' } : {})} onClick={event => { if (event.target === overlay.current) onClose(); }}>
    <section ref={panel} className="cm-quote-panel corporate-quote-panel" role="dialog" aria-modal="true" aria-labelledby="corporate-quote-title">
      <header className="cm-quote-header"><h2 id="corporate-quote-title">Корпоративне замовлення</h2>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Закрити форму"><X size={22} aria-hidden="true" /></button></header>
      {submitted ? <>
        <div className="cm-quote-content"><div className="cm-quote-intro corporate-success" role="status">
          <h3>Дякуємо! Вашу заявку отримано.</h3>
          <p>Ми зв’яжемося з вами обраним способом для уточнення деталей та прорахунку вартості замовлення.</p>
        </div></div>
        <footer className="cm-quote-submit"><button type="button" onClick={onClose}>Закрити</button></footer>
      </> : <form className="cm-quote-form" onSubmit={submit} noValidate>
        <div ref={content} className="cm-quote-content" onFocusCapture={event => { if (event.target instanceof HTMLElement) requestAnimationFrame(() => revealControl(content.current, event.target as HTMLElement)); }}>
          <fieldset disabled={submitting || frozen} className="cm-quote-fields corporate-quote-fields">
            <label className="cm-quote-field"><span className="sr-only">Ваше ім’я</span>
              <input name="customerName" required maxLength={120} autoComplete="name" placeholder="Ваше ім’я" value={form.customerName}
                aria-invalid={Boolean(errors.customerName)} aria-describedby={errors.customerName ? 'corporate-error-customerName' : undefined} onChange={event => update('customerName', event.target.value)} />{fieldError('customerName')}</label>
            <label className="cm-quote-field"><span className="sr-only">Номер телефону</span>
              <PhoneInput name="customerPhone" required value={form.customerPhone} className="cm-quote-phone" aria-label="Номер телефону"
                aria-invalid={Boolean(errors.customerPhone)} aria-describedby={errors.customerPhone ? 'corporate-error-customerPhone' : undefined} onChange={value => update('customerPhone', value)} />{fieldError('customerPhone')}</label>
            <label className="cm-quote-field"><span className="sr-only">Назва компанії</span>
              <input name="company" maxLength={160} autoComplete="organization" placeholder="Назва компанії" value={form.company} onChange={event => update('company', event.target.value)} />{fieldError('company')}</label>
            <label className="cm-quote-field cm-quote-field--select"><span>Як ви бажаєте отримати інформацію?</span>
              <select name="contactMethod" value={form.contactMethod} onChange={event => update('contactMethod', event.target.value as CorporateFormInput['contactMethod'])}>
                {CORPORATE_CONTACT_METHODS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select><ChevronDown size={18} aria-hidden="true" />{fieldError('contactMethod')}</label>
            <label className="cm-quote-field corporate-quantity"><span>Яка орієнтовна кількість автокейсів?</span>
              <span className="corporate-quantity-control">
              <input name="quantity" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={16} placeholder="Вкажіть кількість" value={form.quantity}
                aria-invalid={Boolean(errors.quantity)} onChange={event => { if (/^\d*$/.test(event.target.value)) update('quantity', event.target.value); }} />
              <i aria-hidden="true">шт.</i></span>{fieldError('quantity')}</label>
            <Accordion id="corporate-sizes" title="Які розміри вас цікавлять?" subtitle={sizeSubtitle} open={sizesOpen} onToggle={() => setSizesOpen(value => !value)}>
              {CORPORATE_SIZES.map(option => <label key={option.value} className="cm-quote-check"><input type="checkbox" checked={form.sizes.includes(option.value)} tabIndex={sizesOpen ? 0 : -1}
                onChange={() => update('sizes', toggleCorporateSize(form.sizes, option.value))} /><span>{option.label}</span></label>)}
              <label className="cm-quote-check cm-quote-check--section"><input type="checkbox" checked={form.sizes.length === 4} tabIndex={sizesOpen ? 0 : -1}
                onChange={() => update('sizes', toggleCorporateSize(form.sizes, 'all'))} /><span>Цікавлять усі розміри</span></label>
            </Accordion>
            <Accordion id="corporate-designs" title="Які дизайни вас цікавлять?" subtitle={designSubtitle} open={designsOpen} onToggle={() => setDesignsOpen(value => !value)}>
              {CORPORATE_DESIGNS.map(option => <label key={option.value} className={`cm-quote-check${option.value === 'undecided' ? ' cm-quote-check--section' : ''}`}>
                <input type="checkbox" checked={form.designs.includes(option.value)} tabIndex={designsOpen ? 0 : -1} onChange={() => update('designs', toggleCorporateDesign(form.designs, option.value))} /><span>{option.label}</span>
              </label>)}
            </Accordion>
            <div className="cm-quote-field"><span id="corporate-logo-label">Логотип вашої компанії</span>
              <div className={`corporate-upload${dragging ? ' corporate-upload--dragging' : ''}`} onDragOver={event => { event.preventDefault(); if (!frozen) setDragging(true); }} onDragLeave={() => setDragging(false)}
                onDrop={event => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files.length > 1) setErrors(current => ({ ...current, logo: 'Оберіть один файл логотипа.' })); else void chooseFile(event.dataTransfer.files[0]); }}>
                <input ref={fileInput} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-labelledby="corporate-logo-label" onChange={event => { void chooseFile(event.target.files?.[0]); event.target.value = ''; }} />
                <button type="button" className="corporate-upload-choose" onClick={() => fileInput.current?.click()}><FileUp aria-hidden="true" size={24} />
                  <strong>{logo ? 'Замінити логотип' : 'Додати логотип компанії'}</strong><span>PNG, JPG, SVG, PDF · до 10 МБ</span><span>Необов’язково</span></button>
                {logo && <div className="corporate-upload-file"><Paperclip size={18} aria-hidden="true" /><span><strong>{logo.name}</strong>
                  <small>{new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(logo.size / (logo.size >= 1048576 ? 1048576 : 1024))} {logo.size >= 1048576 ? 'МБ' : 'КБ'}</small></span>
                  <button type="button" aria-label="Видалити логотип" onClick={() => { fileSelection.current++; readingLogoRef.current = false; setReadingLogo(false); setLogo(null); setErrors(current => ({ ...current, logo: undefined })); }}><X size={18} /></button></div>}
              </div>{fieldError('logo')}</div>
            <div className="cm-quote-field"><span id="corporate-date-label">До якої дати бажаєте отримати замовлення?</span>
              <div className="corporate-date-field"><Popover open={calendarOpen} onOpenChange={setCalendarOpen} modal>
                <PopoverTrigger asChild><button type="button" className="corporate-date-trigger" aria-labelledby="corporate-date-label" aria-describedby="corporate-date-hint">
                  <CalendarDays size={19} aria-hidden="true" /><span className={form.desiredDate ? '' : 'corporate-placeholder'}>{form.desiredDate ? form.desiredDate.split('-').reverse().join('.') : 'Оберіть бажану дату'}</span>
                </button></PopoverTrigger>
                <PopoverContent className="corporate-calendar-popover p-0" align="start" sideOffset={6}>
                  <Calendar mode="single" locale={uk} selected={form.desiredDate ? dateObject(form.desiredDate) : undefined} defaultMonth={form.desiredDate ? dateObject(form.desiredDate) : today}
                    fromDate={today} disabled={{ before: today }} initialFocus labels={{ labelPrevious: () => 'Попередній місяць', labelNext: () => 'Наступний місяць' }}
                    onSelect={date => { if (date) { update('desiredDate', isoDate(date)); setCalendarOpen(false); } }} />
                </PopoverContent>
              </Popover>{form.desiredDate && <button type="button" className="corporate-date-clear" aria-label="Очистити дату" onClick={() => update('desiredDate', '')}><X size={18} /></button>}</div>
              <small id="corporate-date-hint" className="corporate-hint">Орієнтовна дата отримання замовлення</small>{fieldError('desiredDate')}</div>
            <label className="cm-quote-field"><span className="sr-only">Коментар до замовлення</span>
              <textarea name="comment" rows={3} maxLength={1000} placeholder="Коментар до замовлення (необов’язково)" value={form.comment} onChange={event => update('comment', event.target.value)} />{fieldError('comment')}</label>
          </fieldset>
          <div className="corporate-honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} /></label></div>
          {error && <div className="cm-quote-error" role="alert">{error}</div>}
        </div>
        <footer className="cm-quote-submit"><button type="submit" disabled={submitting || readingLogo || !retryable}>{submitting ? 'Надсилаємо…' : 'Відправити дані'}</button></footer>
      </form>}
    </section>
  </div>, document.body);
}
