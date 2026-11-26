import React, { useRef, useState } from 'react';
import { FileCheck2, Loader2, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadHospitalFile, type UploadResult } from '../lib/firebase';

interface FileUploaderProps {
  orgId: string;
  moduleFolder: string;
  label: string;
  accept?: string;
  maxMb?: number;
  currentFileName?: string;
  currentUrl?: string;
  onUploaded: (result: UploadResult) => void;
  onClear?: () => void;
}

export function FileUploader({
  orgId,
  moduleFolder,
  label,
  accept = 'image/*,application/pdf,.doc,.docx,.csv',
  maxMb = 10,
  currentFileName,
  currentUrl,
  onUploaded,
  onClear,
}: FileUploaderProps) {
  const { isDemoMode } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      if (isDemoMode) {
        if (file.size > maxMb * 1024 * 1024) {
          throw new Error(`File exceeds maximum size of ${maxMb} MB.`);
        }
        const localUrl = URL.createObjectURL(file);
        onUploaded({
          url: localUrl,
          fileName: file.name.slice(0, 200),
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
        });
      } else {
        const result = await uploadHospitalFile(orgId, moduleFolder, file, maxMb);
        onUploaded(result);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
      </label>
      <div className="flex items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {uploading ? 'Uploading...' : currentUrl ? 'Replace File' : 'Choose File'}
        </button>

        {currentUrl && (
          <div className="flex items-center gap-2 min-w-0 text-xs text-teal-700 dark:text-teal-400">
            <FileCheck2 className="w-4 h-4 shrink-0" />
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate max-w-[200px] underline hover:opacity-80"
            >
              {currentFileName || 'Attached file'}
            </a>
            {onClear && (
              <button
                type="button"
                onClick={onClear}
                aria-label="Remove attached file"
                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        {isDemoMode
          ? `Max ${maxMb} MB. Stored locally in browser memory during Demo Mode.`
          : `Max ${maxMb} MB. Stored in organization-isolated Firebase Storage.`}
      </p>
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
