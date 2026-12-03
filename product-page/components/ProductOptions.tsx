'use client';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Camera, ShoppingCart, Check, ArrowUpRight, ChevronRight, Info, Minus, Plus, Magnet, ShieldCheck } from 'lucide-react';
import BenefitCards from './BenefitCards';
import InfoModal from './InfoModal';
import LogoModal from './LogoModal';
import {
  getBrandById,
  getFixationByValue,
  getFixationExtra,
  buildProductUrl,
  buildProductTitle,
} from '@/lib/product-data';
import type { ProductParams, ResolvedProductContent, SizeId } from '@/lib/content/types';
import { useCart } from '@/components/cart/cart-context';
import MobileStickyBuy from '@/components/MobileStickyBuy';
import { useProductQuantity } from '@/components/ProductQuantityProvider';
import { ADDITIONAL_ITEM_DISCOUNT, calculateCartTotals } from '@/lib/cart/pricing';
import { availableCartQuantity } from '@/lib/cart/quantity';
import { useMetaTrackingReady } from '@/components/MetaTrackingProvider';
import { trackMetaProduct } from '@/lib/meta/browser';

const selectClasses =
  'w-full appearance-none rounded-[12px] border border-gray-200 bg-white px-4 py-3 pr-10 text-sm text-[#111111] cursor-pointer focus:border-gray-400 focus:outline-none';

const MOBILE_VIEWPORT_QUERY = '(max-width: 767px)';
const GALLERY_SUBJECT_START_RATIO = 0.18;
const GALLERY_LEAD_IN_RATIO = 0.06;
const GALLERY_SCROLL_REQUEST_TTL_MS = 4000;

interface PendingGalleryScroll {
  selection: string;
  expiresAt: number;
}

let pendingMobileGalleryScroll: PendingGalleryScroll | null = null;

function gallerySelectionKey(designSlug: string, size: SizeId) {
  return `${designSlug}:${size}`;
}

function scrollToUpdatedMobileGallery(expectedSelection: string) {
  const galleries = Array.from(
    document.querySelectorAll<HTMLElement>('[data-product-gallery="mobile"]'),
  );
  const gallery = galleries.find(element => (
    element.dataset.gallerySelection === expectedSelection
    && element.getBoundingClientRect().height > 0
  ));

  if (!gallery) return;

  const rect = gallery.getBoundingClientRect();
  const visualViewport = window.visualViewport;
  const viewportTop = visualViewport?.offsetTop ?? 0;
  const viewportHeight = visualViewport?.height ?? window.innerHeight;
  const headerRect = document.querySelector('header')?.getBoundingClientRect();
  const headerBottom = headerRect && headerRect.top <= viewportTop && headerRect.bottom > viewportTop
    ? headerRect.bottom
    : viewportTop;
  const visibleTop = Math.max(viewportTop, headerBottom);
  const usefulGalleryTop = rect.top + rect.height * GALLERY_SUBJECT_START_RATIO;
  const leadIn = rect.height * GALLERY_LEAD_IN_RATIO;

  // Keep the page still when the useful gallery zone is already visible or only
  // fractionally hidden. Size controls sit below the gallery, so scrolling is
  // intentionally limited to cases where that zone is above the viewport.
  if (usefulGalleryTop >= visibleTop - leadIn) return;
  if (usefulGalleryTop > viewportTop + viewportHeight) return;

  const targetTop = window.scrollY + usefulGalleryTop - visibleTop - leadIn;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({
    top: Math.max(0, targetTop),
    behavior: reduceMotion ? 'auto' : 'smooth',
  });
}

function SelectChevron() {
  return (
    <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#777777]">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function ConfiguratorHeading({ children }: { children: ReactNode }) {
  return (
    <span className="block min-w-0 truncate text-[16px] font-semibold tracking-[-0.02em] text-[#111111]">
      {children}
    </span>
  );
}

// Persists across client-side navigations, resets on full page load.
let persistedFixation = 'bottom';
const FIXATION_ORDER: Record<string, number> = { bottom: 0, wall: 1, both: 2, none: 3 };

interface ProductOptionsProps {
  params: ProductParams;
  content: ResolvedProductContent;
}

export default function ProductOptions({ params, content }: ProductOptionsProps) {
  const router = useRouter();
  const { addItem, openCheckout, items, isOpen, hydrated } = useCart();
  const { quantity, setQuantity } = useProductQuantity();
  const buyStartedRef = useRef(false);
  const { size, designSlug, brandId } = params;
  const { catalog, pricing, siteSettings } = content;
  const fixationOptions = [...catalog.fixations].sort(
    (a, b) => (FIXATION_ORDER[a.value] ?? 4) - (FIXATION_ORDER[b.value] ?? 4),
  );

  const [selectedFixation, setSelectedFixation] = useState(persistedFixation);
  const [openModal, setOpenModal] = useState<'design' | 'size' | 'logo' | 'fixation' | null>(null);

  const designThumbnails = content.designThumbnails ?? {};
  const designsWithThumbnails = catalog.designs.map(design => ({
    ...design,
    thumbnailSrc: designThumbnails[design.slug] || design.selectorImage,
  }));

  // Keep local state in sync with the module-level persistence on param changes
  useEffect(() => {
    setSelectedFixation(persistedFixation);
  }, [size, designSlug, brandId]);

  useEffect(() => {
    const expectedSelection = gallerySelectionKey(designSlug, size);
    const pendingRequest = pendingMobileGalleryScroll;
    if (!pendingRequest) return;
    if (pendingRequest.expiresAt <= Date.now() || pendingRequest.selection !== expectedSelection) {
      if (pendingMobileGalleryScroll === pendingRequest) pendingMobileGalleryScroll = null;
      return;
    }
    if (!window.matchMedia(MOBILE_VIEWPORT_QUERY).matches) {
      pendingMobileGalleryScroll = null;
      return;
    }

    let firstFrame = 0;
    let secondFrame = 0;
    firstFrame = window.requestAnimationFrame(() => {
      if (pendingMobileGalleryScroll !== pendingRequest) return;
      secondFrame = window.requestAnimationFrame(() => {
        if (pendingMobileGalleryScroll !== pendingRequest) return;
        pendingMobileGalleryScroll = null;
        scrollToUpdatedMobileGallery(expectedSelection);
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [designSlug, size]);

  const updateFixation = (value: string) => {
    persistedFixation = value;
    setSelectedFixation(value);
  };

  const fixData = getFixationByValue(selectedFixation, catalog);
  const fixExtra = getFixationExtra(fixData, size);
  const selectedBrand = getBrandById(brandId, catalog);
  const brandSelected = !!selectedBrand && selectedBrand.id !== 'none';

  const basePrice = pricing.selectedVariant.price;
  const baseOldPrice = pricing.selectedVariant.oldPrice;
  const logoExtra = brandSelected && selectedBrand ? selectedBrand.price : 0;

  const currentPrice = basePrice + logoExtra + fixExtra;
  const oldPrice = baseOldPrice + logoExtra + fixExtra;
  const selectedItem = { size, designSlug, brandId, fixation: selectedFixation };
  const maximumQuantity = availableCartQuantity(items, selectedItem);
  const purchaseQuantity = Math.max(1, Math.min(quantity, maximumQuantity));
  const canBuy = hydrated && maximumQuantity > 0;
  const purchaseTotals = calculateCartTotals([{
    unitPrice: currentPrice,
    quantity: purchaseQuantity,
    quantityDiscountEligible: pricing.selectedVariant.quantityDiscountEligible,
  }], content.discountTiers);
  const money = (value: number) => new Intl.NumberFormat('uk-UA').format(value);
  const buyLabel = 'Купити ' + money(purchaseTotals.total) + ' ₴';
  const metaReady = useMetaTrackingReady();
  const metaOptionsRef = useRef<HTMLDivElement>(null);
  const lastMetaView = useRef('');
  const metaContentId = `case:${designSlug}:${size.toLowerCase()}`;
  useEffect(() => {
    if (!metaReady) { lastMetaView.current = ''; return; }
    const signature = `${metaContentId}:${currentPrice}`;
    // Desktop and mobile configurators both mount; only the visible one emits.
    if (!metaOptionsRef.current?.getClientRects().length || lastMetaView.current === signature) return;
    lastMetaView.current = signature;
    trackMetaProduct('ViewContent', 'case', { currency: 'UAH', value: currentPrice, content_type: 'product', content_ids: [metaContentId] });
  }, [metaReady, metaContentId, currentPrice]);
  const secondItemTier = content.discountTiers.find(tier => tier.minQuantity === 2);
  const discountHint = pricing.selectedVariant.quantityDiscountEligible && secondItemTier
    ? 'Від 2 шт. −' + money(secondItemTier.amount) + ' ₴ · Кожна наступна ще −' + money(ADDITIONAL_ITEM_DISCOUNT) + ' ₴'
    : '';

  useEffect(() => {
    if (!isOpen) buyStartedRef.current = false;
  }, [isOpen]);

  const productTitle = buildProductTitle(params, catalog);
  const selectedDesign = catalog.designs.find(design => design.slug === designSlug);
  const selectedDesignVersion = selectedDesign?.version ?? designSlug.replace('-', '.');

  const navigate = (newParams: ProductParams) => {
    const url = buildProductUrl(newParams, catalog);
    router.push(url, { scroll: false });
  };

  const handleSizeChange = (newSize: SizeId) => {
    if (newSize === size) return;
    if (typeof window !== 'undefined' && window.matchMedia(MOBILE_VIEWPORT_QUERY).matches) {
      const pendingRequest = {
        selection: gallerySelectionKey(designSlug, newSize),
        expiresAt: Date.now() + GALLERY_SCROLL_REQUEST_TTL_MS,
      };
      pendingMobileGalleryScroll = pendingRequest;
      window.setTimeout(() => {
        if (pendingMobileGalleryScroll === pendingRequest) pendingMobileGalleryScroll = null;
      }, GALLERY_SCROLL_REQUEST_TTL_MS);
    }
    navigate({ size: newSize, designSlug, brandId });
  };

  const handleDesignChange = (newDesignSlug: string) => {
    if (newDesignSlug === designSlug) return;
    navigate({ size, designSlug: newDesignSlug, brandId });
  };

  const handleBrandChange = (newBrandId: string) => {
    navigate({ size, designSlug, brandId: newBrandId });
  };

  const handleBuy = () => {
    if (!canBuy || isOpen || buyStartedRef.current) return;
    buyStartedRef.current = true;
    addItem(selectedItem, purchaseQuantity);
    trackMetaProduct('AddToCart', 'case', { currency: 'UAH', value: currentPrice * purchaseQuantity, content_type: 'product',
      content_ids: [metaContentId], contents: [{ id: metaContentId, quantity: purchaseQuantity, item_price: currentPrice }], num_items: purchaseQuantity });
    // One-step checkout: skip the intermediate cart screen entirely.
    openCheckout();
  };

  return (
    <>
      <div ref={metaOptionsRef} className="flex flex-col">
        {/* Title */}
        <h1 className="text-[28px] font-bold leading-[1.08] tracking-[-0.055em] text-[#080808] sm:text-[32px] lg:text-[38px]">
          {productTitle}
        </h1>

        {/* Key characteristics */}
        <section
          className="mt-3"
          aria-label="Ключові характеристики"
          data-product-characteristics
        >
          <div className="flex flex-col items-start gap-2 [font-family:Inter,Arial,sans-serif]">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[16px] font-medium leading-[1.3] tracking-[0.025em] text-[#080808]">
              <Magnet className="h-4 w-4 shrink-0 text-[#5ce4ab]" aria-hidden="true" />
              <span>Магнітна фіксація кришки</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[16px] font-medium leading-[1.3] tracking-[0.025em] text-[#080808]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#5ce4ab]" aria-hidden="true" />
              <span>Max зносостійкість матеріалу</span>
            </span>
          </div>
        </section>

        {/* Price */}
        <div className="mt-4 flex flex-wrap items-center gap-[14px]">
          <span className="text-[30px] font-bold leading-none tracking-[-0.06em] text-[#080808] md:text-[38px]">{currentPrice} ₴</span>
          <span className="ml-2 text-[16px] font-medium text-[#777777] line-through md:text-[18px]">{oldPrice} ₴</span>
          <span className="inline-flex whitespace-nowrap rounded-full bg-[#ca423d] px-2.5 py-1 text-[12px] font-semibold uppercase leading-none tracking-[0.04em] text-white">
            SALE {oldPrice - currentPrice}₴
          </span>
        </div>

        {/* Design section */}
        <div className="mt-6">
          <div className="mb-3 flex min-h-[44px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#5ce4ab] shadow-[0_0_6px_2px_rgba(92,228,171,0.45)]" aria-hidden="true" />
              <ConfiguratorHeading>Дизайн {selectedDesignVersion}</ConfiguratorHeading>
            </div>
            <button
              type="button"
              className="overview-btn"
              onClick={() => setOpenModal('design')}
            >
              про дизайни
              <ChevronRight size={13} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Оберіть дизайн">
            {designsWithThumbnails.map(design => {
              const active = design.slug === designSlug;
              return (
                <button
                  key={design.slug}
                  type="button"
                  onClick={() => handleDesignChange(design.slug)}
                  aria-label={`Обрати дизайн ${design.version}`}
                  aria-pressed={active}
                  data-design-slug={design.slug}
                  className={`design-option relative flex h-[60px] w-[60px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] border-[1.5px] transition-[border-color,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777777] focus-visible:ring-offset-2 ${
                    active
                      ? 'border-[#1A1A1A]'
                      : 'border-[#E5E7EB]'
                  }`}
                >
                  <Image
                    src={design.thumbnailSrc}
                    alt={design.label}
                    fill
                    className="object-cover"
                    sizes="60px"
                    unoptimized
                  />
                  {active ? (
                    <span className="absolute right-1 top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-[#080808]" aria-hidden="true">
                      <Check size={9} color="white" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Size section */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <ConfiguratorHeading>Розмір</ConfiguratorHeading>
            <button
              className="overview-btn"
              onClick={() => setOpenModal('size')}
            >
              <Camera size={13} strokeWidth={1.7} />
              в середині
              <ChevronRight size={13} strokeWidth={1.7} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {catalog.sizes.map(s => {
              const active = size === s.id;
              const variant = pricing.sizePrices[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSizeChange(s.id)}
                  aria-pressed={active}
                  data-size-id={s.id}
                  className="relative rounded-[12px] px-3.5 py-3 text-left transition-all"
                  style={{
                    border: active ? '1.5px solid #1a1a1a' : '1.5px solid #e5e7eb',
                    background: active ? '#F7F7F7' : 'white',
                  }}
                >
                  {active && (
                    <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#080808]">
                      <Check size={11} color="white" strokeWidth={3} />
                    </span>
                  )}
                  <div className="text-sm font-medium leading-snug" style={{ color: active ? '#111111' : '#555555' }}>{s.label}</div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-sm font-semibold text-[#111111]">{variant.price} ₴</span>
                    <span className="text-xs text-[#777777] line-through">{variant.oldPrice} ₴</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fixation section */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <ConfiguratorHeading>Фіксація</ConfiguratorHeading>
            <button
              className="overview-btn"
              onClick={() => setOpenModal('fixation')}
            >
              <Camera size={13} strokeWidth={1.7} />
              фіксації
              <ChevronRight size={13} strokeWidth={1.7} />
            </button>
          </div>

          <div className="relative">
            <select
              value={selectedFixation}
              onChange={e => updateFixation(e.target.value)}
              aria-label="Оберіть тип фіксації"
              className={selectClasses}
              style={{ height: 48 }}
            >
              {fixationOptions.map(opt => {
                const extra = getFixationExtra(opt, size);
                const label = extra > 0 ? `${opt.label} +${extra} ₴` : `${opt.label} 0 ₴`;
                return (
                  <option key={opt.value} value={opt.value}>{label}</option>
                );
              })}
            </select>
            <SelectChevron />
          </div>
        </div>

        {/* Brand selector section */}
        <div className="mt-6">
          <div>
            <ConfiguratorHeading>Марка автомобіля</ConfiguratorHeading>
          </div>
          <div className="mb-[11px] mt-[5px] flex items-center gap-1.5">
            <Info size={13} strokeWidth={1.5} className="flex-shrink-0 text-[#5ce4ab]" />
            <span className="text-[12px] font-light leading-[1.45] tracking-[0.06em] text-[#777777] sm:text-[13px]">Оберіть марку, щоб переглянути фото лого</span>
          </div>

          <div className="relative">
            <select
              value={brandId}
              onChange={e => handleBrandChange(e.target.value)}
              aria-label="Оберіть марку автомобіля"
              className={selectClasses}
              style={{ height: 48 }}
            >
              {catalog.brands.map(brand => (
                <option key={brand.id} value={brand.id}>
                  {brand.id === 'none' ? 'Без лого 0 ₴' : `${brand.flag} ${brand.name} +${brand.price} ₴`}
                </option>
              ))}
            </select>
            <SelectChevron />
          </div>

          {/* Preview button */}
          {brandSelected && selectedBrand && (
            <button
              type="button"
              onClick={() => setOpenModal('logo')}
              className="w-full flex items-center gap-2.5 mt-2.5 transition-colors hover:bg-[#E5F9F4]"
              style={{
                height: 48,
                background: '#F0FCF9',
                border: '1.5px solid #5ce4ab',
                borderRadius: 12,
                color: '#159E85',
                padding: '0 16px',
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              <span
                className="flex-shrink-0 flex items-center justify-center rounded-full"
                style={{ width: 30, height: 30, background: 'rgba(40, 197, 166, 0.12)' }}
              >
                <Camera size={18} color="#5ce4ab" />
              </span>
              <span className="flex-1 text-left" style={{ color: '#159E85' }}>
                Переглянути {selectedBrand.name}
              </span>
              <ArrowUpRight size={20} color="#5ce4ab" className="flex-shrink-0" />
            </button>
          )}
        </div>

        <section className="mt-6 border-t border-gray-100 pt-4" data-product-quantity aria-label="Кількість товару">
          <div className="flex items-center justify-between gap-3">
            <div>
              <ConfiguratorHeading>Кількість</ConfiguratorHeading>
              <p className="mt-1 text-[13px] leading-[1.5] text-[#777777]" data-product-unit-price>{money(currentPrice)} ₴ / шт.</p>
            </div>
            <div className="-mr-1 flex shrink-0 items-center" role="group" aria-label="Вибір кількості">
              <button
                type="button"
                onClick={() => setQuantity(Math.max(1, purchaseQuantity - 1))}
                disabled={!canBuy || purchaseQuantity <= 1}
                aria-label="Зменшити кількість товару"
                className="flex h-9 w-9 touch-manipulation items-center justify-center rounded-full text-[#111111] hover:bg-gray-50 disabled:opacity-25 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
              ><Minus size={17} strokeWidth={1.7} /></button>
              <span className="min-w-[26px] text-center text-[15px] font-semibold tabular-nums" aria-live="polite" data-product-quantity-value>{purchaseQuantity}</span>
              <button
                type="button"
                onClick={() => setQuantity(Math.min(maximumQuantity, purchaseQuantity + 1))}
                disabled={!canBuy || purchaseQuantity >= maximumQuantity}
                aria-label="Збільшити кількість товару"
                className="flex h-9 w-9 touch-manipulation items-center justify-center rounded-full text-[#111111] hover:bg-gray-50 disabled:opacity-25 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
              ><Plus size={17} strokeWidth={1.7} /></button>
            </div>
          </div>
          <div className="mt-3 min-h-[20px] text-[13px] leading-[1.5]" aria-live="polite" data-product-quantity-discount>
            {!canBuy && hydrated ? (
              <p className="text-[#777777]">У кошику вже максимальна кількість. Змініть її в кошику.</p>
            ) : purchaseTotals.quantityDiscount > 0 ? (
              <p className="flex justify-between gap-3 text-[14px] text-[#11856d]"><span>Разом дешевше</span><span className="font-semibold tabular-nums">−{money(purchaseTotals.quantityDiscount)} ₴</span></p>
            ) : <p className="text-[#ca423d]">{discountHint}</p>}
          </div>
        </section>

        {/* CTA Button */}
        <button
          type="button"
          onClick={handleBuy}
          disabled={!canBuy}
          data-product-buy
          className="mt-3 flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[12px] bg-[#080808] text-[15px] font-semibold tracking-[-0.01em] text-white transition-colors hover:bg-gray-800 active:bg-gray-900 disabled:opacity-40"
        >
          <ShoppingCart size={19} strokeWidth={2} />
          {buyLabel}
        </button>

        {/* Mobile sticky CTA — only after static CTA fully leaves viewport */}
        <MobileStickyBuy
          label={buyLabel}
          onBuy={handleBuy}
          disabled={!canBuy}
          triggerSelector="[data-product-buy]"
        />

        {/* Benefit cards */}
        <BenefitCards data={content.benefitModals} />
      </div>

      {/* Modals */}
      {openModal === 'design' && (
        <InfoModal
          title="Про дизайни"
          text={siteSettings.designInfoText}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === 'size' && (
        <InfoModal data={content.insideModal} onClose={() => setOpenModal(null)} />
      )}
      {openModal === 'logo' && brandSelected && selectedBrand && (
        <LogoModal onClose={() => setOpenModal(null)} data={content.logoModal} />
      )}
      {openModal === 'fixation' && (
        <InfoModal data={content.fixationModal} onClose={() => setOpenModal(null)} />
      )}
    </>
  );
}
