'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import PhoneInput from '@/components/PhoneInput';
import { createCredential } from '@/lib/corporate/client';
import { wholesaleSchema } from '@/lib/wholesale/validation';
import { activeWholesaleFields, ONLINE_CHANNELS, SALES_TYPES, WHOLESALE_CONTACT_METHODS, WHOLESALE_MARKETS,
  type WholesaleFieldErrors, type WholesaleFormInput, type WholesaleResponse, type WholesaleSubmission } from '@/lib/wholesale/types';
import '@/app/corporate/corporate-quote.css';
import '@/app/wholesale/wholesale-form.css';

const INITIAL: WholesaleFormInput = {
  customerName: '', customerPhone: '', company: '', contactMethod: 'whatsapp', salesTypes: [], onlineChannels: [], onlineLinks: '',
  offlineStoreName: '', offlineLocation: '', market: 'ukraine', countries: '', monthlySales: '', undecided: false, comment: '',
};
function revealControl(container: HTMLElement | null, target: HTMLElement) {
  if (!container?.contains(target)) return;
  const bounds = container.getBoundingClientRect(), control = target.getBoundingClientRect();
  if (control.top < bounds.top + 12) container.scrollTop -= bounds.top + 12 - control.top;
  else if (control.bottom > bounds.bottom - 12) container.scrollTop += control.bottom - bounds.bottom + 12;
}

export default function WholesalePartnerModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [form, setForm] = useState<WholesaleFormInput>(INITIAL);
  const [errors, setErrors] = useState<WholesaleFieldErrors>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [retryable, setRetryable] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [website, setWebsite] = useState('');
  const panel = useRef<HTMLElement>(null), overlay = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null), previousFocus = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose), busy = useRef(false), success = useRef(false), startedAt = useRef(Date.now());
  const attempt = useRef<WholesaleSubmission | null>(null);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    if (success.current) {
      success.current = false; setSubmitted(false); setForm(INITIAL); setErrors({}); setError(''); setWebsite('');
      setFrozen(false); setRetryable(true); attempt.current = null;
    }
    startedAt.current = Date.now();
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const oldOverflow = document.body.style.overflow;
    const oldInert = Array.from(document.body.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== overlay.current)
      .map(element => ({ element, inert: element.inert }));
    oldInert.forEach(({ element }) => { element.inert = true; });
    document.body.style.overflow = 'hidden';
    const focusFrame = requestAnimationFrame(() => closeButton.current?.focus());
    const viewport = window.visualViewport; let viewportFrame = 0;
    const updateViewport = () => {
      cancelAnimationFrame(viewportFrame);
      viewportFrame = requestAnimationFrame(() => {
        panel.current?.style.setProperty('--corporate-viewport-height', `${viewport?.height ?? innerHeight}px`);
        panel.current?.style.setProperty('--corporate-viewport-top', `${viewport?.offsetTop ?? 0}px`);
        if (document.activeElement instanceof HTMLElement) revealControl(content.current, document.activeElement);
      });
    };
    updateViewport(); viewport?.addEventListener('resize', updateViewport); viewport?.addEventListener('scroll', updateViewport);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== 'Tab' || !panel.current) return;
      const controls = Array.from(panel.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled):not([tabindex="-1"]), select:not(:disabled), textarea:not(:disabled)'))
        .filter(element => element.offsetParent !== null && !element.closest('[inert]'));
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', keydown);
    return () => {
      cancelAnimationFrame(focusFrame); cancelAnimationFrame(viewportFrame);
      viewport?.removeEventListener('resize', updateViewport); viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('keydown', keydown);
      oldInert.forEach(({ element, inert }) => { element.inert = inert; });
      document.body.style.overflow = oldOverflow; previousFocus.current?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const update = <K extends keyof WholesaleFormInput>(key: K, value: WholesaleFormInput[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: undefined,
      ...(key === 'salesTypes' ? { onlineChannels: undefined, offlineStoreName: undefined, offlineLocation: undefined, onlineLinks: undefined } : {}),
      ...(key === 'market' ? { countries: undefined } : {}), ...(key === 'undecided' ? { monthlySales: undefined } : {}),
    }));
  };
  const fieldError = (key: keyof WholesaleFieldErrors) => errors[key]
    ? <span className="corporate-field-error" id={`wholesale-error-${key}`}>{errors[key]}</span> : null;
  const attributes = (key: keyof WholesaleFieldErrors) => ({ 'aria-invalid': Boolean(errors[key]),
    'aria-describedby': errors[key] ? `wholesale-error-${key}` : undefined });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy.current || !retryable) return;
    if (!frozen) {
      const parsed = wholesaleSchema.safeParse(form);
      if (!parsed.success) {
        const next: WholesaleFieldErrors = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0] as keyof WholesaleFieldErrors;
          if (key && !next[key]) next[key] = /^[А-ЯІЇЄҐа-яіїєґ]/u.test(issue.message) ? issue.message : 'Перевірте значення поля.';
        }
        setErrors(next);
        const first = Object.keys(next)[0]; panel.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); return;
      }
    }
    busy.current = true; setSubmitting(true); setError(''); setErrors({});
    try {
      if (!attempt.current) attempt.current = { credential: createCredential(), input: activeWholesaleFields(form) as WholesaleFormInput, website, startedAt: startedAt.current };
      const response = await fetch('/api/wholesale/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(attempt.current) });
      const result = await response.json() as WholesaleResponse;
      if (typeof result?.ok !== 'boolean') throw new Error('WHOLESALE_RESPONSE_UNAVAILABLE');
      if (result.ok) { success.current = true; setSubmitted(true); }
      else {
        setError(result.message); setErrors(result.fieldErrors ?? {}); setFrozen(Boolean(result.saved)); setRetryable(result.retryable !== false);
        if (!result.saved) attempt.current = null;
      }
    } catch {
      // Keep the same capability and data when a response is lost; a retry cannot post a second notification.
      setFrozen(true); setError('Не вдалося підтвердити надсилання. Ваші дані збережені у формі. Спробуйте ще раз.');
    } finally { busy.current = false; setSubmitting(false); }
  };
  const online = form.salesTypes.includes('online'), offline = form.salesTypes.includes('offline');

  return createPortal(<div ref={overlay} className={`cm-quote-overlay corporate-quote-overlay${isOpen ? ' cm-quote-overlay--open' : ''}`}
    aria-hidden={!isOpen} {...(!isOpen ? { inert: '' } : {})} onClick={event => { if (event.target === overlay.current) onClose(); }}>
    <section ref={panel} className="cm-quote-panel corporate-quote-panel wholesale-quote-panel" role="dialog" aria-modal="true" aria-labelledby="wholesale-partner-title">
      <header className="cm-quote-header"><h2 id="wholesale-partner-title">Стати партнером</h2>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Закрити форму"><X size={22} aria-hidden="true" /></button></header>
      {submitted ? <>
        <div className="cm-quote-content"><div className="cm-quote-intro corporate-success" role="status">
          <h3>Дякуємо за заявку!</h3><p>Наш менеджер зв’яжеться з вами обраним способом для обговорення умов гуртової співпраці.</p>
        </div></div><footer className="cm-quote-submit"><button type="button" onClick={onClose}>Закрити</button></footer>
      </> : <form className="cm-quote-form" onSubmit={submit} noValidate>
        <div ref={content} className="cm-quote-content" onFocusCapture={event => {
          if (event.target instanceof HTMLElement) requestAnimationFrame(() => revealControl(content.current, event.target as HTMLElement));
        }}>
          <fieldset disabled={submitting || frozen} className="cm-quote-fields corporate-quote-fields">
            <label className="cm-quote-field"><span>Ваше ім’я</span><input name="customerName" required autoComplete="name" maxLength={120}
              placeholder="Введіть ім’я" value={form.customerName} {...attributes('customerName')} onChange={e => update('customerName', e.target.value)} />{fieldError('customerName')}</label>
            <label className="cm-quote-field"><span>Номер телефону</span><PhoneInput name="customerPhone" required value={form.customerPhone}
              className="cm-quote-phone" aria-label="Номер телефону" {...attributes('customerPhone')} onChange={value => update('customerPhone', value)} />{fieldError('customerPhone')}</label>
            <label className="cm-quote-field"><span>Назва компанії / магазину</span><input name="company" required autoComplete="organization" maxLength={160}
              placeholder="Вкажіть назву" value={form.company} {...attributes('company')} onChange={e => update('company', e.target.value)} />{fieldError('company')}</label>
            <label className="cm-quote-field cm-quote-field--select"><span>Як бажаєте отримати інформацію?</span>
              <select name="contactMethod" value={form.contactMethod} {...attributes('contactMethod')} onChange={e => update('contactMethod', e.target.value as WholesaleFormInput['contactMethod'])}>
                {WHOLESALE_CONTACT_METHODS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select><ChevronDown size={18} aria-hidden="true" />{fieldError('contactMethod')}</label>
            <div className="cm-quote-field"><span id="wholesale-sales-label">Де ви здійснюєте продажі?</span>
              <div role="group" aria-labelledby="wholesale-sales-label" {...attributes('salesTypes')}>
                {SALES_TYPES.map(option => <label key={option.value} className="cm-quote-check"><input type="checkbox" name="salesTypes"
                  checked={form.salesTypes.includes(option.value)} onChange={() => update('salesTypes', form.salesTypes.includes(option.value)
                    ? form.salesTypes.filter(value => value !== option.value) : [...form.salesTypes, option.value])} /><span>{option.label}</span></label>)}
              </div>{fieldError('salesTypes')}</div>
            {online && <>
              <div className="cm-quote-field"><span id="wholesale-channels-label">Які канали продажів ви використовуєте?</span>
                <div role="group" aria-labelledby="wholesale-channels-label" {...attributes('onlineChannels')}>
                  {ONLINE_CHANNELS.map(option => <label key={option.value} className="cm-quote-check"><input type="checkbox" name="onlineChannels"
                    checked={form.onlineChannels.includes(option.value)} onChange={() => update('onlineChannels', form.onlineChannels.includes(option.value)
                      ? form.onlineChannels.filter(value => value !== option.value) : [...form.onlineChannels, option.value])} /><span>{option.label}</span></label>)}
                </div>{fieldError('onlineChannels')}</div>
              <label className="cm-quote-field"><span>Посилання на ваш сайт, соціальні мережі або маркетплейси</span>
                <textarea name="onlineLinks" rows={3} maxLength={1000} placeholder="Вкажіть посилання" value={form.onlineLinks}
                  {...attributes('onlineLinks')} onChange={e => update('onlineLinks', e.target.value)} />
                <small className="corporate-hint">Необов’язково. Кожне посилання можна вказати з нового рядка.</small>{fieldError('onlineLinks')}</label>
            </>}
            {offline && <>
              <label className="cm-quote-field"><span>Назва магазину</span><input name="offlineStoreName" required maxLength={160} placeholder="Вкажіть назву магазину"
                value={form.offlineStoreName} {...attributes('offlineStoreName')} onChange={e => update('offlineStoreName', e.target.value)} />{fieldError('offlineStoreName')}</label>
              <label className="cm-quote-field"><span>Місцезнаходження магазину</span><input name="offlineLocation" required maxLength={240} placeholder="Вкажіть місто та адресу"
                value={form.offlineLocation} {...attributes('offlineLocation')} onChange={e => update('offlineLocation', e.target.value)} />{fieldError('offlineLocation')}</label>
            </>}
            <label className="cm-quote-field cm-quote-field--select"><span>На якому ринку ви працюєте?</span>
              <select name="market" value={form.market} {...attributes('market')} onChange={e => update('market', e.target.value as WholesaleFormInput['market'])}>
                {WHOLESALE_MARKETS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select><ChevronDown size={18} aria-hidden="true" />{fieldError('market')}</label>
            {form.market !== 'ukraine' && <label className="cm-quote-field"><span>Вкажіть країни, у яких працюєте</span>
              <input name="countries" required maxLength={240} value={form.countries} {...attributes('countries')} onChange={e => update('countries', e.target.value)} />{fieldError('countries')}</label>}
            <div className="cm-quote-field"><label><span className="wholesale-quantity-label">Орієнтовна кількість продажів автокейсів на місяць</span>
              <input name="monthlySales" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={16} required={!form.undecided} disabled={form.undecided}
                placeholder="Вкажіть кількість" value={form.monthlySales} {...attributes('monthlySales')}
                onChange={e => { if (/^\d*$/.test(e.target.value)) update('monthlySales', e.target.value); }} /></label>{fieldError('monthlySales')}
              <label className="cm-quote-check"><input type="checkbox" name="undecided" checked={form.undecided} onChange={e => update('undecided', e.target.checked)} /><span>Поки не визначились</span></label>
            </div>
            <label className="cm-quote-field"><span>Коментар до заявки (необов’язково)</span><textarea name="comment" rows={3} maxLength={1000}
              placeholder="Додаткова інформація" value={form.comment} {...attributes('comment')} onChange={e => update('comment', e.target.value)} />{fieldError('comment')}</label>
          </fieldset>
          <div className="corporate-honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} /></label></div>
          {error && <div className="cm-quote-error" role="alert">{error}</div>}
        </div>
        <footer className="cm-quote-submit"><button type="submit" disabled={submitting || !retryable}>{submitting ? 'Надсилаємо…' : 'Відправити дані'}</button></footer>
      </form>}
    </section>
  </div>, document.body);
}
