'use client';

import * as React from 'react';

import {
  resolveKeyboardLayout,
  shouldUseOverlayKeyboardFallback,
  type KeyboardLayout,
} from '@/lib/kiosk/kiosk-keyboard-inset';

type NativeKeyboardWindow = Window & {
  __ffKioskKeyboardInset?: number;
};

type VirtualKeyboardNavigator = Navigator & {
  virtualKeyboard?: {
    boundingRect: DOMRectReadOnly;
    overlaysContent?: boolean;
  };
};

const CLOSED_LAYOUT: KeyboardLayout = {
  height: 0,
  offsetTop: 0,
  inset: 0,
  keyboardOpen: false,
  source: 'none',
};

function readNativeInset(): number | null {
  const value = (window as NativeKeyboardWindow).__ffKioskKeyboardInset;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readVirtualKeyboardHeight(): number | null {
  const rect = (navigator as VirtualKeyboardNavigator).virtualKeyboard
    ?.boundingRect;
  if (!rect || !Number.isFinite(rect.height) || rect.height <= 0) return null;
  return rect.height;
}

function readOverlayFallback(): boolean {
  return shouldUseOverlayKeyboardFallback({
    userAgent: navigator.userAgent || '',
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    maxTouchPoints: navigator.maxTouchPoints || 0,
  });
}

export function useKioskKeyboardInset(composerFocused: boolean): KeyboardLayout {
  const [layout, setLayout] = React.useState<KeyboardLayout>(CLOSED_LAYOUT);

  React.useEffect(() => {
    const update = () => {
      const visual = window.visualViewport;
      setLayout(
        resolveKeyboardLayout({
          layoutHeight: window.innerHeight,
          visualHeight: visual?.height ?? null,
          visualOffsetTop: visual?.offsetTop ?? null,
          nativeInset: readNativeInset(),
          virtualKeyboardHeight: readVirtualKeyboardHeight(),
          composerFocused,
          overlayFallback: readOverlayFallback(),
        })
      );
    };

    update();
    const timers = composerFocused
      ? [80, 240, 480].map((delay) => window.setTimeout(update, delay))
      : [];
    const poll = composerFocused ? window.setInterval(update, 320) : null;

    window.addEventListener('resize', update);
    window.addEventListener('ff-kiosk-keyboard', update as EventListener);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    const virtualKeyboard = (navigator as VirtualKeyboardNavigator)
      .virtualKeyboard;
    virtualKeyboard &&
      'addEventListener' in virtualKeyboard &&
      (
        virtualKeyboard as unknown as {
          addEventListener: (type: string, listener: () => void) => void;
        }
      ).addEventListener('geometrychange', update);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      if (poll != null) window.clearInterval(poll);
      window.removeEventListener('resize', update);
      window.removeEventListener('ff-kiosk-keyboard', update as EventListener);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      virtualKeyboard &&
        'removeEventListener' in virtualKeyboard &&
        (
          virtualKeyboard as unknown as {
            removeEventListener: (type: string, listener: () => void) => void;
          }
        ).removeEventListener('geometrychange', update);
    };
  }, [composerFocused]);

  return layout;
}
