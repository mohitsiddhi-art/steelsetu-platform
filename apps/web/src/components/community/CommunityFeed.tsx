'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  CommunityRoomId,
  CommunityRoom,
  CommunityPoll,
  TechnicalQaItem,
  BuyRequirementItem,
  LogisticsUpdateItem,
  getRooms,
  getPoll,
  getTechnicalQas,
  getBuyRequirements,
  getLogisticsUpdates,
} from '@/services/communityService';
import PollWidget from './PollWidget';
import QuestionCard from './QuestionCard';
import ConvertToRfqModal from './ConvertToRfqModal';
import AskQuestionForm from './AskQuestionForm';
import PostBuyRequirementForm from './PostBuyRequirementForm';
import ReportButton from './ReportButton';
import { TrendingUp, ShieldCheck, Search, Zap, Truck } from 'lucide-react';

export default function CommunityFeed() {
  const [rooms, setRooms] = useState<CommunityRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<CommunityRoomId>('mandi-rates-sentiment');
  const [poll, setPoll] = useState<CommunityPoll | null>(null);
  const [qas, setQas] = useState<TechnicalQaItem[]>([]);
  const [buys, setBuys] = useState<BuyRequirementItem[]>([]);
  const [logistics, setLogistics] = useState<LogisticsUpdateItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBuyForRfq, setSelectedBuyForRfq] = useState<BuyRequirementItem | null>(null);

  const load = useCallback(async () => {
    const [r, p, q, b, l] = await Promise.all([
      getRooms(),
      getPoll(),
      getTechnicalQas(),
      getBuyRequirements(),
      getLogisticsUpdates(),
    ]);
    setRooms(r);
    setPoll(p);
    setQas(q);
    setBuys(b);
    setLogistics(l);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredQas = qas.filter(
    (item) =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.content.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredBuys = buys.filter(
    (item) =>
      item.requirement.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.company.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredLogistics = logistics.filter(
    (item) =>
      item.route.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.vehicleType.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Per-room item counts, counted from the rows actually loaded for that room.
  //
  // This replaces `room.activeCount`, which rendered a "N Active Traders" figure
  // for every room. That figure came from `community_groups.member_count` via a
  // slug lookup that never matched (`mandi-rates-sentiment` vs a `buyers` /
  // `logistics` slug set), so it fell through to `?? 0` and printed "0 Active
  // Traders" on all four tabs — a number asserting a headcount that was neither
  // measured nor even looked up. A count of the room's own rows is checkable
  // against the list printed underneath it.
  const roomCounts: Record<CommunityRoomId, number> = {
    'mandi-rates-sentiment': 0,
    'buy-rfq-exchange': filteredBuys.length,
    'technical-qa-standards': filteredQas.length,
    'logistics-transport': filteredLogistics.length,
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <span className="px-2.5 py-1 rounded-md bg-blue-600/20 text-blue-400 border border-blue-500/30 text-[10px] font-mono font-bold uppercase tracking-wider">
            Burrabazar Trade Community
          </span>
          <h2 className="text-xl md:text-2xl font-bold text-white mt-2">Community Exchange &amp; Mandi Discussions</h2>
          <p className="text-xs text-slate-400 mt-1">Community steel sentiment, buy requirements, technical Q&amp;A and freight notes. Nothing here is a live price feed.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-xl bg-slate-800/80 text-slate-300 border border-white/10 text-xs font-mono font-bold">
            Indicative · not a live feed
          </span>
        </div>
      </div>

      {/* Room Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {rooms.map((room) => {
          const isActive = activeRoom === room.id;
          return (
            <button
              key={room.id}
              onClick={() => setActiveRoom(room.id)}
              className={`p-4 rounded-2xl border text-left transition-all ${
                isActive
                  ? 'bg-gradient-to-br from-blue-600/25 to-slate-900 border-blue-500/60 shadow-lg shadow-blue-500/10 text-white'
                  : 'ss-glass border-white/10 hover:border-white/20 text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ss-blue">
                  {roomCounts[room.id] > 0
                    ? `${roomCounts[room.id]} ${roomCounts[room.id] === 1 ? 'post' : 'posts'}`
                    : 'Sentiment thread'}
                </span>
                {isActive && <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />}
              </div>
              <h4 className="text-sm font-bold text-white mb-1">{room.name}</h4>
              <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">{room.description}</p>
            </button>
          );
        })}
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between ss-glass p-4 rounded-2xl border border-white/10">
        <div className="relative w-full md:w-96">
          <input
            type="text"
            placeholder="Search discussions, standards, requirements, transport..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-xl py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-ss-blue"
          />
          <Search className="absolute left-3.5 top-3 text-slate-500" size={14} />
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400 w-full md:w-auto justify-end">
          <span className="font-mono">Active Room: <strong className="text-white">{rooms.find(r => r.id === activeRoom)?.name}</strong></span>
        </div>
      </div>

      {/* Room Content Render */}
      <div className="space-y-6">
        {activeRoom === 'mandi-rates-sentiment' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="ss-glass rounded-2xl p-6 border border-white/10 space-y-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <TrendingUp size={16} className="text-ss-orange" /> Mandi sentiment — the desk&apos;s read
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  A qualitative note on where the Burrabazar lanes stand, written by the trade desk.
                  It is the desk&apos;s opinion, not a measured index — no price series sits behind it.
                </p>
                <div className="grid grid-cols-3 gap-4 pt-2">
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 text-center">
                    <p className="text-[10px] text-slate-500 uppercase">TMT 12mm — desk read</p>
                    <p className="text-sm font-extrabold text-emerald-400 font-mono mt-1">Firm</p>
                  </div>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 text-center">
                    <p className="text-[10px] text-slate-500 uppercase">PPGL demand — desk read</p>
                    <p className="text-sm font-extrabold text-ss-blue font-mono mt-1">High (PEB)</p>
                  </div>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 text-center">
                    <p className="text-[10px] text-slate-500 uppercase">Liquidity — desk read</p>
                    <p className="text-sm font-extrabold text-amber-400 font-mono mt-1">Stable</p>
                  </div>
                </div>
                <p className="pt-1 text-[10px] italic text-slate-500">
                  *Qualitative trader sentiment — not a measured price index. Confirm live rates via the Trade Desk.
                </p>
              </div>
            </div>
            <div>{poll && <PollWidget initialPoll={poll} />}</div>
          </div>
        )}

        {activeRoom === 'buy-rfq-exchange' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Zap size={16} className="text-ss-blue" /> Commercial Buy Requirements & Spot Lifting
              </h3>
              <span className="text-xs text-slate-400">Posted by members — not independently verified</span>
            </div>

            <PostBuyRequirementForm onPosted={load} />

            {filteredBuys.length === 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
                <p className="text-sm font-semibold text-slate-200">No buy requirements posted yet.</p>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                  Post one above and the trade desk will match it against the catalogue — or send the
                  specification straight to the desk on WhatsApp +91 98830 51500.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredBuys.map((buy) => (
                <div key={buy.id} className="ss-glass rounded-2xl p-5 border border-white/10 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex justify-between items-start mb-2">
                      <span className="px-2 py-0.5 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-md text-[10px] font-mono font-bold">
                        {buy.quantityTons} MT Requirement
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">{buy.createdAt}</span>
                    </div>
                    <h4 className="text-sm font-bold text-white mb-2">{buy.company}</h4>
                    <p className="text-xs text-slate-300 leading-relaxed mb-3">&quot;{buy.requirement}&quot;</p>
                    <div className="flex justify-between items-center text-[11px] text-slate-400 font-mono border-t border-white/5 pt-2">
                      <span>Location: <strong className="text-slate-200">{buy.location}</strong></span>
                      <span>Target: <strong className="text-amber-400">{buy.targetPrice}</strong></span>
                    </div>
                    <div className="mt-2 flex justify-end">
                      <ReportButton targetType="buy_requirement" targetId={buy.id} />
                    </div>
                  </div>

                  <button
                    onClick={() => setSelectedBuyForRfq(buy)}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition-all"
                  >
                    [⚡ Convert to RFQ via Singhi Trade Desk →]
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeRoom === 'technical-qa-standards' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck size={16} className="text-emerald-400" /> Technical Q&A & BIS Standards (IS 1786 / IS 277)
              </h3>
              <span className="text-xs text-slate-400">Community answers — not a professional certification</span>
            </div>

            <AskQuestionForm onPosted={load} />

            {filteredQas.length === 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
                <p className="text-sm font-semibold text-slate-200">No questions asked yet.</p>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                  Ask the first one above — grade, standard or site context helps the desk answer
                  precisely.
                </p>
              </div>
            )}

            <div className="space-y-4">
              {filteredQas.map((qa) => (
                <QuestionCard key={qa.id} item={qa} onAnswered={load} />
              ))}
            </div>
          </div>
        )}

        {activeRoom === 'logistics-transport' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Truck size={16} className="text-ss-orange" /> Logistics, Trailer Freight & Yard Loading Updates
              </h3>
              <span className="text-xs text-slate-400">Desk-posted freight notes</span>
            </div>

            {filteredLogistics.length === 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
                <p className="text-sm font-semibold text-slate-200">No freight notes posted yet.</p>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                  Lane rates and loading availability are posted here by the desk as they are
                  confirmed. For a specific lane today, ask on WhatsApp +91 98830 51500.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {filteredLogistics.map((log) => (
                <div key={log.id} className="ss-glass rounded-2xl p-5 border border-white/10 flex flex-col justify-between gap-4">
                  <div>
                    <span className="px-2 py-0.5 bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded text-[9px] font-mono font-bold mb-2 inline-block">
                      {log.vehicleType}
                    </span>
                    <h4 className="text-sm font-bold text-white mb-1">{log.route}</h4>
                    <p className="text-xs font-mono text-emerald-400 font-bold mb-3">{log.ratePerMt}</p>
                    <p className="text-[11px] text-slate-300">Status: <strong className="text-white">{log.availability}</strong></p>
                  </div>
                  <div className="border-t border-white/5 pt-3 flex justify-between items-center text-[10px] text-slate-500 font-mono">
                    <span>Updated {log.updatedAt}</span>
                    <a href="https://wa.me/919883051500" target="_blank" rel="noopener noreferrer" className="text-ss-blue hover:underline">Book Truck →</a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConvertToRfqModal item={selectedBuyForRfq} onClose={() => setSelectedBuyForRfq(null)} />
    </div>
  );
}
