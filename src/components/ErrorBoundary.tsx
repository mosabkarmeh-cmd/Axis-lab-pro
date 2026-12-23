import React from 'react';
import {
  downloadFullBackupJson,
  safeResetCorruptedWorkspace,
} from '../engines/AxisLab_BackupRecovery';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  copied: boolean;
  backupDone: boolean;
  confirmReset: boolean;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    errorStack: '',
    copied: false,
    backupDone: false,
    confirmReset: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'حدث خطأ غير متوقع أثناء عرض الواجهة.',
      errorStack: error?.stack || '',
      copied: false,
      backupDone: false,
      confirmReset: false,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Axis Lab Pro] Uncaught UI error:', error, info.componentStack);
  }

  private handleBackupLocalWorkspace = async () => {
    try {
      await downloadFullBackupJson();
      this.setState({ backupDone: true });
    } catch {
      // Fallback raw workspace dump
      try {
        const raw = localStorage.getItem('axis_lab_workspace_state_v2');
        const blob = new Blob(
          [raw || JSON.stringify({ note: 'No cached workspace found.' }, null, 2)],
          { type: 'application/json;charset=utf-8' }
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `AxisLab_Recovery_${new Date().toISOString().slice(0, 10)}.axislab.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.setState({ backupDone: true });
      } catch {
        // Safe no-op if storage is restricted
      }
    }
  };

  private handleCopyDetails = async () => {
    const details = `${this.state.errorMessage}\n\n${this.state.errorStack}`.trim();
    try {
      await navigator.clipboard.writeText(details);
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2000);
    } catch {
      // Safe no-op
    }
  };

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '', errorStack: '', confirmReset: false });
  };

  private handleSafeResetWorkspace = () => {
    if (!this.state.confirmReset) {
      this.setState({ confirmReset: true });
      return;
    }
    safeResetCorruptedWorkspace();
    window.location.reload();
  };

  private handleReload = () => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        className="min-h-screen w-full bg-[#070A0F] text-[#F1F5F9] flex items-center justify-center p-6"
      >
        <div className="max-w-lg w-full bg-[#0E131B] border border-[#212C3D] rounded-xl p-6 space-y-5 shadow-2xl">
          <div className="space-y-2">
            <h1 className="text-lg font-bold text-[#F1F5F9] font-display">
              {this.props.fallbackTitle || 'تعذّر عرض هذا الجزء من البرنامج'}
            </h1>
            <p className="text-xs text-[#9BA8BC] leading-relaxed">
              تم إيقاف هذا المقطع بأمان لحماية مشاريعك المحلية. يمكنك حفظ نسخة احتياطية شاملة (اللوح والإعدادات والأرشيف) أو إعادة المحاولة فوراً.
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="space-y-1.5">
              <div
                dir="ltr"
                className="bg-[#0A0E15] border border-[#212C3D] rounded-lg px-3.5 py-2.5 text-[11px] font-mono text-[#FF4D57] break-words max-h-32 overflow-auto"
              >
                {this.state.errorMessage}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={this.handleCopyDetails}
                  className="text-[10px] text-[#8B9BB2] hover:text-[#F1F5F9] cursor-pointer transition-colors"
                >
                  {this.state.copied ? 'تم نسخ تفاصيل الخطأ' : 'نسخ تفاصيل الخطأ'}
                </button>
              </div>
            </div>
          )}

          {this.state.backupDone && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 px-3 py-2 text-[11px] text-emerald-300">
              تم تنزيل النسخة الاحتياطية الكاملة بنجاح.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-[#212C3D]">
            <button
              type="button"
              onClick={this.handleSafeResetWorkspace}
              className="px-3 py-2 rounded-lg text-[11px] font-medium border border-[#FF4D57]/40 bg-[#FF4D57]/10 hover:bg-[#FF4D57]/20 text-[#FF8A91] cursor-pointer transition-colors"
              title="يمسح حالة اللوح الحالية المعطوبة فقط ويحافظ على أرشيف التصاميم"
            >
              {this.state.confirmReset ? 'تأكيد تصفير الجلسة (يبقى الأرشيف)' : 'تصفير الجلسة بأمان'}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={this.handleBackupLocalWorkspace}
                className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
              >
                حفظ نسخة احتياطية
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="btn-primary px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer"
              >
                إعادة تحميل البرنامج
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

export const ModalLoadingFallback: React.FC<{ label?: string }> = ({ label }) => (
  <div
    dir="rtl"
    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    role="status"
    aria-live="polite"
  >
    <div className="bg-[#0E131B] border border-[#212C3D] rounded-xl px-6 py-4 flex items-center gap-3 text-xs text-[#F1F5F9]">
      <span
        className="w-4 h-4 rounded-full border-2 border-[#324158] border-t-[#D98A54] animate-spin shrink-0"
        aria-hidden="true"
      />
      <span>{label || 'جارٍ تحميل الوحدة...'}</span>
    </div>
  </div>
);
