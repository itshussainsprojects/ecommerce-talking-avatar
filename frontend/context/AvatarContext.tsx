'use client';

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';

interface AvatarContextType {
  isOpen: boolean;
  openAvatar: () => void;
  closeAvatar: () => void;
  toggleAvatar: () => void;
  isSpeaking: boolean;
  setIsSpeaking: (v: boolean) => void;
}

const AvatarContext = createContext<AvatarContextType | null>(null);

export function AvatarProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const openAvatar = useCallback(() => setIsOpen(true), []);
  const closeAvatar = useCallback(() => setIsOpen(false), []);
  const toggleAvatar = useCallback(() => setIsOpen((prev) => !prev), []);

  return (
    <AvatarContext.Provider value={{ isOpen, openAvatar, closeAvatar, toggleAvatar, isSpeaking, setIsSpeaking }}>
      {children}
    </AvatarContext.Provider>
  );
}

export function useAvatar() {
  const ctx = useContext(AvatarContext);
  if (!ctx) throw new Error('useAvatar must be used within AvatarProvider');
  return ctx;
}
