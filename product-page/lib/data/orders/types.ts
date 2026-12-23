import type { ContactMethod } from '@/lib/cart/contact-method';
import type { CatalogItemSnapshot } from '@/lib/commerce/types';

export type OrderStoreBackend = 'directus' | 'supabase';

export class OrderStoreError extends Error {
  readonly code: 'CONFIG' | 'WRITE_FAILED' | 'NOT_READY' | 'REPLAY_MISMATCH';

  constructor(
    message: string,
    code: 'CONFIG' | 'WRITE_FAILED' | 'NOT_READY' | 'REPLAY_MISMATCH',
  ) {
    super(message);
    this.name = 'OrderStoreError';
    this.code = code;
  }
}

export type OrderDeliveryMethod = 'BRANCH' | 'POSTOMAT' | 'COURIER';

/** One line of the authoritative order snapshot (server-priced). */
export interface OrderItemSnapshot {
  sort: number;
  itemKey: string;
  title: string;
  designSlug: string | null;
  designLabel: string;
  sizeCode: string | null;
  sizeLabel: string;
  brandSlug: string | null;
  brandName: string;
  fixationKey: string | null;
  fixationLabel: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  quantityDiscountEligible: boolean;
  catalogItem?: CatalogItemSnapshot;
}

export interface OrderLoyaltySnapshot {
  /** Loyalty/promo number used for the discount — stored independently of customerPhone. */
  loyaltyPhone: string | null;
  eligible: boolean;
  discountPercent: number;
  discountAmount: number;
  /** Legacy audit flag: supplied loyalty phone that failed to normalize. Kept for historical rows. */
  phoneMismatch: boolean;
}

/**
 * Server-assembled authoritative order snapshot. Persistence concerns
 * (ids, order number, created_at) are owned by the repository/DB.
 */
export interface OrderSnapshot {
  /** UUID for the logical checkout attempt. Required on the Supabase path. */
  checkoutAttemptId: string | null;
  /** Canonical hash of material checkout intent (prices excluded). */
  requestFingerprint: string | null;
  customerName: string;
  customerPhone: string;
  customerComment: string | null;
  contactMethod: ContactMethod;
  /** Payment terms chosen at checkout ('prepayment_200' | 'full'); null for legacy/absent. */
  paymentOption: string | null;
  deliveryMethod: OrderDeliveryMethod;
  deliveryCityRef: string | null;
  deliveryCityName: string | null;
  deliveryPointRef: string | null;
  deliveryPointNumber: string | null;
  deliveryPointName: string | null;
  deliveryPointAddress: string | null;
  deliveryPointType: string | null;
  deliveryStreetRef: string | null;
  deliveryStreetName: string | null;
  deliveryStreetType: string | null;
  deliveryHouse: string | null;
  deliveryApartment: string | null;
  itemsQuantity: number;
  subtotal: number;
  quantityDiscount: number;
  loyalty: OrderLoyaltySnapshot;
  total: number;
  discountTierKey: string | null;
  /** Human freeform note only. Never loyalty JSON on the Supabase path. */
  managerNote: string | null;
  /** Validated campaign labels captured before checkout; not part of attempt identity. */
  marketingUtm?: import('@/lib/marketing/utm').MarketingUtm | null;
  items: OrderItemSnapshot[];
  /** Optional, server-built advertising events. Never sourced from checkout input. */
  meta?: { consentId: string; events: import('@/lib/meta/types').MetaEventDraft[] };
}

/** Persisted result of an order write (create or idempotent replay). */
export interface CreateOrderResult {
  id: string;
  orderNumber: string;
  total: number;
  /** false = idempotent replay of an existing order (no new rows). */
  created: boolean;
  metaEvents?: import('@/lib/meta/types').MetaBrowserEvent[];
}

/** Read-only replay probe used before the pricing gate. */
export interface ExistingOrderRef {
  id: string;
  orderNumber: string;
  total: number;
  requestFingerprint: string | null;
}

export interface OrderRepository {
  /**
   * Persist one order + its items. Supabase: atomic RPC only.
   * Directus: legacy single POST (rollback / production path).
   */
  createOrder(body: OrderSnapshot): Promise<CreateOrderResult>;
  /** Supabase only; returns null on the Directus path. */
  findOrderByAttemptId(attemptId: string): Promise<ExistingOrderRef | null>;
}
