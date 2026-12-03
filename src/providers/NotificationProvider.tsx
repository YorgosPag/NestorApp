'use client';

import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { useInterval } from '@/hooks/useInterval';
import { toast, Toaster } from 'sonner';
import { useHydratedTheme } from '@/lib/appearance/useHydratedTheme';
import { CheckCircle, AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/i18n';
import i18n from '@/i18n/config';
import { useIconSizes } from '@/hooks/useIconSizes';
import { COLOR_BRIDGE } from '@/design-system/color-bridge';
import { generateNotificationId } from '@/services/enterprise-id.service';
import type {
  NotificationContextValue,
  NotificationOptions,
  NotificationType,
  NotificationData,
  NotificationPosition
} from '@/types/notifications';

import { createModuleLogger } from '@/lib/telemetry';
// ♿ Το ΕΝΑ σημείο ανακοινώσεων — εδώ ζούσε αντίγραφό του (N.0.2, ADR-899 §9).
import { announceToScreenReader } from '@/utils/accessibility';
import '@/lib/design-system';
import { resolveToastDuration, toasterThemeOf } from './notification-policy';
const logger = createModuleLogger('NotificationProvider');

const NotificationContext = createContext<NotificationContextValue | null>(null);

interface NotificationProviderProps {
  children: React.ReactNode;
  maxNotifications?: number;
  defaultDuration?: number;
  enableSounds?: boolean;
}

/**
 * Centralized notification provider with i18n support
 * Unifies all toast notifications across the application
 */
export function NotificationProvider({
  children,
  maxNotifications = 5,
  defaultDuration = 4000,
  enableSounds = false
}: NotificationProviderProps) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  const iconSizes = useIconSizes();
  // ADR-866 §2.10 Β3 — το toast ακολουθεί το ΙΔΙΟ θέμα με την εφαρμογή (χωρίς αυτό το sonner αποδίδει φωτεινό)
  //    Μέσω του ΕΝΟΣ ασφαλούς αναγνώστη: `undefined` πριν την ενυδάτωση ⇒ `system` (ίδιο με τον server).
  const { resolvedTheme } = useHydratedTheme();
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const [settings, setSettings] = useState<{
    defaultDuration: number;
    defaultPosition: NotificationPosition;
    maxNotifications: number;
    enableSounds: boolean;
  }>({
    defaultDuration,
    defaultPosition: 'top-right',
    maxNotifications,
    enableSounds
  });

  // Rate limiting and deduplication
  const recentNotifications = useRef<Map<string, number>>(new Map());
  const _notificationQueue = useRef<NotificationData[]>([]);

  // Cleanup old rate limiting entries (ADR-205 Phase 4 — useInterval)
  useInterval(() => {
    const now = Date.now();
    const fiveMinutesAgo = now - 5 * 60 * 1000;

    for (const [key, timestamp] of recentNotifications.current.entries()) {
      if (timestamp < fiveMinutesAgo) {
        recentNotifications.current.delete(key);
      }
    }
  }, 60_000);

  // Rate limiting check
  const canShowNotification = useCallback((message: string, timeWindow = 3000): boolean => {
    const key = message.trim().toLowerCase();
    const now = Date.now();
    const lastShown = recentNotifications.current.get(key);
    
    if (lastShown && (now - lastShown) < timeWindow) {
      return false; // Too recent, skip
    }
    
    recentNotifications.current.set(key, now);
    return true;
  }, []);

  // Get notification icon
  const getNotificationIcon = useCallback((type: NotificationType) => {
    switch (type) {
      case 'success':
        return <CheckCircle className={`${iconSizes.sm} ${COLOR_BRIDGE.text.success}`} />;  // ✅ SEMANTIC: green -> success
      case 'error':
        return <AlertCircle className={`${iconSizes.sm} ${COLOR_BRIDGE.text.error}`} />;    // ✅ SEMANTIC: red -> error
      case 'warning':
        return <AlertTriangle className={`${iconSizes.sm} ${COLOR_BRIDGE.text.warning}`} />; // ✅ SEMANTIC: yellow -> warning
      case 'info':
        return <Info className={`${iconSizes.sm} ${COLOR_BRIDGE.text.info}`} />;         // ✅ SEMANTIC: blue -> info
      case 'loading':
        return <Spinner size="small" className="text-muted-foreground" />;
      default:
        return <Info className={iconSizes.sm} />;
    }
  }, [iconSizes.sm]);

  // 🏢 ENTERPRISE: Auto-resolve i18n keys to translated messages
  // Supports keys in format: "namespace.key.path" or "prefix.namespace.key.path"
  const resolveI18nMessage = useCallback((message: string): string => {
    // If message contains spaces, it's already a human-readable string
    if (!message || message.includes(' ')) return message;

    // Default namespace attempt first
    if (i18n.exists(message)) {
      return i18n.t(message);
    }

    // Contacts namespace direct lookup for canonical validation keys like
    // "validation.individual.birthDateFuture"
    if (i18n.exists(message, { ns: 'contacts' })) {
      return i18n.t(message, { ns: 'contacts' });
    }

    // Try every possible namespace split in dotted keys.
    // Example:
    // - "contacts-form.submission.createSuccess" -> ns=contacts-form, key=submission.createSuccess
    // - "validation.contacts.individual.nameRequired" -> ns=contacts, key=individual.nameRequired
    const parts = message.split('.');
    if (parts.length > 1) {
      for (let i = 0; i < parts.length - 1; i += 1) {
        const ns = parts[i];
        const key = parts.slice(i + 1).join('.');
        if (i18n.exists(key, { ns })) {
          return i18n.t(key, { ns });
        }
      }
    }

    return message;
  }, []);

  // Core notification function
  const notify = useCallback((message: string, options: NotificationOptions = {}): string => {
    const {
      type = 'info',
      duration: requestedDuration,
      id: customId,
      dismissible = true,
      ariaLabel: _ariaLabel,
      actions = [],
      content,
      showProgress: _showProgress = false,
      cancel,
      onCancel
    } = options;

    // 🏢 ENTERPRISE: Auto-translate i18n keys
    const resolvedMessage = resolveI18nMessage(message);

    // Rate limiting - SKIP για μεγάλα μηνύματα (test results) ΚΑΙ για ρητό `id`: η ταυτότητα λύνει ήδη τη διπλοτυπία
    // με ΑΝΤΙΚΑΤΑΣΤΑΣΗ — αλλιώς «αρχειοθέτηση → αναίρεση → αρχειοθέτηση» σε <3″ έχανε το 2ο «Αναίρεση» (ADR-866 §2.10 Π3)
    const skipRateLimiting = resolvedMessage.length > 500 || customId !== undefined;
    if (!skipRateLimiting && !canShowNotification(resolvedMessage)) {
      logger.info('RATE LIMITED: Skipping duplicate notification');
      return ''; // Return empty ID for rate-limited notifications
    }

    // Generate unique ID - 🏢 ENTERPRISE: Using centralized ID generation
    const notificationId = customId || generateNotificationId();

    // Create notification data
    const notificationData: NotificationData = {
      id: notificationId,
      message: resolvedMessage,
      type,
      timestamp: new Date(),
      options
    };

    // Add to internal state — ίδιο `id` ⇒ ΑΝΤΙΚΑΤΑΣΤΑΣΗ (το sonner ενημερώνει το ίδιο toast), ποτέ δεύτερη εγγραφή
    setNotifications(prev => {
      const updated = [...prev.filter(n => n.id !== notificationId), notificationData];
      // Limit max notifications
      if (updated.length > settings.maxNotifications) {
        return updated.slice(-settings.maxNotifications);
      }
      return updated;
    });

    // Accessibility announcement
    announceToScreenReader(resolvedMessage, type === 'error' ? 'assertive' : 'polite');

    // Create toast with Sonner
    toast(resolvedMessage, {
      id: notificationId,
      // ADR-866 §2.10 Β2 — toast με ενέργεια ΜΕΝΕΙ μέχρι να ενεργήσει/κλείσει ο χρήστης (Material 3 · WCAG 2.2.1)
      duration: resolveToastDuration(requestedDuration, actions.length > 0, settings.defaultDuration),
      icon: getNotificationIcon(type),
      action: actions.length > 0 ? {
        label: actions[0].label,
        onClick: actions[0].onClick
      } : undefined,
      cancel: dismissible ? (cancel || {
        label: t('buttons.close'),
        onClick: () => {
          onCancel?.();
          dismiss(notificationId);
        }
      }) : undefined,
      className: `notification-${type}`,
      description: content
        ? (
            <div className="max-h-[60vh] overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words">
              {content}
            </div>
          )
        : undefined,
      onDismiss: () => {
        setNotifications(prev => prev.filter(n => n.id !== notificationId));
      }
    });

    // ❌ REMOVED: Custom positioning code was creating duplicate toasts
    // CSS handles all positioning and scrolling now (see `src/app/globals.css`)

    return notificationId;
  }, [settings, canShowNotification, getNotificationIcon, t]);

  // Convenience methods
  const success = useCallback((message: string, options?: Omit<NotificationOptions, 'type'>) => {
    return notify(message, { ...options, type: 'success' });
  }, [notify]);

  const error = useCallback((message: string, options?: Omit<NotificationOptions, 'type'>) => {
    return notify(message, { ...options, type: 'error', duration: 6000 }); // Longer for errors
  }, [notify]);

  const warning = useCallback((message: string, options?: Omit<NotificationOptions, 'type'>) => {
    return notify(message, { ...options, type: 'warning' });
  }, [notify]);

  const info = useCallback((message: string, options?: Omit<NotificationOptions, 'type'>) => {
    return notify(message, { ...options, type: 'info' });
  }, [notify]);

  const loading = useCallback((message: string, options?: Omit<NotificationOptions, 'type'>) => {
    return notify(message, { ...options, type: 'loading', duration: 0 }); // Persistent until dismissed
  }, [notify]);

  // Confirmation dialog
  const showConfirmDialog = useCallback(async (
    message: string,
    onConfirm: () => void,
    onCancel?: () => void,
    options?: {
      confirmText?: string;
      cancelText?: string;
      title?: string;
      type?: NotificationType;
    }
  ): Promise<boolean> => {
    return new Promise((resolve) => {
      const confirmText = options?.confirmText || t('buttons.confirm');
      const cancelText = options?.cancelText || t('buttons.cancel');
      const type = options?.type || 'warning';

      // Sonner renders exactly ONE primary `action` + ONE `cancel` button.
      // The confirm button MUST be the primary `action` (notify reads actions[0]);
      // the cancel button MUST go in the `cancel` slot — otherwise the confirm
      // action is silently dropped and both visible buttons cancel the dialog.
      const id = notify(
        options?.title ? `${options.title}\n${message}` : message,
        {
          type,
          duration: 0, // Persistent
          actions: [
            {
              label: confirmText,
              onClick: () => {
                dismiss(id);
                onConfirm();
                resolve(true);
              },
              variant: 'default'
            }
          ],
          cancel: {
            label: cancelText,
            onClick: () => {
              dismiss(id);
              onCancel?.();
              resolve(false);
            }
          },
          dismissible: true,
          onCancel: () => {
            onCancel?.();
            resolve(false);
          }
        }
      );
    });
  }, [notify, t]);

  // Dismiss functions
  const dismiss = useCallback((id: string) => {
    toast.dismiss(id);
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    toast.dismiss();
    setNotifications([]);
  }, []);

  // Settings update
  const updateSettings = useCallback((newSettings: Partial<typeof settings>) => {
    setSettings(prev => ({ ...prev, ...newSettings }));
  }, []);

  const contextValue: NotificationContextValue = {
    notify,
    success,
    error,
    warning,
    info,
    loading,
    showConfirmDialog,
    dismiss,
    dismissAll,
    notifications,
    settings,
    updateSettings
  };

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}
      <Toaster
        theme={toasterThemeOf(resolvedTheme)}
        position="top-right"
        toastOptions={{
          className: 'notification-toast',
        }}
        closeButton
        richColors
        expand
        visibleToasts={settings.maxNotifications}
      />
    </NotificationContext.Provider>
  );
}

/**
 * Hook to access notification system
 */
export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  
  return context;
}

/**
 * Ίδιο με το `useNotifications`, αλλά επιστρέφει `null` έξω από τον πάροχο αντί να πετά.
 *
 * Για επιφάνειες που ίσως ζουν ΠΑΝΩ από τον πάροχο. Ιστορικό: ο πάροχος ζούσε στα `(app)`/`(me)` layouts
 * και ο drawer στη ρίζα — με το `useNotifications` εκεί, το prerender του `/_not-found` έριξε το production
 * build (ADR-927 §9, 2026-11-03). Από 2026-12-03 ο πάροχος ζει στη ΡΙΖΑ (ADR-777 §8.94.12).
 */
export function useOptionalNotifications(): NotificationContextValue | null {
  return useContext(NotificationContext);
}

