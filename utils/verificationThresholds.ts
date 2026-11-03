/**
 * Decision thresholds for biometric identity verification.
 *
 * Verification is not pass/fail. A borderline score is not the same as a
 * forged document, and an immigration decision should never hinge on a
 * single magic number, so a result lands in one of three bands and only
 * the lowest one is an outright rejection.
 *
 * Every number here is a policy choice, not an implementation detail —
 * this file is the one place to tune them.
 */

export type VerificationDecision = 'VERIFIED' | 'MANUAL_REVIEW' | 'REJECTED';

/** Weights applied to each component score. Must sum to 1. */
export const COMPONENT_WEIGHTS = {
  document: 0.3,
  liveness: 0.3,
  faceMatch: 0.4,
} as const;

/** Combined-score band boundaries. */
export const CONFIDENCE = {
  /** At or above this, and with every component clean, identity is accepted. */
  verified: 85,
  /** At or above this, a human adjudicator reviews it. Below it, rejected. */
  manualReview: 60,
} as const;

/**
 * Per-component floors. A component below its floor cannot be waved through
 * by strong scores elsewhere — a perfect face match must not compensate for
 * failed liveness, which is the signature of a presentation attack.
 */
export const COMPONENT_FLOORS = {
  document: 50,
  liveness: 60,
  faceMatch: 65,
} as const;

/** A document the AI flags at this risk level is never auto-accepted. */
export const BLOCKING_RISK_LEVEL = 'HIGH';

export interface ComponentScores {
  documentConfidence: number;
  documentAuthentic: boolean;
  documentRiskLevel?: string;
  livenessConfidence: number;
  isLive: boolean;
  faceMatchConfidence: number;
  isMatch: boolean;
}

export interface VerificationVerdict {
  decision: VerificationDecision;
  overallConfidence: number;
  /** Plain-language reasons, shown to the applicant and stored on the case. */
  reasons: string[];
  /** What the applicant can actually do next. Empty when nothing can help. */
  nextSteps: string[];
}

const clamp = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));

/** Weighted combination of the three component scores, 0-100. */
export function calculateOverallConfidence(s: ComponentScores): number {
  return Math.round(
    clamp(s.documentConfidence) * COMPONENT_WEIGHTS.document +
    clamp(s.livenessConfidence) * COMPONENT_WEIGHTS.liveness +
    clamp(s.faceMatchConfidence) * COMPONENT_WEIGHTS.faceMatch
  );
}

/**
 * Turn raw component scores into a decision, the reasons behind it, and the
 * applicant's next move.
 */
export function evaluateVerification(s: ComponentScores): VerificationVerdict {
  const overallConfidence = calculateOverallConfidence(s);
  const reasons: string[] = [];
  const nextSteps: string[] = [];

  // Hard stops — these are never auto-accepted, whatever the combined score.
  const fraudSuspected = !s.documentAuthentic || s.documentRiskLevel === BLOCKING_RISK_LEVEL;

  // "Not live" and "unsure whether live" are different findings and must not
  // be collapsed. A negative verdict is a spoof signal the applicant should
  // retry; a positive-but-weak score is simply inconclusive, and belongs in
  // front of a human rather than being auto-rejected.
  const spoofSuspected = !s.isLive;
  const livenessWeak = s.isLive && clamp(s.livenessConfidence) < COMPONENT_FLOORS.liveness;

  if (fraudSuspected) {
    reasons.push('The identity document could not be confirmed as authentic.');
  }
  if (spoofSuspected) {
    reasons.push('We could not confirm a live person was present during capture.');
    nextSteps.push('Retake the selfie in good lighting, looking straight at the camera.');
  }
  if (livenessWeak) {
    reasons.push('The liveness check passed, but with low confidence.');
  }
  if (!s.isMatch || clamp(s.faceMatchConfidence) < COMPONENT_FLOORS.faceMatch) {
    reasons.push('Your selfie did not match the photo on your document closely enough.');
    nextSteps.push('Remove glasses or head coverings and retake the selfie.');
  }
  if (clamp(s.documentConfidence) < COMPONENT_FLOORS.document) {
    reasons.push('The document image was too unclear to analyse reliably.');
    nextSteps.push('Re-upload a sharper photo of your document with all corners visible.');
  }

  // Order matters below, and each branch answers a different question:
  // can the applicant fix this themselves, or does a human have to look?

  // 1. Failed liveness is the signature of a presentation attack, but it is
  //    also what a dark room produces. Either way retrying is the correct
  //    next action, and routing every badly-lit selfie to an officer would
  //    bury the review queue. Rejection here is recoverable, not final.
  if (spoofSuspected) {
    return {
      decision: 'REJECTED',
      overallConfidence,
      reasons,
      nextSteps: nextSteps.length ? nextSteps : ['Retake the selfie in good lighting, looking straight at the camera.'],
    };
  }

  // 2. The document was analysed clearly enough to trust the verdict, and
  //    that verdict was "not authentic". Only a human should act on an
  //    accusation of forgery, so this is never an automated rejection.
  const documentAnalysisConclusive = clamp(s.documentConfidence) >= COMPONENT_FLOORS.document;
  if (fraudSuspected && documentAnalysisConclusive) {
    return {
      decision: 'MANUAL_REVIEW',
      overallConfidence,
      reasons,
      nextSteps: ['An officer will review your document manually. No further action is needed from you right now.'],
    };
  }

  // 3. The document could not be read well enough to conclude anything.
  //    That is an image-quality problem the applicant can fix, so ask them
  //    to retry rather than spending an officer's time on an unreadable scan.
  if (!documentAnalysisConclusive) {
    return {
      decision: 'REJECTED',
      overallConfidence,
      reasons,
      nextSteps: nextSteps.length ? nextSteps : ['Re-upload a sharper photo of your document with all four corners visible.'],
    };
  }

  const allComponentsClean =
    s.documentAuthentic && s.isLive && s.isMatch &&
    clamp(s.documentConfidence) >= COMPONENT_FLOORS.document &&
    clamp(s.livenessConfidence) >= COMPONENT_FLOORS.liveness &&
    clamp(s.faceMatchConfidence) >= COMPONENT_FLOORS.faceMatch;

  if (allComponentsClean && overallConfidence >= CONFIDENCE.verified) {
    return {
      decision: 'VERIFIED',
      overallConfidence,
      reasons: ['Document, liveness and face match all passed.'],
      nextSteps: [],
    };
  }

  if (overallConfidence >= CONFIDENCE.manualReview) {
    if (reasons.length === 0) {
      reasons.push(`Confidence of ${overallConfidence}% is below the ${CONFIDENCE.verified}% needed for automatic approval.`);
    }
    return {
      decision: 'MANUAL_REVIEW',
      overallConfidence,
      reasons,
      nextSteps: nextSteps.length
        ? [...nextSteps, 'You may retry now, or continue and let an officer review it.']
        : ['You may retry for a higher score, or continue and let an officer review it.'],
    };
  }

  if (reasons.length === 0) {
    reasons.push(`Confidence of ${overallConfidence}% is too low to verify your identity.`);
  }
  return {
    decision: 'REJECTED',
    overallConfidence,
    reasons,
    nextSteps: nextSteps.length ? nextSteps : ['Re-upload a clear identity document and retake your selfie.'],
  };
}
