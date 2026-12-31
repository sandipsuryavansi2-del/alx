import React from 'react';
import {
  Code2,
  FileText,
  GraduationCap,
  MessageSquare,
  Mic,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { AruuProvider, useAruuCore } from './context/AruuContext';
import type { MainTab } from './types/aruu';
import { AssistantView } from './components/AssistantView';
import { SpecialVoiceView } from './components/SpecialVoiceView';
import { FeaturesHubView } from './components/FeaturesHubView';
import { PdfMakerView } from './components/PdfMakerView';
import { SettingsView } from './components/SettingsView';
import { MockTestView } from './components/MockTestView';
import { FloatingPetOverlay } from './components/FloatingPetOverlay';
import { resolveAppLogoUrl } from './utils/appLogos';

const NAV_ITEMS: Array<{
  id: MainTab;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  { id: 'assistant', label: 'AI Assistant', shortLabel: 'AI Chat', icon: <MessageSquare className="w-5 h-5" /> },
  { id: 'voice', label: 'Voice AI', shortLabel: 'Voice', icon: <Mic className="w-5 h-5" /> },
  { id: 'test', label: 'Free Test', shortLabel: 'Free Test', icon: <GraduationCap className="w-5 h-5" /> },
  { id: 'features', label: 'Auto Developer', shortLabel: 'Auto Dev', icon: <Code2 className="w-5 h-5" /> },
  { id: 'pdf', label: 'PDF Maker', shortLabel: 'PDF', icon: <FileText className="w-5 h-5" /> },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: <Settings className="w-5 h-5" /> },
];

const AruuShell: React.FC = () => {
  const { activeTab, setActiveTab, identity, theme, setTheme } = useAruuCore();

  const bgColor = theme.mode === 'dark' ? theme.customBgDark : theme.customBgLight;
  const appLogoUrl = resolveAppLogoUrl(identity);

  return (
    <div
      className="h-full w-full max-w-full flex flex-col md:flex-row overflow-hidden overflow-x-hidden text-slate-900 dark:text-slate-100 transition-colors"
      style={{ backgroundColor: bgColor }}
      data-ui-style={theme.uiStyle || 'futuristic'}
    >
      {/* Subtle Futuristic Ambient Backdrop (pure radial gradients — no expensive blur filter) */}
      {theme.animatedBackground && (
        <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
          <div
            className="absolute -top-40 -left-32 w-[28rem] h-[28rem] rounded-full opacity-25"
            style={{
              background: `radial-gradient(circle, ${theme.primaryColor}80 0%, ${theme.primaryColor}26 42%, transparent 70%)`,
            }}
          />
          <div
            className="absolute -bottom-40 -right-32 w-[28rem] h-[28rem] rounded-full opacity-25"
            style={{
              background: `radial-gradient(circle, ${theme.accentColor}80 0%, ${theme.accentColor}26 42%, transparent 70%)`,
            }}
          />
        </div>
      )}

      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-white/10 bg-white/75 dark:bg-[#090912]/85 backdrop-blur-xl z-10 p-4">
        <div className="space-y-6">
          <div className="px-2 pt-1 flex items-center gap-3">
            <img
              src={appLogoUrl}
              alt={`${identity.appDisplayName || 'ARUU AI'} logo`}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-white/15 shadow-md"
            />
            <div
              className="text-xl font-extrabold tracking-tight font-display bg-clip-text text-transparent truncate"
              style={{
                backgroundImage: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor}, ${theme.accentColor})`,
              }}
            >
              {identity.appDisplayName || 'ARUU AI'}
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    active
                      ? 'text-white shadow-md'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  style={
                    active
                      ? {
                          background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                        }
                      : undefined
                  }
                >
                  {item.icon}
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() =>
            setTheme((t) => ({
              ...t,
              mode: t.mode === 'dark' ? 'light' : 'dark',
              aiBubbleColor: t.mode === 'dark' ? '#ffffff' : '#131320',
            }))
          }
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5"
        >
          <span>{theme.mode === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
          {theme.mode === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative z-10">
        {/* Mobile Compact Top Header */}
        <header className="md:hidden flex items-center justify-between gap-4 px-3 h-11 shrink-0 border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#090912]/85 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={appLogoUrl}
              alt={`${identity.appDisplayName || 'ARUU AI'} logo`}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-white/15"
            />
            <span
              className="text-base font-extrabold tracking-tight font-display bg-clip-text text-transparent whitespace-nowrap truncate"
              style={{
                backgroundImage: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.accentColor})`,
              }}
            >
              {identity.appDisplayName || 'ARUU AI'}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              setTheme((t) => ({
                ...t,
                mode: t.mode === 'dark' ? 'light' : 'dark',
                aiBubbleColor: t.mode === 'dark' ? '#ffffff' : '#131320',
              }))
            }
            aria-label="Toggle Dark or Light mode"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300"
          >
            {theme.mode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        {/* Active View */}
        <main className="flex-1 min-h-0 min-w-0 w-full overflow-hidden pb-14 md:pb-0">
          {activeTab === 'assistant' && <AssistantView />}
          {activeTab === 'voice' && <SpecialVoiceView />}
          {activeTab === 'test' && <MockTestView />}
          {activeTab === 'features' && <FeaturesHubView />}
          {activeTab === 'pdf' && <PdfMakerView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile bottom navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 grid grid-cols-6 items-center border-t border-slate-200 dark:border-white/10 bg-white/90 dark:bg-[#090912]/90 backdrop-blur-xl"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  active ? 'font-semibold' : 'text-slate-500 dark:text-slate-400'
                }`}
                style={active ? { color: theme.primaryColor } : undefined}
              >
                {item.icon}
                <span className="text-[9px] mt-0.5 whitespace-nowrap leading-none">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Floating Pets, Snowfall & Quick AI Bubble */}
      <FloatingPetOverlay />
    </div>
  );
};

export default function App() {
  return (
    <AruuProvider>
      <AruuShell />
    </AruuProvider>
  );
}
