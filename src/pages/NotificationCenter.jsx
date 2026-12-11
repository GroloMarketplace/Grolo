import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Settings } from "lucide-react";
import Header from "../components/Header";
import { useNotifications } from "../context/NotificationContext";
import { useAuth } from "../context/AuthContext";
import { useEvents } from "../context/EventContext";
import { formatRelativeTime } from "../utils/relativeTime";

function dateGroup(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Earlier";
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  if (startOfDate === startOfToday) return "Today";
  if (startOfDate === startOfToday - 86400000) return "Yesterday";
  return "Earlier";
}

function notificationAvatar(notification, storeAvatar = "") {
  return notification.actorAvatarUrl || notification.actor_avatar_url || notification.avatar_url || notification.avatar || notification.storeImageUrl || notification.store_image_url || notification.image || storeAvatar;
}

function notificationInitial(notification) {
  return (notification.actorUsername || notification.actor_name || notification.name || notification.title || "G").trim().charAt(0).toUpperCase();
}

function actorName(notification) {
  return notification.actorName || notification.actor_name || notification.actorUsername || notification.actor_username || notification.name || "Someone";
}

function listingName(notification) {
  const match = notification.message?.match(/[“"]([^”"]+)[”"]/);
  return notification.subjectTitle || notification.subject_title || notification.listingName || notification.listing_name || match?.[1] || "your listing";
}

function activityCopy(notification) {
  const person = actorName(notification);
  if (notification.type === "new_follower") return `${person} started following your store`;
  if (notification.type === "listing_favorited") return `${person} favorited ${listingName(notification)}`;
  if (notification.type === "review_received") return `${person} left a review on your listing`;
  if (notification.type === "new_message" || notification.type === "message_received") return `${person} sent you a message`;
  if (["event_attendance", "event_rsvp"].includes(notification.type)) return `${person} is attending ${listingName(notification)}`;
  if (["order_received", "order_created"].includes(notification.type)) return `${person} purchased ${listingName(notification)}`;
  if (notification.type === "order_preparing") return notification.message || `${person} has started preparing your order.`;
  if (notification.type === "order_ready_for_pickup") return notification.message || "Your order is ready for pickup.";
  if (notification.type === "order_completed") return notification.message || "Your order has been completed.";
  if (notification.type === "order_status") return notification.title || `${person} updated an order`;
  if (notification.type === "organizer_verification_request") return "New organizer verification request received.";
  if (notification.type === "market_announcement") return "New market announcement.";
  if (notification.type === "market_resource") return "New market resource available.";
  if (notification.type === "booth_assignment") return "Your booth assignment has been updated.";
  if (notification.type?.startsWith("market_application")) return notification.message || "Market application update.";
  return notification.title || "New community activity";
}

function notificationActions(notification) {
  if (notification.type === "new_follower") return [{ label: "View Profile", path: notification.relatedId ? `/profile/${notification.relatedId}` : null }];
  if (notification.type === "listing_favorited" || notification.type === "new_listing") return [{ label: "View Listing", path: notification.relatedId ? `/product/${notification.relatedId}` : null }];
  if (notification.type === "review_received") return [{ label: "View Review", path: "/my-shop/reviews" }, { label: "View Store", path: "/shop" }];
  if (notification.type === "new_message" || notification.type === "message_received") return [{ label: "Reply", path: notification.relatedId ? `/messages/${notification.relatedId}` : "/messages" }];
  if (["event_attendance", "event_rsvp"].includes(notification.type)) return [{ label: "View Event", path: notification.relatedId ? `/event/${notification.relatedId}` : null }];
  if (["order_received", "order_created", "order_status", "order_preparing", "order_ready_for_pickup", "order_completed"].includes(notification.type)) return [{ label: "View Order", path: notification.relatedId ? `/orders/${encodeURIComponent(notification.relatedId)}` : "/orders" }];
  if (notification.type === "organizer_verification_request") return [{ label: "Review Request", path: "/admin/verification-requests" }];
  if (notification.type === "market_announcement") return [{ label: "View Community", path: notification.relatedId ? `/vendor-community/${notification.relatedId}` : "/my-vendor-communities" }];
  if (notification.type === "market_resource") return [{ label: "View Resources", path: notification.relatedId ? `/vendor-community/${notification.relatedId}?section=resources` : "/my-vendor-communities" }];
  if (notification.type === "booth_assignment") return [{ label: "View Community", path: notification.relatedId ? `/vendor-community/${notification.relatedId}` : "/my-vendor-communities" }];
  if (notification.type === "market_application_payment_required") return [{ label: "Pay Now", path: notification.relatedId ? `/market/${notification.relatedId}` : "/my-vendor-communities" }];
  if (notification.type === "market_application_paid") return [{ label: "View Community", path: "/my-vendor-communities" }];
  return [];
}

function notificationPath(notification) {
  if (notification.type === "organizer_verification_request") return "/admin/verification-requests";
  if (notification.type === "market_announcement") return notification.relatedId ? `/vendor-community/${notification.relatedId}` : "/my-vendor-communities";
  if (notification.type === "market_resource") return notification.relatedId ? `/vendor-community/${notification.relatedId}?section=resources` : "/my-vendor-communities";
  if (notification.type === "booth_assignment") return notification.relatedId ? `/vendor-community/${notification.relatedId}` : "/my-vendor-communities";
  if (notification.type === "market_application_received") return notification.relatedId ? `/markets/${notification.relatedId}/applications` : "/markets";
  if (notification.type === "market_application_payment_required") return notification.relatedId ? `/market/${notification.relatedId}` : "/my-vendor-communities";
  if (notification.type?.startsWith("market_application_")) return "/my-vendor-communities";
  if (!notification.relatedId) return null;
  if (["order_received", "order_created", "order_status", "order_preparing", "order_ready_for_pickup", "order_completed"].includes(notification.type)) return `/orders/${encodeURIComponent(notification.relatedId)}`;
  if (notification.type === "review_received") return `/my-shop/reviews`;
  if (notification.type === "new_listing" || notification.type === "listing_favorited") return `/product/${notification.relatedId}`;
  if (notification.type === "promotion_created") return `/promotions/${notification.relatedId}`;
  if (notification.type === "new_message" || notification.type === "message_received") return `/messages/${notification.relatedId}`;
  if (["event_attendance", "event_rsvp"].includes(notification.type)) return `/event/${notification.relatedId}`;
  if (notification.type === "new_follower") return `/profile/${notification.relatedId}`;
  return null;
}

export default function NotificationCenter() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const storeAvatar = profile?.store_avatar_url || profile?.shop_avatar_url || profile?.avatar_url || profile?.avatar || "";
  const { notifications, loading, loadingMore, hasMore, loadMore, markRead } = useNotifications();
  const { confirmAttendance } = useEvents();
  const [attendanceResponses, setAttendanceResponses] = useState({});
  const [attendanceErrors, setAttendanceErrors] = useState({});
  const [autoReadIds, setAutoReadIds] = useState(null);
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;

  // Snapshot the notifications visible when the page opens, then mark them
  // read after 5 seconds. Notifications arriving afterward stay unread.
  useEffect(() => {
    if (loading || autoReadIds !== null) return;
    setAutoReadIds(notifications.filter((notification) => !notification.read && !notification.isRead).map((notification) => notification.id));
  }, [loading, notifications, autoReadIds]);

  useEffect(() => {
    if (!autoReadIds?.length) return undefined;
    const timer = window.setTimeout(() => {
      autoReadIds.forEach((id) => markReadRef.current(id));
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [autoReadIds]);
  const chronologicalNotifications = useMemo(
    () => [...notifications].sort((first, second) => new Date(second.created_at).getTime() - new Date(first.created_at).getTime()),
    [notifications],
  );
  const groupedNotifications = useMemo(
    () => ["Today", "Yesterday", "Earlier"].map((group) => ({
      group,
      items: chronologicalNotifications.filter((notification) => dateGroup(notification.created_at) === group),
    })).filter((section) => section.items.length),
    [chronologicalNotifications],
  );

  const openNotification = async (notification) => {
    if (!notification.read) await markRead(notification.id);
    const path = notificationPath(notification);
    if (path) navigate(path);
  };

  const respondToAttendance = async (notification, attended) => {
    setAttendanceErrors((current) => ({ ...current, [notification.id]: "" }));
    try {
      await confirmAttendance(notification.relatedId, attended);
      setAttendanceResponses((current) => ({ ...current, [notification.id]: attended ? "confirmed_attended" : "no_show" }));
      if (!notification.read) await markRead(notification.id);
    } catch (error) {
      setAttendanceErrors((current) => ({ ...current, [notification.id]: error?.message || "Unable to save your attendance response." }));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Header title="Notifications" onBack={() => navigate(-1)} right={<button type="button" aria-label="Notification settings" onClick={() => navigate("/notification-settings")} className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-brand-soft text-brand"><Settings className="h-4 w-4" /></button>} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        {loading && <p className="py-8 text-center text-[14px] text-soft">Loading notifications...</p>}
        {!loading && !chronologicalNotifications.length && (
          <div className="rounded-2xl border border-dashed border-brand/30 px-4 py-8 text-center">
            <p className="text-[17px] font-semibold">No activity yet</p>
            <p className="mt-1 text-[13px] text-soft">We&apos;ll keep you updated when something happens.</p>
          </div>
        )}
        <div className="flex flex-col gap-5">
          {groupedNotifications.map(({ group, items }) => (
            <section key={group} aria-labelledby={`notification-group-${group}`}>
              <h2 id={`notification-group-${group}`} className="mb-2 px-1 text-[12px] font-bold uppercase tracking-[0.12em] text-soft">{group}</h2>
              <div className="flex flex-col gap-2">
                {items.map((notification) => {
                  const avatar = notificationAvatar(notification, storeAvatar);
                  const subjectImage = notification.subjectImageUrl || notification.subject_image_url || "";
                  const actions = notificationActions(notification);
                  const isAttendanceConfirmation = notification.type === "event_attendance_confirmation" && !attendanceResponses[notification.id];
                  return (
                    <article key={notification.id} className={`rounded-2xl border px-3 py-3 transition-all ${notification.read ? "border-line bg-surface" : "border-brand/30 bg-brand-soft"}`}>
                      <button type="button" onClick={() => openNotification(notification)} className="w-full text-left active:scale-[0.99]">
                        <div className="flex items-center gap-3">
                          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-warning-soft">
                            {avatar ? <img src={avatar} alt={`${actorName(notification)} avatar`} className="h-full w-full object-cover" /> : <span className="text-[15px] font-bold text-brand">{notificationInitial(notification)}</span>}
                            {!notification.read && <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand" aria-label="Unread" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-[14px] font-semibold leading-5 text-ink">{activityCopy(notification)}</p>
                              <time className="shrink-0 pt-0.5 text-[11px] font-medium text-faint">{formatRelativeTime(notification.created_at)}</time>
                            </div>
                            <p className="mt-0.5 text-[13px] leading-5 text-soft">{notification.message}</p>
                          </div>
                          {subjectImage && (
                            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white bg-subtle shadow-sm">
                              <img src={subjectImage} alt="" className="h-full w-full object-cover" />
                            </div>
                          )}
                        </div>
                      </button>
                      {isAttendanceConfirmation && (
                        <div className="ml-14 mt-2 flex flex-wrap gap-2">
                          <button type="button" onClick={() => respondToAttendance(notification, true)} className="rounded-full border border-brand/30 bg-surface px-3 py-1.5 text-[12px] font-semibold text-brand transition-colors hover:bg-brand-soft">✅ Yes, I attended</button>
                          <button type="button" onClick={() => respondToAttendance(notification, false)} className="rounded-full border border-[#E7D5D5] bg-surface px-3 py-1.5 text-[12px] font-semibold text-[#A44] transition-colors hover:bg-danger-soft">❌ No, I didn&apos;t attend</button>
                          {attendanceErrors[notification.id] && <p role="alert" className="w-full text-[12px] text-red-600">{attendanceErrors[notification.id]}</p>}
                        </div>
                      )}
                      {actions.length > 0 && (
                        <div className="ml-14 mt-2 flex flex-wrap gap-2">
                          {actions.map((action) => (
                            <button
                              key={action.label}
                              type="button"
                              disabled={!action.path}
                              onClick={() => {
                                if (!notification.read) markRead(notification.id);
                                if (action.path) navigate(action.path);
                              }}
                              className="rounded-full border border-brand/30 bg-surface px-3 py-1.5 text-[12px] font-semibold text-brand transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        {hasMore && <button type="button" onClick={loadMore} disabled={loadingMore} className="mt-4 w-full rounded-lg border border-brand py-3 text-[14px] font-medium text-brand disabled:opacity-50">{loadingMore ? "Loading…" : "Load more"}</button>}
      </div>
    </div>
  );
}
