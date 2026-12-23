'use client';

import { useState } from 'react';
import { SteelProduct } from '@/types/steel';
import type { VariantSelection } from '@/lib/variantConfig';
import RfqModal from '@/components/common/RfqModal';
import { FileText } from 'lucide-react';

interface ProductDetailRfqProps {
  product: SteelProduct;
  /** Optional configured variant, carried into the RFQ body. */
  variant?: VariantSelection;
}

/** Sidebar action on the product detail page — opens the RFQ form. */
export default function ProductDetailRfq({ product, variant }: ProductDetailRfqProps) {
  const [open, setOpen] = useState(false);

  // A row is only unorderable when it is neither in stock nor flagged
  // "stock on request". Master-catalogue rows carry `inventory_tons = NULL`,
  // which maps to `inventoryTons = 0` + `stockOnRequest = true` — reading the
  // bare quantity would wrongly disable the CTA on those 50 rows.
  const outOfStock = !product.isInStock && !product.stockOnRequest;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={outOfStock}
        className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
      >
        {outOfStock ? 'Currently Unavailable' : 'Request Quotation'}
      </button>

      <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <FileText className="h-3 w-3" />
        No advance payment · Credit terms available
      </div>

      <RfqModal product={open ? product : null} variant={variant} onClose={() => setOpen(false)} />
    </>
  );
}
