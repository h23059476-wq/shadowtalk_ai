import React, { useEffect, useRef, useMemo, useState } from "react";
import { getChatEnterToSend } from "@/lib/profilePreferences";
import { Send, Mic, MicOff, Square, Sparkles, Volume2, ArrowUp, Globe, Lightbulb, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FileUpload } from "@/components/chat/FileUpload";
import { ModeSelector, ChatMode } from "@/components/chat/ModeSelector";
import { SearchHistory } from "@/components/chat/SearchHistory";
import type { AIProvider } from "@/lib/aiProviders";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { SlashCommandMenu } from "@/components/chat/SlashCommandMenu";
import type { SlashCommand } from "@/lib/slashCommands";
import { usePromptAutocomplete } from "@/hooks/usePromptAutocomplete";
import { useIsMobile } from "@/hooks/use-mobile";

interface ChatInputProps {
  message: string;
  onMessageChange: (message: string) => void;
  onSend: () => void;
  onKeyPress: (e: React.KeyboardEvent) => void;
  isLoading: boolean;
  isListening: boolean;
  isSpeaking?: boolean;
  onToggleVoice?: () => void;
  onOpenImageGenerator?: () => void;
  onStopGeneration: () => void;
  selectedFile: { type: "image" | "file"; data: string; name: string; mimeType: string } | null;
  onFileSelect: (file: { type: "image" | "file"; data: string; name: string; mimeType: string } | null) => void;
  chatMode: ChatMode;
  onModeChange: (mode: ChatMode) => void;
  personality: string;
  layout?: "default" | "gemini" | "shadow-pulse" | "composer";
  aiProvider?: AIProvider;
  onProviderChange?: (provider: AIProvider) => void;
  hasKeyForProvider?: (provider: AIProvider) => boolean;
  isEmptyState?: boolean;
  promptSuggestion?: string;
  onPromptAccept?: (value: string) => void;
  onPromptClear?: () => void;
  onSuggestionChange?: (suggestion: string) => void;
  /** Whether image generation can run right now (BYOK image key or shared fallback). */
  imageReady?: boolean;
  /**
   * Show the Shadow-Core thinking toggle (composer toolbar). Rendered only
   * when the on-device engine is the active responder — the toggle controls
   * its `enable_thinking` template flag, not cloud models.
   */
  showThinkingToggle?: boolean;
  /** Current thinking preference: true = model may reason, false = fast. */
  thinkingEnabled?: boolean;
  /** Flip the thinking preference. */
  onToggleThinking?: () => void;
}

const ChatInputInner = ({
  message,
  onMessageChange,
  onSend,
  onKeyPress,
  isLoading,
  isListening,
  isSpeaking = false,
  onToggleVoice,
  onOpenImageGenerator,
  onStopGeneration,
  selectedFile,
  onFileSelect,
  chatMode,
  onModeChange,
  personality,
  layout = "default",
  aiProvider = "shadowtalk",
  onProviderChange,
  hasKeyForProvider,
  isEmptyState = false,
  promptSuggestion,
  onPromptAccept,
  onPromptClear,
  onSuggestionChange,
  imageReady = true,
  showThinkingToggle = false,
  thinkingEnabled = false,
  onToggleThinking,
}: ChatInputProps) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const isNarrow = useIsMobile();

  // Show the slash menu when the input starts with '/'
  useEffect(() => {
    const trimmed = message.trimStart();
    setSlashMenuOpen(trimmed.startsWith("/") && !trimmed.includes("\n"));
  }, [message]);

  const handleSlashSelect = (cmd: SlashCommand) => {
    // Insert the command + a space, ready for the user to type their prompt
    onMessageChange(cmd.command + " ");
    setSlashMenuOpen(false);
    // Focus back to the textarea so the user can keep typing
    setTimeout(() => textareaRef.current?.focus(), 50);
  };
  const [isMultiLine, setIsMultiLine] = useState(false);

  // Fast auto-resize for composer textarea without layout thrashing
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (!message) {
      textarea.style.height = "38px";
      setIsMultiLine(false);
      return;
    }
    textarea.style.height = "auto";
    const scrollHeight = textarea.scrollHeight;
    const multiline = message.includes("\n") || scrollHeight > 46;
    setIsMultiLine(multiline);
    const newHeight = Math.min(Math.max(scrollHeight, 38), 200);
    textarea.style.height = `${newHeight}px`;
  }, [message]);

  // Auto-focus the composer on mount so users can start typing immediately.
  // Skip on touch devices so the mobile keyboard doesn't pop up unprompted.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isTouch = window.matchMedia?.("(pointer: coarse)").matches;
    if (isTouch) return;
    const t = window.setTimeout(() => textareaRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab" && promptSuggestion) {
      e.preventDefault();
      if (e.shiftKey || !message) {
        onPromptClear?.();
        return;
      }
      const next = `${message}${promptSuggestion}`;
      onMessageChange(next);
      onPromptAccept?.(next);
      onPromptClear?.();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && getChatEnterToSend()) {
      e.preventDefault();
      onSend();
      return;
    }
    onKeyPress(e);
  };

  const isShadowPulse = layout === "shadow-pulse";
  const isComposer = layout === "composer" || layout === "gemini" || isShadowPulse;
  const canSend = Boolean(message.trim() || selectedFile);

  const hasComposerGhost = useMemo(
    () => Boolean(isComposer && !isShadowPulse && promptSuggestion),
    [isComposer, isShadowPulse, promptSuggestion],
  );

  // Local hook result: renders its own visual in its own lifecycle; we only use
  // its generated value by exposing it upward so the parent can own the source of truth.
  const acceptLocal = usePromptAutocomplete(
    message,
    (value: string) => void onPromptAccept?.(value),
    { composerEnabled: isComposer && !isShadowPulse, localOnly: true, maxSuggestionChars: 140 },
  );

  useEffect(() => {
    if (!onSuggestionChange) return;
    onSuggestionChange(acceptLocal.suggestion);
  }, [acceptLocal.suggestion, onSuggestionChange]);

  const voiceBanner = (
    <AnimatePresence>
      {(isListening || isSpeaking) && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.9, x: "-50%" }}
          animate={{ opacity: 1, y: 0, scale: 1, x: "-50%" }}
          exit={{ opacity: 0, y: 20, scale: 0.9, x: "-50%" }}
          className={`fixed left-1/2 z-50 ${isEmptyState ? "bottom-44" : "bottom-36"}`}
        >
          <div className="bg-card/95 backdrop-blur-2xl border border-border/50 rounded-full px-5 py-2.5 flex items-center gap-4 shadow-2xl ring-1 ring-border/30">
            <div className="flex gap-1.5 items-center h-4">
              {[...Array(5)].map((_, i) => (
                <motion.div
                  key={i}
                  animate={{ scaleY: isListening ? [0.5, 1, 0.5] : [0.25, 0.625, 0.25] }}
                  style={{ originY: 0.5 }}
                  transition={{
                    duration: isListening ? 0.6 : 1.2,
                    repeat: Infinity,
                    delay: i * 0.1,
                    ease: "easeInOut",
                  }}
                  className="w-1 h-4 bg-primary rounded-full"
                />
              ))}
            </div>
            <span className="text-[13px] font-medium text-foreground tracking-tight">
              {isListening ? "Listening..." : "ShadowTalk is speaking"}
            </span>
            {isSpeaking && <Volume2 className="h-3.5 w-3.5 text-primary animate-pulse" />}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (isComposer && !isShadowPulse) {
    return (
      <div className="relative w-full">
        {voiceBanner}
        <div className={isEmptyState ? "w-full" : "w-full px-0 py-0"}>
          <div className="shadowtalk-composer-wrap group relative w-full">
            {/* Ambient aurora bloom — ignites behind the slab on hover/focus */}
            <div className="shadowtalk-composer-aurora" aria-hidden="true" />

            <div className="shadowtalk-composer relative flex flex-col w-full">
              <SlashCommandMenu
                query={message}
                open={slashMenuOpen}
                onSelect={handleSlashSelect}
                onClose={() => setSlashMenuOpen(false)}
              />
              {selectedFile && (
                <div className="px-3.5 pt-3 pb-0">
                  <FileUpload
                    onFileSelect={onFileSelect}
                    selectedFile={selectedFile}
                    onClear={() => onFileSelect(null)}
                    disabled={isLoading}
                    variant="gemini"
                  />
                </div>
              )}

              {/* Prompt area — full-width textarea with generous padding */}
              <div className="relative w-full px-4 sm:px-5 pt-4 pb-1.5">
                <Textarea
                  ref={textareaRef}
                  value={message}
                  onChange={(e) => onMessageChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={isListening ? "Listening..." : isNarrow ? "Message ShadowTalk…" : "Ask anything, brainstorm ideas, or write code..."}
                  className="w-full resize-none border-0 bg-transparent p-0 text-base sm:text-[15.5px] text-foreground placeholder:text-muted-foreground/45 leading-relaxed focus-visible:ring-0 focus-visible:ring-offset-0 custom-scrollbar min-h-[44px] max-h-[220px]"
                  disabled={isLoading}
                  rows={1}
                  aria-label="Chat message"
                />
              </div>

              {/* Toolbar: tools on the left, actions on the right */}
              <div className="relative flex items-center justify-between gap-2 px-2.5 sm:px-3 pb-2.5 pt-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  {!selectedFile && (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center">
                            <FileUpload
                              onFileSelect={onFileSelect}
                              selectedFile={selectedFile}
                              onClear={() => onFileSelect(null)}
                              disabled={isLoading}
                              variant="composer"
                            />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="text-xs">
                          Attach file or photo
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  )}
                  {/* Web Search toggle pill — activates research mode */}
                  <button
                    type="button"
                    onClick={() => onModeChange(chatMode === "research" ? "general" : "research")}
                    disabled={isLoading}
                    className={cn(
                      "shadowtalk-composer__tool",
                      chatMode === "research" && "shadowtalk-composer__tool--search"
                    )}
                    aria-pressed={chatMode === "research"}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Search</span>
                  </button>
                  {/* Deep Reasoning toggle pill — activates reasoning mode */}
                  <button
                    type="button"
                    onClick={() => onModeChange(chatMode === "reasoning" ? "general" : "reasoning")}
                    disabled={isLoading}
                    className={cn(
                      "shadowtalk-composer__tool",
                      chatMode === "reasoning" && "shadowtalk-composer__tool--reason"
                    )}
                    aria-pressed={chatMode === "reasoning"}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>Reason</span>
                  </button>
                  {/* Shadow-Core thinking toggle — on-device model only.
                      OFF (default) = trained instant answer, fastest replies;
                      ON = the model may reason in a think block first. */}
                  {showThinkingToggle && (
                    <button
                      type="button"
                      onClick={onToggleThinking}
                      disabled={isLoading}
                      className={cn(
                        "shadowtalk-composer__tool",
                        thinkingEnabled && "shadowtalk-composer__tool--reason"
                      )}
                      aria-pressed={thinkingEnabled}
                      title={
                        thinkingEnabled
                          ? "On-device thinking is on — replies may reason before answering"
                          : "On-device thinking is off — fastest replies"
                      }
                    >
                      {thinkingEnabled ? <Lightbulb className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
                      <span>{thinkingEnabled ? "Thinking" : "Fast"}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        {isLoading ? (
                          <Button
                            onClick={onStopGeneration}
                            size="icon"
                            variant="ghost"
                            className="shadowtalk-composer__icon shadowtalk-composer__icon--stop"
                            aria-label="Stop generating"
                          >
                            <Square className="h-4 w-4 fill-current" />
                          </Button>
                        ) : (
                          <Button
                            onClick={onToggleVoice}
                            variant="ghost"
                            size="icon"
                            className={cn(
                              "shadowtalk-composer__icon",
                              isListening && "shadowtalk-composer__icon--live"
                            )}
                            disabled={isLoading}
                            aria-label={isListening ? "Stop voice input" : "Start voice input"}
                            aria-pressed={isListening}
                          >
                            {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                          </Button>
                        )}
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs">
                        {isLoading ? "Stop" : "Voice input"}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  {/* Enter-to-send hint — only while there is something to send */}
                  {canSend && !isLoading && (
                    <span className="shadowtalk-composer__kbd" aria-hidden="true">↵</span>
                  )}

                  <Button
                    onClick={onSend}
                    size="icon"
                    className="shadowtalk-composer__send"
                    disabled={!canSend || isLoading}
                    aria-label="Send message"
                  >
                    <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.5} />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative ${
        isShadowPulse ? "bg-transparent" : isComposer ? "border-t-0 bg-transparent" : "border-t border-transparent bg-transparent"
      }`}
    >
      {voiceBanner}

      <div
        className={`mx-auto relative ${
          isShadowPulse
            ? "max-w-full px-2 py-0"
            : isComposer
              ? isEmptyState
                ? "max-w-[720px] px-4 py-0"
                : "max-w-[720px] px-4 py-4 md:py-5"
              : "max-w-3xl px-4 py-4 md:py-6"
        }`}
      >
        {!isComposer && !isShadowPulse && !isEmptyState && (
          <div className="flex items-center gap-2 mb-3 px-1">
            <ModeSelector
              mode={chatMode}
              onModeChange={(mode) => {
                onModeChange(mode);
                if (mode === "image") onOpenImageGenerator?.();
              }}
              disabled={isLoading}
              imageReady={imageReady}
            />
            {chatMode === "research" && (
              <SearchHistory onSelectQuery={(query) => onMessageChange(query)} />
            )}
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground/30 shrink-0 font-medium ml-auto tracking-wider uppercase">
              <Sparkles className="h-3 w-3 text-primary/30" />
              <span>{chatMode}</span>
              <span className="opacity-20">|</span>
              <span>{personality}</span>
            </div>
          </div>
        )}

        <div className="relative group">
          {!isComposer && !isShadowPulse && (
            <div className="absolute -inset-[1px] rounded-[32px] bg-gradient-to-r from-primary/10 via-secondary/10 to-accent/10 opacity-0 group-focus-within:opacity-100 blur-md transition-opacity duration-700" />
          )}

          <div
            className={
              isShadowPulse
                ? "ios-glass-input relative flex items-center gap-2 bg-transparent rounded-[18px] px-2 py-1"
                : isComposer
                  ? "ios-glass-input relative flex items-center gap-1 bg-muted hover:bg-muted focus-within:bg-muted rounded-[26px] border border-ring px-3 py-2 shadow-none transition-colors duration-200"
                  : `ios-glass-input relative flex items-end gap-2 bg-card/60 backdrop-blur-3xl rounded-[30px] border border-white/10 p-2.5 px-4 shadow-2xl transition-all duration-500 group-focus-within:bg-card/80 group-focus-within:border-white/20 ring-1 ${message.trim() ? "ring-primary/50 shadow-primary/20" : "ring-white/5"}`
            }
          >
            <div className={`flex items-center shrink-0 ${isComposer ? "" : "pb-1"}`}>
              <FileUpload
                onFileSelect={onFileSelect}
                selectedFile={selectedFile}
                onClear={() => onFileSelect(null)}
                disabled={isLoading}
                variant={isComposer ? "gemini" : "default"}
              />
            </div>

            <Textarea
              ref={textareaRef}
              value={message}
              onChange={(e) => onMessageChange(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Chat message"

              placeholder={
                isListening
                  ? "Listening..."
                  : isShadowPulse
                    ? "Ask anything..."
                    : isComposer
                      ? // Short placeholder on phones — the full sentence wraps to a
                        // second line that a fixed-height textarea would clip.
                        isNarrow
                          ? "Message ShadowTalk…"
                          : "Message ShadowTalk, draft a document, or generate code..."
                      : "Type, talk, or share..."
              }
              className={
                isComposer
                  ? "flex-1 min-h-[44px] max-h-[200px] resize-none border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 py-3 px-1 text-base sm:text-[15px] placeholder:text-muted-foreground/50 leading-relaxed overflow-y-auto custom-scrollbar"
                  : "flex-1 min-h-[46px] max-h-[220px] resize-none border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 py-3.5 px-2 text-base sm:text-[15.5px] placeholder:text-muted-foreground/30 leading-relaxed overflow-y-auto custom-scrollbar"
              }
              disabled={isLoading}
              rows={1}
            />

            <div className={`flex items-center gap-0.5 shrink-0 ${isComposer ? "" : "pb-1"}`}>

              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    {isLoading ? (
                      <Button
                        onClick={onStopGeneration}
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9 rounded-full text-destructive hover:bg-destructive/10"
                        aria-label="Stop generating"
                      >
                        <Square className="h-4 w-4 fill-current" />
                      </Button>
                    ) : (
                      <Button
                        onClick={onToggleVoice}
                        variant="ghost"
                        size="icon"
                        className={`h-9 w-9 rounded-full transition-all ${
                          isListening
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
                        }`}
                        disabled={isLoading}
                        aria-label={isListening ? "Stop voice input" : "Start voice input"}
                        aria-pressed={isListening}
                      >
                        {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </Button>
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    {isLoading ? "Stop" : "ShadowTalk Live (voice)"}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>

              {isComposer ? (
                (message.trim() || selectedFile) &&
                !isLoading && (
                  <Button
                    onClick={onSend}
                    size="icon"
                    className="h-9 w-9 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm transition-all disabled:opacity-40"
                    disabled={!message.trim() && !selectedFile}
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                )
              ) : isLoading ? (
                <Button
                  onClick={onStopGeneration}
                  size="icon"
                  className="h-9 w-9 rounded-full bg-destructive/80 hover:bg-destructive text-white shadow-lg shadow-destructive/20"
                  aria-label="Stop generating"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </Button>
              ) : (
                <>
                  <Button
                    onClick={onSend}
                    size="icon"
                    className="h-9 w-9 rounded-full bg-white text-black hover:bg-white/90 shadow-lg transition-all duration-300 disabled:opacity-10 disabled:bg-white/5 disabled:text-white/20 hover:scale-105 active:scale-95"
                    disabled={!message.trim() && !selectedFile}
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {!isComposer && !isShadowPulse && (
          <p className="text-[10px] text-muted-foreground/25 font-medium text-center mt-4 select-none tracking-widest uppercase">
            ShadowTalk Studio • Multi-Model Intelligence
          </p>
        )}
      </div>
    </div>
  );
};

export const ChatInput = React.memo(ChatInputInner);

