import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { App } from './app.jsx';
import './styles.css';
import './dock.css';

hydrateRoot(document.getElementById('root'), <StrictMode><App /></StrictMode>);
