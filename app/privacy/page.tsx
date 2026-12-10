import Link from "next/link"
import { ArrowLeft } from "lucide-react"

export const metadata = {
  title: "Privacy Policy | Thryve",
  description: "How Thryve collects, redacts, processes, and stores your data.",
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-gray-50 text-gray-900 py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-10 space-y-6">
        <div className="flex items-center justify-between border-b border-gray-100 pb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-[#7A1216] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Thryve
          </Link>
          <span className="text-xs text-gray-500">Effective: December 2026</span>
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl font-bold text-[#7A1216]">Privacy Policy</h1>
          <p className="text-sm text-gray-600">
            This policy describes how Thryve handles account data, uploaded analytics datasets, AI chat prompts, and
            team workspace activity.
          </p>
        </header>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">1. Data We Collect</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Account &amp; Profile Information:</strong> Email address, first and last name, department, and
              prototype generation preferences stored via Supabase Auth and the `profiles` table.
            </li>
            <li>
              <strong>Uploaded Spreadsheets &amp; Dashboards:</strong> `.csv`, `.xls`, and `.xlsx` datasets uploaded
              in Analysis, along with generated dashboard HTML and version snapshots stored in Supabase.
            </li>
            <li>
              <strong>Prompts, Chats &amp; Prototypes:</strong> Conversation history with Yve, prototype prompts and
              revisions, saved trends, and workspace messages/announcements/projects.
            </li>
            <li>
              <strong>Local Browser Storage:</strong> UI onboarding completion state, preference toggles, and
              prototype bookmarks saved locally in browser cookies or `localStorage`.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">2. PII Redaction Before AI Processing</h2>
          <p>
            Before sampled spreadsheet rows are sent to AI models for dashboard synthesis, Thryve applies automated PII
            redaction (`defaultPiiRedactor`) to mask personal identifiers such as email addresses, phone numbers, and
            sensitive personal fields while preserving column headers for chart generation.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">3. Third-Party Subprocessors</h2>
          <p>Thryve relies on the following services strictly to operate app features:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Supabase:</strong> User authentication, Postgres database persistence, and object storage buckets.
            </li>
            <li>
              <strong>Google Gemini API:</strong> Generating market analyses, interactive HTML dashboards, prototypes,
              and conversational responses.
            </li>
            <li>
              <strong>Tavily Search API:</strong> Fetching live web and industry news sources for Trends research.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">4. Deletion &amp; Contact</h2>
          <p>
            You can delete uploaded analytics datasets and chat conversations directly inside the app, leave team
            workspaces, or contact{" "}
            <a href="mailto:support@thryve.ai" className="text-[#7A1216] font-medium underline">
              support@thryve.ai
            </a>{" "}
            to request full account data removal.
          </p>
        </section>
      </div>
    </main>
  )
}
