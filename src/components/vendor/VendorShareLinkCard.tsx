"use client";

import React, { useEffect, useState } from "react";
import { BellRing, Check, Copy, ExternalLink, FileSpreadsheet, Link2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";

export function VendorShareLinkCard({
  showMonthlyOverview = false,
}: {
  showMonthlyOverview?: boolean;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [url, setUrl] = useState<string>("");
  const [overviewUrl, setOverviewUrl] = useState<string>("");
  const [currentPeriod, setCurrentPeriod] = useState<{ year: number; month: number } | null>(null);
  const [monthLabel, setMonthLabel] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [copiedVendor, setCopiedVendor] = useState(false);
  const [copiedOverview, setCopiedOverview] = useState(false);
  const [copiedReminder, setCopiedReminder] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/vendor-link")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load vendor link");
        if (!active) return;
        setToken(json.token);
        setUrl(`${window.location.origin}/vendor-meals/${json.token}`);
        setOverviewUrl(`${window.location.origin}/monthly-meal-overview/${json.token}`);
        setCurrentPeriod({ year: json.year, month: json.month });
        setMonthLabel(
          new Date(json.year, json.month - 1, 1).toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
          })
        );
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof Error ? err.message : "Failed to load vendor link");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRegenerate() {
    setRegenerating(true);
    try {
      const res = await fetch("/api/vendor-link", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to regenerate vendor link");
      setToken(json.token);
      const nextUrl = `${window.location.origin}/vendor-meals/${json.token}`;
      const nextOverviewUrl = `${window.location.origin}/monthly-meal-overview/${json.token}`;
      setUrl(nextUrl);
      setOverviewUrl(nextOverviewUrl);
      setCurrentPeriod({ year: json.year, month: json.month });
      setMonthLabel(
        new Date(json.year, json.month - 1, 1).toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
        })
      );
      await navigator.clipboard?.writeText(nextUrl);
      toast.success("New share token generated & vendor link copied!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Regenerate failed");
    } finally {
      setRegenerating(false);
    }
  }

  async function handleCopyVendor() {
    if (!url) return;
    await navigator.clipboard?.writeText(url);
    setCopiedVendor(true);
    toast.success("Vendor meal link copied!");
    setTimeout(() => setCopiedVendor(false), 2000);
  }

  async function handleCopyOverview() {
    if (!overviewUrl) return;
    await navigator.clipboard?.writeText(overviewUrl);
    setCopiedOverview(true);
    toast.success("Monthly meal overview link copied!");
    setTimeout(() => setCopiedOverview(false), 2000);
  }

  async function handleCopyBillReminder() {
    if (!overviewUrl) return;
    const period = monthLabel || "this month's";
    const reminderUrl = currentPeriod
      ? `${overviewUrl}?year=${currentPeriod.year}&month=${currentPeriod.month}`
      : overviewUrl;
    const reminderText = [
      `Please check the ${period} catering bill from the link below and kindly complete your respective payments as soon as possible.`,
      `${period} Catering Bill:`,
      reminderUrl,
      `Please clear your outstanding amount at your earliest convenience.`,
      `Thank you for your cooperation!`,
    ].join("\n");
    await navigator.clipboard?.writeText(reminderText);
    setCopiedReminder(true);
    toast.success("Bill payment reminder copied!");
    setTimeout(() => setCopiedReminder(false), 2000);
  }

  return (
    <Card className="border-blue-200 bg-blue-50/40">
      <CardContent className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link2 className="h-4 w-4 text-blue-600 shrink-0" />
            <span className="text-sm font-semibold text-slate-900">
              {showMonthlyOverview ? "Public Shareable Links" : "Vendor Shareable Meal Link"}
            </span>
            {monthLabel && <Badge variant="info">{monthLabel}</Badge>}
            {token && (
              <Badge variant="muted" className="font-mono">
                Token: {token}
              </Badge>
            )}
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleRegenerate()}
            disabled={loading || regenerating}
            title="Revoke current token and create a new 6-character token"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} />
            New Token
          </Button>
        </div>

        {/* Vendor Daily Meal Count Link */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-white/80 p-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-800">
              Vendor Daily Meal Count (No Guest Details)
            </p>
            <p className="text-xs text-slate-500">
              Persistent link for your meal vendor — always opens the current month with previous/next month navigation until revoked.
            </p>
            {!loading && url && (
              <p className="text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded px-2.5 py-1 inline-block break-all">
                {url}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={() => void handleCopyVendor()}
              disabled={loading || !url}
            >
              {copiedVendor ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedVendor ? "Copied" : "Copy Link"}
            </Button>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open
              </a>
            )}
          </div>
        </div>

        {/* Monthly Meal Overview Link (Admin Dashboard only) */}
        {showMonthlyOverview && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-100 bg-white/80 p-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <p className="text-xs font-semibold text-slate-800">
                  Monthly Meal Overview (Guest-Wise Meals, Bills, Payment Status &amp; Invoices)
                </p>
              </div>
              <p className="text-xs text-slate-500">
                Public summary showing each guest&apos;s monthly total meals, day-wise breakdown, bill, payment status, and invoice link.
              </p>
              {!loading && overviewUrl && (
                <p className="text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded px-2.5 py-1 inline-block break-all">
                  {overviewUrl}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => void handleCopyBillReminder()}
                disabled={loading || !overviewUrl}
                title="Copy auto-generated bill payment reminder with this link"
              >
                {copiedReminder ? <Check className="h-3.5 w-3.5" /> : <BellRing className="h-3.5 w-3.5" />}
                {copiedReminder ? "Copied Reminder" : "Copy Bill Reminder"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopyOverview()}
                disabled={loading || !overviewUrl}
              >
                {copiedOverview ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedOverview ? "Copied" : "Copy Overview"}
              </Button>
              {overviewUrl && (
                <a
                  href={overviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </a>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
