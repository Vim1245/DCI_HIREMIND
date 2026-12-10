"""
AI Resume Screening API Endpoints - DCI HireMind
Provides job-wise screening summaries, ranked candidate results,
detailed explainable AI reports, and batch/single re-screening triggers.
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.auth import SupabaseUser, require_roles
from app.database.session import get_db
from app.models.application import Application
from app.models.job import Job
from app.models.resume_analysis import ResumeAnalysis
from app.services.ai_screening_service import screen_application_by_id

logger = logging.getLogger("dci_hiremind.ai_screening_api")
router = APIRouter(prefix="/api/ai-screening", tags=["AI Resume Screening"])


@router.get("/summary", summary="Get job-wise AI screening summary")
async def get_screening_summary(
    current_user: SupabaseUser = Depends(require_roles(["Admin", "Recruiter"])),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Returns per-job and overall AI screening statistics:
    Total Applications, Screening Completed, Screening Pending,
    Strong Matches, Good Matches, Candidates Needing Review.
    """
    jobs = db.query(Job).order_by(Job.created_at.desc()).all()
    apps = db.query(Application).all()

    apps_by_job: Dict[int, List[Application]] = {}
    for app in apps:
        apps_by_job.setdefault(app.job_id, []).append(app)

    job_summaries = []
    totals = {
        "total_applications": 0,
        "screening_completed": 0,
        "screening_pending": 0,
        "strong_matches": 0,
        "good_matches": 0,
        "needs_review": 0,
    }

    for job in jobs:
        job_apps = apps_by_job.get(job.id, [])
        completed = 0
        pending = 0
        strong = 0
        good = 0
        review = 0

        for a in job_apps:
            gap = a.skill_gap_analysis or {}
            st = gap.get("screening_status")
            if st == "COMPLETED" or a.match_score is not None:
                completed += 1
                score = a.match_score or 0
                if score >= 85:
                    strong += 1
                elif score >= 70:
                    good += 1
                elif score >= 50:
                    review += 1
            else:
                pending += 1

        totals["total_applications"] += len(job_apps)
        totals["screening_completed"] += completed
        totals["screening_pending"] += pending
        totals["strong_matches"] += strong
        totals["good_matches"] += good
        totals["needs_review"] += review

        job_summaries.append({
            "job_id": job.id,
            "job_title": job.title,
            "department": job.department,
            "status": job.status,
            "total_applications": len(job_apps),
            "screening_completed": completed,
            "screening_pending": pending,
            "strong_matches": strong,
            "good_matches": good,
            "needs_review": review,
        })

    return {"totals": totals, "jobs": job_summaries}


@router.get("/results", summary="Get ranked AI screening results")
async def get_screening_results(
    job_id: Optional[int] = Query(None, description="Filter by job ID"),
    recommendation: Optional[str] = Query(None, description="Filter by AI recommendation tier"),
    stage: Optional[str] = Query(None, description="Filter by application stage (SHORTLISTED, AI_RECOMMENDED, NEEDS_REVIEW, NOT_RECOMMENDED)"),
    screening_status: Optional[str] = Query(None, description="Filter by screening status (PENDING, COMPLETED, FAILED)"),
    search: Optional[str] = Query(None, description="Search candidate name or email"),
    current_user: SupabaseUser = Depends(require_roles(["Admin", "Recruiter"])),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Returns candidate applications ranked by AI Match Score (descending),
    including detailed explainable AI report fields and resume metadata.
    """
    query = (
        db.query(Application)
        .options(joinedload(Application.candidate), joinedload(Application.job))
    )
    if job_id is not None:
        query = query.filter(Application.job_id == job_id)
    if stage and stage != "ALL":
        query = query.filter(Application.stage == stage)

    apps = query.order_by(Application.match_score.desc().nullslast(), Application.created_at.desc()).all()

    results = []
    for app in apps:
        cand = app.candidate
        job = app.job
        if not cand or not job:
            continue

        cand_name = f"{cand.first_name} {cand.last_name}".strip()
        if search:
            q = search.strip().lower()
            if q not in cand_name.lower() and q not in (cand.email or "").lower() and q not in job.title.lower():
                continue

        if recommendation and recommendation != "ALL":
            if not app.ai_recommendation or recommendation.lower() not in app.ai_recommendation.lower():
                continue

        gap = app.skill_gap_analysis or {}
        app_screening_status = gap.get("screening_status") or ("COMPLETED" if app.match_score is not None else "PENDING")

        if screening_status and screening_status != "ALL":
            if app_screening_status.upper() != screening_status.upper():
                continue

        latest_resume = (
            db.query(ResumeAnalysis)
            .filter(ResumeAnalysis.candidate_id == cand.id)
            .order_by(ResumeAnalysis.id.desc())
            .first()
        )

        results.append({
            "application_id": app.id,
            "reference_number": app.reference_number or f"APP-{app.id:06d}",
            "candidate_id": cand.id,
            "candidate_name": cand_name,
            "candidate_email": cand.email,
            "years_of_experience": cand.years_of_experience,
            "education_level": cand.education_level,
            "job_id": job.id,
            "job_title": job.title,
            "department": job.department,
            "stage": app.stage,
            "human_decision": app.human_decision,
            "match_score": app.match_score,
            "ai_recommendation": app.ai_recommendation,
            "screening_status": app_screening_status,
            "previous_job_title": gap.get("previous_job_title", ""),
            "matching_skills": gap.get("matching_skills", []),
            "transferable_skills": gap.get("transferable_skills", []),
            "missing_skills": gap.get("missing_skills", []),
            "responsibility_compatibility": gap.get("responsibility_compatibility", ""),
            "skills_analysis": gap.get("skills_analysis", ""),
            "experience_analysis": gap.get("experience_analysis", ""),
            "education_analysis": gap.get("education_analysis", ""),
            "relevant_projects": gap.get("relevant_projects", []),
            "strengths": gap.get("strengths", []),
            "missing_requirements": gap.get("missing_requirements", []),
            "reason_for_recommendation": gap.get("reason_for_recommendation") or app.match_rationale or "",
            "resume_id": latest_resume.id if latest_resume else None,
            "resume_file_name": latest_resume.file_name if latest_resume else None,
            "resume_storage_path": latest_resume.storage_path if latest_resume else None,
            "applied_at": app.created_at.isoformat() if app.created_at else None,
        })

    return {"total": len(results), "items": results}


@router.post("/screen/{application_id}", summary="Run or re-run AI screening for an application")
async def trigger_single_screening(
    application_id: int,
    force: bool = Query(True, description="Re-run even if already screened"),
    current_user: SupabaseUser = Depends(require_roles(["Admin", "Recruiter"])),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Synchronously screens a single application and returns the updated score & report."""
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    result = screen_application_by_id(application_id, db=db, force=force)
    return result


@router.post("/screen-job/{job_id}", summary="Batch screen all pending applications for a job")
async def trigger_job_batch_screening(
    job_id: int,
    background_tasks: BackgroundTasks,
    force: bool = Query(False, description="Re-screen all applications including completed ones"),
    current_user: SupabaseUser = Depends(require_roles(["Admin", "Recruiter"])),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Queues background AI screening for all matching applications in a job."""
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")

    apps = db.query(Application).filter(Application.job_id == job_id).all()
    queued = 0
    for app in apps:
        gap = app.skill_gap_analysis or {}
        if force or gap.get("screening_status") != "COMPLETED" or app.match_score is None:
            background_tasks.add_task(screen_application_by_id, app.id, None, force)
            queued += 1

    return {
        "success": True,
        "job_id": job_id,
        "job_title": job.title,
        "queued_count": queued,
        "message": f"Queued AI screening for {queued} application(s) in '{job.title}'.",
    }


@router.post("/screen-all", summary="Backfill screen all pending or failed applications across all jobs")
async def trigger_all_pending_screening(
    background_tasks: BackgroundTasks,
    retry_failed: bool = Query(False, description="Also retry applications with FAILED status"),
    current_user: SupabaseUser = Depends(require_roles(["Admin", "Recruiter"])),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Queues background AI screening for all unscreened (or failed) applications."""
    apps = db.query(Application).all()
    queued = 0
    for app in apps:
        gap = app.skill_gap_analysis or {}
        st = gap.get("screening_status")
        is_completed = st == "COMPLETED" and app.match_score is not None
        is_failed = st == "FAILED"
        if not is_completed and (not is_failed or retry_failed):
            background_tasks.add_task(screen_application_by_id, app.id, None, retry_failed)
            queued += 1

    return {
        "success": True,
        "queued_count": queued,
        "message": f"Queued AI screening for {queued} pending application(s).",
    }
