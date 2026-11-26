import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { daysUntil, formatINR, generateSafeDocId, stripUndefined } from '../lib/utils';

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
      isFinal: boolean;
    };
    length: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const SUGGESTED_QUESTIONS = [
  'Which AMC/CMC contracts expire within 60 days?',
  'Summarize overdue calibrations and upcoming preventive maintenance.',
  'Draft a quarterly biomedical maintenance summary report.',
  'Review our compliance readiness gaps and government portal status.',
];

interface PendingAttachment {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf' | 'text/plain' | 'text/csv';
  base64Data: string;
  previewUrl?: string;
}

interface LocalFallbackMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  attachmentName?: string;
}

export function MediAssistAI() {
  const { firebaseUser, organization, profile, effectiveRole, isDemoMode } = useAuth();
  const {
    equipment,
    contracts,
    calibrations,
    maintenanceSchedules,
    maintenanceRecords,
    breakdowns,
    complianceTasks,
    staffTraining,
    aiMessages,
    appendDemoAiMessage,
    clearDemoAiMessages,
  } = useHospitalData();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const [error, setError] = useState('');
  const [localMessages, setLocalMessages] = useState<LocalFallbackMessage[]>([]);

  // Voice states
  const [isRecording, setIsRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Camera states
  const [cameraOpen, setCameraOpen] = useState(false);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Attachment state
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  // Clear local optimistic messages once persisted aiMessages sync
  useEffect(() => {
    if (aiMessages.length > 0 && localMessages.length > 0) {
      setLocalMessages((prev) =>
        prev.filter((lm) => !aiMessages.some((pm) => pm.sender === lm.sender && pm.text === lm.text))
      );
    }
  }, [aiMessages]);

  const displayedMessages = useMemo(() => {
    const combined: Array<{ id: string; sender: 'user' | 'assistant'; text: string; attachmentName?: string }> = [
      ...aiMessages.map((m) => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        attachmentName: m.attachmentName,
      })),
      ...localMessages,
    ];
    return combined;
  }, [aiMessages, localMessages]);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [displayedMessages.length, streamingReply, open, sending]);

  // Attach active camera stream reliably once <video> mounts
  useEffect(() => {
    if (cameraOpen && !capturedPreview && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {
        // Autoplay fallback handled by playsInline + muted
      });
    }
  }, [cameraOpen, capturedPreview]);

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Build authorized live hospital snapshot for MediAssist AI
  const hospitalContext = useMemo(() => {
    const govtBlock = organization?.govtAccessEnabled
      ? `Government Portal Access: Enabled (${organization.govtPortalStatus || 'Linked'}) | Sector: ${organization.sector || 'Government / Public'} | ABDM HFR ID: ${organization.abdmHfrId || 'Not set'} | PM-JAY Empanelment: ${organization.pmjayEmpanelmentId || 'Not set'} | Controlling Dept: ${organization.govtDepartment || 'Not set'}`
      : `Government Portal Access: Not linked | Sector: ${organization?.sector || 'Private'}`;

    const orgHeader = `Hospital: ${organization?.name || 'Unnamed Facility'} (${organization?.facilityType || 'Healthcare'}) | City/State: ${organization?.city || 'N/A'}, ${organization?.state || 'N/A'} | Beds: ${organization?.bedCount ?? 'N/A'} | Signed-in Role: ${effectiveRole || 'Staff'}\n${govtBlock}`;

    const eqSummary = `Equipment Registry (${equipment.length} total): Operational=${equipment.filter((e) => e.status === 'Operational').length}, Under Maintenance=${equipment.filter((e) => e.status === 'Under Maintenance').length}, Breakdown=${equipment.filter((e) => e.status === 'Breakdown').length}, Decommissioned=${equipment.filter((e) => e.status === 'Decommissioned').length}.`;

    const eqList = equipment
      .slice(0, 35)
      .map(
        (e) =>
          `- [${e.equipmentCode}] ${e.name} | Cat: ${e.category} | Dept: ${e.department} | Mfg/Model: ${e.manufacturer} ${e.modelNumber} | S/N: ${e.serialNumber} | Status: ${e.status}`
      )
      .join('\n');

    const contractList = contracts
      .slice(0, 25)
      .map((c) => {
        const d = daysUntil(c.expiryDate);
        return `- ${c.contractNumber} (${c.contractType}) for ${c.equipmentName} | Vendor: ${c.vendorName} | Expiry: ${c.expiryDate} (${d !== null ? `${d}d` : 'N/A'}) | Value: ${formatINR(c.contractValue)} | Status: ${c.status}`;
      })
      .join('\n');

    const calibList = calibrations
      .slice(0, 25)
      .map((c) => {
        const d = daysUntil(c.nextDueDate);
        return `- ${c.equipmentName} | Last: ${c.calibrationDate} | Next Due: ${c.nextDueDate} (${d !== null ? `${d}d` : 'N/A'}) | Agency: ${c.agencyName} | Status: ${c.status}`;
      })
      .join('\n');

    const pmList = maintenanceSchedules
      .slice(0, 25)
      .map(
        (m) =>
          `- ${m.title} (${m.equipmentName}) | Freq: ${m.frequency} | Next Due: ${m.nextDueDate} | Tech: ${m.assignedTechnician} | Status: ${m.status}`
      )
      .join('\n');

    const breakdownList = breakdowns
      .slice(0, 20)
      .map(
        (b) =>
          `- [${b.ticketNumber}] ${b.equipmentName} (${b.department || 'N/A'}) | Priority: ${b.priority} | Status: ${b.status} | Reported: ${b.reportedAt} | Cost: ${formatINR(b.repairCost || 0)} | Issue: ${b.description.slice(0, 120)}`
      )
      .join('\n');

    const complianceSummary = `Compliance Checklist (${complianceTasks.length} tasks): Completed=${complianceTasks.filter((t) => t.status === 'Completed').length}, Pending=${complianceTasks.filter((t) => t.status === 'Pending').length}, Overdue=${complianceTasks.filter((t) => t.status === 'Overdue').length}, Evidence Missing=${complianceTasks.filter((t) => t.status === 'Evidence Missing').length}, Under Review=${complianceTasks.filter((t) => t.status === 'Under Review').length}.`;

    const complianceList = complianceTasks
      .slice(0, 25)
      .map(
        (t) =>
          `- [${t.standardCode || t.category}] ${t.title} | Dept: ${t.department} | Due: ${t.dueDate} | Status: ${t.status}`
      )
      .join('\n');

    const trainingSummary = `Staff Training (${staffTraining.length} records): Present=${staffTraining.filter((s) => s.attendance === 'Present').length}, Scheduled=${staffTraining.filter((s) => s.attendance === 'Scheduled').length}. Completed Maintenance Logs: ${maintenanceRecords.length}.`;

    return [
      orgHeader,
      eqSummary,
      eqList ? `Equipment:\n${eqList}` : 'Equipment: None registered yet.',
      contractList ? `AMC/CMC Contracts:\n${contractList}` : 'Contracts: None registered yet.',
      calibList ? `Calibrations:\n${calibList}` : 'Calibrations: None registered yet.',
      pmList ? `Preventive Maintenance Schedules:\n${pmList}` : 'PM Schedules: None registered yet.',
      breakdownList ? `Breakdowns:\n${breakdownList}` : 'Breakdowns: None logged.',
      complianceSummary,
      complianceList ? `Compliance Tasks:\n${complianceList}` : 'Compliance Tasks: None created yet.',
      trainingSummary,
    ].join('\n\n');
  }, [
    organization,
    effectiveRole,
    equipment,
    contracts,
    calibrations,
    maintenanceSchedules,
    maintenanceRecords,
    breakdowns,
    complianceTasks,
    staffTraining,
  ]);

  const speakText = (text: string) => {
    if (!voiceOutputEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const plain = text.replace(/[*#_`]/g, '').slice(0, 1200);
      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.lang = 'en-IN';
      utterance.rate = 1.02;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore speech synthesis failures
    }
  };

  const toggleVoiceRecording = () => {
    setError('');
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice recognition is not supported in this browser. Please type your question below.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(transcript);
      };
      rec.onerror = (event) => {
        setIsRecording(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError('Microphone access was denied. Allow microphone permission in your browser settings or type your question.');
        } else {
          setError(`Voice input error (${event.error}). You can continue typing below.`);
        }
      };
      rec.onend = () => {
        setIsRecording(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      setIsRecording(false);
      setError('Unable to start microphone recording. Check browser permissions or use text input.');
    }
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const openCamera = async () => {
    setCameraError('');
    setCapturedPreview(null);
    setCameraOpen(true);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported by this browser. Use image upload instead.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {
          // ignore
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Camera permission denied.';
      setCameraError(
        msg.includes('NotAllowedError') || msg.toLowerCase().includes('denied')
          ? 'Camera permission denied. Allow camera access in browser settings or upload an image file instead.'
          : msg
      );
    }
  };

  const closeCamera = () => {
    stopCameraStream();
    setCameraOpen(false);
    setCapturedPreview(null);
    setCameraError('');
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedPreview(dataUrl);
    stopCameraStream();
  };

  const confirmCapturedPhoto = () => {
    if (!capturedPreview) return;
    const base64Data = capturedPreview.split(',')[1] || '';
    setAttachment({
      fileName: `camera_capture_${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      base64Data,
      previewUrl: capturedPreview,
    });
    if (!input.trim()) {
      setInput('Analyze this equipment photograph: extract any legible manufacturer, model, serial number, or visible warning labels.');
    }
    closeCamera();
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed: PendingAttachment['mimeType'][] = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'text/plain',
      'text/csv',
    ];
    if (!allowed.includes(file.type as PendingAttachment['mimeType'])) {
      setError('Supported attachments for AI analysis: JPG, PNG, WebP, PDF, TXT, or CSV.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Attachment exceeds 8 MB limit for AI analysis.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64Data = result.includes(',') ? result.split(',')[1] : '';
      setAttachment({
        fileName: file.name.slice(0, 200),
        mimeType: file.type as PendingAttachment['mimeType'],
        base64Data,
        previewUrl: file.type.startsWith('image/') ? result : undefined,
      });
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const persistMessage = async (
    sender: 'user' | 'assistant',
    text: string,
    attachmentName?: string,
    hasImage?: boolean
  ) => {
    if (isDemoMode) {
      appendDemoAiMessage({ sender, text, attachmentName, hasImage });
      return;
    }

    const orgId = organization?.id || profile?.orgId;
    if (!orgId || !firebaseUser) {
      setLocalMessages((prev) => [
        ...prev,
        { id: `local_${Date.now()}_${Math.random()}`, sender, text, attachmentName },
      ]);
      return;
    }

    // Show immediately in UI while persisting to Firestore
    const optimisticId = `local_${Date.now()}_${Math.random()}`;
    setLocalMessages((prev) => [...prev, { id: optimisticId, sender, text, attachmentName }]);

    const msgId = generateSafeDocId('AI');
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'ai_conversations', msgId),
        stripUndefined({
          orgId,
          userId: firebaseUser.uid,
          sender,
          text: text.slice(0, 12000),
          attachmentName: attachmentName?.slice(0, 200),
          hasImage: hasImage || undefined,
          createdAt: serverTimestamp(),
        })
      );
    } catch (err) {
      // Log structured error without blocking the user from receiving their AI reply
      console.error('MediAssist AI history save error:', err);
    }
  };

  const handleSend = async (overrideMessage?: string) => {
    const activeAttachment = attachment;
    const rawText = (overrideMessage ?? input).trim();
    const textToSend =
      rawText ||
      (activeAttachment
        ? `Analyze the attached file (${activeAttachment.fileName}) and summarize key biomedical or compliance details.`
        : '');

    if (!textToSend || sending) return;
    setError('');
    setSending(true);
    setStreamingReply('');
    setInput('');
    setAttachment(null);

    // Fire user message persistence asynchronously so Firestore latency never delays AI generation
    void persistMessage(
      'user',
      textToSend,
      activeAttachment?.fileName,
      Boolean(activeAttachment?.mimeType.startsWith('image/'))
    );

    const historyPayload = displayedMessages.slice(-8).map((m) => ({
      sender: m.sender,
      text: m.text.slice(0, 3000),
    }));

    const requestBody = JSON.stringify({
      message: textToSend,
      demoMode: isDemoMode,
      history: historyPayload,
      hospitalContext,
      attachment: activeAttachment
        ? {
            mimeType: activeAttachment.mimeType,
            base64Data: activeAttachment.base64Data,
            fileName: activeAttachment.fileName,
          }
        : undefined,
    });

    const buildHeaders = async (forceRefresh = false): Promise<Record<string, string>> => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (!isDemoMode) {
        const idToken = await auth.currentUser?.getIdToken(forceRefresh);
        if (!idToken) {
          throw new Error('Authentication session expired. Please sign in again.');
        }
        headers.Authorization = `Bearer ${idToken}`;
      }
      return headers;
    };

    try {
      let headers = await buildHeaders(false);
      let resp = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers,
        body: requestBody,
      });

      // If token just expired, force-refresh once and retry seamlessly
      if (resp.status === 401 && !isDemoMode && auth.currentUser) {
        headers = await buildHeaders(true);
        resp = await fetch('/api/ai/chat/stream', {
          method: 'POST',
          headers,
          body: requestBody,
        });
      }

      if (!resp.ok) {
        const rawErr = await resp.text();
        let errMsg = `MediAssist AI could not process your request (HTTP ${resp.status}).`;
        try {
          const parsedErr = JSON.parse(rawErr) as { error?: string };
          if (parsedErr.error) errMsg = parsedErr.error;
        } catch {
          // keep default message
        }
        throw new Error(errMsg);
      }

      const contentType = resp.headers.get('content-type') || '';
      let finalReply = '';

      if (contentType.includes('text/event-stream') && resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const dataLine = rawEvent
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            const jsonStr = dataLine.slice(6).trim();
            if (!jsonStr) continue;
            try {
              const evt = JSON.parse(jsonStr) as { chunk?: string; error?: string; done?: boolean };
              if (evt.error) {
                throw new Error(evt.error);
              }
              if (evt.chunk) {
                finalReply += evt.chunk;
                setStreamingReply(finalReply);
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
                throw parseErr;
              }
            }
          }
        }
      } else {
        // Non-streaming JSON fallback
        const rawBody = await resp.text();
        const data = JSON.parse(rawBody) as { reply?: string; error?: string };
        if (data.error || !data.reply) {
          throw new Error(data.error || 'MediAssist AI returned an empty response.');
        }
        finalReply = data.reply;
      }

      const cleanedReply = finalReply.trim();
      if (!cleanedReply) {
        throw new Error('MediAssist AI returned an empty response. Please try again.');
      }

      setStreamingReply('');
      void persistMessage('assistant', cleanedReply);
      speakText(cleanedReply);
    } catch (err: unknown) {
      setStreamingReply('');
      setError(err instanceof Error ? err.message : 'MediAssist AI failed to respond.');
    } finally {
      setSending(false);
    }
  };

  const handleClearHistory = async () => {
    setLocalMessages([]);
    setError('');
    if (isDemoMode) {
      clearDemoAiMessages();
      return;
    }
    const orgId = organization?.id || profile?.orgId;
    if (!orgId || aiMessages.length === 0) return;
    try {
      await Promise.all(
        aiMessages.map((m) =>
          deleteDoc(doc(collection(db, 'organizations', orgId, 'ai_conversations'), m.id))
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `organizations/${orgId}/ai_conversations`);
    }
  };

  return (
    <>
      {/* Floating Launch Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open MediAssist AI assistant"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#0C1F3D] dark:bg-teal-600 text-white shadow-lg hover:shadow-xl hover:opacity-95 transition-all cursor-pointer border border-white/10"
        >
          <Bot className="w-5 h-5 text-teal-300 dark:text-white" />
          <span className="text-sm font-semibold whitespace-nowrap">MediAssist AI</span>
        </button>
      )}

      {/* Chat Drawer Panel */}
      {open && (
        <div
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[440px] h-[min(680px,calc(100vh-2rem))] flex flex-col bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
          role="dialog"
          aria-label="MediAssist AI Assistant"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-[#0C1F3D] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">
                  MediAssist AI {isDemoMode ? '· Demo' : ''}
                </h2>
                <p className="text-[11px] text-slate-300 truncate">
                  Biomedical &amp; Compliance Copilot
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceOutputEnabled;
                  setVoiceOutputEnabled(next);
                  if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                }}
                title={voiceOutputEnabled ? 'Mute spoken responses' : 'Read responses aloud'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  voiceOutputEnabled
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {voiceOutputEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                title="Clear conversation"
                className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  closeCamera();
                  setOpen(false);
                }}
                aria-label="Close MediAssist AI"
                className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Safety & Privacy Notice */}
          <div className="px-3.5 py-2 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/50 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 shrink-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              AI outputs are advisory only and cannot certify clinical safety or replace qualified biomedical engineers. Do not share patient records.
            </span>
          </div>

          {/* Camera Capture View */}
          {cameraOpen ? (
            <div className="flex-1 flex flex-col bg-slate-950 text-white p-4 justify-between">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-200">
                  Capture Equipment Label, Warning Tag, or Report
                </p>
                <button
                  type="button"
                  onClick={closeCamera}
                  className="text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="my-3 flex-1 flex items-center justify-center bg-black rounded-lg overflow-hidden border border-slate-800 relative">
                {cameraError ? (
                  <div className="p-5 text-center space-y-3">
                    <p className="text-xs text-red-300">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        closeCamera();
                        fileInputRef.current?.click();
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-lg cursor-pointer"
                    >
                      Upload Image Instead
                    </button>
                  </div>
                ) : capturedPreview ? (
                  <img
                    src={capturedPreview}
                    alt="Captured equipment preview"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                )}
              </div>

              {!cameraError && (
                <div className="flex items-center justify-center gap-3">
                  {capturedPreview ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void openCamera()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retake
                      </button>
                      <button
                        type="button"
                        onClick={confirmCapturedPhoto}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Use Photograph
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={capturePhoto}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded-full cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      Capture Photograph
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Conversation Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#F8FAFD] dark:bg-[#0B1526]">
                {displayedMessages.length === 0 ? (
                  <div className="space-y-4 py-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        How can I assist {organization?.name || 'your hospital'} today?
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Ask about registered biomedical equipment, AMC/CMC renewals, calibration schedules, compliance checklists, or capture a device nameplate photo.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Suggested questions
                      </p>
                      {SUGGESTED_QUESTIONS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void handleSend(q)}
                          className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-lg hover:border-teal-500 dark:hover:border-teal-500 transition-colors cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  displayedMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[86%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          msg.sender === 'user'
                            ? 'bg-[#0C1F3D] dark:bg-teal-700 text-white'
                            : 'bg-white dark:bg-[#0F1B2E] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {msg.attachmentName && (
                          <p className="text-[11px] opacity-80 mb-1.5 font-mono">
                            Attachment: {msg.attachmentName}
                          </p>
                        )}
                        {msg.text}
                      </div>
                    </div>
                  ))
                )}

                {streamingReply && (
                  <div className="flex justify-start">
                    <div className="max-w-[86%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words bg-white dark:bg-[#0F1B2E] text-slate-800 dark:text-slate-200 border border-teal-200 dark:border-teal-800/80">
                      {streamingReply}
                      <span className="inline-block w-1.5 h-3.5 ml-1 bg-teal-500 align-middle animate-pulse" />
                    </div>
                  </div>
                )}

                {sending && !streamingReply && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                      <span>MediAssist AI is preparing response...</span>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Pending Attachment Preview */}
              {attachment && (
                <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {attachment.previewUrl && (
                      <img
                        src={attachment.previewUrl}
                        alt="Attached preview"
                        className="w-9 h-9 rounded object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {attachment.fileName}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Ready to analyze on submit
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    aria-label="Remove attachment"
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Input & Controls */}
              <div className="p-3 bg-white dark:bg-[#0F1B2E] border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                {isRecording && (
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    <span>Listening via microphone... Speak clearly.</span>
                    <button
                      type="button"
                      onClick={toggleVoiceRecording}
                      className="font-semibold underline cursor-pointer"
                    >
                      Stop
                    </button>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="flex items-end gap-2"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,text/csv"
                    onChange={handleFileAttach}
                    className="hidden"
                  />

                  <div className="flex items-center gap-1 shrink-0 pb-1">
                    <button
                      type="button"
                      onClick={() => void openCamera()}
                      title="Capture equipment photo with camera"
                      className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach image or report file"
                      className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleVoiceRecording}
                      title={
                        speechSupported
                          ? isRecording
                            ? 'Stop voice input'
                            : 'Start voice input'
                          : 'Voice input not supported in this browser'
                      }
                      className={`p-2 rounded-lg transition-colors cursor-pointer ${
                        isRecording
                          ? 'bg-red-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  </div>

                  <textarea
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder="Ask MediAssist AI..."
                    className="flex-1 resize-none px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40 max-h-24"
                  />

                  <button
                    type="submit"
                    disabled={sending || (!input.trim() && !attachment)}
                    aria-label="Send message"
                    className="p-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
