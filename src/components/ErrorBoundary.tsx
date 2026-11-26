import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected application error occurred.';
    let isPermissionError = false;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        isPermissionError = String(parsed.error || '').toLowerCase().includes('permission');
        message = `${parsed.error} (Operation: ${parsed.operationType}, Path: ${parsed.path || 'unknown'})`;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      errorMessage: message,
      isPermissionError,
    };
  }

  componentDidCatch(error: Error) {
    console.error('MedComply 360 ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] dark:bg-[#09111E] p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-2 min-w-0">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {this.state.isPermissionError
                    ? 'Access Restriction Encountered'
                    : 'Something went wrong'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  {this.state.errorMessage}
                </p>
                {this.state.isPermissionError && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ensure your email is verified and your assigned hospital role permits this operation.
                  </p>
                )}
                <div className="pt-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0C1F3D] dark:bg-teal-600 rounded-lg hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Reload Workspace
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
