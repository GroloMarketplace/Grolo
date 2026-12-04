import { useNavigate } from "react-router-dom";
import {
  eventStatus,
  formatEventDate,
  formatEventTime,
} from "../context/EventContext";
import { EventAttendanceCount } from "./EventRsvp";
import { sellers } from "../data/mockData";
import DistanceLabel from "./DistanceLabel";
import OfficialBadge from "./OfficialBadge";
import { formatLocation } from "../data/locations";

const BADGE_STYLES = {
  Today: "bg-brand text-white",
  Upcoming: "bg-positive-soft text-positive-ink",
  Past: "bg-subtle text-soft",
};

export default function EventCard({ event, showStore }) {
  const navigate = useNavigate();
  const status = eventStatus(event);

  return (
    <button
      onClick={() => navigate(`/event/${event.id}`)}
      className="w-full text-left rounded-lg border border-line overflow-hidden"
    >
      <div className="relative">
        <img
          src={event.image}
          alt={event.title}
          className="w-full h-[136px] object-cover"
        />
        <span className={`absolute right-2 top-2 text-[12px] font-medium px-2 py-1 rounded-full whitespace-nowrap shadow-sm ${BADGE_STYLES[status]}`}>
          {status}
        </span>
      </div>
      <div className="p-3 flex flex-col gap-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="min-w-0 truncate text-[14px] font-semibold">{event.title}</span>
        </div>
        <span className="text-[12px] text-soft font-medium">
          {event.type}
        </span>
        {showStore && (
          <span className="flex items-center gap-1 text-[12px] text-soft">
            {sellers[event.sellerId]?.name}
            <OfficialBadge accountId={event.sellerId} className="scale-75" />
          </span>
        )}
        <DistanceLabel content={event} />
        <span className="text-[12px] text-soft">
          {formatEventDate(event.date)} • {formatEventTime(event.startTime)} –{" "}
          {formatEventTime(event.endTime)}
        </span>
        <EventAttendanceCount eventId={event.id} />
        <span className="text-[12px] text-soft">{formatLocation(event)}</span>
        <p className="whitespace-pre-wrap text-[14px] mt-1 leading-[140%] line-clamp-2">
          {event.description}
        </p>
      </div>
    </button>
  );
}
