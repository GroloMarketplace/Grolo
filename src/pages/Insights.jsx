import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import Analytics from "./Analytics";
import Profit from "./Profit";

const INSIGHT_TABS = ["Analytics", "Performance"];

export default function Insights() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("Analytics");

  return (
    <MobileScreenLayout>
      <Header title="Insights" onBack={() => navigate("/shop", { state: { openSellerMenu: true } })} />
      <div className="flex-1 overflow-y-auto no-scrollbar pb-6">
        <div className="flex gap-2 overflow-x-auto px-4 pt-4 no-scrollbar">
          {INSIGHT_TABS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-medium ${
                tab === item ? "bg-brand text-white" : "bg-subtle text-ink"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        {tab === "Analytics" ? <Analytics embedded /> : <Profit embedded />}
      </div>
    </MobileScreenLayout>
  );
}
