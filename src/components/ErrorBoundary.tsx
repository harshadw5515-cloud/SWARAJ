import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Swaraj Factory ErrorBoundary caught:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          displayMsg = `Cloud Sync Error (${parsed.operationType || 'operation'}): ${parsed.error}`;
        }
      } catch {
        // plain string error
      }

      return (
        <div className="min-h-screen bg-[#F6F3EE] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#E6DFD5] rounded-2xl p-6 shadow-sm">
            <div className="w-11 h-11 rounded-xl bg-[#FDF0EE] text-[#B42318] flex items-center justify-center mb-4">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-semibold text-[#1A1613] mb-2">Something went wrong</h2>
            <p className="text-sm text-[#6B6259] mb-5 break-words">{displayMsg}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full h-11 rounded-xl bg-[#B47B44] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#966332] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Try Again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
