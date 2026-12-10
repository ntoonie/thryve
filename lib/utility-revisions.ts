import { type SupabaseClient } from "@supabase/supabase-js"

export interface UtilityVersionRecord {
  id: string
  utility_id: string
  version_number: number
  version_description: string
  generated_code: string
  is_deployed: boolean
  dashboard_url: string
  created_at: string
  relative_time?: string
}

interface UtilityVersionStore {
  utilityId: string
  versions: UtilityVersionRecord[]
}

const UTILITIES_BUCKET = "utilities-files"

function getRevisionsPath(utilityId: string): string {
  const safeId = utilityId.replace(/[^a-zA-Z0-9_-]/g, "_")
  return `utility-revisions/${safeId}.json`
}

function formatVersionAge(dateString: string): string {
  try {
    const diffMs = Date.now() - new Date(dateString).getTime()
    const mins = Math.floor(diffMs / 60_000)
    if (mins < 1) return "Just now"
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h ago`
    return `${Math.floor(hrs / 24)}d ago`
  } catch {
    return "Recently"
  }
}

async function saveUtilityVersionStore(
  supabase: SupabaseClient,
  utilityId: string,
  store: UtilityVersionStore,
): Promise<void> {
  try {
    await supabase.storage.from(UTILITIES_BUCKET).upload(getRevisionsPath(utilityId), JSON.stringify(store), {
      contentType: "application/json",
      upsert: true,
    })
  } catch {
    // Storage persistence is non-fatal for mocked or offline environments.
  }
}

/** Load persisted dashboard versions for a utility, seeding v1 from utilities.generated_code if needed. */
export async function loadUtilityVersions(
  supabase: SupabaseClient,
  utilityId: string,
): Promise<UtilityVersionRecord[]> {
  let versions: UtilityVersionRecord[] = []
  try {
    const { data, error } = await supabase.storage.from(UTILITIES_BUCKET).download(getRevisionsPath(utilityId))
    if (!error && data) {
      const parsed = JSON.parse(await data.text())
      if (Array.isArray(parsed?.versions)) {
        versions = parsed.versions
      }
    }
  } catch {
    // Missing or unreadable revision object; fall back to DB seed below.
  }

  if (versions.length === 0) {
    try {
      const { data: util } = await supabase
        .from("utilities")
        .select("id, generated_code, dashboard_url, created_at")
        .eq("id", utilityId)
        .maybeSingle()

      if (util?.generated_code) {
        const seeded: UtilityVersionRecord = {
          id: `v1-${utilityId}`,
          utility_id: utilityId,
          version_number: 1,
          version_description: "Initial AI-generated dashboard",
          generated_code: util.generated_code,
          is_deployed: true,
          dashboard_url: util.dashboard_url || `/api/utilities/dashboard/${utilityId}`,
          created_at: util.created_at || new Date().toISOString(),
        }
        versions = [seeded]
        await saveUtilityVersionStore(supabase, utilityId, { utilityId, versions })
      }
    } catch {
      // Ignore DB lookup errors when offline/mocked.
    }
  }

  return versions
    .slice()
    .sort((a, b) => b.version_number - a.version_number)
    .map((v) => ({ ...v, relative_time: formatVersionAge(v.created_at) }))
}

/** Append a new dashboard revision and optionally mark it as the currently deployed version. */
export async function appendUtilityVersion(
  supabase: SupabaseClient,
  params: {
    utilityId: string
    description: string
    generatedCode: string
    dashboardUrl?: string
    markDeployed?: boolean
  },
): Promise<UtilityVersionRecord> {
  const existing = await loadUtilityVersions(supabase, params.utilityId)
  const nextNumber = existing.length > 0 ? Math.max(...existing.map((v) => v.version_number)) + 1 : 1
  const dashboardUrl = params.dashboardUrl || `/api/utilities/dashboard/${params.utilityId}`
  const isDeployed = params.markDeployed ?? false

  const updatedList = isDeployed
    ? existing.map((v) => ({ ...v, is_deployed: false }))
    : existing.slice()

  const entry: UtilityVersionRecord = {
    id: `v${nextNumber}-${Date.now()}`,
    utility_id: params.utilityId,
    version_number: nextNumber,
    version_description: params.description,
    generated_code: params.generatedCode,
    is_deployed: isDeployed,
    dashboard_url: dashboardUrl,
    created_at: new Date().toISOString(),
  }

  updatedList.unshift(entry)
  await saveUtilityVersionStore(supabase, params.utilityId, {
    utilityId: params.utilityId,
    versions: updatedList,
  })

  return { ...entry, relative_time: "Just now" }
}

/** Mark an existing revision as currently deployed, or record it if only raw code was passed. */
export async function markUtilityVersionDeployed(
  supabase: SupabaseClient,
  params: {
    utilityId: string
    versionId?: string
    generatedCode: string
    dashboardUrl: string
  },
): Promise<UtilityVersionRecord> {
  const existing = await loadUtilityVersions(supabase, params.utilityId)
  const target = params.versionId ? existing.find((v) => v.id === params.versionId) : undefined

  if (target) {
    const updated = existing.map((v) => ({
      ...v,
      is_deployed: v.id === target.id,
      dashboard_url: v.id === target.id ? params.dashboardUrl : v.dashboard_url,
    }))
    await saveUtilityVersionStore(supabase, params.utilityId, { utilityId: params.utilityId, versions: updated })
    return { ...target, is_deployed: true, dashboard_url: params.dashboardUrl }
  }

  return appendUtilityVersion(supabase, {
    utilityId: params.utilityId,
    description: "Deployed edited dashboard version",
    generatedCode: params.generatedCode,
    dashboardUrl: params.dashboardUrl,
    markDeployed: true,
  })
}
