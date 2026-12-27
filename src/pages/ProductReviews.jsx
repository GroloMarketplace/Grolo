import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import StarRating from "../components/StarRating";
import TrustSafetyActions from "../components/TrustSafetyActions";
import { products } from "../data/mockData";
import { isEditableReview, useReviews } from "../context/ReviewContext";
import { useAuth } from "../context/AuthContext";

const filters = ["All Reviews", "5 Stars", "4 Stars", "3 Stars", "2 Stars", "1 Star"];
const sortOptions = ["Most Recent", "Oldest", "Highest Rating", "Lowest Rating"];

export default function ProductReviews() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [filter, setFilter] = useState("All Reviews");
  const [sortBy, setSortBy] = useState("Most Recent");
  const { reviewsForProduct, productRating, canReviewProduct } = useReviews();

  const product = products.find((p) => p.id === id);
  const { average, count } = productRating(id);

  const visibleReviews = reviewsForProduct(id)
    .filter((r) => filter === "All Reviews" || r.rating === parseInt(filter, 10))
    .sort((a, b) => {
      if (sortBy === "Most Recent") return b.createdAt.localeCompare(a.createdAt);
      if (sortBy === "Oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sortBy === "Highest Rating") return b.rating - a.rating;
      return a.rating - b.rating;
    });

  return (
    <MobileScreenLayout>
      <Header title="Reviews" onBack={() => navigate(-1)} />
      <div className="overflow-y-auto flex-1 no-scrollbar">
        {/* Overview */}
        <div className="p-4 border-b border-line">
          {product && (
            <div className="flex items-center gap-3 mb-4">
              <img
                src={product.image}
                alt={product.name}
                className="w-12 h-12 rounded-lg object-cover shrink-0"
              />
              <div className="flex-1">
                <div className="text-[14px] font-medium">{product.name}</div>
                <div className="text-[12px] text-soft">{product.shop}</div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-3">
            <div className="text-[32px] font-semibold text-identity">{average}</div>
            <div>
              <StarRating rating={average} />
              <div className="text-[12px] text-soft mt-1">
                ({count} Reviews)
              </div>
            </div>
          </div>
          {canReviewProduct(id) && (
            <button
              onClick={() => navigate(`/leave-review/${id}`)}
              className="w-full mt-4 bg-brand text-white py-2.5 rounded-lg text-[14px] font-medium"
            >
              Leave Review
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex gap-2 px-4 py-3 border-b border-line overflow-x-auto no-scrollbar">
          {filters.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap ${
                filter === f ? "bg-brand text-white" : "bg-subtle text-ink"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {/* Sorting */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <span className="text-[12px] text-soft">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="text-[12px] text-brand font-medium outline-none bg-transparent"
          >
            {sortOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        {/* Reviews List */}
        <div className="flex flex-col">
          {visibleReviews.map((review) => (
            <ReviewCard key={review.id} review={review} />
          ))}
          {visibleReviews.length === 0 && (
            <div className="px-4 py-8 text-center text-[14px] text-soft">
              No reviews yet
            </div>
          )}
        </div>
      </div>
    </MobileScreenLayout>
  );
}

export function ReviewCard({ review }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <div className="p-4 border-b border-line">
      <div className="flex items-start gap-3">
        <img
          src={review.avatar}
          alt={review.reviewer}
          className="w-10 h-10 rounded-full object-cover shrink-0"
        />
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-semibold">{review.reviewer}</span>
              <StarRating rating={review.rating} />
            </div>
            <div className="flex items-center gap-2">
              {isEditableReview(review, user?.id) && (
                <button
                  type="button"
                  onClick={() => navigate(`/edit-review/${review.databaseId ?? review.id}`, { state: { review } })}
                  className="text-[12px] font-medium text-brand"
                >
                  Edit
                </button>
              )}
              <span className="text-[12px] text-soft">{review.date}</span>
            </div>
          </div>

          <p className="whitespace-pre-wrap text-[14px] mt-2 leading-[140%]">{review.text}</p>

          {review.photos?.length > 0 && (
            <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar">
              {review.photos.map((photo) => (
                <img
                  key={photo}
                  src={photo}
                  alt="Review photo"
                  className="w-20 h-20 rounded-lg object-cover shrink-0"
                />
              ))}
            </div>
          )}
        </div>
        <TrustSafetyActions contentType="review" contentId={review.databaseId ?? review.id ?? review.review_id} reportedUserId={review.reviewerId ?? review.reviewer_id} compact />
      </div>
    </div>
  );
}
