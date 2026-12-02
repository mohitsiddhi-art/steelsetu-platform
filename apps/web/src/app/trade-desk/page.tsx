import Navbar from '@/components/layout/Navbar';
import TradeDeskCrmClient from '@/components/crm/TradeDeskCrmClient';
import QuoteBuilder from '@/components/crm/QuoteBuilder';
import OrderControl from '@/components/crm/OrderControl';
import { connection } from 'next/server';
import { getAllRfqs } from '@/services/rfqService';
import { getCurrentProfile } from '@/services/userService';
import { getStaffIdentity } from '@/services/authService';
import { getSuppliers } from '@/services/platformService';
import { getStaffOrders } from '@/services/orderService';

export const instant = false;

export default async function TradeDeskPage() {
  // Reads the session cookie (profile + staff claim), so it is request-time.
  await connection();

  const profile = await getCurrentProfile();
  const userIdentifier = profile?.id || 'anonymous';

  const staff = await getStaffIdentity();

  let initialRfqs: any[] = [];
  try {
    initialRfqs = await getAllRfqs();
  } catch (err) {
    console.error('Failed to load RFQs in TradeDesk server component:', err);
    initialRfqs = [];
  }

  // The supplier picker is only needed for the staff quote builder, and
  // `suppliers` is a public-read directory.
  const suppliers = staff
    ? (await getSuppliers()).map((s) => ({ id: s.id, name: s.name }))
    : [];

  const orders = staff ? await getStaffOrders() : [];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />

      <div className="mx-auto w-full max-w-7xl space-y-8 px-6 pt-8">
        {staff ? (
          <>
            <QuoteBuilder rfqs={initialRfqs} suppliers={suppliers} />
            <OrderControl orders={orders} />
          </>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <h2 className="text-sm font-bold text-white">Quote Builder — staff only</h2>
            <p className="mt-1 text-xs text-slate-400">
              Issuing a quotation requires a staff session. Sign in with a staff account
              (<span className="font-mono">app_metadata.staff = true</span>) to build and send private quote links. The
              database refuses the write for anyone else.
            </p>
          </div>
        )}
      </div>

      <TradeDeskCrmClient initialRfqs={initialRfqs} userIdentifier={userIdentifier} />
    </div>
  );
}
