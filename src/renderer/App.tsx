import { useState, useEffect, useRef } from 'react';
import ChatWindow from './components/ChatWindow';
import './App.css';

function App() {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    // Check if electronAPI is available
    if (window.electronAPI) {
      setIsReady(true);
    } else {
      console.error('electronAPI not available');
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.electronAPI?.closeWindow();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!isReady) {
    return <div>Loading...</div>;
  }

  return (
    <div className="app">
      <ChatWindow />
    </div>
  );
}

export default App;

