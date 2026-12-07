import React, { createContext, useContext, useState, ReactNode } from 'react';
import { useOptionalThemeEngine } from './theme/ThemeEngine';

type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const engine = useOptionalThemeEngine();
  const [localTheme, setLocalTheme] = useState<Theme>('light');
  const theme = engine?.theme ?? localTheme;
  const setTheme = (next: Theme) => {
    if (engine) { if (next !== engine.theme) engine.toggleTheme(); }
    else setLocalTheme(next);
  };

  const toggleTheme = () => {
    if (engine) engine.toggleTheme();
    else setLocalTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

