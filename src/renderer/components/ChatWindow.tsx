import { useState, useRef, useEffect } from 'react';
import { ChatMessage } from '../../shared/types';
import ScreenCapture from './ScreenCapture';
import { marked } from 'marked';
import './ChatWindow.css';

// Constants for consistent sizing (matches main process)
const CONTAINER_PADDING = 20; // Padding on each side of container (accounts for shadow blur)
const CONTAINER_MARGIN_RIGHT = 20; // Extra margin on right side for positioning
const TEXTAREA_HORIZONTAL_PADDING = 40; // 20px on each side of textarea
const TEXTAREA_VERTICAL_PADDING = 20; // 10px top + 10px bottom
const MIN_TEXTAREA_WIDTH = 200;
const MAX_TEXT_WIDTH = 300; // Max width before wrapping
const FIXED_WINDOW_WIDTH = 300; // Fixed window width (user requested)
const WRAP_BUFFER = 20; // Buffer to prevent flickering at wrap threshold
const LINE_HEIGHT = 21; // 14px font * 1.5 line-height
const RESIZE_THRESHOLD = 10; // Unified threshold (matches main process)
const RESIZE_DEBOUNCE_MS = 150; // Debounce delay

export default function ChatWindow() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState<string>('');
  const [currentImages, setCurrentImages] = useState<string[]>([]);
  const [showConversation, setShowConversation] = useState(false);
  const [conversationComplete, setConversationComplete] = useState(false);
  const [followUpInput, setFollowUpInput] = useState<string>('');
  const [aiStatus, setAiStatus] = useState<'searching' | 'thinking' | 'typing' | null>(null);
  const [displayedResponse, setDisplayedResponse] = useState<string>('');
  const [isFadingOut, setIsFadingOut] = useState(false); // Track fade-out animation
  const [isGuidanceActive, setIsGuidanceActive] = useState(false);
  const [guidanceStep, setGuidanceStep] = useState(0);
  const [guidanceTotalSteps, setGuidanceTotalSteps] = useState(0);
  const [guidancePaused, setGuidancePaused] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [collapsedTask, setCollapsedTask] = useState('');
  const [isSoftwareQuestion, setIsSoftwareQuestion] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const followUpInputRef = useRef<HTMLTextAreaElement>(null);
  const conversationCardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSizeRef = useRef<{ width: number; height: number }>({ width: -1, height: -1 }); // Initialize to -1 to force initial resize
  const pillsContainerRef = useRef<HTMLDivElement>(null);
  const userPillRef = useRef<HTMLDivElement>(null);
  const isClearingRef = useRef(false); // Flag to prevent resize during state clear
  const windowOpenTimeRef = useRef<number>(0); // Track when window was opened
  const resizeTimeoutRef = useRef<NodeJS.Timeout | null>(null); // Debounce resize calls

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Check for screenshot when component mounts and when window is shown
  useEffect(() => {
    const checkScreenshot = async (): Promise<string | null> => {
      try {
        console.log('🔍 Checking for recent screenshot...');
        const screenshotImage = await window.electronAPI?.getClipboardImage();
        console.log('📋 Screenshot result:', screenshotImage ? `Found image (${screenshotImage.length} chars)` : 'No image');
        return screenshotImage || null;
      } catch (error) {
        console.error('❌ Error checking screenshot:', error);
        return null;
      }
    };
    
    // Always clear image on mount (prevents stale images from previous session)
    setCapturedImage(null);
    
    // Listen for window-shown event from main process
    const handleWindowShown = () => {
      console.log('🪟 Window shown, clearing old image...');
      // Set window open time FIRST
      windowOpenTimeRef.current = Date.now();
      // ALWAYS clear image FIRST when window opens (prevents old images from showing)
      setCapturedImage(null);
      // Reset collapsed state when window is opened fresh
      setIsCollapsed(false);
      setCollapsedTask('');
      // Reset software question state
      setIsSoftwareQuestion(false);
      // DON'T check for screenshots on window open - only show images detected AFTER window opens via watcher
      // This prevents old screenshots from showing up
      
      // Force a resize calculation after window is shown to ensure correct initial positioning
      // The resize effect will run automatically, but we ensure DOM is ready first
      // The double requestAnimationFrame in the resize effect should handle timing
    };
    
    // Listen for new screenshots detected while window is open
    const handleNewScreenshot = (imageBase64: string) => {
      console.log('📸 New screenshot detected while window is open!');
      setCapturedImage(imageBase64);
    };
    
    // Listen for collapse/restore window events
    const handleCollapseWindow = (_event: any, taskName: string) => {
      console.log('📊 Collapsing window to task bar:', taskName);
      setIsCollapsed(true);
      setCollapsedTask(taskName);
    };
    
    const handleRestoreWindow = () => {
      console.log('📊 Restoring window from collapsed state');
      setIsCollapsed(false);
      setCollapsedTask('');
    };
    
    // Use preload API to listen for the messages
    const windowCleanup = window.electronAPI?.onWindowShown(handleWindowShown);
    const screenshotCleanup = window.electronAPI?.onNewScreenshotDetected(handleNewScreenshot);
    const collapseCleanup = window.electronAPI?.onCollapseWindow?.(handleCollapseWindow);
    const restoreCleanup = window.electronAPI?.onRestoreWindow?.(handleRestoreWindow);
    
    return () => {
      if (windowCleanup) windowCleanup();
      if (screenshotCleanup) screenshotCleanup();
      if (collapseCleanup) collapseCleanup();
      if (restoreCleanup) restoreCleanup();
    };
  }, []); // Run once on mount

  useEffect(() => {
    // Focus input when component mounts
    if (inputRef.current) {
      inputRef.current.focus();
      // Extra timeout to ensure focus after window shows
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
    // Create canvas for text measurement
    canvasRef.current = document.createElement('canvas');
    
    // Listen for keys - Control must be HELD DOWN (not toggle)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault(); // Prevent system sound
        e.stopPropagation(); // Stop event from bubbling
        
        if (isCapturing) {
          setIsCapturing(false);
          window.electronAPI?.exitCaptureMode();
        } else {
          // Clear image IMMEDIATELY when ESC is pressed
          setCapturedImage(null);
          
          // Set clearing flag FIRST to prevent resize effects during fade
          isClearingRef.current = true;
          
          // Start fade-out animation (keep content visible during fade)
          setIsFadingOut(true);
          
          // Wait for fade-out animation to complete, then hide window and clear state
          setTimeout(() => {
            window.electronAPI?.closeWindow();
            // Clear ALL state including conversation
            setCurrentQuestion('');
            setCurrentImages([]);
            setShowConversation(false);
            setConversationComplete(false);
            setFollowUpInput('');
            setAiStatus(null);
            setDisplayedResponse('');
            setInput('');
            setIsFadingOut(false); // Reset fade-out state
            setIsCollapsed(false); // Reset collapsed state
            setCollapsedTask(''); // Clear collapsed task
            // Clear flag after state is cleared
            setTimeout(() => {
              isClearingRef.current = false;
            }, 50);
          }, 150); // Match CSS transition duration
        }
      }
      
      // Enter capture mode when Control is pressed
      if (e.key === 'Control' && !isCapturing && !aiStatus && !capturedImage) {
        e.preventDefault();
        setIsCapturing(true);
        
        // Use enterCaptureMode which properly stores window size and handles fullscreen
        if (window.electronAPI?.enterCaptureMode) {
          window.electronAPI.enterCaptureMode();
        }
      }
    };
    
    const handleKeyUp = (e: KeyboardEvent) => {
      // Exit capture mode when Control is released
      if (e.key === 'Control' && isCapturing) {
        e.preventDefault();
        setIsCapturing(false);
        window.electronAPI?.exitCaptureMode();
      }
    };
    
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('keyup', handleKeyUp, true);
    
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('keyup', handleKeyUp, true);
    };
  }, [isCapturing, aiStatus, capturedImage]);

  // Listen for window collapse/restore events
  useEffect(() => {
    const handleCollapse = (_event: any, taskName: string) => {
      setIsCollapsed(true);
      setCollapsedTask(taskName);
    };
    
    const handleRestore = () => {
      setIsCollapsed(false);
      setCollapsedTask('');
    };
    
    const cleanupCollapse = window.electronAPI?.onCollapseForScreenshot?.(handleCollapse);
    const cleanupRestore = window.electronAPI?.onRestoreAfterScreenshot?.(handleRestore);
    
    return () => {
      cleanupCollapse?.();
      cleanupRestore?.();
    };
  }, []);

  // Single unified resize effect - handles both input and pills
  useEffect(() => {
    if (isClearingRef.current) return; // Skip if clearing state

    // Remove requestAnimationFrame for instant, synchronous updates
    {
      if (isClearingRef.current) return;

        // Fixed width calculation (consistent across all states)
        // Window width is fixed at 300px (user requested)
        let windowWidth = FIXED_WINDOW_WIDTH;
        let windowHeight = LINE_HEIGHT + TEXTAREA_VERTICAL_PADDING; // minimum height (single line input)

      if (showConversation && conversationCardRef.current) {
        // Conversation card is showing - measure it
        const card = conversationCardRef.current;
        windowWidth = 300;
        windowHeight = Math.max(card.scrollHeight + 50, 200); // +40 for container padding + 10px buffer for shadow
      } else if (inputRef.current) {
        // Input is showing - use scrollHeight for instant, accurate height
        const textarea = inputRef.current;
          const wrapper = textarea.closest('.chat-input-wrapper') as HTMLElement;
          
          // FIXED WIDTH APPROACH: Always use fixed width, only height changes
          const textareaWidth = FIXED_WINDOW_WIDTH - (CONTAINER_PADDING * 2) - CONTAINER_MARGIN_RIGHT;
        
        // Setup textarea
        textarea.style.width = textareaWidth + 'px';
        textarea.style.overflowY = 'hidden';
        
        // Temporarily set to auto to get scrollHeight
        textarea.style.height = 'auto';
        const scrollHeight = textarea.scrollHeight;
        
        // Set height based on content, with proper minimum for empty/single line
        const minHeight = 21; // Single line height
        const textareaHeight = input.trim() ? Math.max(scrollHeight, minHeight) : minHeight;
          
        // Immediately set the final height (no intermediate steps)
          textarea.style.height = textareaHeight + 'px';
          
          if (wrapper) {
            wrapper.style.width = textareaWidth + 'px';
          wrapper.style.height = (textareaHeight + 16) + 'px'; // +24 for wrapper padding
          // Don't override background - let CSS handle it
          }
          
          // Fixed window width - only height changes
        windowWidth = 300;
        windowHeight = textareaHeight + 16 + 50; // +16 for wrapper padding, +40 for container + 10px buffer
      }

      // Add captured image height if present (consistent calculation)
      // Image: 38px height + 8px margin-bottom + 2px margin-top + 2px padding = 50px total
      if (capturedImage) {
        windowHeight += 50;
      }
      
      // Calculate size differences
      // Since width is fixed, we only care about height changes
      const heightDiff = Math.abs(lastSizeRef.current.height - windowHeight);

      // Only resize when height changes (wrapping/unwrapping)
      // Width is fixed so no width-related jank
      const heightThreshold = 2; // Small threshold for smooth height changes
      
      if (heightDiff >= heightThreshold) {
        // Clear any pending resize
        if (resizeTimeoutRef.current) {
          clearTimeout(resizeTimeoutRef.current);
        }
        
        // Store the target size
        const targetWidth = windowWidth;
        const targetHeight = windowHeight;
        
        // Resize window immediately but smoothly by syncing with CSS transition
        // The key is to resize at the same time the CSS transition starts
        lastSizeRef.current = { width: targetWidth, height: targetHeight };
        
        // Resize immediately without requestAnimationFrame for instant response
          if (isClearingRef.current) return;
          window.electronAPI.resizeWindow(
            Math.round(targetWidth),
            Math.round(targetHeight),
            true
          );
      }
    }
    
    // Cleanup timeout on unmount
    return () => {
      if (resizeTimeoutRef.current) {
        clearTimeout(resizeTimeoutRef.current);
      }
    };
  }, [input, capturedImage, currentQuestion, aiStatus, displayedResponse, showConversation, conversationComplete, followUpInput]);

  const handleSend = async () => {
    if (!input.trim() && !capturedImage) return;

    const questionText = input || (capturedImage ? "What's in this image?" : "");
    
    // Detect if this is a software/UI action question (show Guide Me / Do It For Me buttons)
    const lowerQuestion = questionText.toLowerCase();
    const isSoftware = lowerQuestion.includes('how') ||
                       lowerQuestion.includes('where') ||
                       lowerQuestion.includes('find') ||
                       lowerQuestion.includes('open') ||
                       lowerQuestion.includes('click') ||
                       lowerQuestion.includes('settings') ||
                       lowerQuestion.includes('menu') ||
                       lowerQuestion.includes('render') ||
                       lowerQuestion.includes('export') ||
                       lowerQuestion.includes('save') ||
                       lowerQuestion.includes('create') ||
                       lowerQuestion.includes('add') ||
                       lowerQuestion.includes('delete') ||
                       lowerQuestion.includes('edit');
    setIsSoftwareQuestion(isSoftware);
    
    // Immediately morph into conversation card
    setCurrentQuestion(questionText);
    setCurrentImages(capturedImage ? [capturedImage] : []);
    setShowConversation(true);
    setConversationComplete(false);
    setInput('');
    setCapturedImage(null);
    setIsLoading(true);

    try {
      // Check if web search will be used (skip for image-only questions)
      const willUseWebSearch = questionText && await window.electronAPI.checkWebSearch(questionText);
      setAiStatus(willUseWebSearch ? 'searching' : 'thinking');

      const response = await window.electronAPI.sendMessage(
        questionText,
        capturedImage || undefined
      );

      // Start typewriter effect
      setAiStatus('typing');
      setDisplayedResponse('');
      
      // Strip {{...}} markers for display (keep them in response for Claude computer use)
      const displayText = response.replace(/\{\{.*?\}\}\s*/g, '');
      
      // Typewriter animation (uses clean display text)
      for (let i = 0; i <= displayText.length; i++) {
        setDisplayedResponse(displayText.slice(0, i));
        await new Promise(resolve => setTimeout(resolve, 20)); // 20ms per character
      }

      // Save to messages history (keep original response with {{...}} markers)
      const userMessage: ChatMessage = {
        id: Date.now().toString(),
        role: 'user',
        content: questionText,
        image: capturedImage || undefined,
        timestamp: Date.now(),
      };

      const assistantMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response,
        timestamp: Date.now(),
      };

      setMessages(prev => [...prev, userMessage, assistantMessage]);

      // Mark conversation as complete to show buttons and follow-up input
      setConversationComplete(true);
      
      // Focus the follow-up input
      setTimeout(() => {
        followUpInputRef.current?.focus();
      }, 100);

    } catch (error) {
      console.error('Error sending message:', error);
      setAiStatus('typing');
      setDisplayedResponse('Sorry, I encountered an error. Please check your API keys in settings.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFollowUpSend = async () => {
    if (!followUpInput.trim()) return;
    
    // Start a new conversation with the follow-up
    setInput(followUpInput);
    setFollowUpInput('');
    setTimeout(() => handleSend(), 0);
  };

  const handleGuideMe = async () => {
    try {
      // Start guidance mode with current question and AI response
      if (window.electronAPI?.startGuidance) {
        const result = await window.electronAPI.startGuidance(currentQuestion, displayedResponse);
        if (result && !result.success) {
          console.error('Failed to start guidance:', result.error);
          alert('Could not start guidance: ' + result.error);
        } else {
          console.log('Guidance started successfully');
          setIsGuidanceActive(true);
          setGuidanceStep(0);
          // Get total steps from guidance state
          const state = await window.electronAPI.getGuidanceState?.();
          if (state) {
            setGuidanceTotalSteps(state.totalSteps);
          }
        }
      } else {
        console.warn('Guidance API not available');
      }
    } catch (error) {
      console.error('Error starting guidance:', error);
      alert('Error starting guidance mode');
    }
  };

  const handlePauseGuidance = () => {
    if (window.electronAPI?.pauseGuidance) {
      window.electronAPI.pauseGuidance();
      setGuidancePaused(true);
    }
  };

  const handleResumeGuidance = () => {
    if (window.electronAPI?.resumeGuidance) {
      window.electronAPI.resumeGuidance();
      setGuidancePaused(false);
    }
  };

  const handleSkipStep = () => {
    if (window.electronAPI?.skipStep) {
      window.electronAPI.skipStep();
    }
  };

  const handleStopGuidance = () => {
    if (window.electronAPI?.stopGuidance) {
      window.electronAPI.stopGuidance();
      setIsGuidanceActive(false);
      setGuidanceStep(0);
      setGuidanceTotalSteps(0);
      setGuidancePaused(false);
    }
  };

  const handleDoItForMe = () => {
    console.log('Do it for me clicked');
    // TODO: Implement do it for me functionality
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleStartCapture = () => {
    setIsCapturing(true);
  };

  const handleCaptureComplete = (imageBase64: string) => {
    setCapturedImage(imageBase64);
    setIsCapturing(false);
    window.electronAPI.exitCaptureMode();
    inputRef.current?.focus();
  };

  const handleCaptureCancel = () => {
    setIsCapturing(false);
    window.electronAPI.exitCaptureMode();
  };

  return (
    <div className={`chat-window ${isFadingOut ? 'fade-out' : ''}`}>
      {isCollapsed ? (
        <div className="collapsed-task-bar">
          {collapsedTask}
        </div>
      ) : (
        <>
          {isCapturing && (
        <ScreenCapture
          onComplete={handleCaptureComplete}
          onCancel={handleCaptureCancel}
        />
          )}
          {!isCapturing && !showConversation && (
            <div className="chat-input-container">
              {capturedImage && (
                <div className="captured-image-indicator">
                  <img src={`data:image/png;base64,${capturedImage}`} alt="Captured" />
                  <button 
                    className="remove-image"
                    onClick={() => setCapturedImage(null)}
                    title="Remove image"
                  >
                    ×
                  </button>
                </div>
              )}
              <div className="chat-input-wrapper">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Ask question"
                  className="chat-input"
                  disabled={isLoading}
                  autoFocus
              rows={1}
            />
          </div>
        </div>
      )}
      
      {!isCapturing && showConversation && (
        <div className="conversation-card" ref={conversationCardRef}>
          {/* User question + images (Group A) */}
          <div className="conversation-user-section">
            {currentImages.length > 0 && (
              <div className="conversation-images">
                {currentImages.map((img, idx) => (
                  <img key={idx} src={`data:image/png;base64,${img}`} alt="Attached" />
                ))}
              </div>
            )}
            <div className="conversation-question">
              {currentQuestion}
            </div>
          </div>
          
          {/* AI response */}
          <div className="conversation-ai-section">
            {aiStatus === 'thinking' && (
              <div className="conversation-status">Thinking...</div>
            )}
            {aiStatus === 'searching' && (
              <div className="conversation-status">Searching...</div>
            )}
            {(aiStatus === 'typing' || conversationComplete) && (
              <div 
                className={`conversation-response markdown-content ${aiStatus === 'typing' && !conversationComplete ? 'streaming' : ''}`}
                dangerouslySetInnerHTML={{ __html: marked(displayedResponse.replace(/\{\{.*?\}\}\s*/g, '')) as string }}
              />
            )}
          </div>
          
          {/* Action buttons and follow-up input (only show when complete) */}
          {conversationComplete && (
            <div className="conversation-actions">
              {/* Only show Guide Me / Do It For Me for software action questions */}
              {isSoftwareQuestion && (
                <div className="conversation-buttons">
                  <button 
                    className="conversation-action-btn"
                    onClick={handleGuideMe}
                  >
                    Guide me
                  </button>
                  <button 
                    className="conversation-action-btn"
                    onClick={handleDoItForMe}
                  >
                    Do it for me
                  </button>
                </div>
              )}
              
              <div className="conversation-follow-up">
                <textarea
                  ref={followUpInputRef}
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleFollowUpSend();
                    }
                  }}
                  placeholder="Ask question"
                  className="conversation-follow-up-input"
                  rows={1}
                />
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}

