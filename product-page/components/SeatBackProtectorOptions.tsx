'use client';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import ManagedProductImage from './ManagedProductImage';
import { useRouter } from 'next/navigation';
import { Camera, ShoppingCart, Check, ArrowUpRight, Minus, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import ConfiguratorInfoButton, { ConfiguratorLogoInfoIcon } from './ConfiguratorInfoButton';
import BenefitCards from './BenefitCards';
import { InfoModal, LogoModal } from './LazyModals';
import { useCart } from './cart/cart-context';
import { useProductQuantity } from './ProductQuantityProvider';
import { ADDITIONAL_ITEM_DISCOUNT, calculateCartTotals } from '@/lib/cart/pricing';
import { availableCartQuantity } from '@/lib/cart/quantity';
import { useMetaTrackingReady } from './MetaTrackingProvider';
import { trackMetaProduct } from '@/lib/meta/browser';
import { PROTECTOR_DESIGNS, PROTECTOR_OLD_PRICE, PROTECTOR_TYPE, protectorTitle, protectorUrl, type ProtectorDesign, type ProtectorOffer } from '@/lib/seat-back-protector';
import type { BenefitModalData, BrandInfo, DiscountTier, LogoSettings } from '@/lib/content/types';
import type { CatalogCartItem } from '@/lib/commerce/types';

const selectClasses = 'w-full appearance-none rounded-[12px] border border-gray-200 bg-white px-4 py-3 pr-10 text-sm text-[#111111] cursor-pointer focus:border-gray-400 focus:outline-none';
const MOBILE_VIEWPORT_QUERY = '(max-width: 767px)';

// A client navigation can remount both responsive configurators. Keep only the
// latest explicit design-click intent until the matching gallery has committed.
let pendingDesignScroll: { slug: string; expiresAt: number } | null = null;

function scrollToProtectorPhoto(designSlug: string) {
  const galleries = document.querySelectorAll<HTMLElement>('[data-product-gallery="mobile"]');
  const gallery = Array.from(galleries).find(element =>
    element.dataset.gallerySelection === `protector:${designSlug}` && element.getBoundingClientRect().height > 0);
  const photo = gallery?.querySelector<HTMLElement>('[role="region"]');
  if (!photo) return;
  const rect = photo.getBoundingClientRect();
  const viewportTop = window.visualViewport?.offsetTop ?? 0;
  const headerElement = document.querySelector('header');
  const header = headerElement?.getBoundingClientRect();
  const headerPosition = headerElement ? window.getComputedStyle(headerElement).position : '';
  const pinnedHeader = headerPosition === 'fixed' || headerPosition === 'sticky';
  const visibleTop = pinnedHeader && header && header.top <= viewportTop && header.bottom > viewportTop ? header.bottom : viewportTop;
  window.scrollTo({
    top: Math.max(0, window.scrollY + rect.top + rect.height * 0.2 - visibleTop),
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

function SelectChevron() {
  return <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#777777]" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></div>;
}
function ConfiguratorHeading({ children }: { children: ReactNode }) {
  return <span className="block min-w-0 truncate text-[16px] font-semibold tracking-[-0.02em] text-[#111111]">{children}</span>;
}
interface Props {
  design: ProtectorDesign;
  selectedBrandId: string;
  offer: ProtectorOffer;
  brands: BrandInfo[];
  logoSettings: LogoSettings;
  designInfoText: string;
  benefitModals: BenefitModalData[];
  discountTiers: DiscountTier[];
  previewOnly?: boolean;
}
export default function SeatBackProtectorOptions({ design, selectedBrandId, offer, brands, logoSettings, designInfoText, benefitModals, discountTiers, previewOnly = false }: Props) {
  const router = useRouter();
  const { addItem, openCheckout, items, isOpen, hydrated } = useCart();
  const { quantity, setQuantity } = useProductQuantity();
  const [openModal, setOpenModal] = useState<'design' | 'logo' | 'preview' | null>(null);
  const buyStartedRef = useRef(false);
  const metaOptionsRef = useRef<HTMLDivElement>(null);
  const lastMetaView = useRef('');
  const metaReady = useMetaTrackingReady();
  const designSlug = design.slug;
  const designs = PROTECTOR_DESIGNS;
  const title = protectorTitle(design);
  const selectedBrand = brands.find(brand => brand.id === selectedBrandId);
  const brandSelected = !!selectedBrand && selectedBrand.id !== 'none';
  const logoExtra = brandSelected ? selectedBrand.price : 0;
  const currentPrice = offer.price + logoExtra;
  const oldPrice = PROTECTOR_OLD_PRICE + logoExtra;
  const selectedItem: Omit<CatalogCartItem, 'quantity'> = { productId: offer.productId, variantId: offer.variantId,
    options: brandSelected ? { logo: selectedBrandId } : {}, personalization: {} };
  const maximumQuantity = availableCartQuantity(items, selectedItem);
  const purchaseQuantity = Math.max(1, Math.min(quantity, maximumQuantity));
  const canAdjust = hydrated && maximumQuantity > 0;
  const canBuy = canAdjust && (offer.canOrder || previewOnly);
  const purchaseTotals = calculateCartTotals([{ unitPrice: currentPrice, quantity: purchaseQuantity,
    quantityDiscountEligible: offer.quantityDiscountEligible }], discountTiers);
  const money = (value: number) => new Intl.NumberFormat('uk-UA').format(value);
  const buyLabel = 'Купити ' + money(purchaseTotals.total) + ' ₴';
  const secondItemTier = discountTiers.find(tier => tier.minQuantity === 2);
  const discountHint = offer.quantityDiscountEligible && secondItemTier
    ? 'Від 2 шт. −' + money(secondItemTier.amount) + ' ₴ · Кожна наступна ще −' + money(ADDITIONAL_ITEM_DISCOUNT) + ' ₴' : '';
  useEffect(() => { if (!isOpen) buyStartedRef.current = false; }, [isOpen]);
  useEffect(() => {
    const request = pendingDesignScroll;
    if (!request) return;
    if (request.expiresAt <= Date.now() || !window.matchMedia(MOBILE_VIEWPORT_QUERY).matches) {
      pendingDesignScroll = null;
      return;
    }
    if (request.slug !== designSlug) return;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (pendingDesignScroll !== request) return;
        pendingDesignScroll = null;
        if (request.expiresAt > Date.now() && window.matchMedia(MOBILE_VIEWPORT_QUERY).matches) scrollToProtectorPhoto(designSlug);
      });
    });
    return () => { window.cancelAnimationFrame(firstFrame); window.cancelAnimationFrame(secondFrame); };
  }, [designSlug]);
  useEffect(() => {
    if (!metaReady) { lastMetaView.current = ''; return; }
    const signature = `${offer.sku}:${currentPrice}`;
    if (!offer.sku || !metaOptionsRef.current?.getClientRects().length || lastMetaView.current === signature) return;
    lastMetaView.current = signature;
    trackMetaProduct('ViewContent', PROTECTOR_TYPE, { currency: 'UAH', value: currentPrice, content_type: 'product', content_ids: [offer.sku] });
  }, [metaReady, offer.sku, currentPrice]);
  const navigate = (nextDesign: ProtectorDesign, logo: string) => router.push(protectorUrl(nextDesign, logo), { scroll: false });
  const handleDesignChange = (slug: string) => {
    const next = designs.find(candidate => candidate.slug === slug);
    if (!next || next.slug === designSlug) return;
    pendingDesignScroll = window.matchMedia(MOBILE_VIEWPORT_QUERY).matches
      ? { slug: next.slug, expiresAt: Date.now() + 10_000 } : null;
    navigate(next, selectedBrandId);
  };
  const handleBrandChange = (logo: string) => navigate(design, logo);
  const handleBuy = () => {
    if (!canBuy || isOpen || buyStartedRef.current) return;
    if (previewOnly) { setOpenModal('preview'); return; }
    buyStartedRef.current = true;
    addItem(selectedItem, purchaseQuantity);
    trackMetaProduct('AddToCart', PROTECTOR_TYPE, { currency: 'UAH', value: currentPrice * purchaseQuantity,
      content_type: 'product', content_ids: [offer.sku], contents: [{ id: offer.sku, quantity: purchaseQuantity, item_price: currentPrice }], num_items: purchaseQuantity });
    openCheckout();
  };
  return (
    <>
      <div ref={metaOptionsRef} className="flex flex-col" data-protector-options>
        {/* Title */}
        <h1 className="text-[28px] font-bold leading-[1.08] tracking-[-0.055em] text-[#080808] sm:text-[32px] lg:text-[38px]">
          {title}
        </h1>

        {/* Key characteristics */}
        <section
          className="mt-3"
          aria-label="Ключові характеристики"
          data-product-characteristics
        >
          <div className="flex flex-col items-start gap-2 [font-family:Inter,Arial,sans-serif]">
            <span className="inline-flex items-center gap-1.5 text-[16px] font-medium leading-[1.3] tracking-[0.025em] text-[#080808]">
              <span className="configurator-logo-info" aria-hidden="true">
                <span className="overview-btn__icon"><ShieldCheck size={13} strokeWidth={1.5} fill="none" /></span>
              </span>
              <span>Естетичний захист спинки сидіння</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[16px] font-medium leading-[1.3] tracking-[0.025em] text-[#080808]">
              <span className="configurator-logo-info" aria-hidden="true">
                <span className="overview-btn__icon"><Sparkles size={13} strokeWidth={1.5} fill="none" /></span>
              </span>
              <span>Легкий догляд</span>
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
              <ConfiguratorHeading>Дизайн {design.version}</ConfiguratorHeading>
            </div>
            <ConfiguratorInfoButton kind="design" onClick={() => setOpenModal('design')}>
              про дизайни
            </ConfiguratorInfoButton>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Оберіть дизайн">
            {designs.map(design => {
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
                      ? 'border-[#5ce4ab]'
                      : 'border-[#E5E7EB]'
                  }`}
                >
                  <ManagedProductImage
                    src={design.thumbnailSrc}
                    fallbackSrc="/placeholder.svg"
                    thumbnail
                    alt={design.label}
                    fill
                    className="object-cover"
                    sizes="60px"
                  />
                  {active ? (
                    <span className="absolute right-1 top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-[#5ce4ab] bg-[#080808]" data-protector-design-check aria-hidden="true">
                      <Check size={9} color="white" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Brand selector section */}
        <div className="mt-6">
          <div>
            <ConfiguratorHeading>Варіанти лого</ConfiguratorHeading>
          </div>
          <div className="mb-[11px] mt-[5px] flex items-center gap-1.5">
            <ConfiguratorLogoInfoIcon />
            <span className="text-[14px] font-normal leading-[1.45] tracking-[-0.01em] text-[#333333] sm:text-[15px]">Оберіть марку, щоб переглянути фото</span>
          </div>

          <div className="relative">
            <select
              value={selectedBrandId}
              onChange={e => handleBrandChange(e.target.value)}
              aria-label="Оберіть марку автомобіля"
              className={selectClasses}
              style={{ height: 48 }}
            >
              {brands.map(brand => (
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
                disabled={!canAdjust || purchaseQuantity <= 1}
                aria-label="Зменшити кількість товару"
                className="flex h-9 w-9 touch-manipulation items-center justify-center rounded-full text-[#111111] hover:bg-gray-50 disabled:opacity-25 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
              ><Minus size={17} strokeWidth={1.7} /></button>
              <span className="min-w-[26px] text-center text-[15px] font-semibold tabular-nums" aria-live="polite" data-product-quantity-value>{purchaseQuantity}</span>
              <button
                type="button"
                onClick={() => setQuantity(Math.min(maximumQuantity, purchaseQuantity + 1))}
                disabled={!canAdjust || purchaseQuantity >= maximumQuantity}
                aria-label="Збільшити кількість товару"
                className="flex h-9 w-9 touch-manipulation items-center justify-center rounded-full text-[#111111] hover:bg-gray-50 disabled:opacity-25 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
              ><Plus size={17} strokeWidth={1.7} /></button>
            </div>
          </div>
          <div className="mt-3 min-h-[20px] text-[13px] leading-[1.5]" aria-live="polite" data-product-quantity-discount>
            {!canAdjust && hydrated ? (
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

        {/* Benefit cards */}
        <BenefitCards data={benefitModals} />
      </div>

      {/* Modals */}
      {openModal === 'preview' && (
        <InfoModal title="Попередній перегляд" text="Оформлення замовлень буде доступне після публікації сторінки." onClose={() => setOpenModal(null)} />
      )}
      {openModal === 'design' && (
        <InfoModal
          title="Про дизайни"
          text={designInfoText}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === 'logo' && brandSelected && selectedBrand && (
        <LogoModal onClose={() => setOpenModal(null)} data={{ ...logoSettings, brandName: selectedBrand.name ?? '', logoImage: selectedBrand.logoImage || logoSettings.fallbackImage, faqs: [] }} photoOnly />
      )}
    </>
  );
}
