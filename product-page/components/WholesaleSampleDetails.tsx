'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SimpleModal } from '@/components/LazyModals';

function SampleContent({ returnFocus }: { returnFocus: () => void }) {
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = content.current?.closest('[role="dialog"]');
    const portal = dialog?.closest('.wholesale-sample-modal');
    if (!(dialog instanceof HTMLElement) || !(portal instanceof HTMLElement)) return;
    const backgrounds = Array.from(document.body.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== portal)
      .map(element => ({ element, inert: element.inert }));
    backgrounds.forEach(({ element }) => { element.inert = true; });
    const scrollArea = content.current?.parentElement;
    if (scrollArea) scrollArea.tabIndex = 0;
    const close = dialog.querySelector<HTMLButtonElement>('button');
    close?.focus({ preventScroll: true });
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, [tabindex="0"]'));
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus({ preventScroll: true }); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus({ preventScroll: true }); }
    };
    dialog.addEventListener('keydown', trapTab);
    return () => {
      dialog.removeEventListener('keydown', trapTab);
      backgrounds.forEach(({ element, inert }) => { element.inert = inert; });
      returnFocus();
    };
  }, [returnFocus]);

  return (
    <div ref={content} className="wholesale-sample-content">
      <p>Перед початком гуртової співпраці ви можете замовити один автокейс за роздрібною ціною, щоб особисто оцінити його якість, матеріали та функціональність.</p>
      <p>При оформленні першого гуртового замовлення від 5 одиниць ми компенсуємо різницю між роздрібною та гуртовою вартістю тестового зразка, зарахувавши її в оплату вашого замовлення.</p>
      <section aria-labelledby="wholesale-sample-example-title">
        <h3 id="wholesale-sample-example-title">Приклад розрахунку</h3>
        <dl className="wholesale-sample-example">
          <div><dt>Роздрібна ціна зразка</dt><dd>2 000 грн</dd></div>
          <div><dt>Гуртова ціна зразка</dt><dd>1 500 грн</dd></div>
          <div className="wholesale-sample-total"><dt>Зарахування в перше гуртове замовлення</dt><dd>500 грн</dd></div>
        </dl>
      </section>
      <p>Таким чином, після початку гуртової співпраці тестовий зразок також обійдеться вам за гуртовою ціною.</p>
      <section aria-labelledby="wholesale-repeat-orders-title">
        <h3 id="wholesale-repeat-orders-title">Умови повторних замовлень</h3>
        <p>Після оформлення першого гуртового замовлення від 5 одиниць за вами зберігаються гуртові ціни без обмежень щодо мінімальної кількості товару. Надалі ви можете замовляти навіть один автокейс за гуртовою ціною.</p>
      </section>
    </div>
  );
}

export default function WholesaleSampleDetails() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(() => trigger.current?.focus({ preventScroll: true }));

  return (
    <>
      <button ref={trigger} type="button" className="wholesale-sample-link" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>детальніше</button>
      {open && createPortal(
        <div className="wholesale-sample-modal">
          <SimpleModal title="Замовлення тестового зразка" onClose={() => setOpen(false)}>
            <SampleContent returnFocus={restoreFocus.current} />
          </SimpleModal>
        </div>,
        document.body,
      )}
    </>
  );
}
