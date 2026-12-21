"use client";

import React, { useEffect, useState } from "react";

const CATEGORIES = [
  "Distributor",
  "Stockist / Super Stockist",
  "Retailer / Pharmacy",
  "Doctor / Clinic",
  "Direct Client",
  "Others",
];

const PRODUCTS = [
  "All 4 New Launch Products",
  "Veda Fresh (60 Tablets - MRP Rs. 285)",
  "Vaa Oil (50 ml - MRP Rs. 270)",
  "Triphala Tablets (60 Tablets - MRP Rs. 280)",
  "Kizhi Potli + 10 ml Kairtis Oil (MRP Rs. 210)",
];

export default function PublicLaunchEnquiryPage() {
  const [category, setCategory] = useState("");
  const [product, setProduct] = useState(PRODUCTS[0]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const p = (params.get("product") || "").toLowerCase();
      if (p) {
        const match = PRODUCTS.find((item) => item.toLowerCase().includes(p));
        if (match) setProduct(match);
      }
      const cat = (params.get("category") || "").toLowerCase();
      if (cat) {
        const cMatch = CATEGORIES.find((c) => c.toLowerCase().includes(cat));
        if (cMatch) setCategory(cMatch);
      }
    } catch {
      // ignore
    }
  }, []);
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [popup, setPopup] = useState<{
    status: "success" | "duplicate";
    title: string;
    message: string;
    referenceId?: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const digits = mobile.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setErrorMsg("Please enter a valid 10-digit Indian Mobile Number (starting with 6-9).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setErrorMsg("Please enter a valid Email Address.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/launch-enquiry", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          Enquiry_Category: category,
          Product_of_Interest: product,
          Full_Name: fullName,
          Company_or_Clinic: company,
          Mobile_Number: digits,
          Email_Address: email.trim(),
          City_and_State: location,
          Message: message,
          Source: "Launch Enquiry Web Form",
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        setErrorMsg(data.error || "Please check your details and try again.");
        return;
      }

      setPopup({
        status: data.status === "duplicate" ? "duplicate" : "success",
        title: data.title || "Thank You for Your Enquiry!",
        message: data.message,
        referenceId: data.referenceId,
      });

      if (data.status === "success") {
        setCategory("");
        setProduct(PRODUCTS[0]);
        setFullName("");
        setCompany("");
        setMobile("");
        setEmail("");
        setLocation("");
        setMessage("");
      }
    } catch {
      setErrorMsg("Network error. Please try again or call +91-9555156156.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EFECE3] py-10 px-4 flex items-center justify-center">
      <div className="w-full max-w-2xl bg-[#FBF8F0] border border-[#DED8C8] rounded-2xl shadow-xl overflow-hidden">
        {/* Kairali Executive Header */}
        <div className="bg-[#0D2D20] px-8 py-8 text-center border-b-4 border-[#C9A45C]">
          <a href="https://www.kairaliproducts.in/" target="_blank" rel="noopener noreferrer">
            <img
              src="https://www.kairaliproducts.in/cdn/shop/files/Kppl.png?v=1758880757&width=360"
              alt="Kairali Ayurvedic Products"
              className="w-32 mx-auto"
            />
          </a>
          <p className="text-[11px] tracking-[2.5px] uppercase text-[#C9A45C] font-semibold mt-3">
            Ayurveda, Carried Forward Since 1908
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl text-white mt-2">
            New Launch Direct Enquiry Desk
          </h1>
          <p className="text-xs sm:text-sm text-[#DDE3C8] mt-2 max-w-md mx-auto">
            For Distributors, Stockists, Retailers, Doctors, and Direct Clients. Fill in your details below — our team responds within 1 business day.
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5 bg-white">
          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
                Enquiry Category <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
              >
                <option value="">-- Select Your Category --</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
                Product of Interest <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
              >
                {PRODUCTS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
                Full Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
                Company / Store / Clinic Name
              </label>
              <input
                type="text"
                maxLength={100}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Sri Lakshmi Ayurvedic Store"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
                Mobile Number (10 Digits) <span className="text-red-600">*</span>
              </label>
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="9876543210"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
                Email Address <span className="text-red-600">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@business.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
              City &amp; State <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Bengaluru, Karnataka"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0D2D20] mb-1.5">
              Message / Requirement Details
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share your territory coverage, store/clinic details, or expected order quantity..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FBF8F0] border border-[#CFC6AE] rounded-lg focus:outline-none focus:border-[#0D2D20]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-lg bg-[#0D2D20] hover:bg-[#174130] text-white font-bold text-sm uppercase tracking-wider border-2 border-[#C9A45C] transition disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "Submitting Enquiry..." : "Submit Enquiry →"}
          </button>

          <p className="text-center text-xs text-[#535C50] pt-1">
            Helpline: <strong>+91-9555156156</strong> &nbsp;|&nbsp; Email:{" "}
            <a href="mailto:support@kairaliproducts.com" className="underline text-[#0D2D20]">
              support@kairaliproducts.com
            </a>
          </p>
        </form>
      </div>

      {/* THANK-YOU POPUP MODAL */}
      {popup && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setPopup(null)}
        >
          <div
            className="max-w-md w-full bg-[#FBF8F0] border-2 border-[#C9A45C] rounded-2xl p-8 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center text-2xl font-bold text-[#C9A45C] ${
                popup.status === "success" ? "bg-[#0D2D20]" : "bg-[#7B5D20]"
              }`}
            >
              {popup.status === "success" ? "✓" : "i"}
            </div>
            <div className="text-[11px] font-bold tracking-[2px] uppercase text-[#7B5D20]">
              {popup.status === "success" ? "Enquiry Confirmed" : "Already Registered"}
            </div>
            <h2 className="font-serif text-2xl text-[#0D2D20] mt-2">{popup.title}</h2>
            <p className="text-sm text-[#343A32] mt-3 leading-relaxed">{popup.message}</p>
            {popup.referenceId && (
              <div className="mt-4 inline-block bg-[#F3EDE0] border border-[#C9A45C] rounded-lg px-4 py-2 text-xs text-[#0D2D20]">
                Reference ID: <strong>{popup.referenceId}</strong>
              </div>
            )}
            <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-center">
              <a
                href="https://launch-landing-page-chi.vercel.app/"
                className="px-5 py-2.5 rounded-lg bg-[#0D2D20] text-white text-xs font-bold border border-[#C9A45C]"
              >
                Explore Products →
              </a>
              <button
                type="button"
                onClick={() => setPopup(null)}
                className="px-5 py-2.5 rounded-lg bg-white text-[#0D2D20] text-xs font-bold border border-[#CFC6AE] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
