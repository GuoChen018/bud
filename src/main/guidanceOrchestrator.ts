import { EventEmitter } from 'events';
import * as guideCursor from './guideCursor';
import * as aiGuidance from './aiGuidance';
import * as accessibilityAPI from './accessibilityAPI';
import * as permissions from './permissions';

export interface GuidanceState {
  active: boolean;
  currentStep: number;
  totalSteps: number;
  plan: aiGuidance.GuidancePlan | null;
  paused: boolean;
  error: string | null;
}

class GuidanceOrchestrator extends EventEmitter {
  private state: GuidanceState = {
    active: false,
    currentStep: 0,
    totalSteps: 0,
    plan: null,
    paused: false,
    error: null,
  };

  private stepStartTime: number = 0;
  private currentStepId: number = 0; // Track step ID to prevent race conditions
  
  // Cache detected positions so we don't lose work when user clicks Next quickly
  private positionCache: Map<number, { x: number; y: number } | null> = new Map();
  
  // Track last known cursor position for smooth transitions
  private lastKnownPosition: { x: number; y: number } | null = null;

  /**
   * Starts a guidance session
   */
  async startGuidance(
    userQuestion: string,
    aiResponse: string
  ): Promise<void> {
    // Check permissions first
    const hasPermissions = permissions.checkAccessibilityPermissions();
    if (!hasPermissions) {
      const granted = await permissions.requestAccessibilityPermissions();
      if (!granted) {
        throw new Error('Accessibility permissions required');
      }
    }

    try {
      // Note: Chat window is already collapsed by the caller (start-guidance handler)
      // Hide it completely during guidance - the guide cursor shows the task info
      const { BrowserWindow } = require('electron');
      const mainWindow = BrowserWindow.getAllWindows().find((w: any) => 
        w.webContents.getURL().includes('index.html')
      );
      
      if (mainWindow && mainWindow.isVisible()) {
        mainWindow.hide();
        // Wait for window to fully hide
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      const currentApp = await accessibilityAPI.getFrontmostApp();
      console.log(`🎯 Target app detected: ${currentApp}`);
      
      // Keep the window hidden during guidance - guide cursor shows the task info
      // Don't restore/show the main window here
      
      // Reset cursor position to center BEFORE showing to avoid race condition
      const { screen } = require('electron');
      const primaryDisplay = screen.getPrimaryDisplay();
      const { width, height } = primaryDisplay.workAreaSize;
      
      // Reset position first (sends IPC to renderer to update state)
      guideCursor.resetGuideCursorPosition();
      
      // Small delay to ensure renderer processes the reset
      await new Promise(resolve => setTimeout(resolve, 50));
      
      // Now show cursor at screen center with loading message
      guideCursor.showGuideCursor({
        x: Math.round(width / 2),
        y: Math.round(height / 2),
        message: 'Starting guidance...'
      });
      
      // Create guidance plan instantly by parsing AI response locally (no API call!)
      this.state.plan = aiGuidance.createGuidancePlan(
        userQuestion,
        aiResponse,
        currentApp
      );

      this.state.active = true;
      this.state.currentStep = 0;
      this.state.totalSteps = this.state.plan.steps.length;
      this.state.error = null;

      this.emit('guidance-started', this.state);

      // Start prefetching ALL step positions in parallel immediately!
      // This runs in background while user reads steps
      this.prefetchAllSteps();

      // Show first step
      await this.executeNextStep();
    } catch (error: any) {
      this.state.error = error.message;
      this.emit('guidance-error', error);
      guideCursor.hideGuideCursor();
      throw error;
    }
  }

  /**
   * Executes the next step in the guidance plan
   */
  private async executeNextStep(): Promise<void> {
    if (!this.state.plan || !this.state.active) {
      return;
    }

    if (this.state.currentStep >= this.state.plan.steps.length) {
      // All steps completed!
      await this.completeGuidance();
      return;
    }

    const step = this.state.plan.steps[this.state.currentStep];
    this.stepStartTime = Date.now();

    this.emit('step-started', {
      stepIndex: this.state.currentStep,
      step,
    });

    try {
      // Increment step ID to invalidate any pending position updates from previous steps
      this.currentStepId++;
      const thisStepId = this.currentStepId;
      const stepIndex = this.state.currentStep;
      
      const stepInfo = `Step ${this.state.currentStep + 1} of ${this.state.totalSteps}`;
      
      // Check if we have a cached position for this step
      const hasCachedEntry = this.positionCache.has(stepIndex);
      const cachedPosition = this.positionCache.get(stepIndex);
      
      if (hasCachedEntry && cachedPosition) {
        // Use cached position immediately!
        console.log(`⚡ Using cached position for step ${stepIndex}: (${cachedPosition.x}, ${cachedPosition.y}) - INSTANT`);
        this.lastKnownPosition = cachedPosition;
        guideCursor.showGuideCursor({
          x: cachedPosition.x,
          y: cachedPosition.y,
          message: step.instruction,
          stepInfo
        } as any);
        
        // Prefetch next steps in background
        this.prefetchNextSteps(stepIndex);
      } else if (hasCachedEntry && !cachedPosition) {
        // Detection was attempted but failed - show step at current position without re-detecting
        console.log(`⚠️ Step ${stepIndex} detection failed previously - showing at last known position`);
        const { screen } = require('electron');
        const primaryDisplay = screen.getPrimaryDisplay();
        const { width, height } = primaryDisplay.workAreaSize;
        
        const fallbackPosition = this.lastKnownPosition || {
          x: Math.round(width / 2),
          y: Math.round(height / 2)
        };
        
        guideCursor.showGuideCursor({
          x: fallbackPosition.x,
          y: fallbackPosition.y,
          message: step.instruction,
          stepInfo
        } as any);
        
        // Don't try to detect again - just move on
        this.prefetchNextSteps(stepIndex);
      } else {
        // KEEP CURSOR IN PLACE - don't jump to center!
        // Use last known position, or screen center only for first step
        const { screen } = require('electron');
        const primaryDisplay = screen.getPrimaryDisplay();
        const { width, height } = primaryDisplay.workAreaSize;
        
        console.log(`📐 Screen workAreaSize: ${width}x${height}`);
        console.log(`📍 lastKnownPosition: ${JSON.stringify(this.lastKnownPosition)}`);
        
        const fallbackPosition = this.lastKnownPosition || {
          x: Math.round(width / 2),
          y: Math.round(height / 2)
        };
        
        console.log(`📍 Using fallback position: (${fallbackPosition.x}, ${fallbackPosition.y})`);
        
        // Show cursor at CURRENT position with shimmer loading message
        guideCursor.showGuideCursor({
          x: fallbackPosition.x,
          y: fallbackPosition.y,
          message: 'Detecting target location...',
          stepInfo
        } as any);

        // Find the actual target position in the background
        this.findAndUpdateCursorPosition(step, stepInfo, thisStepId, stepIndex);
      }

      // NO monitoring - user manually clicks "Next" when ready
    } catch (error) {
      console.error('Error executing step:', error);
      this.state.error = error instanceof Error ? error.message : 'Unknown error';
      this.emit('step-error', { step, error });
    }
  }

  /**
   * Prefetch ALL step positions in parallel when guidance starts
   * This ensures clicking "Next" feels instant
   */
  private prefetchAllSteps(): void {
    if (!this.state.plan) return;
    
    console.log(`🚀 Starting parallel prefetch for all ${this.state.plan.steps.length} steps...`);
    
    // Prefetch all steps in parallel (don't await any of them)
    this.state.plan.steps.forEach((step, stepIdx) => {
      if (!this.positionCache.has(stepIdx)) {
        console.log(`🚀 Prefetching step ${stepIdx}...`);
        this.prefetchStepPosition(step, stepIdx);
      }
    });
  }

  /**
   * Prefetch positions for next 2 steps in background
   * Called after each step completes to ensure upcoming steps are ready
   */
  private prefetchNextSteps(currentStepIndex: number): void {
    if (!this.state.plan) return;
    
    const stepsToFetch = [currentStepIndex + 1, currentStepIndex + 2];
    
    for (const stepIdx of stepsToFetch) {
      // Skip if out of bounds or already cached
      if (stepIdx >= this.state.plan.steps.length) continue;
      if (this.positionCache.has(stepIdx)) continue;
      
      const step = this.state.plan.steps[stepIdx];
      console.log(`🔮 Prefetching position for step ${stepIdx}...`);
      
      // Run detection in background (don't await)
      this.prefetchStepPosition(step, stepIdx);
    }
  }

  /**
   * Prefetch a single step's position (runs in background)
   */
  private async prefetchStepPosition(step: aiGuidance.GuidanceStep, stepIndex: number): Promise<void> {
    try {
      const position = await aiGuidance.findStepTarget(step);
      
      if (position) {
        this.positionCache.set(stepIndex, position);
        console.log(`✅ Prefetched step ${stepIndex}: (${position.x}, ${position.y})`);
      } else {
        // Cache null to indicate detection was attempted but failed
        // This prevents re-detection when user navigates to this step
        this.positionCache.set(stepIndex, null as any);
        console.log(`⚠️ Prefetch step ${stepIndex}: no position found (cached as null)`);
      }
    } catch (error) {
      // Also cache null on error to prevent re-detection
      this.positionCache.set(stepIndex, null as any);
      console.error(`❌ Prefetch failed for step ${stepIndex}:`, error);
    }
  }

  /**
   * Finds the target position in the background and updates cursor
   * Uses Claude Computer Use directly for fast detection
   * @param stepId - The step ID when this was called, used to prevent race conditions
   * @param stepIndex - The step index for caching the detected position
   */
  private async findAndUpdateCursorPosition(
    step: aiGuidance.GuidanceStep, 
    stepInfo: string,
    stepId: number,
    stepIndex: number
  ): Promise<void> {
    const startTime = Date.now();
    
    try {
      // Use Claude directly for detection
      const position = await aiGuidance.findStepTarget(step);

      // ALWAYS cache the position, even if we've moved on
      if (position) {
        this.positionCache.set(stepIndex, position);
        const detectionTime = Date.now() - startTime;
        console.log(`✅ Cached position for step ${stepIndex}: (${position.x}, ${position.y}) in ${detectionTime}ms`);
      }

      // CHECK: Are we still on the same step? If not, don't update cursor
      if (stepId !== this.currentStepId) {
        console.log(`⚠️  Step ${stepIndex} detection finished but user moved to different step`);
        return;
      }

      // If found, update cursor position
      if (position) {
        this.lastKnownPosition = position;
        guideCursor.moveGuideCursor({
          x: position.x,
          y: position.y,
          message: step.instruction,
          stepInfo
        });
        // Start prefetching next steps
        this.prefetchNextSteps(stepIndex);
      } else {
        // Couldn't find target - update message but keep cursor where it is
        const fallback = step.fallbackMessage || step.instruction;
        const detectionTime = Date.now() - startTime;
        console.log(`❌ Detection failed after ${detectionTime}ms`);
        guideCursor.updateGuideCursorMessage(
          `${fallback}\n\n(Could not locate element automatically)`,
          stepInfo
        );
      }
    } catch (error) {
      console.error('❌ Error finding cursor position:', error);
      // Still show the instruction even if detection fails
      guideCursor.updateGuideCursorMessage(step.instruction, stepInfo);
    }
  }

  /**
   * Advances to the next step (triggered by "Next" button)
   */
  private async advanceToNextStep(): Promise<void> {
    this.state.currentStep++;
    this.emit('step-completed', {
      stepIndex: this.state.currentStep - 1,
      nextStepIndex: this.state.currentStep,
    });

    // Small delay before next step for smooth transition
    await new Promise(resolve => setTimeout(resolve, 300));
    
    await this.executeNextStep();
  }

  /**
   * Completes the guidance session
   */
  private async completeGuidance(): Promise<void> {
    guideCursor.hideGuideCursor();
    
    // Restore main chat window from collapsed state
    const { BrowserWindow } = require('electron');
    const mainWindow = BrowserWindow.getAllWindows().find((w: any) => 
      w.webContents.getURL().includes('index.html')
    );
    if (mainWindow) {
      mainWindow.webContents.send('restore-window');
      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }
    }
    
    this.state.active = false;
    this.emit('guidance-completed', {
      totalSteps: this.state.totalSteps,
      duration: Date.now() - this.stepStartTime,
    });
  }

  /**
   * Pauses guidance (not used in manual mode, kept for compatibility)
   */
  pauseGuidance(): void {
    this.state.paused = true;
    this.emit('guidance-paused');
  }

  /**
   * Resumes guidance (not used in manual mode, kept for compatibility)
   */
  resumeGuidance(): void {
    this.state.paused = false;
    this.emit('guidance-resumed');
  }

  /**
   * Advances to next step (triggered by "Next" button)
   */
  async skipStep(): Promise<void> {
    await this.advanceToNextStep();
  }

  /**
   * Stops guidance session (triggered by "Exit" button)
   */
  stopGuidance(): void {
    guideCursor.hideGuideCursor();
    
    // Restore main chat window from collapsed state
    const { BrowserWindow } = require('electron');
    const mainWindow = BrowserWindow.getAllWindows().find((w: any) => 
      w.webContents.getURL().includes('index.html')
    );
    if (mainWindow) {
      mainWindow.webContents.send('restore-window');
      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }
    }
    
    this.state.active = false;
    this.state.currentStep = 0;
    this.state.plan = null;
    this.positionCache.clear(); // Clear cache when guidance ends
    this.lastKnownPosition = null; // Reset cursor position tracking
    this.emit('guidance-stopped');
  }

  /**
   * Gets current guidance state
   */
  getState(): GuidanceState {
    return { ...this.state };
  }
}

// Singleton instance
export const guidanceOrchestrator = new GuidanceOrchestrator();

