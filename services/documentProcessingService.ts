import { GoogleGenAI, Type } from "@google/genai";

const apiKey = import.meta.env.VITE_GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

/**
 * Media type actually sent to the model.
 *
 * Uploads accept PDFs as well as images. Previously every request was
 * labelled image/jpeg, so a PDF was rejected by the API and every analysis
 * silently fell back to defaults.
 */
function resolveMediaType(mimeType?: string): string {
  const t = (mimeType || '').toLowerCase().trim();
  if (t === 'application/pdf') return 'application/pdf';
  if (t === 'image/png') return 'image/png';
  if (t === 'image/webp') return 'image/webp';
  if (t === 'image/jpg' || t === 'image/jpeg') return 'image/jpeg';
  return 'image/jpeg';
}

/** True when no API key is configured, as opposed to a failed call. */
export const isAiConfigured = (): boolean => Boolean(apiKey);

export interface OCRResult {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  dob?: string;
  idNumber?: string;
  nationality?: string;
  expiryDate?: string;
  gender?: string;
  placeOfBirth?: string;
  documentType?: string;
  confidence?: number;
}

export interface FraudDetectionResult {
  fraudIndicators: string[];
  riskScore: number;
  documentAuthentic: boolean;
  anomalies: string[];
}

export interface FormGenerationResult {
  formData: any;
  sections: string[];
  missingFields: string[];
  confidence: number;
}

export class DocumentProcessingService {
  /**
    * Multi-lingual OCR with support for Amharic and Oromiffa
    * Optimized for faster processing
    */
  async extractIdentityData(base64Image: string, language: 'en' | 'am' | 'om' = 'en', mimeType: string = 'image/jpeg'): Promise<OCRResult> {
    try {
      console.log('=== Document Extraction Start ===');
      console.log('API Key available:', !!apiKey && apiKey !== '');
      console.log('Image size:', base64Image.length, 'characters');
      console.log('Language:', language);

      // If no API key, return demo data
      if (!apiKey || apiKey === '') {
        console.warn('No Gemini API key found, using demo extraction data');
        return this.getDemoExtractionData();
      }

      // Use faster model for quicker response
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: resolveMediaType(mimeType), data: base64Image } },
              { text: `Extract identity document data in JSON:
{
  "fullName": "string or null",
  "firstName": "string or null", 
  "lastName": "string or null",
  "dob": "YYYY-MM-DD or null",
  "idNumber": "string or null",
  "nationality": "string or null",
  "expiryDate": "YYYY-MM-DD or null",
  "gender": "Male/Female or null",
  "placeOfBirth": "string or null",
  "documentType": "Passport/ID Card/Other or null",
  "confidence": number (0-100)
}
Be concise. For Ethiopian docs: Passport Number = EP + 7 digits.` }
            ]
          }
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fullName: { type: Type.STRING },
              firstName: { type: Type.STRING },
              lastName: { type: Type.STRING },
              dob: { type: Type.STRING },
              idNumber: { type: Type.STRING },
              nationality: { type: Type.STRING },
              expiryDate: { type: Type.STRING },
              gender: { type: Type.STRING },
              placeOfBirth: { type: Type.STRING },
              documentType: { type: Type.STRING },
              confidence: { type: Type.NUMBER }
            }
          }
        }
      });

      console.log('API Response received');
      const result = JSON.parse(response.text || '{}');
      console.log('Extraction result:', result);
      
      // Validate result has minimum required fields
      if (!result.fullName && !result.firstName) {
        console.warn('Extraction failed - no name found, using demo data');
        return this.getDemoExtractionData();
      }

      return result;
    } catch (e) {
      console.error("Failed to extract identity data:", e);
      // Return demo data on error
      console.warn('Falling back to demo extraction data');
      return this.getDemoExtractionData();
    }
  }

  /**
    * Demo extraction data for testing without API
    * Returns null values to indicate validation failure
    */
  private getDemoExtractionData(): OCRResult {
    return {
      fullName: null,
      firstName: null,
      lastName: null,
      dob: null,
      idNumber: null,
      nationality: null,
      expiryDate: null,
      gender: null,
      placeOfBirth: null,
      documentType: null,
      confidence: 0
    };
  }

  /**
    * Forensic fraud detection for documents
    * Optimized for faster processing
    */
  async detectDocumentFraud(base64Image: string, documentType: 'passport' | 'id' | 'other', mimeType: string = 'image/jpeg'): Promise<FraudDetectionResult> {
    try {
      console.log('=== Fraud Detection Start ===');
      console.log('Document type:', documentType);
      
      if (!apiKey || apiKey === '') {
        console.warn('No API key, returning default fraud check');
        return {
          fraudIndicators: [],
          riskScore: 15,
          documentAuthentic: true,
          anomalies: []
        };
      }

      // Use faster model
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: resolveMediaType(mimeType), data: base64Image } },
              { text: `Check ${documentType} for fraud. Return JSON:
{
  "fraudIndicators": ["list or empty"],
  "riskScore": 0-100,
  "documentAuthentic": true/false,
  "anomalies": ["list or empty"]
}
Check: digital manipulation, font issues, photo tampering, holograms, security features.` }
            ]
          }
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fraudIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
              riskScore: { type: Type.NUMBER },
              documentAuthentic: { type: Type.BOOLEAN },
              anomalies: { type: Type.ARRAY, items: { type: Type.STRING } }
            },
            required: ["fraudIndicators", "riskScore", "documentAuthentic"]
          }
        }
      });

      const result = JSON.parse(response.text || '{}');
      console.log('Fraud detection result:', result);
      return result;
    } catch (e) {
      console.error('Fraud detection error:', e);
      return { 
        fraudIndicators: [], 
        riskScore: 50, 
        documentAuthentic: false, 
        anomalies: ["Processing error - unable to verify"] 
      };
    }
  }

  async extractBusinessDocument(base64Image: string, documentType: string, mimeType: string = 'image/jpeg'): Promise<Record<string, unknown>> {
    try {
      if (!apiKey) {
        return { originalText: '', parties: [], dates: [], amounts: [], confidence: 0 };
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: resolveMediaType(mimeType), data: base64Image } },
              { text: `You are a production document-intelligence engine for startups.
Read this ${documentType} and extract structured business fields.

Return JSON:
{
  "fullName": "primary person if any",
  "legalName": "company/legal entity if any",
  "partyName": "counterparty if any",
  "idNumber": "invoice/contract/id number",
  "issueDate": "YYYY-MM-DD or null",
  "expiryDate": "YYYY-MM-DD or null",
  "amount": "money amount if present",
  "currency": "ISO code if present",
  "originalText": "full visible text",
  "parties": ["names"],
  "dates": ["dates"],
  "confidence": 0-100
}` }
            ]
          }
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fullName: { type: Type.STRING },
              legalName: { type: Type.STRING },
              partyName: { type: Type.STRING },
              idNumber: { type: Type.STRING },
              issueDate: { type: Type.STRING },
              expiryDate: { type: Type.STRING },
              amount: { type: Type.STRING },
              currency: { type: Type.STRING },
              originalText: { type: Type.STRING },
              parties: { type: Type.ARRAY, items: { type: Type.STRING } },
              dates: { type: Type.ARRAY, items: { type: Type.STRING } },
              confidence: { type: Type.NUMBER }
            }
          }
        }
      });
      return JSON.parse(response.text || '{}');
    } catch (e) {
      console.error('Business extraction error:', e);
      return { originalText: '', parties: [], dates: [], confidence: 0 };
    }
  }

  async reviewDocument(base64Image: string, documentType: string, label: string, mimeType: string = 'image/jpeg'): Promise<{
    summary: string;
    findings: { severity: 'info' | 'warning' | 'critical'; title: string; detail: string; field?: string }[];
    missingFields: string[];
    quality: number;
    confidence: number;
  }> {
    // Two different failures used to share one message, so a broken call
    // reported itself as a missing API key and sent people config-hunting.
    const fallback = (summary: string) => ({
      summary,
      findings: [] as { severity: 'info' | 'warning' | 'critical'; title: string; detail: string; field?: string }[],
      missingFields: [] as string[],
      quality: 0,
      confidence: 0,
    });

    if (!apiKey) {
      return fallback('Automated review is unavailable: no Gemini API key is configured. Nothing in this document has been checked.');
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: resolveMediaType(mimeType), data: base64Image } },
              { text: `Review this ${label} (${documentType}) the way a careful ops lead at an early-stage startup would.

Look for: blur/crop, missing signatures, expired dates, inconsistent names, incomplete amounts, red flags for forgery, and fields a counterparty or bank would reject.

Return JSON:
{
  "summary": "2 sentences",
  "findings": [{"severity":"info|warning|critical","title":"short","detail":"why it matters","field":"optional"}],
  "missingFields": ["field names"],
  "quality": 0-100,
  "confidence": 0-100
}` }
            ]
          }
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              findings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    severity: { type: Type.STRING },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    field: { type: Type.STRING }
                  }
                }
              },
              missingFields: { type: Type.ARRAY, items: { type: Type.STRING } },
              quality: { type: Type.NUMBER },
              confidence: { type: Type.NUMBER }
            },
            required: ['summary', 'findings', 'missingFields', 'quality', 'confidence']
          }
        }
      });
      const parsed = JSON.parse(response.text || '{}');
      const findings = (parsed.findings || []).map((f: any) => ({
        severity: ['info', 'warning', 'critical'].includes(f.severity) ? f.severity : 'info',
        title: f.title || 'Finding',
        detail: f.detail || '',
        field: f.field,
      }));
      return {
        summary: parsed.summary || 'Review complete.',
        findings,
        missingFields: parsed.missingFields || [],
        quality: Number(parsed.quality ?? 75),
        confidence: Number(parsed.confidence ?? 70),
      };
    } catch (e) {
      console.error('Document review error:', e);
      const detail = e instanceof Error ? e.message : String(e);
      return fallback(
        `Automated review could not complete for this file (${detail}). Nothing in this document has been checked — please review it by hand.`
      );
    }
  }
}
