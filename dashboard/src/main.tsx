import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { catalogTheme } from './theme';
import App from './App';

class ErrorBoundary extends React.Component<{children: React.ReactNode}, {error: unknown}> {
  constructor(props: { children: React.ReactNode }){
    super(props); this.state = { error: null };
  }
  static getDerivedStateFromError(error: unknown){ return { error }; }
  componentDidCatch(err: Error, info: React.ErrorInfo){ console.error('App crashed:', err, info); }
  render(){
    if(this.state.error){
      return <div style={{padding:24,fontFamily:'monospace',color:'#eee'}}>
        <h2>Application Error</h2>
        <pre>{String(this.state.error)}</pre>
        <p>Check console for stack trace.</p>
      </div>;
    }
    return this.props.children;
  }
}

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <QueryClientProvider client={qc}>
    <ThemeProvider theme={catalogTheme}>
      <CssBaseline />
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </ThemeProvider>
  </QueryClientProvider>
);
