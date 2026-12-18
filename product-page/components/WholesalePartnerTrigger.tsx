'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';

const WholesalePartnerModal = dynamic(() => import('./WholesalePartnerModal'), { ssr: false });

export default function WholesalePartnerTrigger() {
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return <>
    <button className="cm-cta" type="button" aria-haspopup="dialog" aria-expanded={opened}
      onClick={() => { setLoaded(true); setOpened(true); }}>Стати партнером</button>
    {loaded && <WholesalePartnerModal isOpen={opened} onClose={() => setOpened(false)} />}
  </>;
}
