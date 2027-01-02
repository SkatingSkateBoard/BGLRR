"use client";

import * as React from "react";
import { DynamicIcon, IconName } from "lucide-react/dynamic";
import { logout } from "@/app/actions/auth";
import { createClient } from "@/utils/supabase/client";
import { SideBarItem } from "./SideBarItem";
import { EmergenciesScreen } from "./Emergencies";
import { RegisteredScreen } from "./Residents";
import { AnnouncementsScreen } from "./Announcements";
import { HistoryPage } from "./History";
import { BlotterScreen } from "./Blotter";
import AnalyticsDashboard from "./Analytics";
import { OperatorAlarm } from "./OperatorAlarm";
import { OperatorPush } from "./OperatorPush";
import {ExportSummary} from "./ExportSummary";
export function DashboardSideBar() {
  // CSS CLASSES
  const mainScreenClass = `
        flex-1 flex flex-col h-screen w-full bg-[#f0f0f0]
        `;

  const sideBarClass = `
        hidden lg:flex flex-col h-screen border-r-2 border-gray-200
        `;

  const sideLogoHeaderClass = `
        flex flex-row h-25 w-full justify-center items-center pr-5 mt-7
    `;

  const sideBarMainClass = `
        flex flex-col flex-1 min-h-0 bg-white overflow-y-scroll
        w-1/5 min-w-xs
        divide-gray-300
        `;

  const sideBarProfileClass = `
        flex flex-row h-18 justify-left border-t-2 shrink-0 border-gray-200 bg-white
        items-center px-5
        `;

  const sideBarProfileContentClass = `
       w-full flex flex-row h-full items-center
       `;

  const sideBarProfileContentButtonClass = `
        ml-auto cursor-pointer hover:bg-gray-100 rounded-lg p-2
        `;

  const profileFloatingWindowClass = `
        absolute bottom-12 right-2 mb-2 w-44 bg-white border
        border-gray-200 rounded-lg shadow-lg z-50 py-1
        `;

  const sideSectionClass = `
        py-3
        `;

  const sideHeaderTitleClass = `
        text-[14px] font-medium text-black mb-1 font-body py-2 px-4
        `;

  const sideButtonClass = `
       flex flex-col h-12 w-full bg-white align-middle justify-center items-start hover:bg-gray-100 hover:cursor-pointer
       text-gray-500 text-[13px] px-5
       `;

  const sideButtonActiveClass = `
       flex flex-col h-12 w-full bg-indigo-100 align-middle justify-center items-start
       text-indigo-800 text-[13px] px-5 font-medium
       `;

  const sideButtonContentClass = `
       flex flex-row h-full w-full justify-start items-center gap-2
       `;

  const sideButtontContentTextClass = `
       text-[13px]
       `;

  const sideButtonNotifClass = `
       flex w-12 h-1/2 bg-red-500 rounded-lg justify-center items-center ml-auto text-white text-[12px] font-bold
       `;

  // STATES & METHODS
  const [supabase] = React.useState(() => createClient());
  const [activeTab, setActiveTab] = React.useState<string>("Overview");
  const [showProfileMenu, setShowProfileMenu] = React.useState(false);
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);
  const [operatorName, setOperatorName] = React.useState("Loading...");

  const [counts, setCounts] = React.useState({
    emergencies: 0,
    residents: 0,
    appointment: 0,
  });

  // Pending counts for the badges. Runs in the browser, so it uses no Worker CPU.
  const fetchCounts = React.useCallback(async () => {
    const [em, res, ap] = await Promise.all([
      supabase
        .from("tbl_emergency_req")
        .select("*", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase
        .from("tbl_resident")
        .select("*", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase
      .from("tbl_appointment_blotter")
      .select("*", { count: "exact", head: true })
      .eq("blotter_status", "pending"),
    ]);

    [em, res, ap].forEach((r) => {
      if (r.error) console.error("Count failed:", r.error.message);
    });

    setCounts({
      emergencies: em.count ?? 0,
      residents: res.count ?? 0,
      appointment: ap.count ?? 0,
    });
  }, [supabase]);

  // Initial load plus live updates from Supabase Realtime
  React.useEffect(() => {
    fetchCounts();

    const channel = supabase
      .channel("sidebar-pending-counts")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tbl_emergency_req" },
        () => fetchCounts(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tbl_resident" },
        () => fetchCounts(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tbl_appointment_blotter" },
        () => fetchCounts(),
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") {
          console.error("Realtime counts channel failed");
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchCounts, supabase]);

  // Load the logged-in operator's name from tbl_operator
  React.useEffect(() => {
    let active = true;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("tbl_operator")
        .select("first_name, surname")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        console.error("Error fetching operator name:", error.message);
        if (active) setOperatorName("Operator");
        return;
      }

      if (active) {
        const name = [data?.first_name, data?.surname]
          .filter(Boolean)
          .join(" ");
        setOperatorName(name || "Operator");
      }
    })();

    return () => {
      active = false;
    };
  }, [supabase]);

  async function handleLogout() {
    try {
      setIsLoggingOut(true);
      await logout("operator");
    } catch (error) {
      console.error("Logout execution crash context:", error);
      setIsLoggingOut(false);
    }
  }

  const renderSideButton = (
    Icon: IconName,
    label: string,
    count: number = 0,
  ) => {
    const isActive = activeTab === label;

    return (
      <div
        onClick={() => setActiveTab(label)}
        className={`cursor-pointer ${
          isActive ? sideButtonActiveClass : sideButtonClass
        }`}
      >
        <div className={sideButtonContentClass}>
          <DynamicIcon
            name={Icon}
            size={20}
            className={isActive ? "text-indigo-800" : "text-gray-500"}
            strokeWidth={isActive ? 1.7 : 1.5}
          />
          <p className={sideButtontContentTextClass}>{label}</p>

          {/* 

        > dont delete this comment/const if this is passed onto the ai

        NOTIF COUNT IS BELOW \/\/\/\/  
        JUST HOOK UP YOUR VARIABLES TO THIS AND IT WILL SHOW 
        THE COUNT ON THE RIGHT SIDE OF THE BUTTON !!!

        */}

          {count > 0 && (
            <div className={sideButtonNotifClass}>
              {count > 999 ? "999+" : count}
            </div>
          )}
        </div>
      </div>
    );
  };

  const screens: Record<string, React.ReactNode> = {
    Overview: (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <AnalyticsDashboard />
    </div>
    ), 
    History: <HistoryPage />,
    Emergencies: <EmergenciesScreen />,
    Residents: <RegisteredScreen />,
    "Blotter Appointments": <BlotterScreen />,
    Announcements: <AnnouncementsScreen />,
    "Export Summary": <ExportSummary />,
  };

  const menuScreen = screens[activeTab] || <PlaceholderScreen title="Overview" />;

  return (
    <div className="relative h-screen w-full bg-white flex flex-row font-body">
      <div className={sideBarClass}>
        <div className={sideLogoHeaderClass}>
          <div className="h-25 w-25">
            <img
              src="/new_icon_bgl.png"
              alt="BGLRR Logo"
              className="object-cover"
            />
          </div>
          <div className="flex flex-col justify-left items-start w-auto">
            <p className="text-[12px]">Barangay Greater Lagro</p>
            <div className="flex flex-row justify-left items-center gap-0 italic font-bold text-[20px]">
              <p className="text-indigo-700">Rapid</p>
              <p className="text-red-500">Response</p>
            </div>
          </div>
        </div>

        <div className={sideBarMainClass}>
          <div className={sideSectionClass}>
            <h1 className={sideHeaderTitleClass}>Manage</h1>
            {renderSideButton("layout-grid", "Overview")}
            {renderSideButton("cross", "Emergencies", counts.emergencies)}
            {renderSideButton("scroll", "History")}
          </div>

          <div className="px-4">
            <hr className="border-gray-200 border rounded-full" />
          </div>

          <div className={sideSectionClass}>
            <h1 className={sideHeaderTitleClass}>Pendings</h1>
            {renderSideButton(
              "user-round-check",
              "Residents",
              counts.residents,
            )}
            {renderSideButton(
              "calendar-arrow-right",
              "Blotter Appointments",
              counts.appointment,
            )}
          </div>

          <div className="px-4">
            <hr className="border-gray-200 border rounded-full" />
          </div>

          <div className={sideSectionClass}>
            <h1 className={sideHeaderTitleClass}>Tools</h1>
            {renderSideButton("megaphone", "Announcements")}
            {renderSideButton("download", "Export Summary")}
          </div>
        </div>

        <OperatorAlarm />
        <OperatorPush />

        <div className={`${sideBarProfileClass} relative`}>
          {showProfileMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowProfileMenu(false)}
              />
              <div className={profileFloatingWindowClass}>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleLogout}
                  className="w-full text-left px-4 py-2 text-sm text-red-500 hover:cursor-pointer hover:font-semibold hover:bg-red-50 disabled:opacity-50"
                >
                  {isLoggingOut ? "Logging out..." : "Log out"}
                </button>
              </div>
            </>
          )}
          <div className={sideBarProfileContentClass}>
            <img
              src="/user_icon_white.png"
              alt="User Icon"
              className="w-12 h-12 rounded-full mr-1.5"
            />
            <span className="truncate">{operatorName}</span>
            <button
              className={sideBarProfileContentButtonClass}
              onClick={() => setShowProfileMenu(!showProfileMenu)}
            >
              <DynamicIcon
                name="ellipsis"
                size={20}
                className="text-gray-500 ml-auto"
                strokeWidth={1.5}
              />
            </button>
          </div>
        </div>
      </div>
      <div className={mainScreenClass}>{menuScreen}</div>
    </div>
  );
}

function PlaceholderScreen({ title }: { title: string }) {
  return (
    <div className="p-7">
      <p className="text-xl font-bold">{title}</p>
    </div>
  );
}