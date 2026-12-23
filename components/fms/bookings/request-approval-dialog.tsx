"use client"

import { useEffect, useState } from "react"
import { Loader2, Send, Lock, PencilLine, CheckCircle2, AlertTriangle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

interface Column {
  col: string
  header: string
  editable: boolean
}

interface Preview {
  columns: Column[]
  cells: Record<string, string>
  maxIssueLength: number
  existing: { htId: string; requestedBy: string; createdAt: string } | null
}

interface Props {
  bookingId: string | null
  guestName?: string
  open: boolean
  onClose: () => void
  onCreated: (bookingId: string, htId: string) => void
}

/**
 * Request Approval popup. Shows the Team HT sheet columns A..L with the booking's
 * real data pre-filled. Only column E (Challenge/Issue) is editable; everything else is
 * rebuilt on the server when saving.
 */
export default function RequestApprovalDialog({ bookingId, guestName, open, onClose, onCreated }: Props) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [issue, setIssue] = useState("")
  const [createdHt, setCreatedHt] = useState("")

  useEffect(() => {
    if (!open || !bookingId) return
    let cancelled = false
    const run = async () => {
      await Promise.resolve()
      if (cancelled) return
      setLoading(true)
      setError("")
      setPreview(null)
      setCreatedHt("")
      try {
        const res = await fetch(`/api/ktahv-bookings/actions/request-approval?bookingId=${encodeURIComponent(bookingId)}`, { cache: "no-store" })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.success) throw new Error(data.error || "Unable to load approval form")
        if (cancelled) return
        setPreview(data as Preview)
        setIssue(String(data.cells?.E || ""))
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load approval form")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [open, bookingId])

  const submit = async () => {
    if (!bookingId || saving) return
    if (!issue.trim()) {
      toast.error("Challenge/Issue cannot be empty")
      return
    }
    setSaving(true)
    setError("")
    try {
      const res = await fetch("/api/ktahv-bookings/actions/request-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, issueText: issue }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) throw new Error(data.error || "Approval request failed")
      setCreatedHt(data.htId)
      onCreated(bookingId, data.htId)
      toast.success(`Approval HT created: ${data.htId}`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Approval request failed"
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  const blocked = Boolean(preview?.existing) && !createdHt

  return (
    <Dialog open={open} onOpenChange={(o) => (!o && !saving ? onClose() : undefined)}>
      <DialogContent className="max-w-[calc(100vw-1rem)] sm:max-w-3xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-purple-700">
            <Send className="h-5 w-5" />
            Request Approval — {bookingId} {guestName ? `· ${guestName}` : ""}
          </DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="flex items-center gap-2 py-10 justify-center text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading booking details…
          </div>
        )}

        {error && !createdHt && (
          <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {createdHt && (
          <div className="flex items-start gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
            <span>
              Help Ticket created and added to the HT sheet. HT ID: <b>{createdHt}</b>
            </span>
          </div>
        )}

        {blocked && preview?.existing && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            Approval was already requested for this booking ({preview.existing.htId || "in progress"}) by{" "}
            {preview.existing.requestedBy}. A new request can be raised after 24 hours.
          </div>
        )}

        {preview && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Data is auto-filled from the booking (HT sheet columns A–L). Only <b>Challenge/Issue (E)</b> can be edited. HT ID is
              generated on save.
            </p>
            <div className="divide-y rounded-lg border">
              {preview.columns.map((c) => {
                const value = preview.cells[c.col] ?? ""
                return (
                  <div key={c.col} className="grid grid-cols-1 sm:grid-cols-[210px_1fr] gap-1 sm:gap-3 p-2.5 items-start">
                    <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 pt-1.5">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                        {c.col}
                      </span>
                      {c.header}
                      {c.editable ? <PencilLine className="h-3 w-3 text-purple-600" /> : <Lock className="h-3 w-3 text-slate-400" />}
                    </label>
                    {c.editable ? (
                      <div>
                        <Textarea
                          rows={5}
                          value={issue}
                          maxLength={preview.maxIssueLength}
                          disabled={saving || Boolean(createdHt)}
                          onChange={(e) => setIssue(e.target.value)}
                          className="text-sm border-purple-300 focus:ring-2 focus:ring-purple-300"
                        />
                        <div className="text-[10px] text-slate-400 text-right">
                          {issue.length}/{preview.maxIssueLength}
                        </div>
                      </div>
                    ) : (
                      <Input value={value} readOnly disabled className="bg-slate-50 text-slate-700 text-sm disabled:opacity-100" />
                    )}
                  </div>
                )
              })}
              <div className="grid grid-cols-1 sm:grid-cols-[210px_1fr] gap-1 sm:gap-3 p-2.5 items-start">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 pt-1.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                    M
                  </span>
                  HT ID <Lock className="h-3 w-3 text-slate-400" />
                </label>
                <Input
                  value={createdHt || "Auto-generated on save"}
                  readOnly
                  disabled
                  className="bg-slate-50 text-slate-700 text-sm disabled:opacity-100"
                />
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {createdHt ? "Close" : "Cancel"}
          </Button>
          {!createdHt && (
            <Button
              onClick={submit}
              disabled={saving || loading || !preview || blocked || !issue.trim()}
              className="bg-purple-600 hover:bg-purple-700 text-white"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
              Save &amp; Create HT
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
