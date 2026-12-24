"use client";

import React, { useEffect, useState } from "react";

interface EmailPreviewFrameProps {
  html: string;
  title: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Renders HTML email previews via an isolated Blob URL so in-email #anchor links
 * (e.g. #direct-enquiry, #product-veda-fresh) scroll smoothly inside the iframe
 * instead of resolving against the parent CRM URL (which X-Frame-Options: DENY blocks).
 */
export function EmailPreviewFrame({
  html,
  title,
  className,
  style,
}: EmailPreviewFrameProps) {
  const [blobUrl, setBlobUrl] = useState<string>("");

  useEffect(() => {
    const content =
      html ||
      "<p style='font-family:Arial,sans-serif;padding:28px;text-align:center;color:#666;'>No HTML content to preview.</p>";
    const blob = new Blob([content], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const update = window.setTimeout(() => setBlobUrl(url), 0);
    return () => {
      window.clearTimeout(update);
      URL.revokeObjectURL(url);
    };
  }, [html]);

  if (!blobUrl) {
    return (
      <div
        className={className}
        style={{
          ...style,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#6b7280",
          fontSize: "13px",
        }}
      >
        Loading preview...
      </div>
    );
  }

  return (
    <iframe
      src={blobUrl}
      title={title}
      sandbox=""
      className={className}
      style={style}
    />
  );
}
