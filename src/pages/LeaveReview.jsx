import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import StarRating from "../components/StarRating";
import { products, sellers } from "../data/mockData";
import { useAuth } from "../context/AuthContext";
import { isEditableReview, useReviews } from "../context/ReviewContext";
import { useListings } from "../context/ListingContext";
import { isTemporaryImageSource, removeImage, uploadImage } from "../lib/imageStorage";

export default function LeaveReview() {
  const { productId, reviewId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const { user } = useAuth();
  const { addReview, updateReview, submittedReviews, completedOrderForProduct, hasReviewedProduct } = useReviews();
  const { listings } = useListings();

  const isEditing = Boolean(reviewId);
  const editingReview = useMemo(() => {
    if (!isEditing) return null;
    const matches = (review) => String(review?.databaseId ?? review?.id) === String(reviewId);
    const fromState = location.state?.review;
    if (fromState && matches(fromState)) return fromState;
    return submittedReviews.find(matches);
  }, [isEditing, reviewId, location.state, submittedReviews]);

  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [prefilled, setPrefilled] = useState(false);
  const [waitedForReview, setWaitedForReview] = useState(false);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      photosRef.current.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
    };
  }, []);

  useEffect(() => {
    if (!isEditing) return undefined;
    const timer = setTimeout(() => setWaitedForReview(true), 2000);
    return () => clearTimeout(timer);
  }, [isEditing]);

  useEffect(() => {
    if (!isEditing || prefilled || !editingReview) return;
    setRating(Number(editingReview.rating) || 0);
    setText(editingReview.text ?? editingReview.body ?? "");
    setPhotos(
      (Array.isArray(editingReview.photos) ? editingReview.photos : [])
        .filter((url) => typeof url === "string" && /^https:\/\//i.test(url) && !isTemporaryImageSource(url))
        .map((url) => ({ previewUrl: url, existingUrl: url })),
    );
    setPrefilled(true);
  }, [isEditing, prefilled, editingReview]);

  const resolvedProductId = isEditing ? editingReview?.productId ?? productId : productId;
  const product = products.find((item) => [item.id, item.databaseId, item.legacyId].filter(Boolean).map(String).includes(String(resolvedProductId)))
    ?? listings.find((item) => [item.id, item.databaseId, item.legacyId].filter(Boolean).map(String).includes(String(resolvedProductId)));
  const seller = product
    ? sellers[product.sellerId] ??
      Object.values(sellers).find((s) => s.name === product.shop)
    : null;
  const completedOrder = completedOrderForProduct(productId);
  const purchased = Boolean(completedOrder);
  const alreadyReviewed = hasReviewedProduct(productId);
  const isOwnReview = Boolean(editingReview) && String(editingReview.reviewerId ?? editingReview.buyerId ?? "") === String(user?.id ?? "");
  const canEdit = isEditableReview(editingReview, user?.id);

  useEffect(() => {
  }, [alreadyReviewed, completedOrder, productId, purchased]);

  const handlePhotos = (event) => {
    const files = Array.from(event.target.files ?? []);
    setPhotos((prev) => [
      ...prev,
      ...files.map((file) => ({ file, previewUrl: URL.createObjectURL(file) })),
    ]);
    event.target.value = "";
  };

  const removePhoto = (previewUrl) => {
    URL.revokeObjectURL(previewUrl);
    setPhotos((prev) => prev.filter((p) => p.previewUrl !== previewUrl));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const uploadedUrls = await Promise.all(
        photos.map(async (photo) => {
          if (photo.existingUrl) return photo.existingUrl;
          const { url } = await uploadImage(photo.file, { userId: user?.id, kind: "review", folder: "reviews" });
          return url;
        }),
      );
      if (isEditing) {
        const updatedReview = await updateReview(editingReview, {
          rating,
          text: text.trim(),
          photos: uploadedUrls,
        });
        if (!updatedReview) {
          setSubmitError("We couldn't save your changes. Please try again.");
          return;
        }
        const removedUrls = (Array.isArray(editingReview.photos) ? editingReview.photos : [])
          .filter((url) => typeof url === "string" && !isTemporaryImageSource(url) && !uploadedUrls.includes(url));
        removedUrls.forEach((url) => {
          removeImage(url, user?.id).catch(() => {});
        });
      } else {
        const createdReview = await addReview({
          productId: product.id,
          sellerId: seller?.id ?? product.sellerId,
          rating,
          text: text.trim(),
          photos: uploadedUrls,
        });
        if (!createdReview) {
          setSubmitError("We couldn't save your review. Please try again.");
          return;
        }
      }
      photos.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
      setSubmitted(true);
    } catch (error) {
      console.error("Review submission failed", error);
      setSubmitError(error?.message || "We couldn't submit your review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <MobileScreenLayout>
        <Header title={isEditing ? "Edit Review" : "Leave a Review"} />
        <div className="overflow-y-auto flex-1 no-scrollbar px-6 py-12 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-full bg-brand flex items-center justify-center mb-6">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
              <path
                d="M20 6L9 17l-5-5"
                stroke="white"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="text-[24px] font-semibold mb-3">
            Thanks for supporting local!
          </h1>
          <p className="text-[14px] text-ink/70 mb-8">
            {isEditing
              ? "Your review has been updated."
              : `Your review has been added to ${product.name} and ${product.shop}.`}
          </p>
          <button
            onClick={() => navigate(`/product/${product.id}`, { replace: true })}
            className="w-full bg-brand text-white py-3 rounded-lg font-medium text-[16px]"
          >
            Return to Listing
          </button>
        </div>
      </MobileScreenLayout>
    );
  }

  if (isEditing && !editingReview && !waitedForReview) {
    return (
      <MobileScreenLayout>
        <Header title="Edit Review" onBack={() => navigate(-1)} />
        <div className="overflow-y-auto flex-1 no-scrollbar px-4 py-8 text-center">
          <p className="text-[14px] text-soft">Loading your review...</p>
        </div>
      </MobileScreenLayout>
    );
  }

  if (!product || (isEditing ? !canEdit : !purchased || alreadyReviewed)) {
    return (
      <MobileScreenLayout>
        <Header title={isEditing ? "Edit Review" : "Leave a Review"} onBack={() => navigate(-1)} />
        <div className="overflow-y-auto flex-1 no-scrollbar px-4 py-8 text-center">
          <p className="text-[14px] text-soft">
            {isEditing
              ? !editingReview
                ? "We couldn't find this review."
                : !isOwnReview
                  ? "You can only edit reviews you submitted."
                  : "This review can no longer be edited."
              : alreadyReviewed
                ? "You have already reviewed this product."
                : "You can only review products from completed purchases."}
          </p>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title={isEditing ? "Edit Review" : "Leave a Review"} onBack={() => navigate(-1)} />
      <form
        onSubmit={handleSubmit}
        className="overflow-y-auto flex-1 no-scrollbar px-4 py-4 flex flex-col gap-6"
      >
        {/* Product Information */}
        <div className="flex items-center gap-3 p-3 bg-subtle rounded-lg">
          <img
            src={product.image}
            alt={product.name}
            className="w-16 h-16 rounded-lg object-cover shrink-0"
          />
          <div className="flex-1">
            <div className="text-[16px] font-medium">{product.name}</div>
            <div className="text-[14px] text-soft">{product.shop}</div>
          </div>
        </div>

        {/* Star Rating */}
        <div>
          <label className="block text-[14px] font-medium mb-2">Your Rating</label>
          <StarRating rating={rating} size={32} onChange={setRating} />
        </div>

        {/* Written Review */}
        <div>
          <label className="block text-[14px] font-medium mb-2">Your Review</label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows="5"
            placeholder="Tell others about your experience"
            className="w-full px-4 py-3 rounded-lg border border-line focus:outline-none focus:border-brand resize-none text-[14px]"
            required
          />
        </div>

        {/* Photo Upload */}
        <div>
          <label className="block text-[14px] font-medium mb-2">
            Photos <span className="text-soft font-normal">(optional)</span>
          </label>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotos}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="w-full px-4 py-8 rounded-lg border-2 border-dashed border-line flex flex-col items-center justify-center gap-2 bg-subtle"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-soft">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
              <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round" />
              <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-[14px] text-soft">Upload photos</span>
          </button>

          {photos.length > 0 && (
            <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar">
              {photos.map(({ previewUrl }) => (
                <div key={previewUrl} className="relative shrink-0">
                  <img
                    src={previewUrl}
                    alt="Review photo preview"
                    className="w-20 h-20 rounded-lg object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => removePhoto(previewUrl)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#2C2C2C] text-white text-[12px] leading-none flex items-center justify-center"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Submit */}
        {submitError && (
          <p className="text-[14px] text-red-600">{submitError}</p>
        )}
        <button
          type="submit"
          disabled={rating === 0 || submitting}
          className="w-full bg-brand text-white py-3 rounded-lg font-medium text-[16px] disabled:opacity-50"
        >
          {submitting ? "Submitting..." : isEditing ? "Save Changes" : "Submit Review"}
        </button>
      </form>
    </MobileScreenLayout>
  );
}
