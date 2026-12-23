'use server';

import { headers } from 'next/headers';
import { readClientIp } from '@/lib/network/client-ip';
import { getMetaPublicConfig } from '@/lib/meta/config';
import { readMetaContext } from '@/lib/meta/context';
import { readMarketingUtm } from '@/lib/marketing/utm-context';
import { buildMetaPurchaseDrafts } from '@/lib/meta/purchase';
import { loadMetaBrowserPurchases } from '@/lib/meta/repository';
import { deliverMetaEvents } from '@/lib/meta/delivery';
import { waitUntil } from '@vercel/functions';
import { isCatalogCartItem } from '@/lib/cart/item-identity';
import { catalogConfiguration } from '@/lib/commerce/types';
import { checkoutSchema } from '@/lib/cart/validation';
import { CHECKOUT_MAINTENANCE_MESSAGE, isCheckoutMaintenance } from '@/lib/checkout-maintenance';
import { CartQuoteError, quoteCartItems } from '@/lib/cart/server';
import { paymentOptionLabel } from '@/lib/cart/payment-option';
import { checkPostomatPackage, checkWarehousePackage } from '@/lib/cart/shipping';
import {
  resolveNovaPoshtaCity,
  resolveNovaPoshtaPoint,
  resolveNovaPoshtaStreet,
} from '@/lib/nova-poshta';
import { notifyNewOrder } from '@/lib/order-notifications';
import { contactMethodLabel } from '@/lib/cart/contact-method';
import {
  findCustomerByPhone,
  normalizeCustomerPhone,
} from '@/lib/cart/customers';
import { withCheckoutPricing } from '@/lib/cart/checkout-pricing';
import { runPostOrderSideEffectsOnCreate, safeErrorDetail } from '@/lib/cart/checkout-reliability';
import { syncKeyCrmOrder } from '@/lib/keycrm/sync';
import {
  computeRequestFingerprint,
  evaluateAttemptProbe,
  isCheckoutAttemptId,
} from '@/lib/cart/checkout-attempt';
import { resolveOrderStoreBackend } from '@/lib/data/config';
import {
  OrderStoreError,
  createOrderRecord,
  findOrderByAttemptId,
} from '@/lib/data/orders';
import type { OrderSnapshot } from '@/lib/data/orders';
import type {
  CheckoutInput,
  CheckoutLoyaltyState,
  CheckoutResult,
  DeliveryMethod,
  NovaPoshtaPoint,
  NovaPoshtaStreet,
} from '@/lib/cart/types';

type ResolvedDelivery =
  | {
    method: 'BRANCH' | 'POSTOMAT';
    cityRef: string;
    cityName: string;
    point: NovaPoshtaPoint;
  }
  | {
    method: 'COURIER';
    cityRef: string;
    cityName: string;
    street: NovaPoshtaStreet;
    house: string;
    apartment: string | null;
  };

const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  BRANCH: 'У відділення',
  POSTOMAT: 'У поштомат',
  COURIER: 'Курʼєром',
};

const ATTEMPT_REUSED_MESSAGE =
  'За цією спробою вже збережено замовлення з іншими даними. Не оформлюйте повторно; зверніться до менеджера для перевірки та зміни адреси.';

// Same convention as app/api/customer-discount/check/route.ts.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_HITS = 20;
const rateHits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string) {
  const now = Date.now();
  const bucket = rateHits.get(ip);
  if (!bucket || bucket.resetAt < now) {
    rateHits.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_MAX_HITS;
}

async function clientIp(): Promise<string> {
  const headerList = await headers();
  return readClientIp(headerList) ?? 'unknown';
}

async function resolveDelivery(delivery: CheckoutInput['delivery']): Promise<ResolvedDelivery> {
  if (delivery.method === 'BRANCH' || delivery.method === 'POSTOMAT') {
    const resolved = await resolveNovaPoshtaPoint(delivery.cityRef, delivery.pointRef, delivery.method);
    return { method: delivery.method, ...resolved };
  }

  const [city, street] = await Promise.all([
    resolveNovaPoshtaCity(delivery.cityRef),
    resolveNovaPoshtaStreet(delivery.cityRef, delivery.streetRef),
  ]);
  return {
    method: 'COURIER',
    ...city,
    street,
    house: delivery.house.trim(),
    apartment: delivery.apartment?.trim() || null,
  };
}

function deliveryDestination(delivery: ResolvedDelivery) {
  if (delivery.method !== 'COURIER') return delivery.point.name;
  const street = [delivery.street.type, delivery.street.name].filter(Boolean).join(' ');
  return [street, `буд. ${delivery.house}`, delivery.apartment ? `кв. ${delivery.apartment}` : '']
    .filter(Boolean)
    .join(', ');
}

function loyaltyStateFromPricing(pricing: {
  loyalty: {
    applied: boolean;
    eligible: boolean;
    discountPercent: number;
    discountAmount: number;
    phoneMismatch: boolean;
  };
  discount: { amount: number };
}): CheckoutLoyaltyState {
  return {
    applied: pricing.loyalty.applied,
    eligible: pricing.loyalty.eligible,
    discountPercent: pricing.loyalty.discountPercent,
    discountAmount: pricing.discount.amount,
    phoneMismatch: pricing.loyalty.phoneMismatch,
  };
}

function buildOrderSnapshot(input: {
  attemptId: string | null;
  requestFingerprint: string | null;
  parsed: CheckoutInput;
  phone: string;
  delivery: ResolvedDelivery;
  quote: Awaited<ReturnType<typeof quoteCartItems>>;
  pricing: {
    total: number;
    discount: { amount: number };
    loyalty: {
      loyaltyPhone: string | null;
      eligible: boolean;
      discountPercent: number;
      phoneMismatch: boolean;
    };
  };
}): OrderSnapshot {
  const { parsed, delivery, quote, pricing } = input;
  return {
    checkoutAttemptId: input.attemptId,
    requestFingerprint: input.requestFingerprint,
    customerName: parsed.customerName.trim(),
    customerPhone: input.phone,
    customerComment: parsed.customerComment?.trim() || null,
    contactMethod: parsed.contactMethod,
    paymentOption: parsed.paymentOption ?? null,
    deliveryMethod: delivery.method,
    deliveryCityRef: delivery.cityRef,
    deliveryCityName: delivery.cityName,
    deliveryPointRef: delivery.method === 'COURIER' ? null : delivery.point.ref,
    deliveryPointNumber: delivery.method === 'COURIER' ? null : delivery.point.number,
    deliveryPointName: delivery.method === 'COURIER' ? null : delivery.point.name,
    deliveryPointAddress: delivery.method === 'COURIER' ? null : delivery.point.address,
    deliveryPointType: delivery.method === 'COURIER' ? null : delivery.point.type,
    deliveryStreetRef: delivery.method === 'COURIER' ? delivery.street.ref : null,
    deliveryStreetName: delivery.method === 'COURIER' ? delivery.street.name : null,
    deliveryStreetType: delivery.method === 'COURIER' ? delivery.street.type : null,
    deliveryHouse: delivery.method === 'COURIER' ? delivery.house : null,
    deliveryApartment: delivery.method === 'COURIER' ? delivery.apartment : null,
    itemsQuantity: quote.itemsQuantity,
    subtotal: quote.subtotal,
    quantityDiscount: quote.quantityDiscount,
    loyalty: {
      loyaltyPhone: pricing.loyalty.loyaltyPhone,
      eligible: pricing.loyalty.eligible,
      discountPercent: pricing.loyalty.discountPercent,
      discountAmount: pricing.discount.amount,
      phoneMismatch: pricing.loyalty.phoneMismatch,
    },
    // Persisted total is the server-authoritative final (includes loyalty).
    total: pricing.total,
    discountTierKey: quote.appliedTier?.key || null,
    // Human freeform only. Loyalty audit goes to structured loyalty_* columns.
    managerNote: null,
    items: quote.lines.map((line, index) => ({
      sort: index + 1,
      itemKey: line.itemKey,
      title: line.title,
      designSlug: isCatalogCartItem(line.item) ? null : line.item.designSlug,
      designLabel: line.designLabel,
      sizeCode: isCatalogCartItem(line.item) ? null : line.item.size,
      sizeLabel: line.sizeLabel,
      brandSlug: isCatalogCartItem(line.item) ? null : line.item.brandId,
      brandName: line.brandName,
      fixationKey: isCatalogCartItem(line.item) ? null : line.item.fixation,
      fixationLabel: line.fixationLabel,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
      lineTotal: line.lineTotal,
      quantityDiscountEligible: line.quantityDiscountEligible,
      ...(line.catalogItem ? { catalogItem: line.catalogItem } : {}),
    })),
  };
}

export async function createOrder(input: CheckoutInput): Promise<CheckoutResult> {
  // Server-side maintenance gate: blocks before any validation, write or
  // notification. Hiding the submit button alone is not sufficient.
  if (isCheckoutMaintenance()) {
    return {
      ok: false,
      code: 'MAINTENANCE',
      message: CHECKOUT_MAINTENANCE_MESSAGE,
    };
  }

  if (rateLimited(await clientIp())) {
    return {
      ok: false,
      code: 'FAILED',
      message: 'Забагато спроб оформлення. Зачекайте хвилину та спробуйте ще раз.',
    };
  }

  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID', message: 'Перевірте контактні дані та спосіб доставки.' };
  }
  const phone = normalizeCustomerPhone(parsed.data.customerPhone);
  if (!phone) {
    return { ok: false, code: 'INVALID', message: 'Вкажіть коректний український номер телефону.' };
  }

  const orderStore = resolveOrderStoreBackend();
  if (parsed.data.items.some(isCatalogCartItem) && orderStore !== 'supabase') {
    return { ok: false, code: 'UNAVAILABLE', message: 'Цей товар тимчасово недоступний для оформлення.' };
  }
  const attemptId = parsed.data.checkoutAttemptId ?? null;
  let requestFingerprint: string | null = null;

  if (orderStore === 'supabase') {
    if (!attemptId || !isCheckoutAttemptId(attemptId)) {
      return {
        ok: false,
        code: 'INVALID',
        message: 'Не вдалося ідентифікувати спробу оформлення. Оновіть сторінку та спробуйте ще раз.',
      };
    }
    const rawLoyaltyPhone = parsed.data.loyaltyPhone?.trim() || '';
    const canonicalLoyaltyPhone = rawLoyaltyPhone
      ? (normalizeCustomerPhone(rawLoyaltyPhone) ?? rawLoyaltyPhone)
      : null;

    requestFingerprint = computeRequestFingerprint({
      customerPhone: phone,
      loyaltyPhone: canonicalLoyaltyPhone,
      contactMethod: parsed.data.contactMethod,
      delivery: parsed.data.delivery,
      paymentOption: parsed.data.paymentOption ?? null,
      items: parsed.data.items,
    });

    // Replay-before-pricing: a successful prior order must stay retrievable
    // even if catalog/loyalty drifted since the original submit.
    try {
      const existing = await findOrderByAttemptId(attemptId);
      const decision = evaluateAttemptProbe(existing, requestFingerprint);
      if (decision.action === 'conflict') {
        return { ok: false, code: 'ATTEMPT_REUSED', message: ATTEMPT_REUSED_MESSAGE };
      }
      if (decision.action === 'replay') {
        const metaContext = readMetaContext(await headers());
        const metaEvents = metaContext && existing ? await loadMetaBrowserPurchases(existing.id) : [];
        return {
          ok: true,
          orderNumber: decision.orderNumber,
          total: decision.total,
          replayed: true,
          ...(metaEvents.length ? { metaEvents } : {}),
        };
      }
    } catch (error) {
      // Probe outage: fall through to the idempotent RPC (created:false on replay).
      console.error('Order replay probe failed', safeErrorDetail(error));
    }
  }

  try {
    const quote = await quoteCartItems(parsed.data.items);
    if (!quote.canCheckout) {
      return { ok: false, code: 'UNAVAILABLE', message: 'Один із товарів зараз недоступний для замовлення.' };
    }

    // Server-authoritative loyalty + total. Client percent/amount are never trusted.
    // Persistence runs only inside onReady after pricing is confirmed.
    return await withCheckoutPricing({
      quote,
      customerPhone: phone,
      loyaltyPhone: parsed.data.loyaltyPhone || null,
      expectedTotal: parsed.data.expectedTotal,
      expectedBaseTotal: parsed.data.expectedBaseTotal ?? null,
      lookup: async (canonicalPhone) => findCustomerByPhone(canonicalPhone),
      onBlocked: (outcome) => {
        if (outcome.code === 'LOYALTY_UNAVAILABLE') {
          return { ok: false, code: 'LOYALTY_UNAVAILABLE', message: outcome.message } as CheckoutResult;
        }
        return {
          ok: false,
          code: outcome.code,
          message: outcome.message,
          quote: outcome.pricing.quote,
          loyalty: loyaltyStateFromPricing(outcome.pricing),
          total: outcome.pricing.total,
        } as CheckoutResult;
      },
      onReady: async (pricing) => {
        const authoritativeTotal = pricing.total;

        const delivery = await resolveDelivery(parsed.data.delivery);
        // Same package rules as the checkout UI — block a delivery the parcel
        // demonstrably cannot use; unknown API limits never block a sale.
        if (delivery.method === 'POSTOMAT' && quote.shippingPackage) {
          const check = checkPostomatPackage(quote.shippingPackage, delivery.point.limits ?? null);
          if (check.status === 'exceeds') {
            return {
              ok: false,
              code: 'UNAVAILABLE',
              message: 'Для цього замовлення недоступна доставка у поштомати. Оберіть інший спосіб або місце доставки.',
            };
          }
        }
        if (delivery.method === 'BRANCH' && quote.shippingPackage) {
          const check = checkWarehousePackage(quote.shippingPackage, delivery.point.limits ?? null);
          if (check.status === 'exceeds') {
            return {
              ok: false,
              code: 'UNAVAILABLE',
              message: 'Для цього замовлення недоступна доставка у дане відділення. Оберіть інше відділення або інший спосіб доставки.',
            };
          }
        }
        const destination = deliveryDestination(delivery);

        const snapshot = buildOrderSnapshot({
          attemptId,
          requestFingerprint,
          parsed: parsed.data,
          phone,
          delivery,
          quote,
          pricing,
        });
        const requestHeaders = await headers();
        snapshot.marketingUtm = readMarketingUtm(requestHeaders);
        const metaContext = orderStore === 'supabase' ? readMetaContext(requestHeaders) : null;
        const metaConfig = metaContext ? getMetaPublicConfig() : null;
        if (metaContext && metaConfig) {
          try {
            const events = buildMetaPurchaseDrafts(snapshot, metaContext, metaConfig.destinations);
            if (events.length) snapshot.meta = { consentId: metaContext.consentId, events };
          } catch { console.error('Meta purchase preparation failed'); }
        }
        const result = await createOrderRecord(snapshot);

        // Separate from Telegram/keyCRM: their latency or failure cannot delay CAPI.
        // Durability comes from the atomic outbox; waitUntil only provides a fast wake-up.
        if (snapshot.meta) {
          const delivery = deliverMetaEvents().catch(() => { console.error('Meta delivery deferred'); });
          if (process.env.VERCEL === '1') {
            try { waitUntil(delivery); } catch { /* Scheduled worker will recover pending events. */ }
          }
        }

        // Order write succeeded — that is the success boundary.
        // Notify + keyCRM sync are best-effort and must not flip this to FAILED.
        // Replays never re-send notifications or re-sync orders.
        await runPostOrderSideEffectsOnCreate(result.created, {
          notify: async () => {
            await notifyNewOrder({
              id: result.id,
              orderNumber: result.orderNumber,
              customerName: parsed.data.customerName.trim(),
              customerPhone: phone,
              contactMethod: contactMethodLabel(parsed.data.contactMethod),
              paymentOption: paymentOptionLabel(parsed.data.paymentOption) ?? '',
              itemsQuantity: quote.itemsQuantity,
              // Authoritative server amounts — never recomputed in notification layer.
              quantityDiscount: quote.quantityDiscount,
              loyaltyDiscountAmount: pricing.discount.amount,
              // Authoritative discounted total, never the pre-loyalty quote.total.
              total: authoritativeTotal,
              deliveryMethod: DELIVERY_METHOD_LABELS[delivery.method],
              deliveryCity: delivery.cityName,
              deliveryDestination: destination,
              customerComment: parsed.data.customerComment?.trim() || '',
              items: quote.lines.map(line => ({
                title: line.title,
                quantity: line.quantity,
                lineTotal: line.lineTotal,
                fixationLabel: line.fixationLabel,
                brandName: line.brandName,
                ...(line.catalogItem ? { configuration: catalogConfiguration(line.catalogItem) } : {}),
              })),
            });
          },
          pushToKeyCrm: async () => {
            // No-op unless KEYCRM_SYNC_ENABLED and the config is complete.
            await syncKeyCrmOrder({
              orderNumber: result.orderNumber,
              customerName: snapshot.customerName,
              customerPhone: snapshot.customerPhone,
              customerComment: snapshot.customerComment,
              managerNote: snapshot.managerNote,
              marketingUtm: snapshot.marketingUtm,
              contactMethod: snapshot.contactMethod,
              paymentOptionLabel: paymentOptionLabel(snapshot.paymentOption),
              deliveryMethod: snapshot.deliveryMethod,
              deliveryCityName: snapshot.deliveryCityName,
              deliveryPointRef: snapshot.deliveryPointRef,
              deliveryPointNumber: snapshot.deliveryPointNumber,
              deliveryPointName: snapshot.deliveryPointName,
              deliveryPointAddress: snapshot.deliveryPointAddress,
              deliveryStreetName: snapshot.deliveryStreetName,
              deliveryStreetType: snapshot.deliveryStreetType,
              deliveryHouse: snapshot.deliveryHouse,
              deliveryApartment: snapshot.deliveryApartment,
              subtotal: snapshot.subtotal,
              quantityDiscount: snapshot.quantityDiscount,
              discountTierKey: snapshot.discountTierKey,
              loyaltyDiscountAmount: snapshot.loyalty.discountAmount,
              total: snapshot.total,
              lines: quote.lines.map(line => ({
                sizeCode: isCatalogCartItem(line.item) ? '' : line.item.size,
                designSlug: isCatalogCartItem(line.item) ? '' : line.item.designSlug,
                brandSlug: isCatalogCartItem(line.item) ? '' : line.item.brandId,
                brandName: line.brandName,
                fixationKey: isCatalogCartItem(line.item) ? '' : line.item.fixation,
                fixationLabel: line.fixationLabel,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                basePrice: line.basePrice,
                logoExtra: line.logoExtra,
                fixationExtra: line.fixationExtra,
                ...(line.catalogItem ? { catalogItem: line.catalogItem, title: line.title } : {}),
              })),
            });
          },
          logError: (message, detail) => {
            console.error(message, { orderNumber: result.orderNumber, detail });
          },
        }, process.env.VERCEL === '1' ? waitUntil : undefined);

        return {
          ok: true,
          orderNumber: result.orderNumber,
          total: result.total,
          replayed: !result.created,
          ...(result.metaEvents?.length ? { metaEvents: result.metaEvents } : {}),
        };
      },
    });
  } catch (error) {
    if (error instanceof OrderStoreError && error.code === 'REPLAY_MISMATCH') {
      return { ok: false, code: 'ATTEMPT_REUSED', message: ATTEMPT_REUSED_MESSAGE };
    }
    console.error('Order creation failed', safeErrorDetail(error));
    if (error instanceof CartQuoteError) {
      return { ok: false, code: error.code, message: error.message };
    }
    return { ok: false, code: 'FAILED', message: 'Не вдалося оформити замовлення. Кошик збережено — спробуйте ще раз.' };
  }
}
