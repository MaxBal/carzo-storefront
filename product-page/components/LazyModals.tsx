'use client';

import dynamic from 'next/dynamic';

// Render these only when requested, so closed dialogs do not enter the initial bundle.
export const BenefitModal = dynamic(() => import('./BenefitModal'), { ssr: false });
export const InfoModal = dynamic(() => import('./InfoModal'), { ssr: false });
export const LogoModal = dynamic(() => import('./LogoModal'), { ssr: false });
export const VideoModal = dynamic(() => import('./VideoModal'), { ssr: false });
export const SimpleModal = dynamic(() => import('./SimpleModal'), { ssr: false });
export const B2BModalContent = dynamic(() => import('./SimpleModal').then(module => module.B2BModalContent), { ssr: false });
export const BlogModalContent = dynamic(() => import('./SimpleModal').then(module => module.BlogModalContent), { ssr: false });
export const DesignVariantsModal = dynamic(() => import('./DesignVariantsModal'), { ssr: false });
export const CarMatQuoteModal = dynamic(() => import('./CarMatQuoteModal'), { ssr: false });
