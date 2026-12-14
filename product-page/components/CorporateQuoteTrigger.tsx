'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';

const CorporateQuoteModal = dynamic(() => import('./CorporateQuoteModal'), { ssr: false });

export default function CorporateQuoteTrigger() {
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return <>
    <button className="cm-cta" type="button" aria-haspopup="dialog" aria-expanded={opened}
      onClick={() => { setLoaded(true); setOpened(true); }}>Замовити прорахунок</button>
    {loaded && <CorporateQuoteModal isOpen={opened} onClose={() => setOpened(false)} />}
  </>;
}
