import { useNavigate } from "react-router-dom";
import { useEffect, useRef } from "react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import OutlineIcon from "../components/OutlineIcon";
import { useListings } from "../context/ListingContext";
import { isEditableReview, useReviews } from "../context/ReviewContext";
import { useOrders } from "../context/OrderContext";
import { useAuth } from "../context/AuthContext";
import { readNavigationState, writeNavigationState } from "../hooks/navigationState";
import { CompactReputationHeader } from "../components/ReputationSummary";
import { useReputationSnapshot } from "../hooks/useReputationRead";

const ORDER_SECTIONS = [
  { title: "Active Orders", statuses: ["Order Placed", "Preparing", "In Progress", "Seller Notified"] },
  { title: "Ready for Pickup", statuses: ["Ready for Pickup"], fulfillmentMethod: "pickup" },
  { title: "Out for Delivery", statuses: ["Out for Delivery"], fulfillmentMethod: "delivery" },
  { title: "Delivered Orders", statuses: ["Delivered"], fulfillmentMethod: "delivery" },
  { title: "Completed Pickup Orders", statuses: ["Completed"], fulfillmentMethod: "pickup" },
  { title: "Cancelled Orders", statuses: ["Cancelled"] },
];

function orderStatusPresentation(status) {
  if (["Preparing", "In Progress"].includes(status)) return { icon: "🟡", label: "Preparing", className: "bg-warning-soft text-warning-ink" };
  if (status === "Ready for Pickup") return { icon: "🟢", label: "Ready for Pickup", className: "bg-brand-soft text-brand" };
  if (status === "Completed") return { icon: "✅", label: "Completed", className: "bg-positive-soft text-positive-ink" };
  if (status === "Cancelled") return { icon: "", label: "Cancelled", className: "bg-danger-soft text-danger-ink" };
  return { icon: "", label: status, className: "bg-subtle text-soft" };
}

export default function Orders() {
  const navigate = useNavigate();
  const scrollRef = useRef(null);
  const savedOrdersState = readNavigationState("orders", { scrollTop: 0 });
  const { hasReviewedProduct, submittedReviews } = useReviews();
  const { user } = useAuth();
  const { buyerOrders } = useOrders();
  const { listings } = useListings();
  const orders = buyerOrders();

  useEffect(() => {
  }, [orders, user?.id]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = savedOrdersState.scrollTop;
    const scrollElement = scrollRef.current;
    const saveState = () => writeNavigationState("orders", { scrollTop: scrollElement?.scrollTop ?? 0 });
    scrollElement?.addEventListener("scroll", saveState, { passive: true });
    return () => {
      saveState();
      scrollElement?.removeEventListener("scroll", saveState);
    };
  }, []);

  return (
    <MobileScreenLayout>
      <Header title="My Orders" onBack={() => navigate(-1)} />
      <div ref={scrollRef} className="overflow-y-auto flex-1 no-scrollbar">
        {ORDER_SECTIONS.map((section) => {
          const sectionOrders = orders.filter((order) => (
            section.statuses.includes(order.status)
            && (!section.fulfillmentMethod || (order.fulfillmentMethod ?? "pickup") === section.fulfillmentMethod)
          ));
          return (
            <section key={section.title} className="py-2">
              <div className="flex items-center justify-between px-4 py-2">
                <h2 className="text-[16px] font-semibold tracking-[-0.32px]">{section.title}</h2>
                <span className="text-[12px] text-soft">{sectionOrders.length}</span>
              </div>
              {sectionOrders.length === 0 ? (
                <div className="px-4 py-3 text-[14px] text-soft">No orders here yet</div>
              ) : (
                <div className="flex flex-col gap-3 px-4">
                  {sectionOrders.map((order) => {
                    // Listings are created dynamically per seller (ListingContext), not
                    // the static mockData catalog, so look them up there. Fall back to a
                    // placeholder instead of hiding the order entirely if the listing was
                    // since removed — an order should never disappear from the buyer's list.
                    const product = listings.find((item) => item.id === order.productId)
                      ?? { id: order.productId, name: "Listing unavailable", shop: "", image: "" };
                    const ownReview = submittedReviews.find((review) => (
                      review.productId === order.productId && isEditableReview(review, user?.id)
                    ));
                    return <OrderRow key={order.id} order={order} product={product} reviewed={hasReviewedProduct(order.productId)} review={ownReview} navigate={navigate} />;
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </MobileScreenLayout>
  );
}

function OrderRow({ order, product, reviewed, review, navigate }) {
  const isCompleted = order.status === "Completed";
  const isCancelled = order.status === "Cancelled";
  const statusPresentation = orderStatusPresentation(order.status);
  const reputationSnapshot = useReputationSnapshot(order.sellerId ?? product.sellerId);
  const openOrderDetails = () => {
    const route = `/orders/${order.id.replace(/^ORD-/, "")}`;
    navigate(route);
  };

  return (
    <div onClick={openOrderDetails} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) openOrderDetails(); }} role="button" tabIndex={0} className="cursor-pointer border-b border-line p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[12px] text-soft">{order.id}</span>
        <span aria-label={`Order status: ${order.status}`} className={`flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium ${statusPresentation.className}`}>{statusPresentation.icon || (isCancelled && <OutlineIcon name="cancel" size={12} />)}{statusPresentation.label}</span>
      </div>
      <div className="flex w-full items-center gap-3 text-left">
        <img src={product.image} alt={product.name} className="h-16 w-16 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium">{product.name}</div>
          <div className="text-[12px] text-soft">{product.shop}</div>
          <div className="text-[12px] text-soft">Qty {order.quantity} • {order.date}</div>
          <CompactReputationHeader snapshot={reputationSnapshot} audience="seller" className="mt-1 max-w-full" />
        </div>
        <div className="text-[14px] font-semibold">${order.total.toFixed(2)}</div>
      </div>
      {isCompleted && !reviewed && <button onClick={(event) => { event.stopPropagation(); navigate(`/leave-review/${product.id}`); }} className="mt-3 w-full rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white">Leave Review</button>}
      {isCompleted && reviewed && <button onClick={(event) => { event.stopPropagation(); navigate(`/product/${product.id}/reviews`); }} className="mt-3 w-full rounded-lg border border-brand py-2.5 text-[14px] font-medium text-brand">View Your Review</button>}
      {isCompleted && reviewed && review && <button onClick={(event) => { event.stopPropagation(); navigate(`/edit-review/${review.databaseId ?? review.id}`, { state: { review } }); }} className="mt-3 w-full rounded-lg border border-brand py-2.5 text-[14px] font-medium text-brand">Edit Review</button>}
    </div>
  );
}
