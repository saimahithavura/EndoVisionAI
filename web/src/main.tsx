import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ThemeLangProvider } from './ThemeLangContext';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeLangProvider>
      <App />
    </ThemeLangProvider>
  </React.StrictMode>
);
