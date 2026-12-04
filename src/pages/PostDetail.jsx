import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import FoundingMemberBadge from "../components/FoundingMemberBadge";
import OfficialBadge from "../components/OfficialBadge";
import ShareSheet from "../components/ShareSheet";
import ThreadedComments from "../components/ThreadedComments";
import { products, sellers } from "../data/mockData";
import { useRegrow } from "../context/RegrowContext";
import { useEngagement } from "../context/EngagementContext";
import { usePosts } from "../context/PostContext";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { useAuth } from "../context/AuthContext";
import { useAuthPrompt } from "../context/AuthPromptContext";
import { useListings } from "../context/ListingContext";
import DistanceLabel from "../components/DistanceLabel";
import TradeBadge from "../components/TradeBadge";
import { formatListingPrice } from "../utils/listingDisplay";
import { formatRelativeTime } from "../utils/relativeTime";
import { toggleCommentLike as persistCommentLike } from "../lib/api/commentLikes";
import { createComment, getComments } from "../lib/api/comments";
import { isSupabaseConfigured } from "../lib/supabaseClient";
import { useResolvedSeller } from "../hooks/useEntityResolution";
import UnavailableAccount from "../components/UnavailableAccount";
import TrustSafetyActions from "../components/TrustSafetyActions";
import { useBlockedAccount } from "../hooks/useBlockedAccount";

function imageReferenceMatches(first, second) {
  if (!first || !second) return true;
  return first.split("?")[0] === second.split("?")[0];
}

export default function PostDetail() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { state } = useLocation();
  const { posts } = usePosts();
  const post = posts.find((item) => String(item.id) === id);
  const { isRegrown, toggleRegrow } = useRegrow();
  const { getPostEngagement, updatePost, togglePostLike, incrementPostShares, togglePostRegrow } = useEngagement();
  const { settings: buyerProfile } = useBuyerSettings();
  const { user: authUser } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const { listings } = useListings();
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [showRegrowConfirm, setShowRegrowConfirm] = useState(false);
  const [comments, setComments] = useState(post?.commentItems ?? []);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const replyInputRef = useRef(null);
  const carouselRef = useRef(null);
  const resolvedSeller = useResolvedSeller(post?.sellerId ?? post?.authorId);
  const blocked = useBlockedAccount(post?.sellerId ?? post?.authorId);
  const seller = post ? resolvedSeller ?? sellers[post.sellerId] ?? Object.values(sellers).find((item) => item.name === post.name) : null;
  const isStorePost = Boolean(seller?.storeProfile || seller?.shopName || seller?.storeOpenedAt);
  const postAuthorName = isStorePost ? seller?.name ?? post?.name : post?.name ?? seller?.name;
  const postAvatar = isStorePost ? seller?.avatar ?? post?.avatar : post?.authorId === authUser?.id ? buyerProfile.avatar : seller?.avatar ?? post?.avatar;
  const openAuthorProfile = () => {
    if (isStorePost && seller?.id) navigate(`/seller/${encodeURIComponent(seller.id)}`);
    else if (post?.authorId) navigate(`/profile/${encodeURIComponent(post.authorId)}`);
  };
  const engagement = getPostEngagement(post);
  const regrown = post ? isRegrown(`post:${post.id}`) : false;
  const attachedProduct = post?.productId
    ? products.find((item) => item.id === post.productId) ?? listings.find((item) => item.id === post.productId)
    : null;
  const postImages = getPostImages(post);
  const formattedPostDate = formatPostDate(post?.createdAt);

  useEffect(() => {
    if (!post?.id || !isSupabaseConfigured) return undefined;
    let cancelled = false;
    getComments("post", post.id)
      .then((rows) => {
        if (!cancelled) {
          const commentItems = buildCommentTree(rows);
          setComments(commentItems);
          updatePost(post.id, { comments: countComments(commentItems) });
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [post?.id, updatePost]);

  useEffect(() => {
    if (!state?.notificationId) return;
    if (String(state.storedPostId) !== String(post?.id) || !imageReferenceMatches(state.notificationThumbnail, post?.image)) {
    }
  }, [state?.notificationId, state?.storedPostId, state?.notificationThumbnail, post?.id, post?.image]);

  const handleSubmitReply = async ({ text, parentComment }) => {
    if (!requireAuth(null, "post comments")) return;
    let reply = { id: `${parentComment ? "reply" : "comment"}-${Date.now()}`, username: buyerProfile.displayName, avatar: buyerProfile.avatar, timestamp: "now", likes: 0, text };
    try {
      if (isSupabaseConfigured && authUser?.id) {
        reply = await createComment({
          contentType: "post",
          contentId: post.id,
          parentCommentId: parentComment?.id,
          body: text,
          authorId: authUser.id,
          actorUsername: buyerProfile.username || buyerProfile.displayName,
          actorAvatarUrl: buyerProfile.avatar,
          thumbnailUrl: post.image,
        });
      }
      setComments((current) => {
        const next = parentComment ? addReplyToComment(current, parentComment.id, reply) : [reply, ...current];
        updatePost(post.id, { comments: countComments(next) });
        return next;
      });
    } catch {
    }
  };

  const handlePostLike = () => togglePostLike(post.id, post);
  const handleShareSuccess = () => incrementPostShares(post.id);
  const handlePostRegrow = () => {
    togglePostRegrow(post.id);
    toggleRegrow(`post:${post.id}`, regrown ? "🌱 Regrow removed" : "Post regrown", post);
    setShowRegrowConfirm(false);
  };

  const handleCommentLike = async (comment, nextLiked) => {
    if (!authUser?.id) {
      requireAuth(null, "like comments");
      return;
    }
    await persistCommentLike({
      commentId: comment.id,
      userId: authUser.id,
      commentOwnerId: comment.authorId,
      actorUsername: authUser.user_metadata?.username ?? authUser.email,
      actorAvatarUrl: buyerProfile.avatar,
      postId: post.id,
      quote: comment.text,
      thumbnailUrl: postImages[0] ?? post.image,
    });
    void nextLiked;
  };

  useEffect(() => {
    setActiveImageIndex(0);
    carouselRef.current?.scrollTo({ left: 0 });
  }, [post?.id]);

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return undefined;
    const handleScroll = () => {
      const index = Math.round(carousel.scrollLeft / Math.max(1, carousel.clientWidth));
      setActiveImageIndex((current) => current === index ? current : index);
    };
    carousel.addEventListener("scroll", handleScroll, { passive: true });
    return () => carousel.removeEventListener("scroll", handleScroll);
  }, [postImages.length]);

  const scrollToImage = (index) => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    const nextIndex = Math.max(0, Math.min(index, postImages.length - 1));
    carousel.scrollTo({ left: nextIndex * carousel.clientWidth, behavior: "smooth" });
    setActiveImageIndex(nextIndex);
  };

  if (blocked) return <UnavailableAccount onBack={() => navigate(-1)} />;

  if (!post) {
    return <MobileScreenLayout><Header title="Post" onBack={() => navigate(-1)} /><div className="p-6 text-center text-[14px] text-[#828282]">Post not found</div></MobileScreenLayout>;
  }

  return (
    <MobileScreenLayout>
      <Header title="Post Detail" onBack={() => navigate(-1)} />
      <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <div className="flex items-center gap-3">

          <button type="button" onClick={openAuthorProfile} aria-label={`Open ${postAuthorName} profile`} className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"><img src={postAvatar} alt={postAuthorName} className="h-10 w-10 rounded-full object-cover" /></button>
          <div className="min-w-0 flex-1"><div className="flex items-center gap-1"><button type="button" onClick={openAuthorProfile} className="truncate text-left text-[16px] font-semibold text-brand hover:underline">{postAuthorName}</button><OfficialBadge accountId={post?.sellerId ?? post?.authorId} /><FoundingMemberBadge sellerId={post.sellerId} iconOnly /></div><div className="flex flex-col gap-1 text-[12px] text-[#828282]"><DistanceLabel content={post} /><span>{post.location ?? seller?.location ?? "Local community"} · {formatRelativeTime(post?.createdAt) || post?.time}{formattedPostDate ? ` · ${formattedPostDate}` : ""}</span></div></div>
          <TrustSafetyActions contentType="post" contentId={post.id} reportedUserId={post.authorId ?? post.sellerId} blockUserId={post.authorId ?? post.sellerId} compact />
        </div>
        {postImages.length > 0 && (
          <div className="relative mt-5">
            <div
              ref={carouselRef}
              className="flex snap-x snap-mandatory overflow-x-auto no-scrollbar"
              aria-label="Post images"
              role="region"
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") scrollToImage(activeImageIndex - 1);
                if (event.key === "ArrowRight") scrollToImage(activeImageIndex + 1);
              }}
            >
              {postImages.map((image, index) => (
                <img
                  key={`${image}-${index}`}
                  src={image}
                  alt={`Post image ${index + 1}`}
                  className="aspect-square w-full shrink-0 snap-center object-cover"
                />
              ))}
            </div>
            {postImages.length > 1 && (
              <>
                <button type="button" aria-label="Previous image" onClick={() => scrollToImage(activeImageIndex - 1)} className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[18px] text-[#1E1E1E] shadow-sm">‹</button>
                <button type="button" aria-label="Next image" onClick={() => scrollToImage(activeImageIndex + 1)} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[18px] text-[#1E1E1E] shadow-sm">›</button>
                <div className="mt-2 flex justify-center gap-1.5" aria-label={`${activeImageIndex + 1} of ${postImages.length}`}>
                  {postImages.map((_, index) => (
                    <button key={index} type="button" aria-label={`Go to image ${index + 1}`} onClick={() => scrollToImage(index)} className={`h-1.5 w-1.5 rounded-full ${index === activeImageIndex ? "bg-brand" : "bg-[#D9D9D9]"}`} />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <p className="mt-5 whitespace-pre-wrap text-[16px] leading-7">{post.body}</p>
        {formattedPostDate && <p className="mt-2 text-[12px] text-[#828282]">Posted {formattedPostDate}</p>}
        {attachedProduct && (
          <button
            type="button"
            onClick={() => navigate(`/product/${attachedProduct.id}`, { state: { sellerId: attachedProduct.sellerId } })}
            className="mt-4 w-full rounded-lg border border-[#E6E6E6] p-3 text-left"
          >
            <p className="mb-2 text-[12px] font-medium text-[#828282]">Attached Listing</p>
            <div className="flex items-center gap-3">
              {attachedProduct.image && <img src={attachedProduct.image} alt={attachedProduct.name} className="h-12 w-12 shrink-0 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{attachedProduct.name}</p>
                <p className="text-[13px] text-brand">{formatListingPrice(attachedProduct)}</p>
                <p className="text-[12px] text-[#828282]">Seller: {sellers[attachedProduct.sellerId]?.name ?? attachedProduct.shop}</p>
                <TradeBadge listing={attachedProduct} compact className="mt-1" />
              </div>
            </div>
          </button>
        )}
        <div className="mt-3 flex items-center gap-4 text-[13px] text-[#5D6D64]" aria-label="Post engagement summary"><span>{engagement.likes} likes</span><span>{engagement.comments} comments</span><span>{engagement.shares} shares</span></div>
        <div className="mt-6 flex items-center justify-between border-y border-[#E6E6E6] py-3"><EngagementButton label={null} active={engagement.liked} ariaLabel="Like post" onClick={handlePostLike}><LikeIcon active={engagement.liked} /></EngagementButton><EngagementButton label={null} ariaLabel="View comments" onClick={() => navigate("/comments", { state: { content: { type: "post", post } } })}><CommentIcon /></EngagementButton><EngagementButton label={null} ariaLabel="Share post" onClick={() => setShowShareSheet(true)}><ShareIcon /></EngagementButton><EngagementButton label={null} active={regrown} ariaLabel="Regrow post" onClick={() => setShowRegrowConfirm(true)}><RegrowIcon active={regrown} /></EngagementButton></div>
        <section className="mt-6 border-t border-[#E6E6E6] pt-5">
          <h2 className="text-[18px] font-semibold">Comments</h2>
          {state?.commentId && !findComment(comments, state.commentId) ? <p className="mt-3 rounded-lg bg-[#F5F5F5] p-3 text-[14px] text-[#828282]">This comment is no longer available.</p> : (
            <div className="mt-4">
              <ThreadedComments
                comments={comments}
                currentUser={{ username: buyerProfile.displayName, avatar: buyerProfile.avatar }}
                initialCommentId={state?.commentId}
                highlightedCommentId={state?.replyId ?? state?.commentId}
                focusReply={state?.focusReply}
                inputRef={replyInputRef}
                onSubmit={handleSubmitReply}
                onLikeComment={handleCommentLike}
              />
            </div>
          )}
        </section>
        <button type="button" onClick={() => navigate(`/seller/${post.sellerId}`, { state: { fromPost: true, feedOrigin: state?.feedOrigin } })} className="mt-5 w-full rounded-lg border border-brand py-3 text-[14px] font-medium text-brand">View Store</button>
      </div>

      {showShareSheet && <ShareSheet content={{ type: "post", title: post.body, name: post.name, sharePath: `/post/${post.id}` }} onClose={() => setShowShareSheet(false)} onSuccess={() => { handleShareSuccess(); setShowShareSheet(false); }} />}
      {showRegrowConfirm && <div className="absolute inset-0 z-50 flex items-end bg-black/30"><div className="w-full rounded-t-2xl bg-white p-5"><h2 className="text-[18px] font-semibold">Confirm Regrow</h2><p className="mt-2 text-[14px] text-[#4F4F4F]">Share this post to the community feed?</p><div className="mt-5 flex gap-3"><button type="button" onClick={() => setShowRegrowConfirm(false)} className="flex-1 rounded-lg border border-brand py-3 text-[14px] font-medium text-brand">Cancel</button><button type="button" onClick={handlePostRegrow} className="flex-1 rounded-lg bg-brand py-3 text-[14px] font-medium text-white">Regrow Post</button></div></div></div>}
    </MobileScreenLayout>
  );
}

function buildCommentTree(rows) {
  const byId = new Map(rows.map((comment) => [String(comment.id), { ...comment, replies: [] }]));
  const roots = [];
  byId.forEach((comment) => {
    const parent = comment.parentCommentId && byId.get(String(comment.parentCommentId));
    if (parent) parent.replies.push(comment);
    else roots.push(comment);
  });
  return roots;
}

function countComments(comments) {
  return comments.reduce((count, comment) => count + 1 + countComments(comment.replies ?? []), 0);
}

function findComment(comments, id) {
  for (const comment of comments) {
    if (String(comment.id) === String(id)) return comment;
    const nested = findComment(comment.replies ?? [], id);
    if (nested) return nested;
  }
  return null;
}

function addReplyToComment(comments, parentId, reply) {
  return comments.map((comment) => {
    if (String(comment.id) === String(parentId) || containsComment(comment.replies ?? [], parentId)) {
      return { ...comment, replies: [...(comment.replies ?? []), reply] };
    }
    return comment;
  });
}

function containsComment(comments, id) {
  return comments.some((comment) => String(comment.id) === String(id) || containsComment(comment.replies ?? [], id));
}

function getPostImages(post) {
  const media = post?.media?.length
    ? post.media.map((item) => typeof item === "string" ? item : item.url).filter(Boolean)
    : post?.images?.length ? post.images.filter(Boolean) : post?.image ? [post.image] : [];
  const images = media.filter((url) => /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i.test(url) || url.startsWith("data:image/"));
  return images.length ? images : media;
}

function formatPostDate(createdAt) {
  if (!createdAt) return "";
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function EngagementButton({ children, label, onClick, ariaLabel, active }) {
  return <button type="button" onClick={onClick} aria-label={ariaLabel} aria-pressed={active} className="flex items-center gap-2 text-[14px] font-medium text-[#1E1E1E]">{children}{label !== null && <span>{label}</span>}</button>;
}
function LikeIcon({ active }) { return <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M17.37 3.84a4.13 4.13 0 0 0-6.49-.5L10 4.22l-.88-.88a4.13 4.13 0 0 0-6.13 5.5l.63.88L10 17.19l6.48-6.48.63-.88a4.13 4.13 0 0 0 .26-6.49Z" stroke={active ? "#098863" : "#1E1E1E"} fill={active ? "#098863" : "none"} strokeWidth="2" /></svg>; }
function CommentIcon() { return <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M17.5 12.5a1.67 1.67 0 0 1-1.67 1.67H5.83L2.5 17.5V4.17A1.67 1.67 0 0 1 4.17 2.5h11.66a1.67 1.67 0 0 1 1.67 1.67v8.33Z" stroke="#1E1E1E" strokeWidth="2" /></svg>; }
function ShareIcon() { return <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M18.33 1.67 9.17 10.83M9.17 10.83 1.67 7.5l16.66-5.83-5.83 16.66-3.33-7.5Z" stroke="#1E1E1E" strokeWidth="2" /></svg>; }
function RegrowIcon({ active }) { return <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M5.83 7.5 2.5 4.17 5.83.83M2.5 4.17h11.67a3.33 3.33 0 0 1 3.33 3.33v1.67M14.17 12.5l3.33 3.33-3.33 3.34M17.5 15.83H5.83A3.33 3.33 0 0 1 2.5 12.5v-1.66" stroke={active ? "#098863" : "#1E1E1E"} strokeWidth="2" /></svg>; }
