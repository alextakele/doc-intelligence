import React, { useState, useRef, useEffect } from 'react';
import {
  Camera, ShieldCheck, AlertCircle, RefreshCw, CheckCircle,
  FileText, ArrowRight, Loader, Zap, Eye, X, Info
} from 'lucide-react';
import { BiometricVerificationService } from '../services/biometricVerificationService';
import { documentReviewService } from '../services/documentReviewService';
import { currentUser } from '../services/workspaceStore';
import { IDENTITY_TYPES, VerificationStatus } from '../types';
import { CONFIDENCE, VerificationDecision } from '../utils/verificationThresholds';

interface VerificationFlowProps { onComplete: () => void; }

const bioService = new BiometricVerificationService();

const PROCESSING_STEPS = [
  'Extracting facial features from document...',
  'Performing liveness detection...',
  'Comparing biometric data...',
  'Verifying document authenticity...',
  'Calculating confidence score...',
];

const VerificationFlow: React.FC<VerificationFlowProps> = ({ onComplete }) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [uploadedDocument, setUploadedDocument] = useState<any>(null);
  const [liveImage, setLiveImage] = useState<string | null>(null);
  const [videoFrames, setVideoFrames] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<{ label: string; run: () => void } | null>(null);
  const [docLoading, setDocLoading] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => { loadDocument(); }, []);

  useEffect(() => {
    if (step === 2 && !liveImage && !cameraActive) startCamera();
    return () => { if (step !== 2) stopCamera(); };
  }, [step]);

  // Animate processing steps
  useEffect(() => {
    if (step !== 3) return;
    const interval = setInterval(() => {
      setProcessingStep(p => {
        if (p >= PROCESSING_STEPS.length - 1) { clearInterval(interval); return p; }
        return p + 1;
      });
    }, 800);
    return () => clearInterval(interval);
  }, [step]);

  const loadDocument = async () => {
    setDocLoading(true);
    try {
      const user = currentUser();
      if (!user) return;
      const docs = documentReviewService.listDocuments(user);
      const doc = docs.find(d => IDENTITY_TYPES.includes(d.type) && d.status !== 'REJECTED');
      setUploadedDocument(doc || null);
    } catch (e) { console.error(e); }
    finally { setDocLoading(false); }
  };

  const startCamera = async () => {
    setError(null);
    setCameraReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play().then(() => { setCameraActive(true); setCameraReady(true); });
        };
      }
    } catch {
      setError('Camera access denied. Please allow camera permissions in your browser settings and try again.');
    }
  };

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
      setCameraActive(false);
      setCameraReady(false);
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current || !cameraReady) return;
    if (videoRef.current.readyState !== videoRef.current.HAVE_ENOUGH_DATA) {
      setError('Camera is still loading. Please wait a moment.');
      return;
    }
    setCapturing(true);
    const ctx = canvasRef.current.getContext('2d')!;
    const w = videoRef.current.videoWidth;
    const h = videoRef.current.videoHeight;
    canvasRef.current.width = w;
    canvasRef.current.height = h;
    ctx.drawImage(videoRef.current, 0, 0, w, h);
    const main = canvasRef.current.toDataURL('image/jpeg', 0.9);
    const frames = [main];
    let count = 1;
    const interval = setInterval(() => {
      if (count >= 3 || !videoRef.current || !canvasRef.current) {
        clearInterval(interval);
        setTimeout(() => {
          setVideoFrames(frames);
          setLiveImage(main);
          setCapturing(false);
          stopCamera();
        }, 100);
        return;
      }
      const c = canvasRef.current.getContext('2d')!;
      c.drawImage(videoRef.current!, 0, 0, w, h);
      frames.push(canvasRef.current.toDataURL('image/jpeg', 0.8));
      count++;
    }, 200);
  };

  const fail = (msg: string, action?: { label: string; run: () => void }) => {
    setError(msg);
    setErrorAction(action ?? null);
  };

  const goToDocuments = {
    label: 'Go to Documents',
    run: () => window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'documents' } })),
  };

  const startVerification = async () => {
    if (!uploadedDocument || !liveImage) {
      fail('We need both your identity document and a selfie before we can continue.',
           liveImage ? goToDocuments : { label: 'Retake Selfie', run: retry });
      return;
    }
    if (uploadedDocument.status !== 'ANALYZED' && uploadedDocument.status !== 'VERIFIED') {
      fail('Your identity document is still being analysed. This usually takes under a minute — please wait and try again.',
           { label: 'Check Again', run: loadDocument });
      return;
    }
    if (!uploadedDocument.extractedData?.fullName) {
      // The document uploaded but no name could be read from it. That is an
      // image-quality problem, so say so and point at the fix.
      fail('We could not read your name from the uploaded document. This usually means the photo is blurry, cropped, or poorly lit. Upload a clearer photo showing the whole document.',
           goToDocuments);
      return;
    }
    if (uploadedDocument.aiAnalysis?.fraudIndicators?.length > 0) {
      fail('This ID was flagged for authenticity issues. Accept a cleaner scan in Review before running face match.');
      return;
    }

    setStep(3);
    setProcessingStep(0);
    setLoading(true);
    setError(null);
    setErrorAction(null);

    try {
      const user = currentUser();
      if (!user) throw new Error('Session expired. Please log in again.');

      const docB64 = uploadedDocument.base64?.includes(',') ? uploadedDocument.base64.split(',')[1] : uploadedDocument.base64;
      const liveB64 = liveImage.includes(',') ? liveImage.split(',')[1] : liveImage;
      const framesB64 = videoFrames.map(f => f.includes(',') ? f.split(',')[1] : f);

      const bioResult = await bioService.completeBiometricVerification(docB64, liveB64, framesB64);

      if (bioResult.decision === 'REJECTED') {
        throw new Error(bioResult.reasons?.join(' ') || 'Verification failed');
      }

      documentReviewService.saveVerification(user, {
        id: `ver-${Date.now()}`,
        userId: user.id,
        documentId: uploadedDocument.id,
        step: 4,
        idPhoto: docB64,
        livePhoto: liveB64,
        videoFrames: framesB64,
        confidence: bioResult.overallConfidence,
        status: bioResult.decision === 'VERIFIED' ? VerificationStatus.COMPLETED : VerificationStatus.IN_PROGRESS,
        biometricData: {
          faceMatch: !!bioResult.faceMatchVerification?.isMatch,
          livenessDetected: !!bioResult.livenessVerification?.isLive,
          documentAuthentic: !!bioResult.documentVerification?.isAuthentic,
          overallScore: bioResult.overallConfidence,
          decision: bioResult.decision,
          reasons: bioResult.reasons,
        },
      });

      setResult(bioResult);
      setStep(4);
    } catch (e: any) {
      setError(e.message || 'Verification failed. Please try again.');
      setStep(2);
    } finally {
      setLoading(false);
    }
  };

  const retry = () => {
    setLiveImage(null);
    setVideoFrames([]);
    setResult(null);
    setError(null);
    setCameraReady(false);
    setCameraActive(false);
    setCapturing(false);
    setTimeout(() => startCamera(), 100);
  };

  const docValid = uploadedDocument && (uploadedDocument.status === 'ANALYZED' || uploadedDocument.status === 'VERIFIED');

  // How each decision band is presented on the result screen.
  const OUTCOMES: Record<VerificationDecision, { tone: 'pass' | 'review' | 'fail'; title: string; blurb: string }> = {
    VERIFIED: {
      tone: 'pass',
      title: 'Identity Verified',
      blurb: 'Face match passed. You can continue reviewing the rest of this pack.',
    },
    MANUAL_REVIEW: {
      tone: 'review',
      title: 'Sent for Officer Review',
      blurb: `Score is below the ${CONFIDENCE.verified}% auto-pass bar. Keep the result on file and have a teammate confirm, or retake the selfie.`,
    },
    REJECTED: {
      tone: 'fail',
      title: 'Could Not Verify Your Identity',
      blurb: 'We were unable to confirm your identity from these images. You can try again as many times as you need.',
    },
  };

  const outcome = OUTCOMES[(result?.decision as VerificationDecision) ?? 'REJECTED'];

  return (
    <div className="max-w-2xl mx-auto space-y-4 slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-slate-900">Identity Verification</h1>
          <p className="text-sm text-slate-500">Biometric face matching — Step {step} of 4</p>
        </div>
        <button onClick={onComplete} className="btn-ghost text-sm flex items-center gap-1">
          <X className="w-4 h-4" /> Cancel
        </button>
      </div>

      {/* Progress */}
      <div className="intel-card p-4">
        <div className="flex gap-2">
          {['Review Document', 'Take Selfie', 'AI Processing', 'Result'].map((label, i) => (
            <div key={label} className={`flex-1 text-center`}>
              <div className={`h-1.5 rounded-full mb-1.5 transition-all ${step > i + 1 ? 'bg-emerald-500' : step === i + 1 ? 'bg-cyan-500' : 'bg-slate-200'}`} />
              <span className={`text-[10px] font-medium ${step === i + 1 ? 'text-cyan-600' : step > i + 1 ? 'text-emerald-600' : 'text-slate-400'}`}>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="alert alert-error fade-in">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-semibold">Verification Issue</p>
            <p className="text-sm mt-0.5">{error}</p>
            {errorAction && (
              <button
                onClick={errorAction.run}
                className="btn-primary mt-2.5 text-xs flex items-center gap-1.5"
              >
                {errorAction.label} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button onClick={() => { setError(null); setErrorAction(null); }} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Step 1: Review Document */}
      {step === 1 && (
        <div className="intel-card p-6 space-y-5 fade-in">
          <div className="text-center">
            <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
              <FileText className="w-7 h-7 text-blue-600" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">Review Your Identity Document</h2>
            <p className="text-sm text-slate-500 mt-1">We'll compare your document photo with a live selfie</p>
          </div>

          {docLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader className="w-8 h-8 text-cyan-500 animate-spin" />
            </div>
          ) : !uploadedDocument ? (
            <div className="alert alert-warning">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold">No Identity Document Found</p>
                <p className="text-sm">Please upload a passport or national ID first.</p>
                <button onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'documents' } }))} className="mt-2 text-sm font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1">
                  Upload Document <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-2xl">{uploadedDocument.type === 'PASSPORT' ? '🛂' : '🪪'}</span>
                  <div>
                    <p className="font-bold text-slate-900">{uploadedDocument.type.replace('_', ' ')}</p>
                    <p className="text-xs text-slate-500">{uploadedDocument.name}</p>
                  </div>
                  <span className={`ml-auto status-pill ${docValid ? 'approved' : 'pending'}`}>
                    {uploadedDocument.status}
                  </span>
                </div>
                {uploadedDocument.base64 && (
                  <img
                    src={`data:${uploadedDocument.mimeType || 'image/jpeg'};base64,${uploadedDocument.base64}`}
                    alt="Identity Document"
                    className="w-full rounded-lg border border-slate-200 max-h-48 object-contain bg-white"
                  />
                )}
                {uploadedDocument.extractedData && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {Object.entries(uploadedDocument.extractedData).filter(([, v]) => v).slice(0, 4).map(([k, v]) => (
                      <div key={k} className="bg-emerald-50 rounded-lg px-2.5 py-1.5">
                        <p className="text-[10px] text-emerald-600 font-bold uppercase">{k.replace(/([A-Z])/g, ' $1').trim()}</p>
                        <p className="text-xs text-emerald-900 font-medium truncate">{String(v)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!docValid && (
                <div className="alert alert-warning">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <p className="text-sm">Document is still being processed by AI. Please wait a moment and refresh.</p>
                </div>
              )}

              <div className="ai-suggestion">
                <div className="ai-icon"><Zap className="w-3.5 h-3.5 text-cyan-300" /></div>
                <p className="text-sm text-cyan-800">AI will extract your photo from this document and compare it with your live selfie to confirm your identity.</p>
              </div>

              <button
                onClick={() => setStep(2)}
                disabled={!docValid}
                className="btn-primary w-full flex items-center justify-center gap-2 py-3 disabled:opacity-50"
              >
                Continue to Live Selfie <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Step 2: Camera */}
      {step === 2 && (
        <div className="intel-card p-6 space-y-5 fade-in">
          <div className="text-center">
            <div className="w-14 h-14 bg-emerald-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
              <Camera className="w-7 h-7 text-emerald-600" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">Take a Live Selfie</h2>
            <p className="text-sm text-slate-500 mt-1">Position your face clearly in the frame</p>
          </div>

          <div className="relative aspect-[4/3] bg-slate-900 rounded-2xl overflow-hidden border-2 border-slate-700 max-w-sm mx-auto">
            {!liveImage ? (
              <>
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                {!cameraReady && (
                  <div className="absolute inset-0 bg-slate-900 flex items-center justify-center">
                    <div className="text-center">
                      <Loader className="w-10 h-10 text-cyan-400 animate-spin mx-auto mb-3" />
                      <p className="text-white text-sm font-medium">Starting camera...</p>
                    </div>
                  </div>
                )}
                {capturing && <div className="absolute inset-0 bg-white/80 animate-pulse" />}
                {cameraReady && !capturing && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-48 h-60 border-2 border-dashed border-cyan-400/60 rounded-full" />
                  </div>
                )}
                {cameraReady && (
                  <div className="absolute bottom-3 left-3 flex items-center gap-1.5 bg-black/50 px-2 py-1 rounded-full">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                    <span className="text-white text-[10px] font-medium">LIVE</span>
                  </div>
                )}
              </>
            ) : (
              <img src={liveImage} alt="Captured selfie" className="w-full h-full object-cover scale-x-[-1]" />
            )}
          </div>

          <div className="flex justify-center gap-3">
            {!liveImage ? (
              <button
                onClick={capturePhoto}
                disabled={!cameraReady || capturing}
                className="btn-primary flex items-center gap-2 px-8 py-3 disabled:opacity-50"
              >
                <Camera className="w-5 h-5" />
                {capturing ? 'Capturing...' : cameraReady ? 'Capture Photo' : 'Preparing...'}
              </button>
            ) : (
              <>
                <button onClick={retry} className="btn-ghost flex items-center gap-2">
                  <RefreshCw className="w-4 h-4" /> Retake
                </button>
                <button onClick={startVerification} className="btn-primary flex items-center gap-2 px-8">
                  <ShieldCheck className="w-5 h-5" /> Verify Identity
                </button>
              </>
            )}
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
            <p className="text-xs font-bold text-amber-800 mb-1.5 flex items-center gap-1"><Info className="w-3.5 h-3.5" />Tips for Best Results</p>
            <div className="grid grid-cols-2 gap-1">
              {['Ensure good lighting', 'Look directly at camera', 'Remove glasses/hat', 'Keep neutral expression'].map(tip => (
                <p key={tip} className="text-xs text-amber-700 flex items-center gap-1"><span className="text-amber-500">•</span>{tip}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Processing */}
      {step === 3 && (
        <div className="intel-card p-10 text-center fade-in">
          <div className="w-20 h-20 rounded-full border-4 border-cyan-100 border-t-cyan-500 animate-spin mx-auto mb-6" />
          <h2 className="text-xl font-bold text-slate-900 mb-2">AI Verification in Progress</h2>
          <p className="text-sm text-slate-500 mb-6">Our biometric AI is analyzing your identity</p>
          <div className="space-y-2 max-w-xs mx-auto">
            {PROCESSING_STEPS.map((s, i) => (
              <div key={s} className={`flex items-center gap-2 text-sm transition-all ${i <= processingStep ? 'text-emerald-600' : 'text-slate-300'}`}>
                {i < processingStep ? <CheckCircle className="w-4 h-4 flex-shrink-0" /> :
                 i === processingStep ? <Loader className="w-4 h-4 animate-spin flex-shrink-0" /> :
                 <div className="w-4 h-4 rounded-full border-2 border-slate-200 flex-shrink-0" />}
                {s}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 4: Result */}
      {step === 4 && result && (
        <div className="intel-card p-6 space-y-5 fade-in">
          <div className="text-center">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3 ${outcome.tone === 'pass' ? 'bg-emerald-100' : outcome.tone === 'review' ? 'bg-amber-100' : 'bg-red-100'}`}>
              {outcome.tone === 'pass'
                ? <CheckCircle className="w-8 h-8 text-emerald-600" />
                : outcome.tone === 'review'
                  ? <Eye className="w-8 h-8 text-amber-600" />
                  : <AlertCircle className="w-8 h-8 text-red-600" />
              }
            </div>
            <h2 className="text-xl font-bold text-slate-900">{outcome.title}</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">{outcome.blurb}</p>
            <div className="inline-flex items-center gap-2 mt-2 px-3 py-1.5 bg-slate-100 rounded-full">
              <span className="text-xs text-slate-600 font-medium">Overall Confidence:</span>
              <span className={`text-sm font-black ${result.overallConfidence >= CONFIDENCE.verified ? 'text-emerald-600' : result.overallConfidence >= CONFIDENCE.manualReview ? 'text-amber-600' : 'text-red-600'}`}>
                {result.overallConfidence}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Face Match', value: result.faceMatchVerification?.confidence || 0, pass: result.faceMatchVerification?.isMatch },
              { label: 'Liveness', value: result.livenessVerification?.confidence || 0, pass: result.livenessVerification?.isLive },
              { label: 'Document', value: result.documentVerification?.confidence || 0, pass: result.documentVerification?.isAuthentic },
            ].map(({ label, value, pass }) => (
              <div key={label} className={`p-3 rounded-xl border text-center ${pass ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <p className="text-xs font-semibold text-slate-600 mb-1">{label}</p>
                <p className={`text-xl font-black ${pass ? 'text-emerald-600' : 'text-red-600'}`}>{value}%</p>
                {pass ? <CheckCircle className="w-4 h-4 text-emerald-500 mx-auto mt-1" /> : <AlertCircle className="w-4 h-4 text-red-500 mx-auto mt-1" />}
              </div>
            ))}
          </div>

          {result.reasons?.length > 0 && (
            <div className={`alert ${outcome.tone === 'pass' ? 'alert-success' : outcome.tone === 'review' ? 'alert-warning' : 'alert-error'}`}>
              <Info className="w-4 h-4 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold mb-1">Why we reached this result</p>
                <ul className="text-sm space-y-0.5">
                  {result.reasons.map((r: string, i: number) => <li key={i}>• {r}</li>)}
                </ul>
              </div>
            </div>
          )}

          {result.nextSteps?.length > 0 && (
            <div className="alert alert-info">
              <ArrowRight className="w-4 h-4 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold mb-1">What to do next</p>
                <ul className="text-sm space-y-0.5">
                  {result.nextSteps.map((r: string, i: number) => <li key={i}>• {r}</li>)}
                </ul>
              </div>
            </div>
          )}

          <div className="flex gap-3">
            {outcome.tone === 'pass' ? (
              <button onClick={onComplete} className="btn-primary flex-1 flex items-center justify-center gap-2 py-3">
                <CheckCircle className="w-5 h-5" /> Back to workspace <ArrowRight className="w-4 h-4" />
              </button>
            ) : outcome.tone === 'review' ? (
              <>
                <button onClick={retry} className="btn-ghost flex-1 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4" /> Try for a Higher Score
                </button>
                <button onClick={onComplete} className="btn-primary flex-1 flex items-center justify-center gap-2">
                  Continue <ArrowRight className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button onClick={retry} className="btn-primary flex-1 flex items-center justify-center gap-2 py-3">
                <RefreshCw className="w-4 h-4" /> Try Again
              </button>
            )}
          </div>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

export default VerificationFlow;
