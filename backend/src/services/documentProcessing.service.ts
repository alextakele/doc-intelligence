import { GoogleGenAI, Type } from "@google/genai";
import { logger } from '../utils/logger.util.js';

const getApiKey = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    logger.warn('Gemini API key not configured in backend');
    return null;
  }
  
  return apiKey;
};

const apiKey = getApiKey();
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

export interface OCRResult {
  // null means "looked for it, not found", which the callers rely on and
  // which survives JSON serialisation; undefined would be dropped.
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  dob?: string | null;
  idNumber?: string | null;
  nationality?: string | null;
  expiryDate?: string | null;
  gender?: string | null;
  placeOfBirth?: string | null;
  documentType?: string | null;
  confidence?: number;
}

export interface FraudDetectionResult {
  fraudIndicators: string[];
  riskScore: number;
  documentAuthentic: boolean;
  anomalies: string[];
}

export class DocumentProcessingService {
  /**
   * Multi-lingual OCR with support for Amharic and Oromiffa
   * Optimized for faster processing
   */
  async extractIdentityData(base64Image: string, language: 'en' | 'am' | 'om' = 'en'): Promise<OCRResult> {
    try {
      logger.info('Starting identity data extraction', { language, imageSize: base64Image.length });

      // If no API key, return null (should not happen in production)
      if (!ai || !apiKey) {
        logger.error('Gemini AI not initialized - missing API key');
        return this.getEmptyResult();
      }

      // Use faster model for quicker response
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: 'image/jpeg', data: base64Image } },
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

      logger.info('API Response received from Gemini');
      const result = JSON.parse(response.text || '{}');
      
      // Validate and clean result
      return this.validateResult(result);
    } catch (error) {
      logger.error('Error extracting identity data:', error);
      return this.getEmptyResult();
    }
  }

  /**
   * Detect document fraud/authenticity
   */
  async detectDocumentFraud(base64Image: string, documentType: 'passport' | 'id'): Promise<FraudDetectionResult> {
    try {
      if (!ai || !apiKey) {
        logger.error('Gemini AI not initialized - missing API key');
        return {
          fraudIndicators: ['AI service unavailable'],
          riskScore: 50,
          documentAuthentic: false,
          anomalies: ['System error']
        };
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: 'image/jpeg', data: base64Image } },
              { text: `Analyze this ${documentType} for fraud indicators. Check for:
1. Photo manipulation
2. Altered text or numbers
3. Inconsistent fonts or formatting
4. Missing security features
5. Expired or invalid dates

Return JSON: {
  "fraudIndicators": ["list of concerns"],
  "riskScore": 0-100,
  "documentAuthentic": true/false,
  "anomalies": ["specific issues found"]
}` }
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
            }
          }
        }
      });

      const result = JSON.parse(response.text || '{}');
      return result;
    } catch (error) {
      logger.error('Error detecting document fraud:', error);
      return {
        fraudIndicators: ['Analysis failed'],
        riskScore: 50,
        documentAuthentic: false,
        anomalies: ['System error during analysis']
      };
    }
  }

  /**
   * Extract text from supporting documents (evidence, certificates, etc.)
   */
  async extractEvidenceText(base64Image: string, documentType: string): Promise<any> {
    try {
      if (!ai || !apiKey) {
        logger.error('Gemini AI not initialized - missing API key');
        return { text: '', summary: '' };
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            parts: [
              { inlineData: { mimeType: 'image/jpeg', data: base64Image } },
              { text: `Extract all visible text from this ${documentType}. Return JSON: { "text": "full extracted text", "summary": "brief summary" }` }
            ]
          }
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              summary: { type: Type.STRING }
            }
          }
        }
      });

      const result = JSON.parse(response.text || '{}');
      return result;
    } catch (error) {
      logger.error('Error extracting evidence text:', error);
      return { text: '', summary: '' };
    }
  }

  private validateResult(result: any): OCRResult {
    return {
      fullName: result.fullName || null,
      firstName: result.firstName || null,
      lastName: result.lastName || null,
      dob: result.dob ? this.normalizeDate(result.dob) : null,
      idNumber: result.idNumber || null,
      nationality: result.nationality || null,
      expiryDate: result.expiryDate ? this.normalizeDate(result.expiryDate) : null,
      gender: result.gender || null,
      placeOfBirth: result.placeOfBirth || null,
      documentType: result.documentType || null,
      confidence: result.confidence || 0
    };
  }

  private normalizeDate(dateStr: string): string {
    // Try to parse and format as YYYY-MM-DD
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) {
      return dateStr; // Return as-is if parsing fails
    }
    return date.toISOString().split('T')[0];
  }

  private getEmptyResult(): OCRResult {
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
}

export const documentProcessingService = new DocumentProcessingService();
