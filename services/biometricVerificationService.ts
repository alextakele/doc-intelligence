import { GoogleGenAI, Type } from "@google/genai";
import { evaluateVerification, VerificationDecision } from '../utils/verificationThresholds';

const apiKey = import.meta.env.VITE_GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

export interface LivenessResult {
  isLive: boolean;
  confidence: number;
  challenges: string[];
  analysis: string;
}

export interface FaceMatchResult {
  isMatch: boolean;
  confidence: number;
  faceAnalysis: {
    docFaceQuality: number;
    liveFaceQuality: number;
    landmarkComparison: number;
    skinTextureAnalysis: number;
  };
  explanation: string;
}

export class BiometricVerificationService {
  /**
   * Advanced liveness detection with multiple challenges
   * Optimized for faster processing
   */
  async detectLiveness(videoFrames: string[]): Promise<LivenessResult> {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          parts: [
            { text: "Analyze video frames for liveness. Check: eye blinking, head movement, natural expressions. Detect photo/video spoofing. Return JSON:" },
            ...videoFrames.map(frame => ({ inlineData: { mimeType: 'image/jpeg', data: frame } })),
            { text: `{ "isLive": true/false, "confidence": 0-100, "challenges": [], "analysis": "brief" }` }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isLive: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            challenges: { type: Type.ARRAY, items: { type: Type.STRING } },
            analysis: { type: Type.STRING }
          },
          required: ["isLive", "confidence", "challenges"]
        }
      }
    });

    try {
      return JSON.parse(response.text || '{}');
    } catch (e) {
      return { isLive: false, confidence: 0, challenges: ["Processing error"], analysis: "Unable to verify liveness" };
    }
  }

  /**
   * Enhanced face matching with explainable AI
   * Optimized for faster processing
   */
  async verifyFaceMatch(docPhoto: string, livePhoto: string): Promise<FaceMatchResult> {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: docPhoto } },
            { inlineData: { mimeType: 'image/jpeg', data: livePhoto } },
            { text: "Compare faces. Return JSON: { \"isMatch\": true/false, \"confidence\": 0-100, \"faceAnalysis\": { \"docFaceQuality\": 0-100, \"liveFaceQuality\": 0-100, \"landmarkComparison\": 0-100, \"skinTextureAnalysis\": 0-100 }, \"explanation\": \"brief\" }" }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isMatch: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            faceAnalysis: {
              type: Type.OBJECT,
              properties: {
                docFaceQuality: { type: Type.NUMBER },
                liveFaceQuality: { type: Type.NUMBER },
                landmarkComparison: { type: Type.NUMBER },
                skinTextureAnalysis: { type: Type.NUMBER }
              },
              required: ["docFaceQuality", "liveFaceQuality", "landmarkComparison", "skinTextureAnalysis"]
            },
            explanation: { type: Type.STRING }
          },
          required: ["isMatch", "confidence", "faceAnalysis", "explanation"]
        }
      }
    });

    try {
      return JSON.parse(response.text || '{}');
    } catch (e) {
      return {
        isMatch: false,
        confidence: 0,
        faceAnalysis: {
          docFaceQuality: 0,
          liveFaceQuality: 0,
          landmarkComparison: 0,
          skinTextureAnalysis: 0
        },
        explanation: "Face matching analysis failed"
      };
    }
  }

  /**
   * Generate random liveness challenges
   */
  generateLivenessChallenge(): { instruction: string; type: string; expectedAction: string } {
    const challenges = [
      {
        instruction: "Please blink your eyes slowly 3 times",
        type: "blink",
        expectedAction: "eye_blinking"
      },
      {
        instruction: "Turn your head slowly to the right, then back to center",
        type: "head_movement",
        expectedAction: "horizontal_head_turn"
      },
      {
        instruction: "Smile naturally for 2 seconds",
        type: "expression",
        expectedAction: "smile"
      },
      {
        instruction: "Raise your eyebrows and hold for 1 second",
        type: "expression",
        expectedAction: "eyebrow_raise"
      },
      {
        instruction: "Turn your head slowly upward, then back to center",
        type: "head_movement",
        expectedAction: "vertical_head_turn"
      }
    ];

    return challenges[Math.floor(Math.random() * challenges.length)];
  }

  /**
   * Verify identity document authenticity
   */
  async verifyDocumentAuthenticity(documentImage: string, documentType: 'passport' | 'id'): Promise<{
    isAuthentic: boolean;
    confidence: number;
    securityFeatures: string[];
    anomalies: string[];
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  }> {
    const securityFeatures = {
      passport: [
        "Machine-readable zone (MRZ)",
        "Biometric chip presence",
        "Holographic overlay",
        "Microprinting",
        "UV-reactive features",
        "Watermark",
        "Guilloche patterns"
      ],
      id: [
        "Hologram",
        "UV features",
        "Microtext",
        "Barcode/QR code",
        "Photo ghosting",
        "Security thread",
        "Color-shifting ink"
      ]
    };

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-lite',
      contents: [
        {
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: documentImage } },
            { text: `Analyze this ${documentType} for authenticity. Check for: ${securityFeatures[documentType].join(', ')}. Look for digital manipulation, font inconsistencies, photo tampering, and other signs of forgery. Provide detailed security analysis.` }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isAuthentic: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            securityFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
            anomalies: { type: Type.ARRAY, items: { type: Type.STRING } },
            riskLevel: { type: Type.STRING }
          },
          required: ["isAuthentic", "confidence", "securityFeatures", "anomalies", "riskLevel"]
        }
      }
    });

    try {
      return JSON.parse(response.text || '{}');
    } catch (e) {
      return {
        isAuthentic: false,
        confidence: 0,
        securityFeatures: [],
        anomalies: ["Analysis failed"],
        riskLevel: 'HIGH'
      };
    }
  }

  /**
   * Complete biometric verification workflow
   */
  async completeBiometricVerification(
    documentImage: string,
    livePhoto: string,
    videoFrames: string[],
    documentType: 'passport' | 'id' = 'passport'
  ): Promise<{
    /** True only for an outright pass. MANUAL_REVIEW is not a success. */
    overallSuccess: boolean;
    decision: VerificationDecision;
    overallConfidence: number;
    documentVerification: any;
    livenessVerification: LivenessResult;
    faceMatchVerification: FaceMatchResult;
    /** Why this decision was reached, in plain language. */
    reasons: string[];
    /** What the applicant can do next. */
    nextSteps: string[];
    recommendations: string[];
  }> {
    try {
      console.log('Starting biometric verification...');
      console.log('API Key available:', !!apiKey);
      console.log('Document image length:', documentImage.length);
      console.log('Live photo length:', livePhoto.length);
      console.log('Video frames count:', videoFrames.length);
      
      // Check if API key is available
      if (!apiKey || apiKey === '') {
        console.warn('No Gemini API key found, using demo mode');
        return this.getDemoVerificationResult();
      }
      
      const [documentVerification, livenessVerification, faceMatchVerification] = await Promise.all([
        this.verifyDocumentAuthenticity(documentImage, documentType),
        this.detectLiveness(videoFrames),
        this.verifyFaceMatch(documentImage, livePhoto)
      ]);

      console.log('Document verification:', documentVerification);
      console.log('Liveness verification:', livenessVerification);
      console.log('Face match verification:', faceMatchVerification);

      // Weighted banding: VERIFIED / MANUAL_REVIEW / REJECTED.
      // See utils/verificationThresholds.ts for the policy behind the numbers.
      const verdict = evaluateVerification({
        documentConfidence: documentVerification.confidence,
        documentAuthentic: documentVerification.isAuthentic,
        documentRiskLevel: documentVerification.riskLevel,
        livenessConfidence: livenessVerification.confidence,
        isLive: livenessVerification.isLive,
        faceMatchConfidence: faceMatchVerification.confidence,
        isMatch: faceMatchVerification.isMatch,
      });

      return {
        overallSuccess: verdict.decision === 'VERIFIED',
        decision: verdict.decision,
        overallConfidence: verdict.overallConfidence,
        documentVerification,
        livenessVerification,
        faceMatchVerification,
        reasons: verdict.reasons,
        nextSteps: verdict.nextSteps,
        // Kept for existing callers that render a flat list.
        recommendations: [...verdict.reasons, ...verdict.nextSteps],
      };
    } catch (error) {
      console.error('Biometric verification error:', error);
      // Return demo result on error
      return this.getDemoVerificationResult();
    }
  }

  /**
   * Demo verification result for testing without API
   * Returns FAILURE by default to ensure proper validation
   */
  private getDemoVerificationResult() {
    return {
      overallSuccess: false,
      decision: 'REJECTED' as VerificationDecision,
      overallConfidence: 0,
      reasons: ['Biometric verification is not configured on this server.'],
      nextSteps: ['Contact your system administrator — this is not a problem with your documents.'],
      documentVerification: {
        isAuthentic: false,
        confidence: 0,
        securityFeatures: [],
        anomalies: ['No API key configured - verification cannot proceed'],
        riskLevel: 'HIGH' as const
      },
      livenessVerification: {
        isLive: false,
        confidence: 0,
        challenges: [],
        analysis: 'Verification failed - API key not configured'
      },
      faceMatchVerification: {
        isMatch: false,
        confidence: 0,
        faceAnalysis: {
          docFaceQuality: 0,
          liveFaceQuality: 0,
          landmarkComparison: 0,
          skinTextureAnalysis: 0
        },
        explanation: 'Face matching cannot be performed without API key'
      },
      recommendations: [
        'Configure Gemini API key for biometric verification',
        'Document validation requires AI analysis',
        'Contact system administrator'
      ]
    };
  }
}
