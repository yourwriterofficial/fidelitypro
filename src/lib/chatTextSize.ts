import { useState, useCallback } from 'react';

export type ChatTextSize = 'sm' | 'md' | 'lg';

const STORAGE_KEY = 'rpm_chat_text_size';
const ORDER: ChatTextSize[] = ['sm', 'md', 'lg'];

export const CHAT_TEXT_SIZE_CLASS: Record<ChatTextSize, string> = {
  sm: 'text-[13px] leading-snug',
  md: 'text-[15px] leading-normal',
  lg: 'text-[17px] leading-relaxed',
};

export const CHAT_TEXT_SIZE_LABEL: Record<ChatTextSize, string> = {
  sm: 'Standard text',
  md: 'Large text',
  lg: 'Extra large text',
};

/**
 * Persists and cycles the user's preferred chat message font size.
 */
export function useChatTextSize() {
  const [textSize, setTextSize] = useState<ChatTextSize>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as ChatTextSize | null;
      return saved && ORDER.includes(saved) ? saved : 'sm';
    } catch {
      return 'sm';
    }
  });

  const cycleTextSize = useCallback(() => {
    setTextSize((prev) => {
      const next = ORDER[(ORDER.indexOf(prev) + 1) % ORDER.length];
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  return {
    textSize,
    cycleTextSize,
    textSizeClass: CHAT_TEXT_SIZE_CLASS[textSize],
    textSizeLabel: CHAT_TEXT_SIZE_LABEL[textSize],
  };
}
