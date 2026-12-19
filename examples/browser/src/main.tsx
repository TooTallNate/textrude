import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Cookie, Type } from 'lucide-react';
import './app.css';
import App from './App';
import StampApp from './StampApp';
import { SidebarProvider } from './components/ui/sidebar';
import { TooltipProvider } from './components/ui/tooltip';
import { Segmented } from './components/ui';

type Mode = 'text' | 'stamp';

/** Text prints, or cookie stamps from an SVG (?mode=stamp). */
function Root() {
  const [mode, setMode] = useState<Mode>(() => (new URLSearchParams(location.search).get('mode') === 'stamp' ? 'stamp' : 'text'));
  const switchTo = (next: Mode) => {
    if (next === mode) return;
    const params = new URLSearchParams(location.search);
    if (next === 'stamp') params.set('mode', 'stamp');
    else params.delete('mode');
    // Each mode keeps its own settings in the hash; the other mode's wait in session storage.
    sessionStorage.setItem(`textrude-hash-${mode}`, location.hash);
    const query = params.toString();
    history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + (sessionStorage.getItem(`textrude-hash-${next}`) ?? ''));
    setMode(next);
  };
  const tabs = (
    <Segmented<Mode> value={mode} onChange={switchTo} options={[
      { value: 'text', label: <><Type /> Text</>, title: 'Text and emoji to multi-color prints' },
      { value: 'stamp', label: <><Cookie /> Stamp</>, title: 'An SVG to a cookie stamp and cutter' },
    ]} />
  );
  return mode === 'stamp' ? <StampApp modeTabs={tabs} /> : <App modeTabs={tabs} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <SidebarProvider className="h-dvh flex-col-reverse overflow-hidden md:flex-row">
        <Root />
      </SidebarProvider>
    </TooltipProvider>
  </StrictMode>,
);
