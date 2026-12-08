"use client";

import { inter } from "@/app/fonts";
import { DynamicIcon, IconName } from "lucide-react/dynamic";
import { useState, useRef, useEffect } from "react";
import { EmergenciesScreen } from "./EmergenciesScreen";
import { OverviewScreen } from "./OverviewScreen";
import { ExportSummaryScreen } from "./ExportSummaryScreen";
import { AnnouncementsScreen } from "./AnnouncementsScreen";
import { BlotterAppointmentsScreen } from "./BlotterAppointmentsScreen";
import { PendingResidentsScreen, Resident } from "./PendingResidentsScreen";
import { HistoryScreen } from "./HistoryScreen";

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
        absolute bottom-12 right-2 mb-2 w-44 bg-white border hover:bg-red-50
        border-gray-200 rounded-lg shadow-lg z-50 py-1
        `;

  const sideSectionClass = `
        py-3
        `;

  const sideHeaderTitleClass = `
        text-[14px] font-medium text-black mb-1 font-sans ${inter.className} py-2 px-4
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
  const [activeTab, setActiveTab] = useState<string>("Overview");
  const [residents, setResidents] = useState<Resident[]>(
    Array.from({ length: 27 }, (_, i) => ({ id: i, status: "Pending" })),
  ); // this is for handling the number of pending items, please consider this if you are gonna connect it to the database.

  const pendingCount = residents.filter((r) => r.status === "Pending").length;

  const updateResidentStatus = (id: number, status: Resident["status"]) =>
    setResidents((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r)),
    );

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
        <div className={`${sideButtonContentClass}`}>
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
    Overview: <OverviewScreen />,
    History: <HistoryScreen />,
    Emergencies: <EmergenciesScreen />,
    Residents: (
      <PendingResidentsScreen
        residents={residents}
        onUpdateStatus={updateResidentStatus}
      />
    ),
    "Blotter Appointments": <BlotterAppointmentsScreen />,
    Announcements: <AnnouncementsScreen />,
    "Export Summary": <ExportSummaryScreen />,
  };

  const menuScreen = screens[activeTab] || <OverviewScreen />;

  const [showProfileMenu, setShowProfileMenu] = useState(false);

  return (
    <div
      className={`relative h-screen w-full bg-white flex flex-row ${inter.className}`}
    >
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
            <div
              className="
            flex flex-row justify-left items-center gap-0
            italic font-bold text-[20px]
            "
            >
              <p className="text-indigo-700">Rapid</p>
              <p className="text-red-500">Response</p>
            </div>
          </div>
        </div>
        <div className={sideBarMainClass}>
          <div className={sideSectionClass}>
            <h1 className={sideHeaderTitleClass}>Manage</h1>
            {renderSideButton("layout-grid", "Overview", 0)}{" "}
            {/* this has no notification. ^^^ */}
            {renderSideButton("cross", "Emergencies", 12)}
            {renderSideButton("scroll", "History", 0)}
          </div>
          <div className="px-4">
            <hr className="border-gray-200 border rounded-full" />
          </div>
          <div className={sideSectionClass}>
            <h1 className={sideHeaderTitleClass}>Pendings</h1>
            {renderSideButton("user-round-check", "Residents", pendingCount)}
            {renderSideButton(
              "calendar-arrow-right",
              "Blotter Appointments",
              6,
            )}
          </div>
          <div className="px-4">
            <hr className="border-gray-200 border rounded-full" />
          </div>
          <div className={sideSectionClass}>
            <h1 className={sideHeaderTitleClass}>Tools</h1>
            {renderSideButton("megaphone", "Announcements", 0)}
            {/* this has no notification. ^^^ */}
            {renderSideButton("download", "Export Summary", 0)}{" "}
            {/* this has no notification. ^^^ */}
          </div>
        </div>
        <div className={`${sideBarProfileClass} relative`}>
          {showProfileMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowProfileMenu(false)}
              />
              <div className={profileFloatingWindowClass}>
                <button className="w-full text-left px-4 py-2 text-sm text-red-500 hover:cursor-pointer hover:font-semibold">
                  Log out
                </button>
              </div>
            </>
          )}
          <div className={sideBarProfileContentClass}>
            <img
              src="/user_icon_white.jpg"
              alt="User Icon"
              className="w-12 h-12 rounded-full mr-1.5"
            />
            John Doe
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
