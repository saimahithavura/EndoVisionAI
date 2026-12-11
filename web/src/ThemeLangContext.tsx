import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiService } from './services/api';
import { t } from './i18n';

export type ThemePreference = 'light' | 'dark' | 'default';

export const normalizeTheme = (val?: string | null): ThemePreference => {
  const lower = (val || '').trim().toLowerCase();
  if (lower === 'dark') return 'dark';
  if (lower === 'light') return 'light';
  return 'default';
};

export const normalizeLanguage = (val?: string | null): string => {
  const lower = (val || '').trim().toLowerCase();
  const map: Record<string, string> = {
    en: 'English',
    english: 'English',
    es: 'Spanish',
    spanish: 'Spanish',
    'español': 'Spanish',
    te: 'Telugu',
    telugu: 'Telugu',
    hi: 'Hindi',
    hindi: 'Hindi',
    ta: 'Tamil',
    tamil: 'Tamil',
  };
  return map[lower] || 'English';
};

const getPrefKey = (kind: 'theme' | 'lang', email?: string | null) =>
  email ? `endovision_${kind}_${email.trim().toLowerCase()}` : `endovision_${kind}_guest`;

interface ThemeLangContextType {
  theme: ThemePreference;
  effectiveTheme: 'light' | 'dark';
  setTheme: (theme: string) => void;
  language: string;
  setLanguage: (lang: string) => void;
  toothSystem: string;
  setToothSystem: (sys: string) => void;
  aiThreshold: number;
  setAiThreshold: (val: number) => void;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (val: boolean) => void;
  loadUserPreferences: (accountEmail?: string | null) => Promise<void>;
  resetUserPreferences: () => void;
  t: (text: string) => string;
}

const ThemeLangContext = createContext<ThemeLangContextType>({
  theme: 'default',
  effectiveTheme: 'light',
  setTheme: () => {},
  language: 'English',
  setLanguage: () => {},
  toothSystem: 'FDI',
  setToothSystem: () => {},
  aiThreshold: 75,
  setAiThreshold: () => {},
  notificationsEnabled: true,
  setNotificationsEnabled: () => {},
  loadUserPreferences: async () => {},
  resetUserPreferences: () => {},
  t: (text: string) => text,
});

export const ThemeLangProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialEmail = localStorage.getItem('endovision_email');
  const [accountEmail, setAccountEmail] = useState<string | null>(initialEmail);
  const [theme, setThemeState] = useState<ThemePreference>(() =>
    normalizeTheme(localStorage.getItem(getPrefKey('theme', initialEmail)))
  );
  const [language, setLanguageState] = useState<string>(() =>
    normalizeLanguage(localStorage.getItem(getPrefKey('lang', initialEmail)))
  );
  const [toothSystem, setToothSystem] = useState<string>('FDI');
  const [aiThreshold, setAiThreshold] = useState<number>(75);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(true);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const effectiveTheme: 'light' | 'dark' =
    theme === 'default' ? (systemPrefersDark ? 'dark' : 'light') : theme;

  const setTheme = useCallback(
    (newTheme: string) => {
      const normalized = normalizeTheme(newTheme);
      setThemeState(normalized);
      const email = accountEmail || localStorage.getItem('endovision_email');
      localStorage.setItem(getPrefKey('theme', email), normalized);
    },
    [accountEmail]
  );

  const setLanguage = useCallback(
    (newLang: string) => {
      const normalized = normalizeLanguage(newLang);
      setLanguageState(normalized);
      const email = accountEmail || localStorage.getItem('endovision_email');
      localStorage.setItem(getPrefKey('lang', email), normalized);
    },
    [accountEmail]
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mediaQuery.matches);

    const handleSystemChange = (e: MediaQueryListEvent) => {
      setSystemPrefersDark(e.matches);
    };

    mediaQuery.addEventListener('change', handleSystemChange);
    return () => mediaQuery.removeEventListener('change', handleSystemChange);
  }, []);

  useEffect(() => {
    document.body.className = effectiveTheme === 'dark' ? 'theme-dark' : '';
    document.documentElement.setAttribute('data-theme', effectiveTheme);
  }, [effectiveTheme]);

  const loadUserPreferences = useCallback(async (emailOverride?: string | null) => {
    const activeEmail = emailOverride !== undefined ? emailOverride : localStorage.getItem('endovision_email');
    setAccountEmail(activeEmail);

    const cachedTheme = localStorage.getItem(getPrefKey('theme', activeEmail));
    const cachedLang = localStorage.getItem(getPrefKey('lang', activeEmail));
    if (cachedTheme) {
      setThemeState(normalizeTheme(cachedTheme));
    } else {
      setThemeState('default');
    }
    if (cachedLang) {
      setLanguageState(normalizeLanguage(cachedLang));
    } else {
      setLanguageState('English');
    }

    if (!localStorage.getItem('endovision_token')) return;

    try {
      const data = await apiService.getSettings();
      const finalTheme = data.theme ? normalizeTheme(data.theme) : (cachedTheme ? normalizeTheme(cachedTheme) : 'default');
      const finalLang = data.language ? normalizeLanguage(data.language) : (cachedLang ? normalizeLanguage(cachedLang) : 'English');

      setThemeState(finalTheme);
      setLanguageState(finalLang);
      localStorage.setItem(getPrefKey('theme', activeEmail), finalTheme);
      localStorage.setItem(getPrefKey('lang', activeEmail), finalLang);

      setNotificationsEnabled(data.notificationsEnabled !== 0);
      setToothSystem(data.toothSystem || 'FDI');
      setAiThreshold(data.aiThreshold !== undefined ? data.aiThreshold : 75);
    } catch {
      // Keep cached/default preferences if API unreachable
    }
  }, []);

  const resetUserPreferences = useCallback(() => {
    setAccountEmail(null);
    const guestTheme = localStorage.getItem(getPrefKey('theme', null));
    const guestLang = localStorage.getItem(getPrefKey('lang', null));
    setThemeState(normalizeTheme(guestTheme));
    setLanguageState(normalizeLanguage(guestLang));
    setToothSystem('FDI');
    setAiThreshold(75);
    setNotificationsEnabled(true);
  }, []);

  useEffect(() => {
    if (localStorage.getItem('endovision_token')) {
      loadUserPreferences(localStorage.getItem('endovision_email'));
    }
  }, [loadUserPreferences]);

  return (
    <ThemeLangContext.Provider
      value={{
        theme,
        effectiveTheme,
        setTheme,
        language,
        setLanguage,
        toothSystem,
        setToothSystem,
        aiThreshold,
        setAiThreshold,
        notificationsEnabled,
        setNotificationsEnabled,
        loadUserPreferences,
        resetUserPreferences,
        t: (text) => t(text, language),
      }}
    >
      {children}
    </ThemeLangContext.Provider>
  );
};

export const useThemeLang = () => useContext(ThemeLangContext);
