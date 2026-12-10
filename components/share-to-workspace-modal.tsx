"use client"

import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Loader2, FolderPlus } from "lucide-react"
import { createClient } from "@/lib/supabase"
import { toast } from "sonner"

interface ShareToWorkspaceModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  issue: string
  reason: string
  category?: string
  priority?: string
  url: string
}

export function ShareToWorkspaceModal({
  open,
  onOpenChange,
  title,
  issue,
  reason,
  category = "General",
  priority = "Medium",
  url,
}: ShareToWorkspaceModalProps) {
  const [teams, setTeams] = useState<any[]>([])
  const [selectedTeamId, setSelectedTeamId] = useState("")
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    try {
      const supabase = createClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (session?.access_token) {
        return { Authorization: `Bearer ${session.access_token}` }
      }
    } catch {
      // Guest fallback
    }
    return {}
  }

  useEffect(() => {
    if (!open) return
    const loadTeams = async () => {
      setLoading(true)
      try {
        const headers = await getAuthHeaders()
        const res = await fetch("/api/workspaces", { headers, cache: "no-store" })
        const json = await res.json()
        const list = Array.isArray(json.teams) ? json.teams : []
        setTeams(list)
        if (list.length > 0) setSelectedTeamId(list[0].id)
      } catch {
        toast.error("Failed to load workspaces")
      } finally {
        setLoading(false)
      }
    }
    loadTeams()
  }, [open])

  const handleShare = async () => {
    if (!selectedTeamId) return
    setSubmitting(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "createProject",
          teamId: selectedTeamId,
          title,
          issue,
          reason,
          category,
          priority,
          url,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to add project")
      }
      const targetTeam = teams.find((t) => t.id === selectedTeamId)
      toast.success(`Shared "${title}" to ${targetTeam?.name || "workspace"}`)
      onOpenChange(false)
    } catch (err: any) {
      toast.error(err?.message || "Failed to share to workspace")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share to Workspace</DialogTitle>
          <DialogDescription>Add &ldquo;{title}&rdquo; as a project inside one of your team workspaces.</DialogDescription>
        </DialogHeader>
        <div className="py-2 space-y-3">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-gray-600 py-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading workspaces...
            </div>
          ) : teams.length === 0 ? (
            <p className="text-sm text-gray-600 py-2">
              No workspaces found yet. Create or join one in the Workspaces tab first.
            </p>
          ) : (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-gray-700">Choose Workspace</label>
              <select
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="w-full h-10 px-3 border border-gray-300 rounded-md text-sm bg-white"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <DialogFooter className="flex gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleShare}
            disabled={submitting || !selectedTeamId || teams.length === 0}
            className="bg-red-600 hover:bg-red-700 text-white"
          >
            {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FolderPlus className="w-4 h-4 mr-2" />}
            Share Project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
