import Link from "next/link"
import { ArrowLeft } from "lucide-react"

export const metadata = {
  title: "Terms & Conditions | Thryve",
  description: "Terms of use for the Thryve AI prototyping, market insights, and data analytics platform.",
}

export default function TermsPage() {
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
          <h1 className="text-3xl font-bold text-[#7A1216]">Terms &amp; Conditions</h1>
          <p className="text-sm text-gray-600">
            By creating an account or using Thryve, you agree to these terms governing our AI-powered prototyping,
            trend research, analytics, and workspace collaboration tools.
          </p>
        </header>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">1. Platform Scope</h2>
          <p>
            Thryve provides automated market trend research, AI prototype generation and interactive code editing,
            CSV/XLS/XLSX dataset visualization, AI chat assistance (&ldquo;Yve&rdquo;), and shared team workspaces.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">2. Accounts &amp; Workspaces</h2>
          <p>
            Accounts are authenticated through Supabase Auth. You are responsible for safeguarding your login
            credentials, maintaining accurate profile details, and managing who receives your workspace invite codes.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">3. Uploaded Data &amp; Acceptable Use</h2>
          <p>
            You retain ownership of datasets (`.csv`, `.xls`, `.xlsx`), prompts, prototypes, and workspace messages you
            submit. Do not upload unlawful content, malicious code, or regulated confidential records that you lack
            authorization to process through cloud AI and storage providers.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">4. AI-Generated Outputs &amp; Disclaimer</h2>
          <p>
            Market trend summaries, generated HTML/JS prototypes, and analytical dashboards are produced
            probabilistically using third-party AI and web search services (including Google Gemini and Tavily). Outputs
            may contain inaccuracies or incomplete code and are provided &ldquo;as is&rdquo; without warranty; always review and
            validate generated artifacts before relying on them for production or business decisions.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-6 text-gray-700">
          <h2 className="text-lg font-semibold text-gray-900">5. Availability &amp; Changes</h2>
          <p>
            Features rely on external model, search, and storage availability and may be updated or discontinued at any
            time. Questions about these terms can be sent to{" "}
            <a href="mailto:support@thryve.ai" className="text-[#7A1216] font-medium underline">
              support@thryve.ai
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  )
}
