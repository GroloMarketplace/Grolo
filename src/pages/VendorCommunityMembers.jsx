import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Users } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import { useAuth } from "../context/AuthContext";
import {
  getCommunitiesMemberRow,
  getCommunity,
  getCommunityMembers,
} from "../lib/api/vendorCommunities";

function displayName(profile) {
  return profile?.display_name || profile?.username || "Community Member";
}

export default function VendorCommunityMembers() {
  const navigate = useNavigate();
  const { communityId } = useParams();
  const { user } = useAuth();
  const [community, setCommunity] = useState(null);
  const [members, setMembers] = useState([]);
  const [myRole, setMyRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isMember = Boolean(myRole);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [communityData, memberRows, membership] = await Promise.all([
          getCommunity(communityId),
          getCommunityMembers(communityId).catch(() => []),
          user?.id ? getCommunitiesMemberRow(communityId, user.id).catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setCommunity(communityData);
        setMembers(memberRows);
        setMyRole(membership?.role ?? null);
      } catch (loadError) {
        if (!cancelled) setError(loadError?.message || "Members could not be loaded.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [communityId, user?.id]);

  const sortedMembers = [...members].sort((a, b) => (b.role === "organizer" ? 1 : 0) - (a.role === "organizer" ? 1 : 0));
  const organizerCount = members.filter((member) => member.role === "organizer").length;
  const vendorCount = members.length - organizerCount;

  if (loading) {
    return <MobileScreenLayout><Header title="Members" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (!community || !isMember) {
    return (
      <MobileScreenLayout>
        <Header title="Members" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "This member directory is only visible to community members."}</p>
          <button type="button" onClick={() => navigate(-1)} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Back</button>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title="Members" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5 pb-8">
        <section className="rounded-lg border border-line bg-surface p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Users className="h-5 w-5" strokeWidth={1.5} /></div>
            <div className="min-w-0">
              <h1 className="text-[18px] font-semibold">{community.name}</h1>
              {community.marketTitle && community.marketTitle !== community.name && <p className="mt-0.5 text-[12px] text-soft">{community.marketTitle}</p>}
              <p className="mt-1 text-[13px] text-body">
                {members.length} {members.length === 1 ? "member" : "members"} · {vendorCount} approved {vendorCount === 1 ? "vendor" : "vendors"}
              </p>
            </div>
          </div>
        </section>

        <section className="mt-4 rounded-lg border border-line bg-surface p-2">
          {organizerCount > 0 && <p className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-soft">Organizer{organizerCount === 1 ? "" : "s"}</p>}
          <div className="flex flex-col">
            {sortedMembers.filter((member) => member.role === "organizer").map((member) => (
              <button
                key={member.userId}
                type="button"
                onClick={() => navigate(`/seller/${member.userId}`)}
                className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-subtle"
              >
                <ProfileAvatar profile={member.profile} size="w-9 h-9" className="shrink-0" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{displayName(member.profile)}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${member.role === "organizer" ? "bg-green-100 text-green-800" : "bg-subtle text-soft"}`}>
                  {member.role === "organizer" ? "Organizer" : "Approved Vendor"}
                </span>
              </button>
            ))}
          </div>
          {vendorCount > 0 && <p className="px-2 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-soft">Approved Vendors</p>}
          <div className="flex flex-col">
            {sortedMembers.filter((member) => member.role !== "organizer").map((member) => (
              <button
                key={member.userId}
                type="button"
                onClick={() => navigate(`/seller/${member.userId}`)}
                className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-subtle"
              >
                <ProfileAvatar profile={member.profile} size="w-9 h-9" className="shrink-0" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{displayName(member.profile)}</span>
                <span className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold text-soft">Approved Vendor</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </MobileScreenLayout>
  );
}
