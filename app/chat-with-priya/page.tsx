"use client";

import React from "react";

const PRIYA_CHATBASE_IFRAME_URL = "https://www.chatbase.co/chatbot-iframe/YY8Rms7pyDevUZ-TURCKc";

export default function ChatWithPriyaPage() {
  return (
    <div className="min-h-screen bg-[#0D2D20] flex flex-col">
      {/* Compact Branded Kairali Header */}
      <header className="bg-[#092017] border-b border-[#C9A45C]/40 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <a
            href="https://www.kairaliproducts.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0"
          >
            <img
              src="https://www.kairaliproducts.in/cdn/shop/files/Kppl.png?v=1758880757&width=240"
              alt="Kairali Ayurvedic Products"
              className="h-9 w-auto"
            />
          </a>
          <div className="border-l border-[#C9A45C]/30 pl-3">
            <div className="text-sm font-semibold text-white leading-tight flex items-center gap-2">
              Chat with Priya
              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Online
              </span>
            </div>
            <div className="text-[11px] text-[#C9A45C]">
              Kairali Ayurvedic Products &middot; AI Product &amp; Bulk Enquiry Assistant
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="https://staging-kairali-crm.vercel.app/launch-enquiry"
            className="hidden sm:inline-block px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#C9A45C] text-[#0D2D20] hover:bg-[#d8b46d] transition"
          >
            Direct Enquiry Form
          </a>
          <a
            href="https://www.kairaliproducts.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-md text-xs font-medium text-[#DDE3C8] border border-[#C9A45C]/40 hover:bg-[#174130] transition"
          >
            Visit Store &rarr;
          </a>
        </div>
      </header>

      {/* Full-Height Priya Chatbase Iframe */}
      <main className="flex-1 flex items-center justify-center p-2 sm:p-4">
        <div className="w-full max-w-3xl min-h-[700px] h-[calc(100vh-88px)] bg-white rounded-2xl overflow-hidden shadow-2xl border-2 border-[#C9A45C]/50">
          <iframe
            src={PRIYA_CHATBASE_IFRAME_URL}
            title="Chat with Priya — Kairali Ayurvedic Products Assistant"
            width="100%"
            style={{ height: "100%", minHeight: "700px", border: 0 }}
            frameBorder={0}
            referrerPolicy="no-referrer-when-downgrade"
            allow="microphone; fullscreen"
          />
        </div>
      </main>
    </div>
  );
}
