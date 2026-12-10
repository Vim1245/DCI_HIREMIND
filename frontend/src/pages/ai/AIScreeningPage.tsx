import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  FileText,
  Download,
  Eye,
  Award,
  AlertTriangle,
  X,
  UserCheck,
  Calendar,
  XCircle,
  Play,
} from 'lucide-react';
import { aiScreeningAPI, apiClient, hrPortalAPI, jobsAPI } from '../../services/api';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';

interface JobSummary {
  job_id: number;
  job_title: string;
  department?: string;
  status: string;
  total_applications: number;
  screening_completed: number;
  screening_pending: number;
  strong_matches: number;
  good_matches: number;
  needs_review: number;
}

interface ScreeningItem {
  application_id: number;
  reference_number: string;
  candidate_id: number;
  candidate_name: string;
  candidate_email: string;
  years_of_experience?: number;
  education_level?: string;
  job_id: number;
  job_title: string;
  department?: string;
  stage: string;
  human_decision?: string;
  match_score: number | null;
  ai_recommendation?: string;
  screening_status: string;
  previous_job_title?: string;
  matching_skills: string[];
  transferable_skills?: string[];
  missing_skills: string[];
  responsibility_compatibility?: string;
  skills_analysis: string;
  experience_analysis: string;
  education_analysis: string;
  relevant_projects: string[];
  strengths: string[];
  missing_requirements: string[];
  reason_for_recommendation: string;
  resume_id?: number | null;
  resume_file_name?: string | null;
  applied_at?: string | null;
}

export const AIScreeningPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [totals, setTotals] = useState({
    total_applications: 0,
    screening_completed: 0,
    screening_pending: 0,
    strong_matches: 0,
    good_matches: 0,
    needs_review: 0,
  });
  const [jobSummaries, setJobSummaries] = useState<JobSummary[]>([]);
  const [items, setItems] = useState<ScreeningItem[]>([]);

  const [selectedJobId, setSelectedJobId] = useState<string>('ALL');
  const [selectedTier, setSelectedTier] = useState<string>('ALL');
  const [selectedStage, setSelectedStage] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [screeningId, setScreeningId] = useState<number | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);

  const [activeReport, setActiveReport] = useState<ScreeningItem | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, listRes] = await Promise.all([
        aiScreeningAPI.getSummary(),
        aiScreeningAPI.getResults({
          job_id: selectedJobId !== 'ALL' ? Number(selectedJobId) : undefined,
          recommendation: selectedTier !== 'ALL' ? selectedTier : undefined,
          stage: selectedStage !== 'ALL' && selectedStage !== 'PENDING' ? selectedStage : undefined,
          screening_status: selectedStage === 'PENDING' ? 'PENDING' : undefined,
          search: searchQuery.trim() || undefined,
        }),
      ]);
      setTotals(sumRes.totals);
      setJobSummaries(sumRes.jobs);
      setItems(listRes.items);
    } catch (err: any) {
      // Fallback: if /api/ai-screening/* is not yet deployed (404), load directly from /api/hr/applications & /api/jobs
      const status = err?.response?.status;
      if (status === 404 || err?.parsedMessage === 'Not Found') {
        try {
          const [appsRes, jobsRes] = await Promise.all([
            hrPortalAPI.listApplications({ page_size: 100 }),
            jobsAPI.list({ page_size: 100 }),
          ]);
          const allApps = appsRes.items || [];
          const allJobs = jobsRes.items || [];

          const mapped: ScreeningItem[] = allApps.map((a: any) => ({
            application_id: a.id,
            reference_number: a.reference_number || `APP-${a.id}`,
            candidate_id: a.candidate_id,
            candidate_name: a.candidate_name || 'Candidate',
            candidate_email: a.candidate_email || '',
            years_of_experience: a.years_of_experience ?? 0,
            education_level: a.education_level || '',
            job_id: a.job_id,
            job_title: a.job_title || 'Job Requisition',
            department: a.department || '',
            stage: a.stage || 'APPLIED',
            human_decision: a.human_decision,
            match_score: a.match_score ?? null,
            ai_recommendation: a.ai_recommendation || 'Pending AI Screening',
            screening_status: a.match_score !== null && a.match_score !== undefined ? 'COMPLETED' : 'PENDING',
            matching_skills: a.skill_gap_analysis?.matching_skills || [],
            transferable_skills: a.skill_gap_analysis?.transferable_skills || [],
            missing_skills: a.skill_gap_analysis?.missing_skills || [],
            previous_job_title: a.skill_gap_analysis?.previous_job_title || '',
            responsibility_compatibility: a.skill_gap_analysis?.responsibility_compatibility || '',
            skills_analysis: a.skill_gap_analysis?.skills_analysis || '',
            experience_analysis: a.skill_gap_analysis?.experience_analysis || '',
            education_analysis: a.skill_gap_analysis?.education_analysis || '',
            relevant_projects: a.skill_gap_analysis?.relevant_projects || [],
            strengths: a.skill_gap_analysis?.strengths || [],
            missing_requirements: a.skill_gap_analysis?.missing_requirements || [],
            reason_for_recommendation: a.match_rationale || '',
            resume_id: a.resume_id || null,
            resume_file_name: a.resume_file_name || null,
            applied_at: a.created_at || null,
          }));

          const filtered = mapped.filter((m) => {
            if (selectedJobId !== 'ALL' && m.job_id !== Number(selectedJobId)) return false;
            if (selectedStage === 'PENDING' && m.screening_status !== 'PENDING') return false;
            if (selectedStage !== 'ALL' && selectedStage !== 'PENDING' && m.stage !== selectedStage) return false;
            if (searchQuery.trim()) {
              const q = searchQuery.trim().toLowerCase();
              if (!m.candidate_name.toLowerCase().includes(q) && !m.candidate_email.toLowerCase().includes(q) && !m.job_title.toLowerCase().includes(q)) return false;
            }
            return true;
          });

          const completed = mapped.filter((m) => m.screening_status === 'COMPLETED');
          setTotals({
            total_applications: mapped.length,
            screening_completed: completed.length,
            screening_pending: mapped.length - completed.length,
            strong_matches: completed.filter((m) => (m.match_score || 0) >= 85).length,
            good_matches: completed.filter((m) => (m.match_score || 0) >= 70 && (m.match_score || 0) < 85).length,
            needs_review: completed.filter((m) => (m.match_score || 0) >= 50 && (m.match_score || 0) < 70).length,
          });
          setJobSummaries(
            allJobs.map((j: any) => ({
              job_id: j.id,
              job_title: j.title,
              department: j.department,
              status: j.status,
              total_applications: mapped.filter((m) => m.job_id === j.id).length,
              screening_completed: completed.filter((m) => m.job_id === j.id).length,
              screening_pending: mapped.filter((m) => m.job_id === j.id && m.screening_status !== 'COMPLETED').length,
              strong_matches: 0,
              good_matches: 0,
              needs_review: 0,
            }))
          );
          setItems(filtered);
          return;
        } catch {
          // fall through to error
        }
      }
      setError(err?.parsedMessage || 'Failed to load AI screening results.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [selectedJobId, selectedTier, selectedStage]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchAll();
  };

  const handleScreenSingle = async (applicationId: number) => {
    setScreeningId(applicationId);
    setError(null);
    try {
      await aiScreeningAPI.screenApplication(applicationId, true);
      setSuccessMsg(`AI screening completed for application #${applicationId}.`);
      await fetchAll();
    } catch (err: any) {
      setError(err?.parsedMessage || 'Failed to run AI screening.');
    } finally {
      setScreeningId(null);
    }
  };

  const handleBatchScreenJob = async (jobId: number) => {
    setBatchLoading(true);
    setError(null);
    try {
      const res = await aiScreeningAPI.screenJobBatch(jobId, false);
      setSuccessMsg(res.message || 'Batch AI screening queued.');
      setTimeout(fetchAll, 1500);
    } catch (err: any) {
      setError(err?.parsedMessage || 'Failed to queue batch AI screening.');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleStageDecision = async (
    applicationId: number,
    stage: 'SHORTLISTED' | 'INTERVIEW_SCHEDULED' | 'SELECTED' | 'REJECTED',
    decisionLabel: string
  ) => {
    setActionLoading(true);
    try {
      await hrPortalAPI.updateStatus(applicationId, {
        stage,
        human_decision: decisionLabel,
        human_feedback: `Updated from AI Screening Report (${decisionLabel})`,
      });
      setSuccessMsg(`Candidate marked as ${decisionLabel}.`);
      await fetchAll();
      if (activeReport && activeReport.application_id === applicationId) {
        setActiveReport({ ...activeReport, stage, human_decision: decisionLabel });
      }
    } catch (err: any) {
      setError(err?.parsedMessage || 'Failed to update candidate status.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownloadResume = async (resumeId?: number | null, fileName?: string | null) => {
    if (!resumeId) return;
    try {
      const res = await apiClient.get(`/api/resumes/${resumeId}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || `resume-${resumeId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError('Could not download resume file.');
    }
  };

  const getScoreBadgeColor = (score: number | null) => {
    if (score === null) return 'bg-slate-100 text-slate-600 border-slate-200';
    if (score >= 85) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (score >= 70) return 'bg-blue-50 text-blue-700 border-blue-200';
    if (score >= 50) return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-rose-50 text-rose-700 border-rose-200';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-blue-600" />
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Automated AI Resume Screening
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Job-specific AI evaluation, candidate ranking, and explainable screening reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={async () => {
              setBatchLoading(true);
              setError(null);
              try {
                const res = await aiScreeningAPI.screenAllPending(false);
                setSuccessMsg(res.message || 'Queued screening for all pending applications.');
                setTimeout(fetchAll, 1500);
              } catch (err: any) {
                setError(err?.parsedMessage || 'Backend AI screening endpoint is not deployed yet.');
              } finally {
                setBatchLoading(false);
              }
            }}
            disabled={batchLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{batchLoading ? 'Screening...' : 'Screen All Pending'}</span>
          </button>
          <button
            onClick={fetchAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Results</span>
          </button>
        </div>
      </div>

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {successMsg && <AlertBanner type="success" message={successMsg} onClose={() => setSuccessMsg(null)} />}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="enterprise-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total Applications</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{totals.total_applications}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs font-semibold text-emerald-600 uppercase">Completed</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{totals.screening_completed}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs font-semibold text-amber-600 uppercase">Pending</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">{totals.screening_pending}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs font-semibold text-emerald-600 uppercase">Strong (85+)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{totals.strong_matches}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs font-semibold text-blue-600 uppercase">Good (70-84)</p>
          <p className="text-2xl font-bold text-blue-700 mt-1">{totals.good_matches}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Needs Review</p>
          <p className="text-2xl font-bold text-slate-700 mt-1">{totals.needs_review}</p>
        </div>
      </div>

      {/* Stage Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'ALL', label: 'All Candidates' },
          { key: 'PENDING', label: 'Pending' },
          { key: 'SHORTLISTED', label: 'AI Shortlisted' },
          { key: 'AI_RECOMMENDED', label: 'AI Recommended' },
          { key: 'NEEDS_REVIEW', label: 'Needs Review' },
          { key: 'NOT_RECOMMENDED', label: 'Not Recommended' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setSelectedStage(tab.key)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              selectedStage === tab.key
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters & Search */}
      <div className="enterprise-card p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search candidate name, email, or job title..."
            className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
          />
        </form>

        <select
          value={selectedJobId}
          onChange={(e) => setSelectedJobId(e.target.value)}
          className="px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
        >
          <option value="ALL">All Job Vacancies ({jobSummaries.length})</option>
          {jobSummaries.map((j) => (
            <option key={j.job_id} value={j.job_id}>
              {j.job_title} ({j.total_applications} apps)
            </option>
          ))}
        </select>

        <select
          value={selectedTier}
          onChange={(e) => setSelectedTier(e.target.value)}
          className="px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
        >
          <option value="ALL">All Match Tiers</option>
          <option value="Strong Match">Strong Match (85–100)</option>
          <option value="Good Match">Good Match (70–84)</option>
          <option value="Moderate Match">Moderate Match (50–69)</option>
          <option value="Low Match">Low Match (&lt; 50)</option>
        </select>

        {selectedJobId !== 'ALL' && (
          <button
            onClick={() => handleBatchScreenJob(Number(selectedJobId))}
            disabled={batchLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{batchLoading ? 'Queuing...' : 'Screen Pending'}</span>
          </button>
        )}
      </div>

      {/* Ranked Candidate Screening Table */}
      <div className="enterprise-card overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Sparkles className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-semibold text-slate-700">No applications found for these filters.</p>
            <p className="text-xs mt-1">Applications submitted on the Public Careers Site will appear here automatically.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Candidate</th>
                  <th className="py-3 px-4">Applied Job</th>
                  <th className="py-3 px-4">AI Match Score</th>
                  <th className="py-3 px-4">Matching / Missing Skills</th>
                  <th className="py-3 px-4">Exp</th>
                  <th className="py-3 px-4">AI Recommendation</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((item) => (
                  <tr key={item.application_id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{item.candidate_name}</div>
                      <div className="text-xs text-slate-500">{item.candidate_email}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">{item.job_title}</div>
                      <div className="text-xs text-slate-400">
                        {item.applied_at ? new Date(item.applied_at).toLocaleDateString() : '—'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {item.match_score !== null ? (
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold border ${getScoreBadgeColor(
                              item.match_score
                            )}`}
                          >
                            {item.match_score}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 max-w-[220px]">
                      <div className="flex flex-wrap gap-1">
                        {item.matching_skills.slice(0, 3).map((s, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-700 rounded">
                            ✓ {s}
                          </span>
                        ))}
                        {item.missing_skills.slice(0, 2).map((s, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 text-[10px] font-medium bg-rose-50 text-rose-700 rounded">
                            ✕ {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {item.years_of_experience ?? 0} yrs
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-xs font-semibold text-slate-700">
                        {item.ai_recommendation || 'Awaiting AI'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          item.screening_status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : item.screening_status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {item.screening_status === 'COMPLETED' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {item.screening_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => setActiveReport(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>AI Report</span>
                      </button>
                      <button
                        onClick={() => handleScreenSingle(item.application_id)}
                        disabled={screeningId === item.application_id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                        title="Re-run AI Screening"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${screeningId === item.application_id ? 'animate-spin' : ''}`} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detailed AI Screening Report Modal */}
      {activeReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{activeReport.candidate_name}</h2>
                <p className="text-xs text-slate-500">
                  Applied for <span className="font-semibold text-blue-600">{activeReport.job_title}</span> • Ref: {activeReport.reference_number}
                </p>
              </div>
              <button
                onClick={() => setActiveReport(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Score & Recommendation Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">AI Recommendation</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {activeReport.ai_recommendation || 'Pending Evaluation'}
                  </div>
                  {activeReport.previous_job_title && (
                    <div className="text-xs text-slate-600 mt-1">
                      Previous Role: <strong className="text-slate-800">{activeReport.previous_job_title}</strong>
                    </div>
                  )}
                  <p className="text-xs text-slate-600 mt-1">{activeReport.reason_for_recommendation}</p>
                </div>
                <div className="shrink-0 text-center px-5 py-3 rounded-xl bg-white border border-slate-200 shadow-xs">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Match Score</div>
                  <div className="text-3xl font-black text-blue-600">
                    {activeReport.match_score !== null ? `${activeReport.match_score}%` : '—'}
                  </div>
                </div>
              </div>

              {/* Transferable Skills & Responsibility Compatibility */}
              {((activeReport.transferable_skills && activeReport.transferable_skills.length > 0) || activeReport.responsibility_compatibility) && (
                <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2">
                  <h3 className="text-xs font-bold uppercase text-blue-700">
                    Transferable Skills &amp; Role Compatibility
                  </h3>
                  {activeReport.responsibility_compatibility && (
                    <p className="text-xs text-slate-700">{activeReport.responsibility_compatibility}</p>
                  )}
                  {activeReport.transferable_skills && activeReport.transferable_skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeReport.transferable_skills.map((s, i) => (
                        <span key={i} className="px-2 py-0.5 text-xs font-semibold bg-blue-100 text-blue-800 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Skills & Gaps */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40">
                  <h3 className="text-xs font-bold uppercase text-emerald-700 flex items-center gap-1.5 mb-2">
                    <Award className="w-4 h-4" /> Strengths & Matching Skills
                  </h3>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {activeReport.matching_skills.map((s, i) => (
                      <span key={i} className="px-2 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-800 rounded">
                        {s}
                      </span>
                    ))}
                  </div>
                  <ul className="text-xs text-slate-700 space-y-1 list-disc list-inside">
                    {activeReport.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/40">
                  <h3 className="text-xs font-bold uppercase text-rose-700 flex items-center gap-1.5 mb-2">
                    <AlertTriangle className="w-4 h-4" /> Missing Requirements
                  </h3>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {activeReport.missing_skills.map((s, i) => (
                      <span key={i} className="px-2 py-0.5 text-xs font-semibold bg-rose-100 text-rose-800 rounded">
                        {s}
                      </span>
                    ))}
                  </div>
                  <ul className="text-xs text-slate-700 space-y-1 list-disc list-inside">
                    {activeReport.missing_requirements.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Detailed Analyses */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800 mb-1">Skills Analysis</div>
                  <p className="text-slate-600">{activeReport.skills_analysis || 'N/A'}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800 mb-1">Experience Analysis</div>
                  <p className="text-slate-600">{activeReport.experience_analysis || 'N/A'}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800 mb-1">Education Analysis</div>
                  <p className="text-slate-600">{activeReport.education_analysis || 'N/A'}</p>
                </div>
              </div>

              {/* Resume & Recruiter Decision Actions */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {activeReport.resume_id && (
                    <button
                      onClick={() => handleDownloadResume(activeReport.resume_id, activeReport.resume_file_name)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Resume</span>
                    </button>
                  )}
                  <span className="text-xs text-slate-500 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    Current Stage: <strong className="text-slate-800">{activeReport.stage}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={actionLoading}
                    onClick={() => handleStageDecision(activeReport.application_id, 'SHORTLISTED', 'SHORTLISTED')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Shortlist</span>
                  </button>
                  <button
                    disabled={actionLoading}
                    onClick={() => handleStageDecision(activeReport.application_id, 'INTERVIEW_SCHEDULED', 'INTERVIEW')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Move to Interview</span>
                  </button>
                  <button
                    disabled={actionLoading}
                    onClick={() => handleStageDecision(activeReport.application_id, 'SELECTED', 'SELECTED')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Select</span>
                  </button>
                  <button
                    disabled={actionLoading}
                    onClick={() => handleStageDecision(activeReport.application_id, 'REJECTED', 'REJECTED')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
