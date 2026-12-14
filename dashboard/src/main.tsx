import { render } from 'preact';
import { App } from './app.tsx';
import { readSession, takeSessionFromHash } from './session.ts';
import './style.css';

// Read and strip #room=…&token=… before anything else renders.
const initial = takeSessionFromHash() ?? readSession();

render(<App initial={initial} />, document.getElementById('app')!);
