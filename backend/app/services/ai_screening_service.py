"""
Automated AI Resume Screening Service - DCI HireMind
Extracts text from uploaded PDF/DOC/DOCX resumes, evaluates candidates
against the specific job description & required skills, and stores
explainable AI screening reports in Supabase PostgreSQL.
"""

import io
import json
import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.models.application import Application
from app.models.candidate import Candidate
from app.models.job import Job
from app.models.resume_analysis import ResumeAnalysis
from app.services.openai_service import openai_service
from app.services.supabase_storage import storage_service

logger = logging.getLogger("dci_hiremind.ai_screening")


def classify_match_score(score: float) -> str:
    """Categorize a 0-100 match score into configurable HR recommendation tiers."""
    if score >= 85:
        return "Strong Match – AI Recommended"
    if score >= 70:
        return "Good Match – Shortlist Recommended"
    if score >= 50:
        return "Moderate Match – Needs Review"
    return "Low Match – Not Recommended"


def determine_auto_stage(score: float) -> str:
    """Determine automatic application stage based on AI match score."""
    if score >= 85:
        return "SHORTLISTED"
    if score >= 70:
        return "AI_RECOMMENDED"
    if score >= 50:
        return "NEEDS_REVIEW"
    return "NOT_RECOMMENDED"


def extract_text_from_bytes(file_bytes: bytes, file_ext: str) -> str:
    """Extract readable text from PDF, DOCX, or DOC/text bytes."""
    ext = (file_ext or "").lower().lstrip(".")
    if not file_bytes:
        return ""

    if ext == "pdf":
        try:
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(file_bytes))
            pages = [page.extract_text() or "" for page in reader.pages]
            return "\n".join(pages).strip()
        except Exception as exc:
            logger.warning(f"PDF text extraction failed: {exc}")

    if ext == "docx":
        try:
            import docx
            doc = docx.Document(io.BytesIO(file_bytes))
            paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
            return "\n".join(paragraphs).strip()
        except Exception as exc:
            logger.warning(f"DOCX text extraction failed: {exc}")

    # Fallback for .doc or plain text
    try:
        decoded = file_bytes.decode("utf-8", errors="ignore")
        # Strip non-printable binary characters
        cleaned = re.sub(r"[^\x20-\x7E\n\r\t]", " ", decoded)
        return re.sub(r"\s{3,}", " ", cleaned).strip()
    except Exception:
        return ""


def _deterministic_fallback_screen(
    job: Job,
    candidate: Candidate,
    resume_text: str,
) -> Dict[str, Any]:
    """
    Explainable keyword & qualification-based screening fallback when OpenAI
    is unavailable or rate-limited. Evaluates strictly against job-specific
    required_skills, description, and experience_level.
    """
    required_skills: List[str] = list(job.required_skills or [])
    candidate_skills: List[str] = list(candidate.skills or [])
    haystack = f"{resume_text} {' '.join(candidate_skills)} {candidate.education_level or ''}".lower()

    matching: List[str] = []
    missing: List[str] = []
    for skill in required_skills:
        if skill.lower() in haystack:
            matching.append(skill)
        else:
            missing.append(skill)

    # Also extract keywords from job title & description if required_skills is sparse
    if required_skills:
        skill_ratio = len(matching) / len(required_skills)
    else:
        desc_words = {
            w.lower()
            for w in re.findall(r"[A-Za-z][A-Za-z0-9+#.-]{2,}", f"{job.title} {job.description or ''}")
            if len(w) > 3
        }
        overlap = [w for w in desc_words if w in haystack]
        skill_ratio = min(1.0, len(overlap) / max(1, min(10, len(desc_words))))

    exp_years = candidate.years_of_experience or 0.0
    exp_bonus = min(20.0, exp_years * 3.0)
    score = round(min(98.0, max(15.0, skill_ratio * 75.0 + exp_bonus)), 1)
    recommendation = classify_match_score(score)

    return {
        "match_score": score,
        "ai_recommendation": recommendation,
        "matching_skills": matching,
        "missing_skills": missing,
        "skills_analysis": (
            f"Matched {len(matching)} of {len(required_skills)} required skills for '{job.title}'."
            if required_skills
            else f"Evaluated candidate profile and resume text against '{job.title}'."
        ),
        "experience_analysis": f"Candidate reports {exp_years} years of relevant experience.",
        "education_analysis": f"Education level: {candidate.education_level or 'Not specified'}.",
        "relevant_projects": [],
        "strengths": [f"Proficient in {s}" for s in matching[:5]] or ["Submitted complete application"],
        "missing_requirements": [f"Missing or unverified: {s}" for s in missing[:5]],
        "reason_for_recommendation": (
            f"Scored {score}/100 against '{job.title}' based on skill alignment "
            f"({len(matching)}/{len(required_skills)} skills) and {exp_years} yrs experience."
        ),
    }


def _ai_evaluate_resume(
    job: Job,
    candidate: Candidate,
    resume_text: str,
) -> Dict[str, Any]:
    """
    Call OpenAI to evaluate the resume strictly against the specific Job's
    title, description, requirements, and required_skills.
    """
    settings = get_settings()
    if not settings.has_openai_credentials:
        return _deterministic_fallback_screen(job, candidate, resume_text)

    prompt = f"""
You are an Ethical Enterprise AI Recruitment Screener for DCI HireMind.
Evaluate the candidate's resume STRICTLY against the following specific job vacancy.
NEVER use sensitive personal attributes (gender, age, religion, caste, nationality, photo) in scoring.

=== TARGET JOB VACANCY ===
Job Title: {job.title}
Department: {job.department or 'General'}
Experience Level: {job.experience_level or 'Not specified'}
Required Skills: {', '.join(job.required_skills or [])}
Job Description:
{job.description or ''}
Requirements:
{job.requirements or ''}

=== CANDIDATE PROFILE & RESUME ===
Declared Skills: {', '.join(candidate.skills or [])}
Declared Experience (Years): {candidate.years_of_experience or 0}
Education Level: {candidate.education_level or 'Not specified'}
Resume Text:
{resume_text[:8000]}

Return ONLY a valid JSON object with these exact keys:
{{
  "match_score": <number 0-100>,
  "matching_skills": [<list of matching skills from job requirements>],
  "missing_skills": [<list of required skills missing from resume>],
  "skills_analysis": "<concise 1-2 sentence analysis of technical/role skills>",
  "experience_analysis": "<concise 1-2 sentence analysis of work experience>",
  "education_analysis": "<concise 1-2 sentence analysis of education & certifications>",
  "relevant_projects": [<list of up to 3 relevant projects/achievements from resume>],
  "strengths": [<list of up to 4 key strengths for this specific role>],
  "missing_requirements": [<list of up to 4 gaps or missing requirements>],
  "reason_for_recommendation": "<clear, explainable 2-sentence rationale for the score>"
}}
"""
    try:
        response = openai_service.client.chat.completions.create(
            model=settings.effective_openai_model,
            messages=[
                {"role": "system", "content": "You are an objective, explainable AI recruitment evaluator. Output valid JSON only."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        raw_content = response.choices[0].message.content or "{}"
        parsed = json.loads(raw_content)
        score = float(parsed.get("match_score", 50))
        score = round(max(0.0, min(100.0, score)), 1)
        parsed["match_score"] = score
        parsed["ai_recommendation"] = classify_match_score(score)
        return parsed
    except Exception as exc:
        logger.warning(f"OpenAI screening failed, using deterministic fallback: {exc}")
        return _deterministic_fallback_screen(job, candidate, resume_text)


def screen_application_by_id(
    application_id: int,
    db: Optional[Session] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """
    Screens a single Application against its Job.
    Prevents duplicate screening unless force=True.
    """
    owns_session = db is None
    session = db or SessionLocal()
    try:
        application = session.query(Application).filter(Application.id == application_id).first()
        if not application:
            return {"status": "not_found", "application_id": application_id}

        existing_gap = application.skill_gap_analysis or {}
        if not force and existing_gap.get("screening_status") == "COMPLETED" and application.match_score is not None:
            return {"status": "already_completed", "application_id": application_id, "match_score": application.match_score}

        job = session.query(Job).filter(Job.id == application.job_id).first()
        candidate = session.query(Candidate).filter(Candidate.id == application.candidate_id).first()
        if not job or not candidate:
            return {"status": "missing_relations", "application_id": application_id}

        # Mark as PENDING while processing
        application.skill_gap_analysis = {**existing_gap, "screening_status": "PENDING"}
        session.commit()

        # Fetch latest ResumeAnalysis for candidate
        resume_record = (
            session.query(ResumeAnalysis)
            .filter(ResumeAnalysis.candidate_id == candidate.id)
            .order_by(ResumeAnalysis.id.desc())
            .first()
        )

        resume_text = ""
        if resume_record:
            if resume_record.raw_text:
                resume_text = resume_record.raw_text
            elif resume_record.storage_path:
                try:
                    file_bytes = storage_service.download_resume(resume_record.storage_path)
                    resume_text = extract_text_from_bytes(file_bytes, resume_record.file_type)
                    if resume_text:
                        resume_record.raw_text = resume_text
                        resume_record.parsing_status = "COMPLETED"
                        session.commit()
                except Exception as dl_exc:
                    logger.warning(f"Could not download resume {resume_record.storage_path}: {dl_exc}")

        if not resume_text and application.cover_letter:
            resume_text = application.cover_letter

        result = _ai_evaluate_resume(job, candidate, resume_text)

        application.match_score = result["match_score"]
        application.ai_recommendation = result["ai_recommendation"]
        application.match_rationale = result.get("reason_for_recommendation", "")

        # Automatically update application stage based on score (unless human decision already recorded)
        if not application.human_decision:
            application.stage = determine_auto_stage(result["match_score"])
        application.skill_gap_analysis = {
            "screening_status": "COMPLETED",
            "screened_at": datetime.now(timezone.utc).isoformat(),
            "matching_skills": result.get("matching_skills", []),
            "missing_skills": result.get("missing_skills", []),
            "skills_analysis": result.get("skills_analysis", ""),
            "experience_analysis": result.get("experience_analysis", ""),
            "education_analysis": result.get("education_analysis", ""),
            "relevant_projects": result.get("relevant_projects", []),
            "strengths": result.get("strengths", []),
            "missing_requirements": result.get("missing_requirements", []),
            "reason_for_recommendation": result.get("reason_for_recommendation", ""),
        }
        session.commit()
        logger.info(
            f"AI Screening COMPLETED for Application #{application.id} "
            f"(Job: '{job.title}', Score: {application.match_score})"
        )
        return {
            "status": "COMPLETED",
            "application_id": application.id,
            "match_score": application.match_score,
            "ai_recommendation": application.ai_recommendation,
        }
    except Exception as exc:
        logger.error(f"AI Screening failed for Application #{application_id}: {exc}", exc_info=True)
        try:
            app_obj = session.query(Application).filter(Application.id == application_id).first()
            if app_obj:
                prev = app_obj.skill_gap_analysis or {}
                app_obj.skill_gap_analysis = {
                    **prev,
                    "screening_status": "FAILED",
                    "screening_error": str(exc),
                }
                session.commit()
        except Exception:
            session.rollback()
        return {"status": "FAILED", "application_id": application_id, "error": str(exc)}
    finally:
        if owns_session:
            session.close()
