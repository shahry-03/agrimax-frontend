import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import useAppStore from '../store/useAppStore';
import useChatStore from '../store/useChatStore';

/**
 * useVoiceAction — Advanced Voice Command Executor.
 * Translates AI backend responses into React Router and DOM actions.
 * 
 * Features:
 * - Bilingual toast notifications (Urdu/English).
 * - React-safe form filling (native value setter).
 * - Smooth scrolling and element focus management.
 * - Robust error handling for invalid selectors.
 */
export function useVoiceAction() {
  const navigate = useNavigate();
  const { language } = useAppStore();

  /**
   * Utility: Native Value Setter for React-controlled inputs.
   * Directly setting .value doesn't trigger React's onChange.
   */
  const setNativeValue = (element, value) => {
    const valueSetter = Object.getOwnPropertyDescriptor(element, 'value')?.set;
    const prototype = Object.getPrototypeOf(element);
    const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;

    if (valueSetter && valueSetter !== prototypeValueSetter) {
      prototypeValueSetter?.call(element, value);
    } else {
      valueSetter?.call(element, value);
    }
  };

  /**
   * Utility: Safely query DOM elements to prevent crashes.
   */
  const safeQuerySelector = (selector) => {
    try {
      return document.querySelector(selector);
    } catch (err) {
      console.warn(`[VoiceAction] Invalid CSS selector: ${selector}`, err);
      return null;
    }
  };

  /**
   * executeAction(result, intent, uiAction)
   * 
   * @param {Object} [result] Data payload from AI backend
   * @param {string} [intent] Intent string (e.g., "NAVIGATE", "GO_BACK")
   * @param {Object} [uiAction] UIAction record from backend (e.g. { type: "NAVIGATE", target: "/marketplace" })
   * @returns {boolean} Whether an action was executed
   */
  const executeAction = useCallback(
    (result, intent, uiAction = null) => {
      const isUrdu = language === 'ur';

      // ── Handle backend uiAction first ──
      const actionType = uiAction?.type || (typeof result?.action === 'string' ? result.action.toUpperCase() : null);
      const actionTarget = uiAction?.target || result?.target;

      if (actionType === 'NAVIGATE' && actionTarget) {
        if (actionTarget === '/advice' || actionTarget.startsWith('/advice')) {
          return false;
        }

        const cleanTarget =
          actionTarget.startsWith('/prices/') ? actionTarget :
          actionTarget.startsWith('/marketplace/deals') ? actionTarget :
          actionTarget;

        const cropPart = cleanTarget.startsWith('/prices/')
          ? cleanTarget.slice('/prices/'.length).replace(/-/g, ' ')
          : null;

        const label =
          cleanTarget === '/marketplace' ? (isUrdu ? 'مارکیٹ' : 'Marketplace') :
          cleanTarget === '/marketplace/sell' ? (isUrdu ? 'فصل فروخت' : 'Sell Crop') :
          cleanTarget.startsWith('/marketplace/posts/') ? (isUrdu ? 'فصل پوسٹ' : 'Listing') :
          cleanTarget.startsWith('/marketplace/deals') ? (isUrdu ? 'سودے' : 'Deals') :
          cleanTarget === '/my-bids' ? (isUrdu ? 'میری بولیاں' : 'My Bids') :
          cleanTarget === '/prices' ? (isUrdu ? 'منڈی ریٹس' : 'Prices') :
          cropPart ? (isUrdu ? `منڈی ریٹس · ${cropPart}` : `Prices · ${cropPart}`) :
          cleanTarget === '/wallet' ? (isUrdu ? 'والیٹ' : 'Wallet') :
          cleanTarget === '/login' ? (isUrdu ? 'لاگ ان' : 'Sign In') :
          cleanTarget === '/profile' ? (isUrdu ? 'پروفائل' : 'Profile') :
          result?.label || cleanTarget;

        if (intent !== 'LOGOUT') {
          toast.success(
            isUrdu ? `صفحہ تبدیل ہو رہا ہے: ${label}` : `Navigating to ${label}...`,
            { icon: '🧭', id: 'voice-nav-toast', duration: 2500 }
          );
        }

        useChatStore.getState().setOpen(false);
        setTimeout(() => {
          navigate(cleanTarget, {
            state: {
              voiceParams: uiAction?.params || null,
              voiceNavTs: Date.now(),
            },
            replace: typeof window !== 'undefined' && window.location.pathname === cleanTarget,
          });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 300);
        return true;
      }

      if (actionType === 'GO_BACK' || intent === 'GO_BACK') {
        toast.success(
          isUrdu ? 'پچھلے صفحے پر جا رہے ہیں...' : 'Going back...',
          { icon: '⬅️', id: 'voice-back-toast', duration: 2000 }
        );
        useChatStore.getState().setOpen(false);
        setTimeout(() => navigate(-1), 300);
        return true;
      }

      if (actionType === 'STOP_LISTENING') {
        toast(isUrdu ? 'آواز سننا بند کر دی گئی' : 'Stopped listening', { icon: '🛑' });
        return true;
      }

      // Farmer-first rule: Informational queries (crop prices, guidance, weather)
      // must stay on current screen and display in-place data cards without navigation.
      if (
        intent === 'GET_CROP_PRICE' ||
        intent === 'GET_RECOMMENDATION' ||
        intent === 'WEATHER' ||
        result?.crop ||
        result?.cropName
      ) {
        return false;
      }

      // Determine action type from result.action
      const action = result?.action;
      if (!action) return false;

      switch (action.toLowerCase()) {
        case 'navigate': {
          const target = result.target || '/';
          const label = result.label || target;

          toast.success(
            isUrdu ? `صفحہ تبدیل ہو رہا ہے: ${label}` : `Navigating to ${label}...`,
            { icon: '🧭', id: 'voice-nav-toast', duration: 2500 }
          );

          useChatStore.getState().setOpen(false);
          setTimeout(() => {
            navigate(target);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }, 300);

          return true;
        }

        case 'back': {
          toast.success(
            isUrdu ? 'پچھلے صفحے پر جا رہے ہیں...' : 'Going back...',
            { icon: '⬅️', id: 'voice-back-toast', duration: 2000 }
          );

          useChatStore.getState().setOpen(false);
          setTimeout(() => navigate(-1), 300);
          return true;
        }

        // ── Action 3: Programmatic click on DOM element ──
        case 'click': {
          if (!result.selector) return false;

          const element = safeQuerySelector(result.selector);
          if (element) {
            element.focus(); // Accessibility: Focus the element
            element.click();
            return true;
          } else {
            console.warn(`[VoiceAction] Element not found for click: ${result.selector}`);
          }
          return false;
        }

        // ── Action 4: Form input fill (React Safe) ──
        case 'fill': {
          if (!result.selector || result.value === undefined) return false;

          const element = safeQuerySelector(result.selector);
          if (element) {
            element.focus();
            
            // Use native setter for React-controlled components
            setNativeValue(element, result.value);

            // Dispatch events so other libraries/frameworks catch the change
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            
            // Optional: Briefly highlight the filled input
            element.classList.add('ring-2', 'ring-emerald-500', 'transition-all');
            setTimeout(() => element.classList.remove('ring-2', 'ring-emerald-500'), 1500);

            return true;
          } else {
            console.warn(`[VoiceAction] Element not found for fill: ${result.selector}`);
          }
          return false;
        }

        // ── Action 5: Smooth page scrolling ──
        case 'scroll': {
          const top = typeof result.top === 'number' ? result.top : 0;
          const selector = result.selector;

          if (selector) {
            const element = safeQuerySelector(selector);
            if (element) {
              element.scrollIntoView({ behavior: 'smooth', block: 'center' });
              element.focus();
              return true;
            }
          } else {
            window.scrollTo({ top, behavior: 'smooth' });
            return true;
          }
          return false;
        }

        default:
          console.warn(`[VoiceAction] Unknown action: ${action}`);
          return false;
      }
    },
    [navigate, language]
  );

  return { executeAction };
}

export default useVoiceAction;