import React from 'react';
import { Book, Library, HelpCircle, BookOpen, Bookmark, Settings, FileText } from 'lucide-react';
import { ScreenType } from '../types';

interface BottomNavProps {
  currentScreen: ScreenType;
  onSelectScreen: (screen: ScreenType) => void;
  savedCount: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentScreen,
  onSelectScreen,
  savedCount
}) => {
  const navItems: Array<{
    id: ScreenType;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'books',
      label: 'Books',
      icon: <Library className="w-5 h-5" />
    },
    {
      id: 'bible',
      label: 'Reader',
      icon: <Book className="w-5 h-5" />
    },
    {
      id: 'lessons',
      label: 'Lessons',
      icon: <FileText className="w-5 h-5" />
    },
    {
      id: 'quiz',
      label: 'Quiz',
      icon: <HelpCircle className="w-5 h-5" />
    },
    {
      id: 'dictionary',
      label: 'Reference',
      icon: <BookOpen className="w-5 h-5" />
    },
    {
      id: 'bookmarks',
      label: 'Saved',
      icon: <Bookmark className="w-5 h-5" />,
      badge: savedCount > 0 ? savedCount : undefined
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-5 h-5" />
    }
  ];

  return (
    <nav
      id="main-bottom-nav"
      aria-label="Main Navigation"
      className="shrink-0 relative z-30 w-full bg-[#0E1B33]/92 backdrop-blur-2xl border-t border-white/10 pt-1.5 sm:pt-2 flex items-center justify-around gap-0.5 shadow-2xl select-none"
      style={{
        paddingBottom: 'max(0.375rem, calc(env(safe-area-inset-bottom, 0px) * 0.55))',
        paddingLeft: 'max(0.375rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(0.375rem, env(safe-area-inset-right, 0px))'
      }}
    >
      {navItems.map((item) => {
        const isActive = currentScreen === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onSelectScreen(item.id)}
            className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 sm:px-2.5 rounded-2xl transition-all cursor-pointer ${
              isActive
                ? 'text-[#E4C765] font-extrabold bg-white/10 shadow-sm border border-white/10'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <div className="relative shrink-0">
              {item.icon}
              {item.badge && item.badge > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[15px] h-3.5 px-1 bg-[#C9A227] text-white text-[8px] font-extrabold rounded-full flex items-center justify-center shadow-xs">
                  {item.badge}
                </span>
              )}
            </div>
            <span className="text-[10px] sm:text-[11px] tracking-tight truncate max-w-full">
              {item.label}
            </span>
            {isActive && (
              <span className="w-1 h-1 rounded-full bg-[#E4C765] mt-0.5 shadow-sm shadow-[#E4C765]" />
            )}
          </button>
        );
      })}
    </nav>
  );
};
