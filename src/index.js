import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Register the app-shell service worker (built from src/service-worker.js to
// /service-worker.js at the root of the hosted site, so its scope covers the
// whole app - required for PWA installability and for the "controlled by a
// service worker" state in DevTools).
//
// `register()` only runs in production builds (that is how CRA's helper works);
// the deployed build/ is what Firebase Hosting serves, and it is where Chrome
// evaluates installability.
serviceWorkerRegistration.register();
