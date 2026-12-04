export default function PromotionsBanner({ count, onClick }) {
  return (
    <button type="button" onClick={onClick} className="mb-3 flex w-full items-center justify-between rounded-lg border border-brand/30 bg-brand-soft px-3 py-2.5 text-left text-[14px] font-medium text-brand">
      <span>🏷 Promotions ({count})</span>
      <span aria-hidden="true" className="text-[18px]">›</span>
    </button>
  );
}
